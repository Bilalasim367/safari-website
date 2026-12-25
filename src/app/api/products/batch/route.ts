import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { DEAL_LINE_SELECT, dealSizeLabel, isDealAvailable } from '@/lib/deals'
import { MAX_BATCH_IDS } from '@/lib/pagination'
import { PUBLIC_PRODUCT_SELECT } from '@/lib/public-product'

/**
 * Current price and availability for several bag lines: `?ids=a,b,c`.
 * An id may be a product or a deal; deals come back separately.
 * Inactive products are included so the bag can flag them; ids that do not
 * exist are left out.
 */
export async function GET(request: Request) {
  const ids = [
    ...new Set((new URL(request.url).searchParams.get('ids') || '').split(',').filter(Boolean)),
  ].slice(0, MAX_BATCH_IDS)
  if (ids.length === 0) return NextResponse.json({ products: [], deals: [] })

  try {
    const products = await prisma.product.findMany({
      where: { id: { in: ids } },
      select: PUBLIC_PRODUCT_SELECT,
    })
    const found = new Set(products.map((product) => product.id))
    const rest = ids.filter((id) => !found.has(id))
    const deals = rest.length
      ? await prisma.bundle.findMany({ where: { id: { in: rest } }, select: DEAL_LINE_SELECT })
      : []

    return NextResponse.json({
      products,
      deals: deals.map((deal) => ({
        id: deal.id,
        name: deal.name,
        price: deal.price,
        image: deal.image || '',
        size: dealSizeLabel(deal),
        available: isDealAvailable(deal),
      })),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Error fetching product batch:', error)
    return NextResponse.json({ error: 'Failed to fetch products' }, { status: 500 })
  }
}
