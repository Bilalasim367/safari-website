'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import ProductImageFallback from '@/components/ProductImageFallback'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useWishlist } from '@/context/WishlistContext'

interface SavedProduct {
  id: string
  name: string
  slug: string
  image: string | null
  isActive: boolean
}

export default function AccountWishlist() {
  const { items, loading, toggleWishlist } = useWishlist()
  const [products, setProducts] = useState<SavedProduct[] | null>(null)
  const [failed, setFailed] = useState(false)
  const key = items.join(',')

  useEffect(() => {
    if (loading || !key) return
    let cancelled = false
    fetch(`/api/products/batch?ids=${encodeURIComponent(key)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { products: SavedProduct[] }) => {
        if (cancelled) return
        setProducts(data.products.filter((product) => product.isActive))
        setFailed(false)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [key, loading])

  if (failed) return <p className="text-muted-foreground">Could not load your wishlist. Please refresh the page.</p>
  if (loading || (key && !products)) return <Skeleton className="h-40" />

  const saved = products?.filter((product) => items.includes(product.id)) ?? []
  if (saved.length === 0) {
    return (
      <>
        <p className="mb-4 text-muted-foreground">Your wishlist is empty. Tap the heart on a product to save it.</p>
        <Link href="/shop" className="text-foreground hover:underline">
          Browse Shop →
        </Link>
      </>
    )
  }

  return (
    <ul className="divide-y">
      {saved.map((product) => (
        <li key={product.id} className="flex items-center gap-4 py-4">
          <Link href={`/shop/${product.slug}`} className="flex min-w-0 flex-1 items-center gap-4">
            <span className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg">
              {product.image ? (
                <Image src={product.image} alt="" fill sizes="64px" className="object-cover" />
              ) : (
                <ProductImageFallback />
              )}
            </span>
            <span className="truncate font-medium text-foreground">{product.name}</span>
          </Link>
          <Button
            variant="ghost"
            onClick={() => toggleWishlist(product.id)}
            aria-label={`Remove ${product.name} from wishlist`}
          >
            Remove
          </Button>
        </li>
      ))}
    </ul>
  )
}
