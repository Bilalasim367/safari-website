'use server'

import prisma from '@/lib/prisma';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { normalizeGender, normalizeType, defaultSizeForType } from '@/lib/normalize';
import { resolveDefaultPricing, resolveOnlinePrices } from '@/lib/size-pricing';
import { revalidateCatalog } from '@/lib/revalidate-storefront';
import { PRICE_FIELDS_SELECT, dealContentsTotal } from '@/lib/deals';

async function getAuth() {
  const cookieStore = await cookies();
  const token = cookieStore.get('access_token')?.value;
  if (!token) return null;
  return await verifyToken(token);
}

export async function getAdminProducts() {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:read')) {
    return { error: 'Unauthorized', products: [] };
  }
  
  try {
    const products = await prisma.product.findMany({
      orderBy: [{ displayOrder: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        name: true,
        slug: true,
        price: true,
        originalPrice: true,
        image: true,
        categorySlug: true,
        size: true,
        sizePrices: true,
        inStock: true,
        isBestseller: true,
        isNew: true,
        displayOrder: true,
        productId: true,
        gender: true,
        season: true,
        stockStatus: true,
        isActive: true,
        isFeatured: true,
        type: true,
        price50mlPhysical: true,
        price50mlOnline: true,
      },
    });
    return { success: true, products };
  } catch {
    return { error: 'Failed to fetch products', products: [] };
  }
}

export async function getProductById(id: string) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:read')) {
    return { error: 'Unauthorized', product: null };
  }

  try {
    const product = await prisma.product.findUnique({
      where: { id },
      include: { category: true },
    });

    if (!product) {
      return { error: 'Product not found', product: null };
    }

    const parseJson = (val: string | string[]) => {
      if (Array.isArray(val)) return val;
      if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return val; }
      }
      return val;
    };

    return {
      success: true,
      product: {
        ...product,
        images: parseJson(product.images),
        sizePrices: parseJson(product.sizePrices),
        notesTop: parseJson(product.notesTop),
        notesHeart: parseJson(product.notesHeart),
        notesBase: parseJson(product.notesBase),
      },
    };
  } catch {
    return { error: 'Failed to fetch product', product: null };
  }
}

export interface ProductFormData {
  name: string;
  slug: string;
  price: number;
  originalPrice?: number | null;
  description?: string | null;
  image: string;
  images?: string[];
  categorySlug?: string | null;
  size?: string;
  sizePrices?: { size: string; price: number; originalPrice?: number | null }[];
  fragranceFamily?: string | null;
  rating?: number;
  reviewCount?: number;
  notesTop?: string[];
  notesHeart?: string[];
  notesBase?: string[];
  inStock?: boolean;
  isBestseller?: boolean;
  isNew?: boolean;
  isTrending?: boolean;
  isHotSelling?: boolean;
  productId?: string | null;
  gender?: string | null;
  type?: string | null;
  season?: string | null;
  bestTime?: string | null;
  impressionOf?: string | null;
  shortDescription?: string | null;
  longDescription?: string | null;
  tags?: string | null;
  sizesAvailable?: string | null;
  price3mlPhysical?: number | null;
  price6mlPhysical?: number | null;
  price12mlPhysical?: number | null;
  price50mlPhysical?: number | null;
  price3mlOnline?: number | null;
  price6mlOnline?: number | null;
  price12mlOnline?: number | null;
  price50mlOnline?: number | null;
  currency?: string;
  oilPricePer100g?: number | null;
  supplier?: string | null;
  isFeatured?: boolean;
  isActive?: boolean;
  displayOrder?: number;
  stockStatus?: string;
  imageFolder?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  // Perfume-specific
  concentration?: string | null;
  bottleStyle?: string | null;
  longevity?: string | null;
  sillage?: string | null;
  // Attar-specific
  applicatorType?: string | null;
  origin?: string | null;
  ingredients?: string | null;
  notes?: string | null;
}

function makeProductId(id: string | null | undefined, index: number): string | null {
  if (!id) return null;
  return index > 0 ? `${id}-${index}` : id;
}

