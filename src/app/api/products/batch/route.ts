import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { MAX_BATCH_IDS } from '@/lib/pagination'
import { PUBLIC_PRODUCT_SELECT } from '@/lib/public-product'

/**
 * Current price and availability for several products: `?ids=a,b,c`.
 * Inactive products are included so the bag can flag them; ids that do not
 * exist are left out.
 */
export async function GET(request: Request) {
  const ids = [
    ...new Set((new URL(request.url).searchParams.get('ids') || '').split(',').filter(Boolean)),
  ].slice(0, MAX_BATCH_IDS)
  if (ids.length === 0) return NextResponse.json({ products: [] })

  try {
    const products = await prisma.product.findMany({
      where: { id: { in: ids } },
      select: PUBLIC_PRODUCT_SELECT,
    })
    return NextResponse.json({ products }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Error fetching product batch:', error)
    return NextResponse.json({ error: 'Failed to fetch products' }, { status: 500 })
  }
}
