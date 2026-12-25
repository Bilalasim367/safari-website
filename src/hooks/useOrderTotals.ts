import { useEffect, useState } from 'react'
import { computeOrderTotals, type OrderSettings } from '@/lib/delivery'

/**
 * Delivery, tax and total for the bag, from the admin's settings. `null` until
 * they have loaded, so a wrong total is never shown first.
 */
export function useOrderTotals(subtotal: number, enabled = true) {
  const [settings, setSettings] = useState<OrderSettings | null>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    fetch('/api/storefront-settings', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: OrderSettings) => {
        if (!cancelled) setSettings(data)
      })
      // The order route applies the real settings either way.
      .catch(() => {
        if (!cancelled) setSettings((previous) => previous ?? {})
      })
    return () => {
      cancelled = true
    }
  }, [enabled])

  return settings ? computeOrderTotals(subtotal, settings) : null
}
