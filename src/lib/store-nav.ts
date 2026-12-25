import { cache } from 'react'
import prisma from '@/lib/prisma'

export interface StoreNavLink {
  label: string
  href: string
}

/** These have their own menus, so only other categories need a link. */
export const BUILT_IN_CATEGORIES = ['men', 'women', 'unisex']

/** Categories added in the admin panel that have something to show. */
export const getCustomCategories = cache(async (): Promise<{ name: string; slug: string }[]> => {
  const [categories, used] = await Promise.all([
    prisma.category.findMany({
      where: { slug: { notIn: BUILT_IN_CATEGORIES } },
      orderBy: { name: 'asc' },
      select: { name: true, slug: true },
    }),
    prisma.product.groupBy({
      by: ['categorySlug'],
      where: { isActive: true, categorySlug: { notIn: BUILT_IN_CATEGORIES } },
    }),
  ])
  const withProducts = new Set(used.map((row) => row.categorySlug))
  return categories.filter((category) => withProducts.has(category.slug))
})

/** Menu links that appear only once the admin has added something for them. */
export async function getStoreNavLinks(): Promise<StoreNavLink[]> {
  try {
    const [ownProducts, categories] = await Promise.all([
      prisma.product.count({ where: { isFeatured: true, isActive: true } }),
      getCustomCategories(),
    ])
    return [
      ...(ownProducts > 0 ? [{ label: 'Our Own Products', href: '/shop?own=true' }] : []),
      ...categories.map(({ name, slug }) => ({
        label: name,
        href: `/shop?category=${encodeURIComponent(slug)}`,
      })),
    ]
  } catch (error) {
    console.error('Could not load the store menu:', error)
    return []
  }
}
