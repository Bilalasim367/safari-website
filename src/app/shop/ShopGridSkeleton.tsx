import { Skeleton } from '@/components/ui/skeleton'

/** Same grid and card proportions as ShopContent, so nothing jumps on load. */
export default function ShopGridSkeleton() {
  return (
    <div className="container-custom py-12 lg:py-16" role="status" aria-label="Loading products">
      <div className="flex flex-col gap-10 lg:flex-row lg:gap-16">
        <div className="hidden w-72 shrink-0 space-y-4 lg:block">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </div>
        <div className="grid flex-1 grid-cols-2 gap-4 sm:gap-6 lg:gap-8 xl:grid-cols-3">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="overflow-hidden rounded-xl border border-border">
              <Skeleton className="aspect-[3/4] rounded-none" />
              <div className="space-y-3 p-4">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-6 w-2/5" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
