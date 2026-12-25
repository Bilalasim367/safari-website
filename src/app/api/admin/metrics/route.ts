import { NextResponse } from 'next/server'
import { requirePermission, unauthorized } from '@/lib/admin-guard'

export const dynamic = 'force-dynamic'

/** Filled in by server.js. Absent under `next dev`, which does not use it. */
type Latency = {
  since: number
  routes: Map<string, { count: number; errors: number; samples: number[] }>
}

function percentile(sorted: number[], p: number): number {
  return Math.round(sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)])
}

export async function GET() {
  if (!(await requirePermission('settings:manage'))) return unauthorized()

  const latency = (globalThis as { __apiLatency?: Latency }).__apiLatency
  const routes = [...(latency?.routes ?? [])]
    .map(([route, { count, errors, samples }]) => {
      const sorted = [...samples].sort((a, b) => a - b)
      return { route, count, errors, p50: percentile(sorted, 0.5), p95: percentile(sorted, 0.95) }
    })
    .sort((a, b) => b.p95 - a.p95)

  return NextResponse.json(
    { available: Boolean(latency), since: latency?.since ?? null, routes },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
