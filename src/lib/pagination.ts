/** Parse an integer query param, falling back and clamping to a safe range. */
export function clampInt(
  value: string | null | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number.parseInt(value ?? '', 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(Math.max(parsed, min), max)
}

/** Most product ids one /api/products/batch request may ask for. */
export const MAX_BATCH_IDS = 100
