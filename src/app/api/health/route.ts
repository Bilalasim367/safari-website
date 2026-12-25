import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/** For uptime monitors and scripts/check-or-rollback.sh. */
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    await prisma.$queryRaw`SELECT 1`
    return NextResponse.json({ status: 'ok' }, { headers })
  } catch (error) {
    console.error('Health check failed:', error)
    return NextResponse.json({ status: 'database unavailable' }, { status: 503, headers })
  }
}
