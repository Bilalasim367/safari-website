import { defaultSizeForType } from './normalize';

/**
 * Authoritative storefront size pricing.
 *
 * `price{3,6,12,50}mlOnline` are the online retail prices and are the ONLY
 * correct source for a per-size price. `price*Physical` are shop/wholesale
 * cost, `sizePrices` JSON mirrors those cost prices, and the base `price`
 * column is a stale bulk-import artifact that matches no size.
 */

export const SIZE_ORDER = ['3ml', '6ml', '12ml', '50ml'] as const;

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
  '3ml': 'price3mlOnline',
  '6ml': 'price6mlOnline',
  '12ml': 'price12mlOnline',
  '50ml': 'price50mlOnline',
};

function normalizeSize(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '');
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

export function resolveSizeOptions(
  product: SizePriceFields | null | undefined
): SizeOption[] {
  // Only the volume this product actually sells is offered. Legacy catalog rows
  // declare 3ml/6ml/12ml/50ml for every product, but only its own `size` (12ml
  // across the current catalog) is on sale — the other volumes are not, so they
  // must never appear as selectable options or be advertised anywhere.
  const soldSize =
    normalizeSize(product?.size || '') ||
    normalizeSize(defaultSizeForType(product?.type));

  const options: SizeOption[] = [];
  for (const size of resolveDeclaredSizes(product)) {
    if (size !== soldSize) continue;
    const column = COLUMN_BY_SIZE[size];
    const priced = column ? toPositiveInt(product?.[column]) : null;
    // A size with no online retail price is NOT sellable, and must never be
    // priced from the base `price` column. That column is a stale bulk-import
    // artifact matching no real volume, so falling back to it here would sell a
    // 6ml attar at whatever figure the importer happened to leave behind.
    // No price means no option: the size simply does not appear.
    if (priced === null) continue;
    options.push({ size, label: formatLabel(size), price: priced });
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

type OnlineColumn =
  | 'price3mlOnline'
  | 'price6mlOnline'
  | 'price12mlOnline'
  | 'price50mlOnline';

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
  }
): ResolvedOnlinePrices {
  const resolved: ResolvedOnlinePrices = {
    price3mlOnline: toPositiveInt(input.price3mlOnline),
    price6mlOnline: toPositiveInt(input.price6mlOnline),
    price12mlOnline: toPositiveInt(input.price12mlOnline),
    price50mlOnline: toPositiveInt(input.price50mlOnline),
  };

  const base = toPositiveInt(input.price);
  if (base === null) return resolved;

  const column = getSoldColumn(input);
  if (!column) return resolved;

  // Only fill the sold volume's own column — an explicit per-size value for
  // that volume is never overwritten, and no other volume is ever priced.
  if (resolved[column] === null) resolved[column] = base;
  return resolved;
}

/** The online-price column for the volume this product actually sells. */
function getSoldColumn(
  input: OnlinePriceFields & { type?: string | null; size?: string | null }
): OnlineColumn | null {
  const size = normalizeSize(input.size || defaultSizeForType(input.type));
  return (COLUMN_BY_SIZE[size] as OnlineColumn | undefined) ?? null;
}