export async function createProduct(data: ProductFormData) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }
  
  let productId = data.productId || null;
  let slug = data.slug;

  // Ensure unique productId
  if (productId) {
    let attempt = 0;
    while (await prisma.product.findUnique({ where: { productId: productId ?? undefined } })) {
      attempt++;
      productId = makeProductId(data.productId!, attempt);
    }
  }

  // Ensure unique slug
  let attempt = 0;
  const baseSlug = slug;
  while (await prisma.product.findUnique({ where: { slug } })) {
    attempt++;
    slug = `${baseSlug}-${attempt}`;
  }

  try {
    // Every saved product must carry at least one online (retail) price —
    // storefront pricing reads only those columns and renders "Unavailable"
    // otherwise. Explicit per-size prices win; `price` fills the sold volume.
    const onlinePrices = resolveOnlinePrices({
      price: data.price,
      type: data.type,
      size: data.size,
      price3mlOnline: data.price3mlOnline,
      price6mlOnline: data.price6mlOnline,
      price12mlOnline: data.price12mlOnline,
      price50mlOnline: data.price50mlOnline,
    });

    const product = await prisma.product.create({
      data: {
        name: data.name,
        slug,
        description: data.description || `${data.name} - Luxury fragrance`,
        price: data.price,
        originalPrice: data.originalPrice ?? null,
        image: data.image || '',
        images: JSON.stringify(data.images || (data.image ? [data.image] : [])),
        categorySlug: data.categorySlug?.toLowerCase() || 'men',
        // Type-aware default: attar → 12ml, everything else → 50ml (historical default)
        size: data.size || defaultSizeForType(data.type),
        sizePrices: JSON.stringify(data.sizePrices || []),
        fragranceFamily: data.fragranceFamily || null,
        rating: data.rating ?? 0,
        reviewCount: data.reviewCount ?? 0,
        notesTop: JSON.stringify(data.notesTop || []),
        notesHeart: JSON.stringify(data.notesHeart || []),
        notesBase: JSON.stringify(data.notesBase || []),
        // "Out of Stock" in either control means it cannot be bought.
        inStock: (data.inStock ?? true) && data.stockStatus !== 'out_of_stock',
        isBestseller: data.isBestseller ?? false,
        isNew: data.isNew ?? false,
        isTrending: data.isTrending ?? false,
        isHotSelling: data.isHotSelling ?? false,
        productId,
        gender: normalizeGender(data.gender),
        type: normalizeType(data.type),
        season: data.season || null,
        bestTime: data.bestTime || null,
        impressionOf: data.impressionOf || null,
        shortDescription: data.shortDescription || null,
        longDescription: data.longDescription || null,
        tags: data.tags || null,
        sizesAvailable: data.sizesAvailable || defaultSizeForType(data.type),
        price3mlPhysical: data.price3mlPhysical ?? null,
        price6mlPhysical: data.price6mlPhysical ?? null,
        price12mlPhysical: data.price12mlPhysical ?? null,
        price50mlPhysical: data.price50mlPhysical ?? null,
        ...onlinePrices,
        currency: data.currency || 'PKR',
        oilPricePer100g: data.oilPricePer100g ?? null,
        supplier: data.supplier || null,
        isFeatured: data.isFeatured ?? false,
        isActive: data.isActive ?? true,
        displayOrder: data.displayOrder ?? 0,
        stockStatus: data.stockStatus || 'in_stock',
        imageFolder: data.imageFolder || null,
        metaTitle: data.metaTitle || null,
        metaDescription: data.metaDescription || null,
        // Perfume-specific
        concentration: data.concentration || null,
        bottleStyle: data.bottleStyle || null,
        longevity: data.longevity || null,
        sillage: data.sillage || null,
        // Attar-specific
        applicatorType: data.applicatorType || null,
        origin: data.origin || null,
        ingredients: data.ingredients || null,
        notes: data.notes || null,
      },
    });
    revalidateCatalog();
    return { success: true, product };
  } catch (e) {
    return { error: 'Failed to create product', detail: String(e) };
  }
}

