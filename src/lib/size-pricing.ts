import { allowedSizesForType, canonicalProductType, defaultSizeForType, isTesterProduct, normalizeProductSize } from './normalize';

/**
 * Authoritative storefront size pricing.
 *
 * `price{3,6,12,50}mlOnline` are the online retail prices and are the ONLY
 * correct source for a per-size price. `price*Physical` are shop/wholesale
 * cost, `sizePrices` JSON mirrors those cost prices, and the base `price`
 * column is a stale bulk-import artifact that matches no size.
 *
 * Business rule: Attar = 12ml only. Perfume = 50ml only.
 * Tester products keep their declared 5ml size.
 */

export const SIZE_ORDER = ['5ml', '12ml', '50ml'] as const;

export type SizeOption = {
  size: string;
  label: string;
  price: number;
};

export type SizePriceFields = {
  price?: number | null;
  size?: string | null;
  type?: string | null;
  sizesAvailable?: string | null;
  price3mlOnline?: number | null;
  price6mlOnline?: number | null;
  price12mlOnline?: number | null;
  price50mlOnline?: number | null;
};

const COLUMN_BY_SIZE: Record<string, keyof SizePriceFields> = {
  '12ml': 'price12mlOnline',
  '50ml': 'price50mlOnline',
};

function normalizeSize(raw: string): string {
  return normalizeProductSize(raw);
}

function toPositiveInt(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function formatLabel(size: string): string {
  const m = /^(\d+(?:\.\d+)?)\s*(ml|mg|g)$/i.exec(size);
  if (!m) return size.toUpperCase();
  return `${m[1]} ${m[2].toUpperCase()}`;
}

function parseAvailableSizes(sizesAvailable: string | null | undefined): string[] {
  if (!sizesAvailable) return [];
  return sizesAvailable
    .split(',')
    .map(normalizeSize)
    .filter(Boolean);
}

/**
 * The sizes this product claims to offer, normalised, regardless of whether
 * they are priced. Callers use this to tell "you asked for a size this
 * product does not sell" apart from "this product sells that size but nobody
 * has entered its price yet" — two very different problems.
 */
export function resolveDeclaredSizes(
  product: SizePriceFields | null | undefined
): string[] {
  if (!product) return [];
  const declared = parseAvailableSizes(product.sizesAvailable);
  const candidates = declared.length
    ? declared
    : [normalizeSize(product.size || '')].filter(Boolean);
  return sortSizes(candidates);
}

function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const ai = SIZE_ORDER.indexOf(a as (typeof SIZE_ORDER)[number]);
    const bi = SIZE_ORDER.indexOf(b as (typeof SIZE_ORDER)[number]);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    const an = parseFloat(a);
    const bn = parseFloat(b);
    if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn;
    return a.localeCompare(b);
  });
}

function isTesterLike(product: SizePriceFields | null | undefined): boolean {
  return isTesterProduct({ size: product?.size, type: product?.type });
}

function allowedSizes(product: SizePriceFields | null | undefined): string[] {
  if (isTesterLike(product)) {
    const declared = normalizeSize(product?.size || '5ml') || '5ml';
    return [declared];
  }
  return allowedSizesForType(product?.type);
}

export function resolveSizeOptions(
  product: SizePriceFields | null | undefined
): SizeOption[] {
  const allowed = allowedSizes(product);
  const basePrice = toPositiveInt(product?.price);
  const options: SizeOption[] = [];

  const defaultSize = normalizeSize(defaultSizeForType(product?.type));
  for (const size of sortSizes(allowed)) {
    const column = COLUMN_BY_SIZE[size];
    const priced = column ? toPositiveInt(product?.[column]) : null;
    const isDefault = size === defaultSize || allowed.length === 1;
    // Default size can fall back to base price; optional sizes must have an explicit price.
    const price = priced ?? (isDefault ? basePrice : null);
    if (price === null) continue;
    options.push({ size, label: formatLabel(size), price });
  }

  // Tester or legacy single-size products with an unrecognized size.
  if (options.length === 0) {
    const fallbackSize = normalizeSize(product?.size || '') || normalizeSize(defaultSizeForType(product?.type));
    const column = COLUMN_BY_SIZE[fallbackSize];
    const price = (column ? toPositiveInt(product?.[column]) : null) ?? basePrice;
    if (fallbackSize && price !== null) {
      options.push({ size: fallbackSize, label: formatLabel(fallbackSize), price });
    }
  }

  return options;
}

