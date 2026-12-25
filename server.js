const { createServer } = require('http')
const next = require('next')
const fs = require('fs')
const path = require('path')

const LOG_PATH = path.join(__dirname, 'debug-errors.log')

function writeLog(context, err) {
  const timestamp = new Date().toISOString()
  const message = err instanceof Error ? err.message : String(err)
  const stack = err instanceof Error ? (err.stack || 'no stack') : 'no stack'
  
  console.error(`[${timestamp}] [${context}] ERROR: ${message}`)
  console.error(`[${timestamp}] [${context}] STACK: ${stack}`)
  
  try {
    const entry =
      `\n${'='.repeat(80)}\n` +
      `TIMESTAMP : ${timestamp}\n` +
      `CONTEXT   : ${context}\n` +
      `MESSAGE   : ${message}\n` +
      `STACK     :\n${stack}\n`
    fs.appendFileSync(LOG_PATH, entry, 'utf8')
  } catch (logErr) {
    // ignore
  }
}

process.on('uncaughtException', (err) => {
  writeLog('server:uncaughtException', err)
})

process.on('unhandledRejection', (reason) => {
  writeLog('server:unhandledRejection', reason)
})

// ── API response times ───────────────────────────────────────────────────────
// The last 500 timings per route, kept in memory and read by /api/admin/metrics.
const SAMPLES_PER_ROUTE = 500
const MAX_ROUTES = 200
const SLOW_MS = 3000
const latency = (globalThis.__apiLatency = { since: Date.now(), routes: new Map() })

// Collapse ids so /api/orders/abc123 and /api/orders/def456 count as one route.
function routeName(method, url) {
  const segments = url.split('?')[0].split('/').slice(0, 7)
  return method + ' ' + segments.map((s) => (/\d/.test(s) || s.length > 24 ? ':id' : s)).join('/')
}

function trackLatency(req, res) {
  if (!req.url || !req.url.startsWith('/api/')) return
  const started = process.hrtime.bigint()
  const { method, url } = req
  res.once('finish', () => {
    // 404s are left out so junk addresses cannot fill the table.
    if (res.statusCode === 404) return
    const ms = Number(process.hrtime.bigint() - started) / 1e6
    const name = routeName(method, url)
    let route = latency.routes.get(name)
    if (!route) {
      if (latency.routes.size >= MAX_ROUTES) return
      route = { count: 0, errors: 0, samples: [] }
      latency.routes.set(name, route)
    }
    route.samples[route.count % SAMPLES_PER_ROUTE] = ms
    route.count += 1
    if (res.statusCode >= 500) route.errors += 1
    if (ms > SLOW_MS) {
      console.warn(JSON.stringify({ time: new Date().toISOString(), level: 'warn', event: 'api.slow', route: name, ms: Math.round(ms) }))
    }
  })
}

const dev = process.env.NODE_ENV !== 'production'
const hostname = process.env.HOSTNAME || '0.0.0.0'
const rawPort = process.env.PORT || '3000'
const port = isNaN(Number(rawPort)) ? rawPort : parseInt(rawPort, 10)

const app = next({ dev, dir: __dirname, hostname, port: typeof port === 'number' ? port : 3000 })
const handle = app.getRequestHandler()

app.prepare().then(() => {
  createServer(async (req, res) => {
    trackLatency(req, res)
    try {
      await handle(req, res)
    } catch (err) {
      writeLog(`server:handleRequest:${req.method}:${req.url}`, err)
      res.statusCode = 500
      res.end('Internal Server Error')
    }
  }).listen(port, () => {
    console.log(`> Ready on port/socket: ${port}`)
  })
}).catch((err) => {
  writeLog('server:appPrepare', err)
  process.exit(1)
})
