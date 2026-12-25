import Image from 'next/image'
import { cn } from '@/lib/utils'

/** Shown when a product has no photo yet: the logo, not a broken-image icon. */
export default function ProductImageFallback({ className }: { className?: string }) {
  return (
    <div className={cn('relative h-full w-full bg-charcoal-dark', className)}>
      <Image src="/logo.webp" alt="" fill sizes="50vw" className="object-contain p-[22%] opacity-70" />
    </div>
  )
}
