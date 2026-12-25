import type { Prisma } from '@prisma/client'
import { resolveDefaultPricing, type SizePriceFields } from '@/lib/size-pricing'

/**
 * Deals (the `Bundle` table). The storefront, the bag and the order route all
 * use these rules, so a deal that can be seen can also be bought at that price.
 */

/** Shown on the site: switched on, priced, and nothing inside is switched off. */
export const LIVE_DEAL_WHERE = {
  isActive: true,
  price: { gt: 0 },
  items: { none: { product: { isActive: false } } },
} satisfies Prisma.BundleWhereInput

export const DEAL_LINE_SELECT = {
  id: true,
  name: true,
  price: true,
  image: true,
  size: true,
  isActive: true,
  inStock: true,
  items: {
    select: {
      quantity: true,
      product: { select: { name: true, isActive: true, inStock: true } },
    },
  },
} satisfies Prisma.BundleSelect

export type DealLine = Prisma.BundleGetPayload<{ select: typeof DEAL_LINE_SELECT }>

/** What the bag shows in the size line for a deal. */
export function dealSizeLabel(deal: { size: string | null }): string {
  return deal.size?.trim() || 'Deal'
}

export function isDealAvailable(deal: DealLine): boolean {
  return (
    deal.isActive &&
    deal.inStock &&
    deal.price > 0 &&
    deal.items.every(({ product }) => product.isActive && product.inStock)
  )
}

/** "Couple Set (White Oud, Aventus x2)", so the packer knows what to send. */
export function dealOrderName(deal: DealLine): string {
  const contents = deal.items
    .map(({ product, quantity }) => (quantity > 1 ? `${product.name} x${quantity}` : product.name))
    .join(', ')
  const name = contents ? `${deal.name} (${contents})` : deal.name
  // orderitem.name is VARCHAR(191).
  return name.length > 190 ? `${name.slice(0, 187)}...` : name
}

/** Price of the contents bought one by one, or null when any has no price. */
export function dealContentsTotal(
  items: { quantity: number; product: SizePriceFields }[],
): number | null {
  let total = 0
  for (const { quantity, product } of items) {
    const pricing = resolveDefaultPricing(product)
    if (!pricing) return null
    total += pricing.price * quantity
  }
  return items.length > 0 ? total : null
}

/** Fields `dealContentsTotal` needs. */
export const PRICE_FIELDS_SELECT = {
  size: true,
  type: true,
  sizesAvailable: true,
  price3mlOnline: true,
  price6mlOnline: true,
  price12mlOnline: true,
  price50mlOnline: true,
} satisfies Prisma.ProductSelect
