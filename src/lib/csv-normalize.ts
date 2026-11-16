import Papa from 'papaparse';

/**
 * Tolerant CSV reading for product upload.
 *
 * Real spreadsheets rarely look like `name,price`. They carry a title row, a
 * header split across several physical lines (merged cells), blank spacer rows
 * and human column names ("Product Name", "Selling Price", "Final Cost").
 * Papa's `header: true` takes line 1 as the header, so those files produce
 * "no `name` column" and every row is rejected.
 *
 * This module finds the real header, merges its continuation lines, maps the
 * labels onto the canonical product fields, and returns data rows only.
 */

/** Canonical keys the rest of the import code reads. */
export const PRODUCT_FIELDS = [
  'product_id', 'name', 'slug', 'category', 'gender', 'type', 'season', 'best_time',
  'impression_of', 'size', 'top_notes', 'heart_notes', 'base_notes',
  'short_description', 'long_description', 'tags', 'sizes_available',
  'price', 'original_price',
  'price_3ml_physical', 'price_6ml_physical', 'price_12ml_physical', 'price_50ml_physical',
  'price_3ml_online', 'price_6ml_online', 'price_12ml_online', 'price_50ml_online',
  'currency', 'supplier', 'is_featured', 'is_active', 'stock_status',
  'image_folder', 'images', 'meta_title', 'meta_description',
] as const;

export type ProductField = (typeof PRODUCT_FIELDS)[number];

export interface NormalizedCsv {
  /** Canonical keys that were found in the file. */
  headers: ProductField[];
  /** Data rows, keyed by canonical field. Missing fields are absent. */
  rows: Partial<Record<ProductField, string>>[];
  /** 1-based spreadsheet line number for every row. */
  rowNumbers: number[];
  /** Header cells we could not map (shown as a hint, never an error). */
  unmapped: string[];
  /** 0-based index of the header row, null when nothing looked like a header. */
  headerRow: number | null;
}

const NAME_LABELS = [
  'name', 'product name', 'product', 'title', 'product title', 'item', 'item name',
  'perfume name', 'attar name', 'fragrance name',
];

const ALIASES: Partial<Record<ProductField, string[]>> = {
  name: NAME_LABELS,
  product_id: ['sku', 'product id', 'product code', 'code', 'item code', 'article', 'article no', 'ref', 'reference'],
  slug: ['slug', 'url', 'url slug', 'handle'],
  price: [
    'price', 'selling price', 'sale price', 'retail price', 'online price', 'selling rate',
    'retail', 'rate', 'unit price', 'price pkr', 'our price', 'selling',
  ],
  original_price: ['original price', 'mrp', 'regular price', 'compare at price', 'list price', 'was price', 'old price'],
  category: ['category', 'collection', 'department', 'group'],
  gender: ['gender', 'sex', 'audience', 'for'],
  type: ['type', 'product type', 'kind', 'fragrance type'],
  season: ['season', 'seasons', 'wear season'],
  best_time: ['time', 'best time', 'timing', 'wear time', 'when to wear'],
  impression_of: ['impression of', 'inspired by', 'clone of', 'alternative to', 'similar to'],
  size: ['size', 'volume', 'ml', 'bottle size'],
  top_notes: ['top', 'top notes', 'notes top', 'top note', 'notes details top', 'head notes', 'opening'],
  heart_notes: ['heart', 'heart notes', 'middle notes', 'notes heart', 'middle', 'core notes', 'notes details heart'],
  base_notes: ['base', 'base notes', 'notes base', 'dry down', 'drydown', 'notes details base'],
  short_description: ['short description', 'summary', 'tagline', 'description', 'details', 'product description', 'about'],
  long_description: ['long description', 'full description', 'story'],
  tags: ['tags', 'keywords', 'labels'],
  sizes_available: ['sizes available', 'available sizes', 'sizes', 'variants'],
  currency: ['currency', 'curr'],
  supplier: ['supplier', 'vendor', 'brand', 'manufacturer'],
  is_featured: ['is featured', 'featured'],
  is_active: ['is active', 'active', 'published', 'visible'],
  stock_status: ['stock', 'stock status', 'in stock', 'availability', 'inventory'],
  image_folder: ['image folder', 'folder', 'images folder'],
  images: ['images', 'image', 'image url', 'image urls', 'photo', 'photos', 'picture', 'pictures', 'image path'],
  meta_title: ['meta title', 'seo title'],
  meta_description: ['meta description', 'seo description'],
};

/**
 * Cost-sheet columns. They describe what the product costs *us*, not what a
 * customer pays, so they must never be mistaken for a selling price.
 */
const IGNORED_COST_WORDS = [
  'cost', 'oil', 'compound', 'bottle', 'box', 'tester', 'shopping', 'bubble',
  'flyer', 'delivery', 'final', 'total', 'discount', 'tax', 'shipping', 'charge',
  'profit', 'margin', 'weight', 'gram', 'expense', 'wholesale',
];

const IGNORED_EXACT = ['sr', 'sr no', 'sr#', 's no', 'sno', 's#', '#', 'serial', 'serial no'];

/** Labels where a substring match is safe and expected. */
const CONTAINS: [string, ProductField][] = [
  ['product name', 'name'],
  ['original price', 'original_price'],
  ['compare at price', 'original_price'],
  ['selling price', 'price'],
  ['retail price', 'price'],
  ['online price', 'price'],
  ['sale price', 'price'],
  ['short description', 'short_description'],
  ['long description', 'long_description'],
  ['top notes', 'top_notes'],
  ['heart notes', 'heart_notes'],
  ['middle notes', 'heart_notes'],
  ['base notes', 'base_notes'],
  ['sizes available', 'sizes_available'],
  ['impression of', 'impression_of'],
  ['inspired by', 'impression_of'],
  ['stock status', 'stock_status'],
  ['best time', 'best_time'],
];

