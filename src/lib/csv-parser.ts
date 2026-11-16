import { normalizeCsv } from './csv-normalize';
import { normalizeGender, normalizeTypeLoose, defaultSizeForType } from './normalize';

export interface CsvRow {
  product_id: string;
  name: string;
  slug: string;
  category: string;
  gender: string;
  type: string;
  season: string;
  best_time: string;
  impression_of: string;
  size: string;
  top_notes: string;
  heart_notes: string;
  base_notes: string;
  short_description: string;
  long_description: string;
  tags: string;
  sizes_available: string;
  price: string;
  original_price: string;
  images: string;
  price_3ml_physical: string;
  price_6ml_physical: string;
  price_12ml_physical: string;
  price_50ml_physical: string;
  price_3ml_online: string;
  price_6ml_online: string;
  price_12ml_online: string;
  price_50ml_online: string;
  currency: string;
  oil_price_per_100g: string;
  supplier: string;
  is_featured: string;
  is_active: string;
  stock_status: string;
  image_folder: string;
  meta_title: string;
  meta_description: string;
}

export interface ValidationError {
  row: number;
  product_id: string;
  reason: string;
}

export interface TransformedProduct {
  productId: string;
  name: string;
  slug: string;
  categorySlug: string;
  gender: string;
  type: string;
  season: string | null;
  bestTime: string | null;
  impressionOf: string | null;
  size: string;
  notesTop: string;
  notesHeart: string;
  notesBase: string;
  shortDescription: string | null;
  longDescription: string | null;
  tags: string | null;
  sizesAvailable: string;
  price3mlPhysical: number | null;
  price6mlPhysical: number | null;
  price12mlPhysical: number | null;
  price50mlPhysical: number | null;
  price3mlOnline: number | null;
  price6mlOnline: number | null;
  price12mlOnline: number | null;
  price50mlOnline: number | null;
  currency: string;
  oilPricePer100g: number | null;
  supplier: string | null;
  isFeatured: boolean;
  isActive: boolean;
  stockStatus: string;
  imageFolder: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  description: string;
  price: number;
  image: string;
  sizePrices: string;
  inStock: boolean;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    || 'product';
}

function hasValidPrice(row: CsvRow): boolean {
  const priceFields = [
    'price_3ml_physical', 'price_6ml_physical', 'price_12ml_physical', 'price_50ml_physical',
    'price_3ml_online', 'price_6ml_online', 'price_12ml_online', 'price_50ml_online',
  ];
  const hasSizePrice = priceFields.some((field) => {
    const val = (row as unknown as Record<string, string>)[field];
    return val !== undefined && val !== '' && !isNaN(Number(val)) && Number(val) > 0;
  });
  if (hasSizePrice) return true;
  // A single selling-price column is enough to create a product: it prices the
  // volume the product actually sells.
  const base = row.price?.trim();
  return base !== undefined && base !== '' && !isNaN(Number(base)) && Number(base) > 0;
}

function toInt(val: string | undefined | null): number | null {
  if (!val || val.trim() === '') return null;
  const n = parseFloat(val.trim());
  return isNaN(n) ? null : Math.round(n);
}

export function parseCsv(text: string): { rows: CsvRow[]; errors: ValidationError[] } {
  const normalized = normalizeCsv(text);
  const errors: ValidationError[] = [];
  const rows: CsvRow[] = [];

  if (!normalized.headers.includes('name')) {
    errors.push({
      row: 0,
      product_id: '',
      reason:
        'No product-name column found. The file needs a "Product Name" (or "name") column, and a selling price column.',
    });
    return { rows, errors };
  }

  for (let i = 0; i < normalized.rows.length; i++) {
    const record = normalized.rows[i];
    const row = emptyCsvRow();
    for (const [key, value] of Object.entries(record)) {
      row[key as keyof CsvRow] = value as string;
    }
    const rowNum = normalized.rowNumbers[i];

    if (!row.name || row.name.trim() === '') {
      errors.push({ row: rowNum, product_id: row.product_id || `row ${rowNum}`, reason: 'Missing product name' });
      continue;
    }
    if (!hasValidPrice(row)) {
      errors.push({ row: rowNum, product_id: row.product_id || `row ${rowNum}`, reason: 'No valid price field' });
      continue;
    }
    if (row.gender && !['men', 'women', 'unisex'].includes(row.gender.toLowerCase())) {
      errors.push({ row: rowNum, product_id: row.product_id || `row ${rowNum}`, reason: `Invalid gender "${row.gender}"` });
      continue;
    }
    if (row.is_featured && !['true', 'false'].includes(row.is_featured.toLowerCase())) {
      errors.push({ row: rowNum, product_id: row.product_id || `row ${rowNum}`, reason: `is_featured must be "true" or "false"` });
      continue;
    }
    if (row.is_active && !['true', 'false'].includes(row.is_active.toLowerCase())) {
      errors.push({ row: rowNum, product_id: row.product_id || `row ${rowNum}`, reason: `is_active must be "true" or "false"` });
      continue;
    }

    rows.push(row);
  }

  return { rows, errors };
}

