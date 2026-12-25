import type { Prisma } from '@prisma/client'

/**
 * Product fields that are safe to return without a login.
 *
 * `price*Physical`, `oilPricePer100g`, `supplier` and the `sizePrices` JSON
 * (which mirrors the cost prices) are deliberately absent.
 */
export const PUBLIC_PRODUCT_SELECT = {
  id: true,
  name: true,
  slug: true,
  description: true,
  price: true,
  originalPrice: true,
  image: true,
  images: true,
  categorySlug: true,
  category: { select: { name: true, slug: true } },
  size: true,
  type: true,
  gender: true,
  sizesAvailable: true,
  price3mlOnline: true,
  price6mlOnline: true,
  price12mlOnline: true,
  price50mlOnline: true,
  currency: true,
  rating: true,
  reviewCount: true,
  isNew: true,
  isBestseller: true,
  inStock: true,
  isActive: true,
  stockStatus: true,
} satisfies Prisma.ProductSelect
