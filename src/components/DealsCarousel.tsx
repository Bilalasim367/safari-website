import Link from 'next/link'
import BundleImage from '@/components/BundleImage'
import ProductImageFallback from '@/components/ProductImageFallback'
import { DEFAULT_DEALS, safeHref, type CarouselConfig } from '@/lib/homepage-content'

export interface HomeDeal {
  id: string
  name: string
  slug: string
  price: number
  originalPrice: number | null
  image: string | null
  size: string | null
}

export default function DealsCarousel({
  deals,
  copy = DEFAULT_DEALS,
}: {
  deals: HomeDeal[]
  copy?: CarouselConfig
}) {
  const viewAllHref = safeHref(copy.viewAllHref, '/bundles')

  return (
    <section className="bg-charcoal-dark px-4 py-10 md:px-12 md:py-20">
      <div className="container-custom">
        <p className="mb-1 text-xs uppercase tracking-[0.2em] text-gold md:text-sm">{copy.eyebrow}</p>
        <h2 className="mb-6 font-heading text-2xl text-white md:mb-10 md:text-5xl">{copy.title}</h2>

        <div
          role="region"
          aria-label={copy.ariaLabel}
          className="scrollbar-hide -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 md:gap-6"
        >
          {deals.map((deal) => {
            const saving =
              deal.originalPrice && deal.originalPrice > deal.price
                ? deal.originalPrice - deal.price
                : 0
            return (
              <Link
                key={deal.id}
                href={`/bundles/${deal.slug}`}
                className="group w-[75vw] flex-none snap-start overflow-hidden rounded-xl border border-gold/25 bg-[#161616] sm:w-80"
              >
                <div className="relative aspect-[4/3] overflow-hidden">
                  {deal.image ? (
                    <BundleImage
                      src={deal.image}
                      alt={deal.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <ProductImageFallback />
                  )}
                  {saving > 0 && (
                    <span className="absolute left-3 top-3 rounded-full bg-gold px-3 py-1 text-xs font-bold text-black">
                      Save PKR {saving.toLocaleString()}
                    </span>
                  )}
                </div>
                <div className="p-4">
                  <h3 className="line-clamp-2 font-heading text-lg font-semibold text-white">{deal.name}</h3>
                  {deal.size && <p className="mt-0.5 text-sm text-[#b8b3ab]">{deal.size}</p>}
                  <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
                    <span className="text-xl font-bold text-gold-light">PKR {deal.price.toLocaleString()}</span>
                    {saving > 0 && (
                      <span className="text-sm text-[#9a958d] line-through">
                        PKR {deal.originalPrice?.toLocaleString()}
                      </span>
                    )}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>

        <Link
          href={viewAllHref}
          className="mt-4 flex min-h-[48px] w-full items-center justify-center border border-gold px-8 text-sm font-semibold uppercase tracking-[0.15em] text-gold transition-colors hover:bg-gold hover:text-black md:mx-auto md:mt-8 md:w-auto md:max-w-xs"
        >
          {copy.viewAllLabel}
        </Link>
      </div>
    </section>
  )
}
