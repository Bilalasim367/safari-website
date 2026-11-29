export function normalizeGender(g: string | null | undefined): string {
  if (!g) return 'Unisex';
  const lower = g.toLowerCase().trim();
  if (lower === 'men') return 'Men';
  if (lower === 'women') return 'Women';
  if (lower === 'unisex') return 'Unisex';
  return 'Unisex';
}

export function normalizeType(t: string | null | undefined): string {
  if (!t) return 'Attar';
  const lower = t.toLowerCase().trim();
  if (lower === 'attar') return 'Attar';
  if (lower === 'perfume') return 'Perfume';
  return 'Attar';
}

export function normalizeTypeLoose(t: string | null | undefined): string {
  const lower = (t || '').toLowerCase().trim();
  if (lower.includes('perfume') || lower.includes('edp') || lower.includes('eau de')) return 'Perfume';
  return 'Attar';
}

export type ProductTypeCanonical = 'Attar' | 'Perfume';

export const ATTAR_ALLOWED_SIZES = ['12ml', '50ml'] as const;
export const PERFUME_ALLOWED_SIZES = ['50ml'] as const;
export const TESTER_ALLOWED_SIZES = ['5ml'] as const;

export function canonicalProductType(t: string | null | undefined): ProductTypeCanonical {
  const lower = (t || '').toLowerCase().trim();
  if (lower.includes('perfume') || lower.includes('edp') || lower.includes('eau de')) return 'Perfume';
  return 'Attar';
}

// Single source of truth for storefront size defaults.
// Attar = 12ml default (optional 50ml toggle). Perfume = 50ml.
export function defaultSizeForType(t: string | null | undefined): '12ml' | '50ml' {
  return canonicalProductType(t) === 'Attar' ? '12ml' : '50ml';
}

export function allowedSizesForType(t: string | null | undefined, opts?: { tester?: boolean }): string[] {
  if (opts?.tester) return [...TESTER_ALLOWED_SIZES];
  return canonicalProductType(t) === 'Attar' ? [...ATTAR_ALLOWED_SIZES] : [...PERFUME_ALLOWED_SIZES];
}

export function normalizeProductSize(size: string | null | undefined): string {
  return (size || '').trim().toLowerCase().replace(/\s+/g, '');
}

export function isTesterProduct(input: { name?: string | null; slug?: string | null; size?: string | null; type?: string | null }): boolean {
  const hay = `${input.name || ''} ${input.slug || ''} ${input.type || ''}`.toLowerCase();
  if (hay.includes('tester')) return true;
  return normalizeProductSize(input.size) === '5ml';
}