function emptyCsvRow(): CsvRow {
  return {
    product_id: '',
    name: '',
    slug: '',
    category: '',
    gender: '',
    type: '',
    season: '',
    best_time: '',
    impression_of: '',
    size: '',
    top_notes: '',
    heart_notes: '',
    base_notes: '',
    short_description: '',
    long_description: '',
    tags: '',
    sizes_available: '',
    price: '',
    original_price: '',
    images: '',
    price_3ml_physical: '',
    price_6ml_physical: '',
    price_12ml_physical: '',
    price_50ml_physical: '',
    price_3ml_online: '',
    price_6ml_online: '',
    price_12ml_online: '',
    price_50ml_online: '',
    currency: '',
    oil_price_per_100g: '',
    supplier: '',
    is_featured: '',
    is_active: '',
    stock_status: '',
    image_folder: '',
    meta_title: '',
    meta_description: '',
  };
}

export function transformRow(row: CsvRow, existingSlugs: Set<string>): TransformedProduct {
  let slug = row.slug?.trim() || slugify(row.name);
  if (existingSlugs.has(slug)) {
    let counter = 2;
    while (existingSlugs.has(`${slug}-${counter}`)) {
      counter++;
    }
    slug = `${slug}-${counter}`;
  }
  existingSlugs.add(slug);

  const gender = normalizeGender(row.gender);
  const type = normalizeTypeLoose(row.type);
  const sizesAvailable = row.sizes_available?.trim() || '3ml,6ml,12ml,50ml';

  const p3p = toInt(row.price_3ml_physical);
  const p6p = toInt(row.price_6ml_physical);
  const p12p = toInt(row.price_12ml_physical);
  const p50p = toInt(row.price_50ml_physical);
  const p3o = toInt(row.price_3ml_online);
  const p6o = toInt(row.price_6ml_online);
  const p12o = toInt(row.price_12ml_online);
  const p50o = toInt(row.price_50ml_online);

  const allPrices = [p3p, p6p, p12p, p50p, p3o, p6o, p12o, p50o].filter((p): p is number => p !== null);
  const lowestPrice = allPrices.length > 0 ? Math.min(...allPrices) : 0;
  // An explicit selling price column wins; otherwise the base `price` mirrors
  // the cheapest volume, as before.
  const explicitPrice = toInt(row.price);

  // "is_active" absent means the operator never said "hide this" — a new
  // product must be visible, not silently parked as inactive.
  const isActive =
    row.is_active === undefined || row.is_active === ''
      ? true
      : row.is_active.toLowerCase() === 'true';

  const sizePricesArr: { size: string; price: number }[] = [];
  if (p3p !== null) sizePricesArr.push({ size: '3ml', price: p3p });
  if (p6p !== null) sizePricesArr.push({ size: '6ml', price: p6p });
  if (p12p !== null) sizePricesArr.push({ size: '12ml', price: p12p });
  if (p50p !== null) sizePricesArr.push({ size: '50ml', price: p50p });

  return {
    productId: row.product_id?.trim() || '',
    name: row.name.trim(),
    slug,
    categorySlug: gender.toLowerCase(),
    gender,
    type,
    season: row.season?.trim() || null,
    bestTime: row.best_time?.trim() || null,
    impressionOf: row.impression_of?.trim() || null,
    size: row.size?.trim() || defaultSizeForType(type),
    notesTop: JSON.stringify((row.top_notes || '').split(',').map((s: string) => s.trim()).filter(Boolean)),
    notesHeart: JSON.stringify((row.heart_notes || '').split(',').map((s: string) => s.trim()).filter(Boolean)),
    notesBase: JSON.stringify((row.base_notes || '').split(',').map((s: string) => s.trim()).filter(Boolean)),
    shortDescription: row.short_description?.trim() || null,
    longDescription: row.long_description?.trim() || null,
    tags: row.tags?.trim() || null,
    sizesAvailable,
    price3mlPhysical: p3p,
    price6mlPhysical: p6p,
    price12mlPhysical: p12p,
    price50mlPhysical: p50p,
    price3mlOnline: p3o,
    price6mlOnline: p6o,
    price12mlOnline: p12o,
    price50mlOnline: p50o,
    currency: row.currency?.trim() || 'PKR',
    oilPricePer100g: toInt(row.oil_price_per_100g),
    supplier: row.supplier?.trim() || null,
    isFeatured: row.is_featured?.toLowerCase() === 'true',
    isActive,
    stockStatus: ['in_stock', 'out_of_stock', 'pre_order'].includes(row.stock_status?.trim()) ? row.stock_status.trim() : 'in_stock',
    imageFolder: row.image_folder?.trim() || null,
    metaTitle: row.meta_title?.trim() || null,
    metaDescription: row.meta_description?.trim() || null,
    description: row.short_description?.trim() || `${row.name.trim()} - Premium fragrance`,
    price: explicitPrice ?? lowestPrice,
    image: '',
    sizePrices: JSON.stringify(sizePricesArr),
    inStock: row.stock_status?.trim() !== 'out_of_stock',
  };
}