function norm(label: string): string {
  return label
    .replace(/\uFEFF/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const EXACT_LOOKUP = new Map<string, ProductField>();
for (const field of PRODUCT_FIELDS) {
  EXACT_LOOKUP.set(norm(field.replace(/_/g, ' ')), field);
}
for (const [field, aliases] of Object.entries(ALIASES) as [ProductField, string[]][]) {
  for (const alias of aliases) {
    const key = norm(alias);
    if (key && !EXACT_LOOKUP.has(key)) EXACT_LOOKUP.set(key, field);
  }
}

function isNameLabel(cell: string): boolean {
  return NAME_LABELS.includes(norm(cell));
}

function resolveColumn(label: string): ProductField | null {
  const n = norm(label);
  if (!n) return null;
  if (IGNORED_EXACT.includes(n)) return null;
  // Safety first: anything that talks about cost/oil/packaging is not a price.
  if (IGNORED_COST_WORDS.some((word) => n.includes(word))) return null;

  const exact = EXACT_LOOKUP.get(n);
  if (exact) return exact;

  for (const [needle, field] of CONTAINS) {
    if (n.includes(needle)) return field;
  }
  return null;
}

function cell(row: string[] | undefined, index: number): string {
  const value = row?.[index];
  return value === undefined || value === null ? '' : String(value).trim();
}

function nonEmptyCount(row: string[]): number {
  return row.filter((value) => String(value ?? '').trim() !== '').length;
}

export function normalizeCsv(text: string): NormalizedCsv {
  const stripped = text.replace(/^\uFEFF/, '');
  const parsed = Papa.parse<string[]>(stripped, {
    header: false,
    skipEmptyLines: false,
    dynamicTyping: false,
  });
  const table = (parsed.data || []).map((row) => (row || []).map((value) => String(value ?? '')));

  const empty: NormalizedCsv = { headers: [], rows: [], rowNumbers: [], unmapped: [], headerRow: null };
  if (table.length === 0) return empty;

  // 1. Find the real header row.
  //    A row that names the product column always wins; otherwise the densest
  //    row in the first rows wins, which skips a one-cell title line.
  const scanLimit = Math.min(table.length, 40);
  let headerRow = -1;
  let bestScore = 0;
  for (let i = 0; i < scanLimit; i++) {
    const cells = table[i];
    const filled = nonEmptyCount(cells);
    if (filled < 2) continue;
    const hasName = cells.some((c) => isNameLabel(c));
    const score = filled + (hasName ? 1000 : 0);
    if (score > bestScore) {
      bestScore = score;
      headerRow = i;
    }
  }
  if (headerRow === -1) {
    return { ...empty, headerRow: null };
  }

  // 2. Locate the product-name column (may live on the header or a later
  //    header line, as with merged spreadsheet cells).
  let nameColumn = -1;
  for (let i = headerRow; i < Math.min(table.length, headerRow + 10); i++) {
    const index = table[i].findIndex((c) => isNameLabel(c));
    if (index !== -1) {
      nameColumn = index;
      break;
    }
  }
  if (nameColumn === -1) {
    // No explicit name header: fall back to the first column that carries
    // text on the first data-looking row.
    for (let i = headerRow + 1; i < Math.min(table.length, headerRow + 15); i++) {
      const index = table[i].findIndex((c) => c.trim() !== '');
      if (index !== -1) {
        nameColumn = index;
        break;
      }
    }
  }
  if (nameColumn === -1) return { ...empty, headerRow };

  // 3. Data starts at the first row below the header that actually has a name.
  let dataStart = -1;
  for (let i = headerRow + 1; i < table.length; i++) {
    const value = cell(table[i], nameColumn);
    if (value && !isNameLabel(value)) {
      dataStart = i;
      break;
    }
  }
  if (dataStart === -1) return { ...empty, headerRow };

  // 4. Merge the header's continuation lines into one label per column.
  const columnCount = Math.max(...table.slice(headerRow, dataStart).map((r) => r.length), 0);
  const columnMap = new Map<ProductField, number>();
  const unmapped: string[] = [];
  for (let col = 0; col < columnCount; col++) {
    const parts: string[] = [];
    for (let row = headerRow; row < dataStart; row++) {
      const part = cell(table[row], col);
      if (!part) continue;
      if (!parts.some((existing) => norm(existing) === norm(part))) parts.push(part);
    }
    const label = parts.join(' ').trim();
    if (!label) continue;
    const field = resolveColumn(label);
    if (!field) {
      unmapped.push(label);
      continue;
    }
    // First column wins when a file repeats a field (e.g. two "price" columns).
    if (!columnMap.has(field)) columnMap.set(field, col);
  }

  if (columnMap.size === 0) return { ...empty, headerRow };

  // 5. Read the data rows.
  const rows: Partial<Record<ProductField, string>>[] = [];
  const rowNumbers: number[] = [];
  for (let i = dataStart; i < table.length; i++) {
    const name = cell(table[i], nameColumn);
    if (!name || isNameLabel(name)) continue;

    const record: Partial<Record<ProductField, string>> = {};
    for (const [field, col] of columnMap) {
      const value = cell(table[i], col);
      if (value !== '') record[field] = value;
    }
    if (Object.keys(record).length === 0) continue;
    rows.push(record);
    rowNumbers.push(i + 1);
  }

  return {
    headers: [...columnMap.keys()],
    rows,
    rowNumbers,
    unmapped,
    headerRow,
  };
}
