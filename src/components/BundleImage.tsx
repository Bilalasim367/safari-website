'use client'

import { useState } from 'react'
import ProductImageFallback from '@/components/ProductImageFallback'

/** A bundle photo that falls back to the logo when the file is missing. */
export default function BundleImage({
  src,
  ...props
}: React.ComponentProps<'img'> & { src: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <ProductImageFallback />

  return (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img
      {...props}
      // The error can fire before React attaches onError, so check on mount too.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailed(true)
      }}
      onError={() => setFailed(true)}
      src={src}
    />
  )
}
