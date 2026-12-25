type Level = 'info' | 'warn' | 'error'

/**
 * One JSON object per line, so cPanel logs can be searched by `event`.
 * Never pass passwords, tokens, emails or addresses.
 */
export function logEvent(level: Level, event: string, fields: Record<string, unknown> = {}) {
  console[level](JSON.stringify({ time: new Date().toISOString(), level, event, ...fields }))
}
