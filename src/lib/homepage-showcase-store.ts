import { readSiteJson, writeSiteJson } from './site-json'
import { DEFAULT_SHOWCASE_CONFIG, type ShowcaseConfig } from './homepage-showcase'

const KEY = 'homepage_showcase'

export async function readHomepageShowcase(): Promise<ShowcaseConfig> {
  try {
    const raw = (await readSiteJson(KEY, 'homepage-showcase.json')) as Record<string, unknown> | null
    if (!raw) return { ...DEFAULT_SHOWCASE_CONFIG }
    return {
      visible: typeof raw.visible === 'boolean' ? raw.visible : DEFAULT_SHOWCASE_CONFIG.visible,
      productSlug:
        typeof raw.productSlug === 'string' && raw.productSlug.trim()
          ? raw.productSlug
          : DEFAULT_SHOWCASE_CONFIG.productSlug,
      label: typeof raw.label === 'string' ? raw.label : '',
      heading: typeof raw.heading === 'string' ? raw.heading : '',
      tagline: typeof raw.tagline === 'string' ? raw.tagline : '',
      description: typeof raw.description === 'string' ? raw.description : '',
      price: typeof raw.price === 'number' && raw.price > 0 ? raw.price : null,
      originalPrice:
        typeof raw.originalPrice === 'number' && raw.originalPrice > 0 ? raw.originalPrice : null,
      rating: typeof raw.rating === 'number' && raw.rating > 0 ? raw.rating : null,
      reviewsCount:
        typeof raw.reviewsCount === 'number' && raw.reviewsCount > 0 ? raw.reviewsCount : null,
      buttonText: typeof raw.buttonText === 'string' ? raw.buttonText : '',
      buttonLink: typeof raw.buttonLink === 'string' ? raw.buttonLink : '',
      image: typeof raw.image === 'string' ? raw.image : '',
    }
  } catch {
    return { ...DEFAULT_SHOWCASE_CONFIG }
  }
}

export function writeHomepageShowcase(settings: ShowcaseConfig): Promise<void> {
  return writeSiteJson(KEY, settings)
}
