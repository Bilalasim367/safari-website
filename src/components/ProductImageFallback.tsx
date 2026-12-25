import Image from 'next/image'
import { cn } from '@/lib/utils'

/** Fills its (relative) parent with the logo when a product has no photo. */
export default function ProductImageFallback({ className }: { className?: string }) {
  return (
    <div className={cn('absolute inset-0 bg-black', className)}>
      <Image src="/logo.webp" alt="" fill sizes="50vw" className="object-contain p-[22%] opacity-70" />
    </div>
  )
}