export async function updateProduct(id: string, data: ProductFormData) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }
  
  try {
    // Same guarantee as create: a product saved from the form can never lose
    // its last sellable price. Explicit per-size values win; `price` fills the
    // sold volume when every per-size field is empty.
    const onlinePrices = resolveOnlinePrices({
      price: data.price,
      type: data.type,
      size: data.size,
      price3mlOnline: data.price3mlOnline,
      price6mlOnline: data.price6mlOnline,
      price12mlOnline: data.price12mlOnline,
      price50mlOnline: data.price50mlOnline,
    });

    await prisma.product.update({
      where: { id },
      data: {
        name: data.name,
        slug: data.slug,
        description: data.description,
        price: data.price,
        originalPrice: data.originalPrice ?? null,
        image: data.image || '',
        images: JSON.stringify(data.images || (data.image ? [data.image] : [])),
        categorySlug: data.categorySlug?.toLowerCase() || 'men',
        // Type-aware default: attar → 12ml, everything else → 50ml (historical default)
        size: data.size || defaultSizeForType(data.type),
        sizePrices: JSON.stringify(data.sizePrices || []),
        fragranceFamily: data.fragranceFamily || null,
        rating: data.rating ?? 0,
        reviewCount: data.reviewCount ?? 0,
        notesTop: JSON.stringify(data.notesTop || []),
        notesHeart: JSON.stringify(data.notesHeart || []),
        notesBase: JSON.stringify(data.notesBase || []),
        // "Out of Stock" in either control means it cannot be bought.
        inStock: (data.inStock ?? true) && data.stockStatus !== 'out_of_stock',
        isBestseller: data.isBestseller ?? false,
        isNew: data.isNew ?? false,
        isTrending: data.isTrending ?? false,
        isHotSelling: data.isHotSelling ?? false,
        productId: data.productId || null,
        gender: normalizeGender(data.gender),
        type: normalizeType(data.type),
        season: data.season || null,
        bestTime: data.bestTime || null,
        impressionOf: data.impressionOf || null,
        shortDescription: data.shortDescription || null,
        longDescription: data.longDescription || null,
        tags: data.tags || null,
        sizesAvailable: data.sizesAvailable || defaultSizeForType(data.type),
        price3mlPhysical: data.price3mlPhysical ?? null,
        price6mlPhysical: data.price6mlPhysical ?? null,
        price12mlPhysical: data.price12mlPhysical ?? null,
        price50mlPhysical: data.price50mlPhysical ?? null,
        ...onlinePrices,
        currency: data.currency || 'PKR',
        oilPricePer100g: data.oilPricePer100g ?? null,
        supplier: data.supplier || null,
        isFeatured: data.isFeatured ?? false,
        isActive: data.isActive ?? true,
        displayOrder: data.displayOrder ?? 0,
        stockStatus: data.stockStatus || 'in_stock',
        imageFolder: data.imageFolder || null,
        metaTitle: data.metaTitle || null,
        metaDescription: data.metaDescription || null,
        // Perfume-specific
        concentration: data.concentration || null,
        bottleStyle: data.bottleStyle || null,
        longevity: data.longevity || null,
        sillage: data.sillage || null,
        // Attar-specific
        applicatorType: data.applicatorType || null,
        origin: data.origin || null,
        ingredients: data.ingredients || null,
        notes: data.notes || null,
      },
    });
    revalidateCatalog();
    return { success: true };
  } catch (e) {
    console.error('updateProduct error:', e);
    return { error: 'Failed to update product', detail: String(e) };
  }
}

export async function deleteProduct(id: string) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }
  
  try {
    await prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
    revalidateCatalog();
    return { success: true };
  } catch (e) {
    console.error('deleteProduct error:', e);
    return { error: 'Failed to delete product' };
  }
}

export async function updateProductPartial(id: string, data: Record<string, unknown>) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }

  try {
    // Inline edits that only carry `price` must not leave the product
    // unsellable. Fill the missing online price for the sold volume; existing
    // per-size prices are never overwritten from a partial update.
    let payload = data;
    const onlineKeys = ['price3mlOnline', 'price6mlOnline', 'price12mlOnline', 'price50mlOnline'];
    if (data.price !== undefined && data.price !== null) {
      const asOnline = (key: string) => {
        const value = data[key];
        return typeof value === 'number' ? value : null;
      };
      const resolved = resolveOnlinePrices({
        price: Number(data.price),
        type: typeof data.type === 'string' ? data.type : null,
        size: typeof data.size === 'string' ? data.size : null,
        price3mlOnline: asOnline('price3mlOnline'),
        price6mlOnline: asOnline('price6mlOnline'),
        price12mlOnline: asOnline('price12mlOnline'),
        price50mlOnline: asOnline('price50mlOnline'),
      });
      // Only add the columns this update did not carry: a partial edit can
      // fill a missing price, never wipe or override one.
      const derived: Record<string, number> = {};
      for (const key of onlineKeys) {
        const value = (resolved as Record<string, number | null>)[key];
        if (data[key] === undefined && value !== null && value !== undefined) {
          derived[key] = value;
        }
      }
      payload = { ...data, ...derived };
    }

    await prisma.product.update({
      where: { id },
      data: payload,
    });
    revalidateCatalog();
    return { success: true };
  } catch {
    return { error: 'Failed to update product' };
  }
}

// ─── Storefront Placement (Pin to top) ────────────────────────────

const MAX_PIN_SELECTION = 50;

