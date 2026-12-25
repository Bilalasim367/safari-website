const store = new Map<string, { count: number; resetAt: number }>();
const MAX_KEYS = 10_000;

/** Drop finished windows so keys built from user input cannot grow forever. */
function prune(now: number) {
  if (store.size < MAX_KEYS) return;
  for (const [key, record] of store) {
    if (now > record.resetAt) store.delete(key);
  }
}

/** First address in the proxy chain, matching how the rest of the app reads it. */
export function clientIp(request: Request): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  );
}

export function checkRateLimit(key: string, maxAttempts = 5, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  prune(now);
  const record = store.get(key);

  if (!record || now > record.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (record.count >= maxAttempts) {
    return false;
  }

  record.count++;
  return true;
}

/** Forget earlier attempts, for example after a correct password. */
export function clearRateLimit(key: string) {
  store.delete(key);
}
