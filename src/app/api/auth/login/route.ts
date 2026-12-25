import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { validateLogin } from '@/lib/validation';
import { createAccessToken, createRefreshToken, passwordVersion, setAuthCookies } from '@/lib/auth';
import { checkRateLimit, clearRateLimit, clientIp } from '@/lib/rateLimit';
import { isStaff } from '@/lib/permissions';
import { debugLog } from '@/lib/debugLog';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password, rememberMe } = body;

    // Counted per account, so one person's wrong guesses do not lock out
    // everyone behind the same address. The wider limit stops one address from
    // trying many accounts.
    const ip = clientIp(request);
    const accountKey = `login:${ip}:${String(email ?? '').toLowerCase().slice(0, 254)}`;
    const addressKey = `login:${ip}`;
    if (!checkRateLimit(accountKey, 5) || !checkRateLimit(addressKey, 50)) {
      return NextResponse.json(
        { success: false, message: 'Too many login attempts. Please wait 15 minutes and try again.' },
        { status: 429 }
      );
    }

    const rememberMeBool = rememberMe === true;

    const errors = validateLogin({ email, password });

    if (Object.keys(errors).length > 0) {
      return NextResponse.json(
        { success: false, errors },
        { status: 400 }
      );
    }

    let user;
    try {
      user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    } catch (dbError) {
      debugLog('login:prisma.user.findUnique', dbError);
      return NextResponse.json(
        { success: false, message: 'Database error. Please try again.' },
        { status: 500 }
      );
    }

    if (!user) {
      return NextResponse.json(
        { success: false, errors: { email: 'No account found with this email' } },
        { status: 401 }
      );
    }

    if (user.status !== 'active') {
      return NextResponse.json(
        { success: false, errors: { email: 'This account has been suspended' } },
        { status: 403 }
      );
    }

    let isValidPassword: boolean;
    try {
      isValidPassword = await bcrypt.compare(password, user.password);
    } catch (bcryptError) {
      debugLog('login:bcrypt.compare', bcryptError);
      return NextResponse.json(
        { success: false, message: 'An error occurred verifying your password.' },
        { status: 500 }
      );
    }

    if (!isValidPassword) {
      return NextResponse.json(
        { success: false, errors: { password: 'Incorrect password' } },
        { status: 401 }
      );
    }

    // Only wrong passwords should use up attempts.
    clearRateLimit(accountKey);

    try {
      await prisma.user.update({
        where: { id: user.id },
        data: { lastLogin: new Date() },
      });
    } catch (updateError) {
      // Non-fatal: log but don't fail the login
      debugLog('login:prisma.user.update(lastLogin)', updateError);
    }

    let accessToken: string;
    let refreshToken: string;
    try {
      accessToken = await createAccessToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        pv: passwordVersion(user.password),
      });
      refreshToken = await createRefreshToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        pv: passwordVersion(user.password),
      }, rememberMeBool ? '30d' : '7d');
    } catch (jwtError) {
      debugLog('login:createToken', jwtError);
      return NextResponse.json(
        { success: false, message: 'Failed to create session. Please try again.' },
        { status: 500 }
      );
    }

    const response = NextResponse.json({
      success: true,
      message: 'Login successful',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatar: user.avatar,
      },
      redirectTo: isStaff(user.role) ? '/admin/dashboard' : '/account',
    });

    const authCookies = setAuthCookies(accessToken, refreshToken, rememberMeBool);
    response.cookies.set(authCookies.access_token);
    response.cookies.set(authCookies.refresh_token);

    return response;
  } catch (error) {
    debugLog('login:unhandled', error);
    return NextResponse.json(
      { success: false, message: 'An error occurred. Please try again.' },
      { status: 500 }
    );
  }
}