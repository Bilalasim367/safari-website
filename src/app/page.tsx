import prisma from "@/lib/prisma"
import HomePage from "@/components/HomePage"
import { getHomepageContent, type HomepageContent } from "@/lib/homepage-content-store"
import { classifyProductType } from "@/lib/product-types"
import { defaultSizeForType } from "@/lib/normalize"
import { resolveDefaultPricing } from "@/lib/size-pricing"
import { cleanProductText } from "@/lib/clean-text"
import { LIVE_DEAL_WHERE } from "@/lib/deals"
import { SITE_URL } from "@/lib/site"
import type { Metadata } from "next"

export const revalidate = 300

export const metadata: Metadata = {
  title: {
    absolute: "Safari Perfumes | Affordable Designer-Inspired Attars & Perfumes in Pakistan",
  },
  description:
    "Shop 330+ designer-inspired attars and perfumes in Pakistan at affordable PKR prices. Long-lasting fragrances for men, women, and unisex with fast delivery across Pakistan.",
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: "Safari Perfumes | Affordable Designer-Inspired Attars & Perfumes in Pakistan",
    description:
      "Shop 330+ designer-inspired attars and perfumes in Pakistan at affordable PKR prices. Fast delivery across Pakistan.",
    url: SITE_URL,
    siteName: "Safari Perfumes",
    type: "website",
  },
}

function mapProduct(p: {
  id: string
  name: string
  slug: string
  price: number
  originalPrice: number | null
  image: string
  images: string
  categorySlug: string | null
  description: string | null
  isBestseller: boolean
  isNew: boolean
  isHotSelling: boolean
  isTrending: boolean
  size: string
  inStock: boolean
  rating: number
  reviewCount: number
  gender: string | null
  fragranceFamily: string | null
  sizesAvailable: string | null
  sizePrices: string | null
  price3mlOnline: number | null
  price6mlOnline: number | null
  price12mlOnline: number | null
  price50mlOnline: number | null
  category: { name: string } | null
}) {
  const pricing = resolveDefaultPricing(p)
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    // No priced size => no honest figure to advertise. `null` renders as
    // "Unavailable" and blocks add-to-cart. Falling back to the base `price`
    // column here would quote a stale number that describes no real volume.
    price: pricing ? pricing.price : null,
    originalPrice: p.originalPrice,
    image: p.image || "",
    images: JSON.parse(p.images || "[]") as string[],
    categorySlug: p.categorySlug,
    category: p.category ? { name: p.category.name } : null,
    description: cleanProductText(p.description),
    isBestseller: p.isBestseller,
    isNew: p.isNew,
    isHotSelling: p.isHotSelling,
    isTrending: p.isTrending,
    size: pricing ? pricing.size : p.size || defaultSizeForType(classifyProductType(p)),
    inStock: p.inStock,
    rating: p.rating,
    reviewCount: p.reviewCount,
    gender: p.gender,
    fragranceFamily: p.fragranceFamily,
    type: classifyProductType(p),
  }
}

// Each gender carousel shows at most this many cards.
const GENDER_SECTION_SIZE = 8

