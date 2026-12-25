import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/** The delivery and tax settings the bag and checkout need to show the real total. */
export async function GET() {
  try {
    const settings = await prisma.settings.findFirst({
      select: { shippingFee: true, freeShippingThreshold: true, taxRate: true },
    })
    return NextResponse.json(settings ?? {}, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Error fetching storefront settings:', error)
    return NextResponse.json({ error: 'Failed to load settings' }, { status: 500 })
  }
}