export function resolveDefaultSize(
  options: SizeOption[],
  product: Pick<SizePriceFields, 'type' | 'size'> | null | undefined
): string | null {
  if (options.length === 0) return null;
  const preferred = normalizeSize(defaultSizeForType(product?.type));
  const match = options.find((o) => o.size === preferred);
  if (match) return match.size;
  const declared = normalizeSize(product?.size || '');
  const declaredMatch = options.find((o) => o.size === declared);
  return (declaredMatch ?? options[0]).size;
}

export function findSizeOption(
  options: SizeOption[],
  size: string | null | undefined
): SizeOption | null {
  if (!size) return null;
  const target = normalizeSize(size);
  return options.find((o) => o.size === target) ?? null;
}

/**
 * True when the product claims to offer this size, priced or not.
 *
 * Lets callers tell "you asked for a size this product does not sell" apart
 * from "this product sells that size but nobody has entered its price yet" --
 * two very different problems with two different fixes.
 */
export function isDeclaredSize(
  product: SizePriceFields | null | undefined,
  size: string | null | undefined
): boolean {
  if (!size) return false;
  return resolveDeclaredSizes(product).includes(normalizeSize(size));
}

/**
 * Price + volume a product card should advertise.
 *
 * Uses the same default volume as the product detail page (Attar 12ml,
 * Perfume 50ml) and that volume's real retail price, so a card, the PDP,
 * the cart and checkout can never disagree. Returns null when the product
 * has no sellable volume, so callers can fall back deliberately instead of
 * silently showing the stale base `price`.
 */
export function resolveDefaultPricing(
  product: SizePriceFields | null | undefined
): { price: number; size: string } | null {
  const options = resolveSizeOptions(product);
  if (options.length === 0) return null;
  const size = resolveDefaultSize(options, product);
  if (!size) return null;
  const option = findSizeOption(options, size);
  if (!option) return null;
  return { price: option.price, size: option.size };
}

// ─── Persistence: guarantee every saved product has a sellable price ──────

export type OnlinePriceFields = {
  price3mlOnline?: number | null;
  price6mlOnline?: number | null;
  price12mlOnline?: number | null;
  price50mlOnline?: number | null;
};

export type ResolvedOnlinePrices = {
  price3mlOnline: number | null;
  price6mlOnline: number | null;
  price12mlOnline: number | null;
  price50mlOnline: number | null;
};

type OnlineColumn = 'price12mlOnline' | 'price50mlOnline';

/**
 * The four online (retail) price columns, resolved for writing to the DB.
 *
 * `resolveSizeOptions` reads ONLY these columns, so a product saved with an
 * empty `price*Online` set is unsellable: every card, carousel and the PDP
 * render "Unavailable". The admin form and every CSV importer therefore persist
 * through this function, so a product that carries a base `price` is always
 * stored with at least one real retail price — on the volume that product
 * actually sells (Attar 12ml, Perfume 50ml by default).
 *
 * Explicit per-size prices always win; the base price only fills the sold
 * volume's column when that column itself is empty. It is never copied into a
 * different volume, so a 3ml entry can never price a 12ml product.
 */
export function resolveOnlinePrices(
  input: OnlinePriceFields & {
    price?: number | null;
    type?: string | null;
    size?: string | null;
    name?: string | null;
    slug?: string | null;
  }
): ResolvedOnlinePrices {
  const tester = isTesterProduct(input);
  const canonicalType = canonicalProductTypeForPricing(input.type);
  const resolved: ResolvedOnlinePrices = {
    price3mlOnline: null,
    price6mlOnline: null,
    price12mlOnline: tester ? null : toPositiveInt(input.price12mlOnline),
    price50mlOnline: tester ? null : toPositiveInt(input.price50mlOnline),
  };

  // Enforce business rule by type.
  if (!tester && canonicalType === 'Perfume') {
    resolved.price12mlOnline = null;
  }
  if (!tester && canonicalType === 'Attar') {
    resolved.price50mlOnline = null;
  }

  const base = toPositiveInt(input.price);
  if (base === null) return resolved;

  const preferred = normalizeSize(input.size || defaultSizeForType(input.type));
  const allowed = tester ? [] : (canonicalType === 'Attar' ? ['12ml'] : ['50ml']);
  const target = allowed.includes(preferred) ? preferred : allowed[0];
  const column = target ? (COLUMN_BY_SIZE[target] as OnlineColumn | undefined) : undefined;
  if (column && resolved[column] === null) resolved[column] = base;
  return resolved;
}

function canonicalProductTypeForPricing(t: string | null | undefined): 'Attar' | 'Perfume' {
  return canonicalProductType(t);
}