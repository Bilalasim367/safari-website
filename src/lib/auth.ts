import { SignJWT, jwtVerify } from 'jose';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import prisma from '@/lib/prisma';
import { debugLog } from '@/lib/debugLog';

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  const err = new Error('JWT_SECRET environment variable is not set');
  debugLog('auth:module-init', err);
  throw err;
}

const encoder = new TextEncoder().encode(JWT_SECRET);

const ACCESS_TOKEN_EXPIRY = '30d';

export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  name?: string;
  /** Fingerprint of the password hash the token was issued under. */
  pv?: string;
}

/**
 * Short fingerprint of the stored password hash. Changing the password changes
 * it, which invalidates every token issued before the change.
 */
export function passwordVersion(passwordHash: string): string {
  return createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}

type LiveUser = { role: string; status: string; pv: string };

// Every authenticated request re-checks the user row, so a short cache keeps a
// burst of admin calls from repeating the same lookup.
const LIVE_USER_TTL_MS = 10_000;
const LIVE_USER_MAX = 1000;
const liveUsers = new Map<string, { value: LiveUser | null; expires: number }>();

/** Drop the cached account state after a block, role change or password reset. */
export function invalidateUserSession(userId: string) {
  liveUsers.delete(userId);
}

async function getLiveUser(userId: string): Promise<LiveUser | null> {
  const hit = liveUsers.get(userId);
  if (hit && hit.expires > Date.now()) return hit.value;

  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, status: true, password: true },
  });
  const value = row
    ? { role: row.role, status: row.status, pv: passwordVersion(row.password) }
    : null;

  if (liveUsers.size >= LIVE_USER_MAX) liveUsers.clear();
  liveUsers.set(userId, { value, expires: Date.now() + LIVE_USER_TTL_MS });
  return value;
}

export async function createAccessToken(payload: TokenPayload): Promise<string> {
  try {
    return await new SignJWT({ ...payload })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(ACCESS_TOKEN_EXPIRY)
      .sign(encoder);
  } catch (error) {
    debugLog('auth:createAccessToken', error);
    throw error;
  }
}

export async function createRefreshToken(
  payload: TokenPayload,
  expiresIn: string | number = '7d'
): Promise<string> {
  try {
    // jose treats numbers as absolute epoch timestamps, NOT second counts.
    // Normalize numeric inputs to a duration string so callers can't
    // accidentally mint already-expired tokens.
    const expires: string =
      typeof expiresIn === 'number' ? `${expiresIn}s` : expiresIn;
    return await new SignJWT({ ...payload, typ: 'refresh' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(expires)
      .sign(encoder);
  } catch (error) {
    debugLog('auth:createRefreshToken', error);
    throw error;
  }
}

/**
 * Verify a session token and check it against the current account.
 *
 * A valid signature is not enough: the account must still be active and, for
 * tokens carrying `pv`, must still have the same password. The returned role is
 * the one in the database, so blocking or demoting someone takes effect within
 * seconds instead of when their 30-day token expires. Tokens issued before `pv`
 * existed stay valid until they expire. Fails closed on a database error.
 */
export async function verifyToken(
  token: string,
  kind: 'access' | 'refresh' = 'access',
): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, encoder);
    if (!payload.userId || !payload.email) return null;
    if (kind === 'access' && payload.typ === 'refresh') return null;

    const session = payload as unknown as TokenPayload;
    const live = await getLiveUser(session.userId);
    if (!live || live.status !== 'active') return null;
    if (session.pv && session.pv !== live.pv) return null;
    return { ...session, role: live.role };
  } catch (error) {
    // Expired/invalid tokens are not exceptional — log only unexpected errors
    if (error instanceof Error && error.message.includes('JWTExpired')) {
      return null;
    }
    debugLog('auth:verifyToken', error);
    return null;
  }
}

export async function getSession(): Promise<TokenPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('access_token')?.value;
    if (!token) return null;
    return verifyToken(token);
  } catch (error: unknown) {
    if (
      error &&
      typeof error === 'object' &&
      ('digest' in error && (error as { digest?: string }).digest === 'DYNAMIC_SERVER_USAGE' ||
       'message' in error && typeof (error as { message?: unknown }).message === 'string' && (error as { message: string }).message.includes('Dynamic server usage'))
    ) {
      throw error;
    }
    debugLog('auth:getSession', error);
    return null;
  }
}

export function setAuthCookies(token: string, refreshToken: string, rememberMe = false) {
  const refreshExpiry = rememberMe ? 30 * 24 * 60 * 60 : 7 * 24 * 60 * 60;
  return {
    access_token: {
      name: 'access_token',
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    },
    refresh_token: {
      name: 'refresh_token',
      value: refreshToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      maxAge: refreshExpiry,
    },
  };
}

export function clearAuthCookies() {
  return {
    access_token: {
      name: 'access_token',
      value: '',
      httpOnly: true,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 0,
    },
    refresh_token: {
      name: 'refresh_token',
      value: '',
      httpOnly: true,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 0,
    },
  };
}