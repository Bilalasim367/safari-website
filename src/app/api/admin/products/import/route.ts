import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import prisma from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { cookies } from 'next/headers';
import { normalizeCsv } from '@/lib/csv-normalize';
import { normalizeGender, normalizeTypeLoose, defaultSizeForType } from '@/lib/normalize';
import { resolveOnlinePrices } from '@/lib/size-pricing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'product'
  );
}

function parsePrice(value: string): number | null {
  const clean = value.trim().replace(/[,\s]/g, '');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

interface ImportRow {
  rowNum: number;
  name: string;
  sku: string;
  description: string;
  price: number | null;
  originalPrice: number | null;
  stock: string;
  category: string;
  images: string[];
  gender: string;
  type: string;
  price3mlOnline: number | null;
  price6mlOnline: number | null;
  price12mlOnline: number | null;
  price50mlOnline: number | null;
  topNotes: string;
  heartNotes: string;
  baseNotes: string;
  season: string;
  bestTime: string;
  impressionOf: string;
  error: string | null;
}

function parseImages(value: string): string[] {
  if (!value.trim()) return [];
  return value
    .split(/[|,]/)
    .map((s) => s.trim())
    .filter((s) => s.startsWith('http') || s.startsWith('/'));
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('access_token')?.value;
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const auth = await verifyToken(token);
    if (!auth || !can(auth.role, 'catalog:write')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const modeRaw = String(formData.get('mode') || 'preview');
    const duplicateMode = String(formData.get('duplicateMode') || 'skip') as 'skip' | 'update';
    const mode = modeRaw as 'preview' | 'import';

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'CSV file is required' }, { status: 400 });
    }
    if (!file.name.endsWith('.csv')) {
      return NextResponse.json({ error: 'File must be a .csv' }, { status: 400 });
    }
    const maxSize = 5 * 1024 * 1024;
    if (file.size > maxSize) {
      return NextResponse.json({ error: 'File too large. Maximum size is 5MB.' }, { status: 400 });
    }

    const text = await file.text();
    const normalized = normalizeCsv(text);

    if (!normalized.headers.includes('name')) {
      return NextResponse.json(
        {
          error:
            'No "Product Name" column found. The file needs a name column (Product Name / Name / Title) and a selling price (Selling Price / Price).',
          columns: normalized.headers,
          ignored: normalized.unmapped,
        },
        { status: 400 }
      );
    }
    if (normalized.rows.length > 1000) {
      return NextResponse.json({ error: 'Too many rows. Maximum is 1000.' }, { status: 400 });
    }

    const defaultTypeRaw = String(formData.get('defaultType') || '').trim();
    const defaultType = defaultTypeRaw ? normalizeTypeLoose(defaultTypeRaw) : '';

    const seenSkus = new Set<string>();
    const rows: ImportRow[] = [];
    for (let i = 0; i < normalized.rows.length; i++) {
      const record = normalized.rows[i];
      const rowNum = normalized.rowNumbers[i];

      const name = (record.name || '').trim();
      const slugBase = slugify(name);
      const sku =
        (record.product_id || '').trim().toUpperCase() ||
        `AUTO-${slugBase.toUpperCase()}`;

      // Top/heart/base notes: accept comma-separated OR the CSV already has
      // them as a single string.
      const topNotes = (record.top_notes || '').trim();
      const heartNotes = (record.heart_notes || '').trim();
      const baseNotes = (record.base_notes || '').trim();

      const price3mlOnline = parsePrice((record.price_3ml_online ?? '').toString());
      const price6mlOnline = parsePrice((record.price_6ml_online ?? '').toString());
      const price12mlOnline = parsePrice((record.price_12ml_online ?? '').toString());
      const price50mlOnline = parsePrice((record.price_50ml_online ?? '').toString());

      // A selling price can come from the dedicated column OR the first per-size
      // online column, so a sheet that only carries "Selling Price" works.
      const priceRaw = (record.price ?? '').trim();
      const price =
        parsePrice(priceRaw) ??
        price50mlOnline ??
        price12mlOnline ??
        price6mlOnline ??
        price3mlOnline;

      const originalPrice = parsePrice((record.original_price ?? '').toString());
      const stockRaw = (record.stock_status || '').trim().toLowerCase();
      const category = (record.category || '').trim();
      const images = parseImages((record.images || '').toString());
      const gender = (record.gender || '').trim();
      const type = (record.type || '').trim();
      const description = (record.short_description || record.long_description || '').trim();
      const season = (record.season || '').trim();
      const bestTime = (record.best_time || '').trim();
      const impressionOf = (record.impression_of || '').trim();

      let error: string | null = null;
      if (!name) error = 'Missing product name';
      else if (seenSkus.has(sku)) error = 'Duplicate sku in file';
      else if (price === null || price <= 0) error = `Invalid price "${priceRaw || record.price_12ml_online || record.price_50ml_online || ''}"`;
      else if (gender && !['men', 'women', 'unisex'].includes(gender.toLowerCase())) {
        error = `Invalid gender "${gender}"`;
      }

      if (!error) seenSkus.add(sku);

      rows.push({
        rowNum,
        name,
        sku,
        description,
        price,
        originalPrice: originalPrice !== null && originalPrice > 0 ? originalPrice : null,
        stock: ['in_stock', 'out_of_stock', 'pre_order'].includes(stockRaw) ? stockRaw : 'in_stock',
        category,
        images,
        gender: gender ? normalizeGender(gender) : '',
        type: type ? normalizeTypeLoose(type) : defaultType,
        price3mlOnline,
        price6mlOnline,
        price12mlOnline,
        price50mlOnline,
        topNotes,
        heartNotes,
        baseNotes,
        season,
        bestTime,
        impressionOf,
        error,
      });
    }

    const validRows = rows.filter((r) => !r.error);
    const validSkus = validRows.map((r) => r.sku);

    const existing = await prisma.product.findMany({
      where: { OR: [{ productId: { in: validSkus } }] },
      select: { productId: true, name: true, type: true, size: true },
    });
    const existingMap = new Map(existing.map((p) => [p.productId, p]));

    const newSkus = validRows.filter((r) => !existingMap.has(r.sku));
    const duplicateSkus = validRows.filter((r) => existingMap.has(r.sku));

    const existingSlugs = await prisma.product.findMany({
      where: { slug: { in: newSkus.map((r) => slugify(r.name)) } },
      select: { slug: true },
    });
    const usedSlugs = new Set(existingSlugs.map((s) => s.slug));

    const slugFor = (n: string): string => {
      let slug = slugify(n);
      let counter = 2;
      const base = slug;
      while (usedSlugs.has(slug)) {
        slug = `${base}-${counter}`;
        counter++;
      }
      usedSlugs.add(slug);
      return slug;
    };

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors = rows.filter((r) => r.error).map((r) => ({ row: r.rowNum, sku: r.sku, name: r.name, reason: r.error }));

    if (mode === 'import' && validRows.length > 0) {
      for (const r of validRows) {
        const isExisting = existingMap.has(r.sku);
        if (isExisting && duplicateMode === 'skip') {
          skipped++;
          continue;
        }

        // For an existing product the row's `type` is optional: without it,
        // keep the type and sold volume the product already has instead of
        // silently re-pricing it as an Attar's 12ml.
        const current = existingMap.get(r.sku);
        const productType = r.type || current?.type || 'Attar';
        const sellingSize = current && !r.type ? current.size : defaultSizeForType(productType);
        // Online (retail) prices are what the storefront reads. `price` fills the
        // product's sold volume; optional per-size columns override it.
        const resolvedOnline = resolveOnlinePrices({
          price: r.price,
          type: productType,
          size: sellingSize,
          price3mlOnline: r.price3mlOnline,
          price6mlOnline: r.price6mlOnline,
          price12mlOnline: r.price12mlOnline,
          price50mlOnline: r.price50mlOnline,
        });
        const suppliedOnline: Record<string, number> = {};
        for (const [key, value] of Object.entries(resolvedOnline)) {
          if (value !== null) suppliedOnline[key] = value;
        }

        const toNotesArray = (v: string): string[] =>
          v ? v.split(',').map((s) => s.trim()).filter(Boolean) : [];

        const baseData = {
          name: r.name,
          description: r.description || r.name,
          shortDescription: r.description || null,
          longDescription: r.description ? r.description : null,
          price: r.price as number,
          originalPrice: r.originalPrice,
          inStock: r.stock !== 'out_of_stock',
          stockStatus: r.stock,
          categorySlug: (r.category || r.gender || 'unisex').toLowerCase(),
          gender: r.gender || (['men', 'women', 'unisex'].includes(r.category.toLowerCase()) ? normalizeGender(r.category) : 'Unisex'),
          type: productType,
          size: sellingSize,
          images: JSON.stringify(r.images),
          sizePrices: JSON.stringify([{ size: sellingSize, price: r.price, originalPrice: r.originalPrice }]),
          ...resolvedOnline,
          // An imported product must be visible; "off" was never implied.
          isActive: true,
          notesTop: JSON.stringify(toNotesArray(r.topNotes)),
          notesHeart: JSON.stringify(toNotesArray(r.heartNotes)),
          notesBase: JSON.stringify(toNotesArray(r.baseNotes)),
          season: r.season || null,
          bestTime: r.bestTime || null,
          impressionOf: r.impressionOf || null,
          rating: 0,
          reviewCount: 0,
        };

        try {
          if (isExisting) {
            const data: Record<string, unknown> = {
              name: r.name,
              price: r.price as number,
              ...(r.originalPrice !== null ? { originalPrice: r.originalPrice } : {}),
              description: r.description || r.name,
              shortDescription: r.description || null,
              inStock: r.stock !== 'out_of_stock',
              stockStatus: r.stock,
              size: sellingSize,
              ...suppliedOnline,
              sizePrices: JSON.stringify([{ size: sellingSize, price: r.price, originalPrice: r.originalPrice }]),
            };
            if (r.images.length > 0) {
              data.image = r.images[0];
              data.images = JSON.stringify(r.images);
            }
            if (r.category) data.categorySlug = r.category.toLowerCase();
            if (r.gender) data.gender = r.gender;
            if (r.type) data.type = r.type;
            if (r.topNotes) data.notesTop = JSON.stringify(r.topNotes.split(',').map((s) => s.trim()).filter(Boolean));
            if (r.heartNotes) data.notesHeart = JSON.stringify(r.heartNotes.split(',').map((s) => s.trim()).filter(Boolean));
            if (r.baseNotes) data.notesBase = JSON.stringify(r.baseNotes.split(',').map((s) => s.trim()).filter(Boolean));
            if (r.season) data.season = r.season;
            if (r.bestTime) data.bestTime = r.bestTime;
            if (r.impressionOf) data.impressionOf = r.impressionOf;
            await prisma.product.update({ where: { productId: r.sku }, data });
            updated++;
          } else {
            await prisma.product.create({
              data: {
                ...baseData,
                productId: r.sku,
                slug: slugFor(r.name),
                image: r.images[0] || '',
                categoryId: undefined,
                sizePrices: JSON.stringify([{ size: defaultSizeForType((r.type || 'Attar') as 'Attar' | 'Perfume'), price: r.price, originalPrice: r.originalPrice }]),
              },
            });
            created++;
          }
        } catch (e) {
          console.error('Import row failed:', r.sku, e);
          errors.push({ row: r.rowNum, sku: r.sku, name: r.name, reason: 'Operation failed' });
        }
      }
    }

    // An import creates/updates products the storefront already caches.
    if (mode === 'import' && (created > 0 || updated > 0)) {
      revalidateTag('shop-products', 'max');
      revalidateTag('shop-products', { expire: 0 });
      revalidatePath('/', 'layout');
      revalidatePath('/');
      revalidatePath('/shop');
      revalidatePath('/shop/[slug]', 'page');
      revalidatePath('/collections');
    }

    return NextResponse.json({
      success: true,
      mode,
      duplicateMode,
      total: rows.length,
      created,
      updated,
      skipped,
      toCreate: newSkus.length,
      toUpdate: duplicateSkus.length,
      errorCount: errors.length,
      errors,
      newRows: newSkus.map((r) => ({ row: r.rowNum, sku: r.sku, name: r.name, price: r.price, stock: r.stock })),
      duplicateRows: duplicateSkus.map((r) => ({
        row: r.rowNum,
        sku: r.sku,
        name: r.name,
        price: r.price,
        dbName: existingMap.get(r.sku)?.name ?? null,
      })),
    });
  } catch (error) {
    console.error('Bulk import error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}