async function getProducts() {
  try {
    const select = {
      id: true,
      name: true,
      slug: true,
      price: true,
      originalPrice: true,
      image: true,
      images: true,
      categorySlug: true,
      description: true,
      isBestseller: true,
      isNew: true,
      isHotSelling: true,
      isTrending: true,
      size: true,
      inStock: true,
      rating: true,
      reviewCount: true,
      gender: true,
      fragranceFamily: true,
      sizesAvailable: true,
      sizePrices: true,
      type: true,
      applicatorType: true,
      origin: true,
      price3mlPhysical: true,
      price6mlPhysical: true,
      price3mlOnline: true,
      price6mlOnline: true,
      price12mlOnline: true,
      price50mlOnline: true,
    } as const

    // Products with a photo first; ones without only fill the remaining places.
    const genderSection = async (gender: string) => {
      const find = (image: string | { not: string }, take: number) =>
        prisma.product.findMany({
          where: { gender, isActive: true, image },
          select: { ...select, category: { select: { name: true } } },
          take,
          orderBy: [{ displayOrder: "desc" }, { createdAt: "desc" }],
        })
      const withPhoto = await find({ not: "" }, GENDER_SECTION_SIZE)
      const missing = GENDER_SECTION_SIZE - withPhoto.length
      return missing > 0 ? [...withPhoto, ...(await find("", missing))] : withPhoto
    }

    const [pinnedProducts, hotSelling, ownProducts, deals, menProducts, womenProducts, unisexProducts] = await Promise.all([
      prisma.product.findMany({
        where: { isActive: true, displayOrder: { gt: 0 } },
        select: { ...select, category: { select: { name: true } } },
        take: 10,
        orderBy: [{ displayOrder: "desc" }, { createdAt: "desc" }],
      }),
      prisma.product.findMany({
        where: { isHotSelling: true, isActive: true },
        select: { ...select, category: { select: { name: true } } },
        take: 8,
        orderBy: { createdAt: "desc" },
      }),
      prisma.product.findMany({
        where: { isFeatured: true, isActive: true },
        select: { ...select, category: { select: { name: true } } },
        take: 12,
        orderBy: [{ displayOrder: "desc" }, { createdAt: "desc" }],
      }),
      prisma.bundle.findMany({
        where: LIVE_DEAL_WHERE,
        orderBy: { createdAt: "desc" },
        take: 8,
        select: { id: true, name: true, slug: true, price: true, originalPrice: true, image: true, size: true },
      }),
      genderSection('Men'),
      genderSection('Women'),
      genderSection('Unisex'),
    ])

    return {
      pinnedProducts: pinnedProducts.map(mapProduct),
      hotSelling: hotSelling.map(mapProduct),
      ownProducts: ownProducts.map(mapProduct),
      deals,
      menProducts: menProducts.map(mapProduct),
      womenProducts: womenProducts.map(mapProduct),
      unisexProducts: unisexProducts.map(mapProduct),
    }
  } catch (error) {
    console.error("Error fetching products:", error)
    return { pinnedProducts: [], hotSelling: [], ownProducts: [], deals: [], menProducts: [], womenProducts: [], unisexProducts: [] }
  }
}

/** Live product counts for the collection cards, by the page each card opens. */
async function getCollectionCounts(): Promise<Record<string, number>> {
  const count = (where: object = {}) => prisma.product.count({ where: { isActive: true, ...where } })
  try {
    const [all, attar, perfume, own] = await Promise.all([
      count(),
      count({ type: "Attar" }),
      count({ type: "Perfume" }),
      count({ isFeatured: true }),
    ])
    return {
      "/collections": all,
      "/shop": all,
      "/shop?type=attar": attar,
      "/shop?type=perfume": perfume,
      "/shop?own=true": own,
    }
  } catch (error) {
    console.error("Error counting products:", error)
    return {}
  }
}

/** Replaces typed counts such as "319 Products"; other text is left alone. */
function withLiveCounts(content: HomepageContent, counts: Record<string, number>): HomepageContent {
  return {
    ...content,
    sections: content.sections.map((section) =>
      section.key === "collections"
        ? {
            ...section,
            config: {
              ...section.config,
              cards: section.config.cards.map((card) =>
                card.href in counts && /^\d[\d,]*\s+products?$/i.test(card.count.trim())
                  ? { ...card, count: `${counts[card.href]} Products` }
                  : card
              ),
            },
          }
        : section
    ),
  }
}

export default async function Home() {
  const [{ pinnedProducts, hotSelling, ownProducts, deals, menProducts, womenProducts, unisexProducts }, content, counts] =
    await Promise.all([getProducts(), getHomepageContent(), getCollectionCounts()])

  return (
    <HomePage
      pinnedProducts={pinnedProducts}
      hotSelling={hotSelling}
      ownProducts={ownProducts}
      deals={deals}
      menProducts={menProducts}
      womenProducts={womenProducts}
      unisexProducts={unisexProducts}
      content={withLiveCounts(content, counts)}
    />
  )
}