function uniqueProductIds(ids: string[]): string[] {
  return Array.from(new Set((ids || []).filter((id) => typeof id === 'string' && id.length > 0)));
}

/**
 * Pin or unpin products from the top of the storefront.
 * Pinned products get a unique `displayOrder` (higher = higher on the site).
 * When multiple products are pinned together, the newest product lands highest.
 */
export async function setProductsPinned(ids: string[], pinned: boolean) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }

  const cleanIds = uniqueProductIds(ids);
  if (cleanIds.length === 0) {
    return { error: 'No products selected' };
  }
  if (cleanIds.length > MAX_PIN_SELECTION) {
    return { error: `Select ${MAX_PIN_SELECTION} products or fewer at a time` };
  }

  try {
    if (!pinned) {
      await prisma.product.updateMany({
        where: { id: { in: cleanIds } },
        data: { displayOrder: 0 },
      });
      revalidateCatalog();
      return { success: true, updated: cleanIds.length };
    }

    const [max, products] = await Promise.all([
      prisma.product.aggregate({ _max: { displayOrder: true } }),
      prisma.product.findMany({
        where: { id: { in: cleanIds } },
        select: { id: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    if (products.length === 0) {
      return { error: 'Products not found' };
    }

    const base = max._max.displayOrder ?? 0;
    await prisma.$transaction(
      products.map((product, index) =>
        prisma.product.update({
          where: { id: product.id },
          data: { displayOrder: base + products.length - index },
        })
      )
    );

    revalidateCatalog();
    return { success: true, updated: products.length };
  } catch (e) {
    console.error('setProductsPinned error:', e);
    return { error: 'Failed to update storefront placement' };
  }
}

export async function setProductPinned(id: string, pinned: boolean) {
  return setProductsPinned([id], pinned);
}

/** Move a pinned product one place up/down within the pinned group. */
export async function movePinnedProduct(id: string, direction: 'up' | 'down') {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }

  if (direction !== 'up' && direction !== 'down') {
    return { error: 'Invalid direction' };
  }

  try {
    const pinned = await prisma.product.findMany({
      where: { displayOrder: { gt: 0 } },
      orderBy: [{ displayOrder: 'desc' }, { createdAt: 'desc' }],
      select: { id: true },
    });

    const index = pinned.findIndex((product) => product.id === id);
    if (index === -1) {
      return { error: 'Product is not pinned' };
    }

    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= pinned.length) {
      return { success: true };
    }

    const reordered = [...pinned];
    [reordered[index], reordered[swapIndex]] = [reordered[swapIndex], reordered[index]];

    // Renumber the whole pinned group so every value stays unique and gaps
    // created by manual edits can never freeze the move buttons.
    await prisma.$transaction(
      reordered.map((product, position) =>
        prisma.product.update({
          where: { id: product.id },
          data: { displayOrder: reordered.length - position },
        })
      )
    );

    revalidateCatalog();
    return { success: true };
  } catch (e) {
    console.error('movePinnedProduct error:', e);
    return { error: 'Failed to reorder products' };
  }
}

// ─── Bundle Actions ───────────────────────────────────────────────

export async function getBundlePickerProducts() {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:read')) {
    return { error: 'Unauthorized', products: [] };
  }

  try {
    const products = await prisma.product.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        productId: true,
        isActive: true,
        inStock: true,
        ...PRICE_FIELDS_SELECT,
      },
    });
    return {
      success: true,
      products: products.map((product) => ({
        id: product.id,
        name: product.name,
        slug: product.slug,
        productId: product.productId,
        type: product.type,
        isActive: product.isActive,
        inStock: product.inStock,
        // The price customers pay, not the old base price.
        price: resolveDefaultPricing(product)?.price ?? null,
      })),
    };
  } catch {
    return { error: 'Failed to fetch products', products: [] };
  }
}

export async function getAdminBundles() {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:read')) {
    return { error: 'Unauthorized', bundles: [] };
  }

  try {
    const bundles = await prisma.bundle.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        slug: true,
        price: true,
        originalPrice: true,
        image: true,
        save: true,
        size: true,
        inStock: true,
        isActive: true,
        items: { select: { product: { select: { name: true, isActive: true, inStock: true } } } },
      },
    });
    return {
      success: true,
      bundles: bundles.map(({ items, ...bundle }) => ({
        ...bundle,
        productCount: items.length,
        // Any of these keeps the deal off the site.
        hiddenBy: items.filter((i) => !i.product.isActive).map((i) => i.product.name),
        outOfStock: !bundle.inStock || items.some((i) => !i.product.inStock),
      })),
    };
  } catch {
    return { error: 'Failed to fetch bundles', bundles: [] };
  }
}

