'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface Metrics {
  available: boolean
  since: number | null
  routes: { route: string; count: number; errors: number; p50: number; p95: number }[]
}

export default function HealthPage() {
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetch('/api/admin/metrics')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: Metrics) => {
        if (cancelled) return
        setMetrics(data)
        setFailed(false)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">Site Health</h1>
          <p className="mt-1 text-muted-foreground">
            p95 is the time that 95 of every 100 requests beat.
            {metrics?.since ? ` Counting since ${new Date(metrics.since).toLocaleString()}.` : ''}
          </p>
        </div>
        <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
          Refresh
        </Button>
      </div>

      {failed ? (
        <Card className="p-10 text-center text-muted-foreground">
          Could not load response times. Press Refresh to try again.
        </Card>
      ) : !metrics ? (
        <Skeleton className="h-72" />
      ) : metrics.routes.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">
          {metrics.available
            ? 'No requests recorded yet. Browse the store, then refresh.'
            : 'Response times are recorded only when the site runs with npm run start.'}
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="px-4 py-3 font-medium">Request</th>
                <th className="px-4 py-3 text-right font-medium">Count</th>
                <th className="px-4 py-3 text-right font-medium">Errors</th>
                <th className="px-4 py-3 text-right font-medium">Typical</th>
                <th className="px-4 py-3 text-right font-medium">p95</th>
              </tr>
            </thead>
            <tbody>
              {metrics.routes.map((row) => (
                <tr key={row.route} className="border-b last:border-0">
                  <td className="px-4 py-3 font-mono text-xs">{row.route}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{row.count}</td>
                  <td className={`px-4 py-3 text-right tabular-nums ${row.errors ? 'font-semibold text-destructive' : ''}`}>
                    {row.errors}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{row.p50} ms</td>
                  <td className={`px-4 py-3 text-right tabular-nums ${row.p95 > 1000 ? 'font-semibold text-destructive' : ''}`}>
                    {row.p95} ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
