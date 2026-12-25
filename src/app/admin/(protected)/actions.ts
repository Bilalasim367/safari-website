'use server'

import prisma from '@/lib/prisma';
import { cookies } from 'next/headers';
import { revalidatePath, revalidateTag } from 'next/cache';
import { verifyToken } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { normalizeGender, normalizeType, defaultSizeForType } from '@/lib/normalize';
import { resolveOnlinePrices } from '@/lib/size-pricing';

// Purge the cached storefront product listing so admin edits are visible
// immediately, without waiting for the 5-minute revalidate window.
function revalidateShopProducts() {
  // Product prices/data appear in cached shop queries, ISR pages, and layout chrome.
  // Use both tag invalidation and broad path invalidation for production safety.
  revalidateTag('shop-products', 'max');
  revalidateTag('shop-products', { expire: 0 });
  revalidatePath('/', 'layout');
  revalidatePath('/');
  revalidatePath('/shop');
  revalidatePath('/shop/[slug]', 'page');
  revalidatePath('/collections');
}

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
        inStock: data.inStock ?? true,
        isBestseller: data.isBestseller ?? false,
        isNew: data.isNew ?? false,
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
    revalidateShopProducts();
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
        inStock: data.inStock ?? true,
        isBestseller: data.isBestseller ?? false,
        isNew: data.isNew ?? false,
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
    revalidateShopProducts();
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
    revalidateShopProducts();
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
    revalidateShopProducts();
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
      revalidateShopProducts();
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

    revalidateShopProducts();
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

    revalidateShopProducts();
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
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        price: true,
        originalPrice: true,
        productId: true,
        type: true,
      },
    });
    return { success: true, products };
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
      take: 50,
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
      },
    });
    return { success: true, bundles };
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
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
                price: true,
                productId: true,
                type: true,
              },
            },
          },
        },
      },
    });

    if (!bundle) {
      return { error: 'Bundle not found', bundle: null };
    }

    return { success: true, bundle };
  } catch {
    return { error: 'Failed to fetch bundle', bundle: null };
  }
}

export async function createBundle(data: {
  name: string;
  slug: string;
  description?: string;
  price: number;
  originalPrice?: number;
  image?: string;
  save?: string;
  size?: string;
  inStock?: boolean;
  isActive?: boolean;
  productIds?: string[];
}) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }

  try {
    const bundle = await prisma.bundle.create({
      data: {
        name: data.name,
        slug: data.slug,
        description: data.description || '',
        price: data.price,
        originalPrice: data.originalPrice ?? null,
        image: data.image || null,
        save: data.save || null,
        size: data.size || null,
        inStock: data.inStock ?? true,
        isActive: data.isActive ?? true,
        items: {
          create: (data.productIds || []).map((productId) => ({
            productId,
            quantity: 1,
          })),
        },
      },
    });
    return { success: true, bundle };
  } catch {
    return { error: 'Failed to create bundle' };
  }
}

export async function updateBundle(id: string, data: Record<string, unknown>) {
  const auth = await getAuth();
  if (!auth || !can(auth.role, 'catalog:write')) {
    return { error: 'Unauthorized' };
  }

  try {
    const { productIds, ...rest } = data as Record<string, unknown> & { productIds?: string[] };

    await prisma.$transaction(async (tx) => {
      await tx.bundle.update({
        where: { id },
        data: rest,
      });

      if (Array.isArray(productIds)) {
        await tx.bundleItem.deleteMany({ where: { bundleId: id } });
        if (productIds.length > 0) {
          await tx.bundleItem.createMany({
            data: productIds.map((productId) => ({
              bundleId: id,
              productId: String(productId),
              quantity: 1,
            })),
          });
        }
      }
    });

    return { success: true };
  } catch {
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
    return { success: true };
  } catch {
    return { error: 'Failed to delete bundle' };
  }
}