export async function getBundleById(id: string) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:read')) {
    return { error: 'Unauthorized', bundle: null };
  }

  try {
    const bundle = await prisma.bundle.findUnique({
      where: { id },
      include: { items: { select: { productId: true, quantity: true } } },
    });

    if (!bundle) {
      return { error: 'Bundle not found', bundle: null };
    }

    return { success: true, bundle };
  } catch {
    return { error: 'Failed to fetch bundle', bundle: null };
  }
}

export interface BundleFormInput {
  name: string;
  slug: string;
  description: string;
  price: number;
  originalPrice: number | null;
  image: string;
  save: string;
  size: string;
  inStock: boolean;
  isActive: boolean;
  items: { productId: string; quantity: number }[];
}

type BundleInputResult =
  | { ok: false; error: string }
  | {
      ok: true;
      fields: Omit<BundleFormInput, 'items' | 'image' | 'save' | 'size'> & {
        image: string | null;
        save: string | null;
        size: string | null;
      };
      items: { productId: string; quantity: number }[];
    };

/** Check and tidy a deal before saving. Fills the "was" price when left empty. */
async function prepareBundle(input: BundleFormInput, currentId?: string): Promise<BundleInputResult> {
  const name = String(input.name ?? '').trim();
  const price = Number(input.price);
  if (!name) return { ok: false, error: 'Name is required' };
  if (!Number.isFinite(price) || price <= 0) return { ok: false, error: 'Price must be more than 0' };

  const quantities = new Map<string, number>();
  for (const item of Array.isArray(input.items) ? input.items : []) {
    if (typeof item?.productId !== 'string' || !item.productId) continue;
    quantities.set(item.productId, Math.min(Math.max(Math.floor(Number(item.quantity)) || 1, 1), 99));
  }
  const products = await prisma.product.findMany({
    where: { id: { in: [...quantities.keys()] } },
    select: { id: true, ...PRICE_FIELDS_SELECT },
  });
  const items = products.map(({ id }) => ({ productId: id, quantity: quantities.get(id) ?? 1 }));

  // Use the total of the separate prices so the saving shown is a real one.
  const contentsTotal = dealContentsTotal(
    products.map((product) => ({ product, quantity: quantities.get(product.id) ?? 1 })),
  );
  const typedOriginal = Number(input.originalPrice) || 0;
  const original = typedOriginal > 0 ? typedOriginal : (contentsTotal ?? 0);

  const baseSlug =
    String(input.slug || name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'deal';
  let slug = baseSlug;
  for (let n = 1; ; n += 1) {
    const taken = await prisma.bundle.findUnique({ where: { slug }, select: { id: true } });
    if (!taken || taken.id === currentId) break;
    slug = `${baseSlug}-${n}`;
  }

  return {
    ok: true,
    fields: {
      name,
      slug,
      description: String(input.description ?? '').trim(),
      price,
      originalPrice: original > price ? original : null,
      image: input.image || null,
      save: String(input.save ?? '').trim() || null,
      size: String(input.size ?? '').trim() || null,
      inStock: input.inStock !== false,
      isActive: input.isActive !== false,
    },
    items,
  };
}

export async function createBundle(data: BundleFormInput) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }

  try {
    const prepared = await prepareBundle(data);
    if (!prepared.ok) return { error: prepared.error };
    const bundle = await prisma.bundle.create({
      data: { ...prepared.fields, items: { create: prepared.items } },
    });
    revalidateCatalog();
    return { success: true, bundle };
  } catch (e) {
    console.error('createBundle error:', e);
    return { error: 'Failed to create bundle' };
  }
}

export async function updateBundle(id: string, data: BundleFormInput) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }

  try {
    const prepared = await prepareBundle(data, id);
    if (!prepared.ok) return { error: prepared.error };
    await prisma.bundle.update({
      where: { id },
      data: { ...prepared.fields, items: { deleteMany: {}, create: prepared.items } },
    });
    revalidateCatalog();
    return { success: true };
  } catch (e) {
    console.error('updateBundle error:', e);
    return { error: 'Failed to update bundle' };
  }
}

export async function deleteBundle(id: string) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }

  try {
    await prisma.bundle.delete({ where: { id } });
    revalidateCatalog();
    return { success: true };
  } catch (e) {
    console.error('deleteBundle error:', e);
    return { error: 'Failed to delete bundle' };
  }
}
