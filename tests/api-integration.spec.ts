import { randomUUID } from 'crypto'
import { expect, test, type APIRequestContext, type PlaywrightWorkerArgs } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

/**
 * API checks against a running server and the LOCAL database.
 *
 *   npm run test:api
 *
 * Creates its own accounts and one order, then deletes them. Skipped unless
 * INTEGRATION_DB=1, so it can never write to a database by accident.
 * Start the server with SMTP_HOST=127.0.0.1 or the owner gets an order email.
 */
test.skip(process.env.INTEGRATION_DB !== '1', 'Set INTEGRATION_DB=1 (npm run test:api)')
test.describe.configure({ mode: 'serial' })

const prisma = new PrismaClient()
const run = randomUUID().slice(0, 8)
const password = `Test-${randomUUID()}`
const users: Record<string, string> = {}
const orderNumbers: string[] = []
/** A different address per caller keeps the login limiter out of the way. */
let lastIp = 0
const ip = () => `10.9.${run.charCodeAt(0)}.${(lastIp += 1)}`

test.beforeAll(async () => {
  const hash = await bcrypt.hash(password, 10)
  for (const role of ['admin', 'editor', 'viewer', 'customer']) {
    const user = await prisma.user.create({
      data: { name: `Test ${role}`, email: `${role}-${run}@example.test`, password: hash, role },
    })
    users[role] = user.id
  }
})

test.afterAll(async () => {
  await prisma.notification.deleteMany({
    where: { OR: orderNumbers.map((n) => ({ message: { contains: n } })) },
  })
  await prisma.order.deleteMany({ where: { orderNumber: { in: orderNumbers } } })
  await prisma.user.deleteMany({ where: { id: { in: Object.values(users) } } })
  await prisma.$disconnect()
})

async function signIn(playwright: PlaywrightWorkerArgs['playwright'], baseURL: string | undefined, role: string) {
  const context = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { 'x-forwarded-for': ip() },
  })
  const res = await context.post('/api/auth/login', {
    data: { email: `${role}-${run}@example.test`, password },
  })
  expect(res.status()).toBe(200)
  const cookies = res.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie')
  expect(cookies).toHaveLength(2)
  // The server marks cookies Secure in production; send them over local http.
  const cookie = cookies.map((c) => c.value.split(';')[0]).join('; ')
  for (const c of cookies) {
    expect(c.value).toContain('HttpOnly')
    expect(c.value.toLowerCase()).toContain('samesite=lax')
  }
  await context.dispose()
  return playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { 'x-forwarded-for': ip(), cookie },
  })
}

const me = async (api: APIRequestContext) => (await (await api.get('/api/auth/me')).json()).user

test('public product data has no cost fields', async ({ request }) => {
  const list = await (await request.get('/api/products?limit=5')).json()
  expect(list.products.length).toBeGreaterThan(0)
  const id = list.products[0].id
  const one = await (await request.get(`/api/products/${id}`)).json()
  const batch = await (await request.get(`/api/products/batch?ids=${id},missing`)).json()
  expect(one.id).toBe(id)
  expect(batch.products.map((p: { id: string }) => p.id)).toEqual([id])
  expect(JSON.stringify([list, one, batch])).not.toMatch(/Physical|supplier|oilPrice|sizePrices/)
})

test('page size is capped', async ({ request }) => {
  const res = await (await request.get('/api/products?limit=999999&page=-4')).json()
  expect(res.products.length).toBeLessThanOrEqual(500)
  expect(res.page).toBe(1)
})

test('shop label cannot inject a script', async ({ request }) => {
  const payload = '</script><script>alert(1)</script>'
  const html = await (await request.get(`/shop?category=${encodeURIComponent(payload)}`)).text()
  expect(html.toLowerCase()).not.toContain('<script>alert(1)</script>')
})

test('staff routes reject visitors and customers', async ({ playwright, baseURL, request }) => {
  const customer = await signIn(playwright, baseURL, 'customer')
  for (const url of ['/api/admin/orders', '/api/admin/users', '/api/admin/products', '/api/settings', '/api/admin/metrics']) {
    expect([401, 403], url).toContain((await request.get(url)).status())
    expect([401, 403], url).toContain((await customer.get(url)).status())
  }
  const ship = await request.post('/api/orders/ship-notification', { data: { orderId: 'x' } })
  expect(ship.status()).toBe(401)
})

test('each role can do only its own work', async ({ playwright, baseURL }) => {
  const [admin, editor, viewer] = [
    await signIn(playwright, baseURL, 'admin'),
    await signIn(playwright, baseURL, 'editor'),
    await signIn(playwright, baseURL, 'viewer'),
  ]
  // An empty body passes the permission check and then fails validation, so
  // nothing is written: 400 means allowed, 401/403 means refused.
  const write = async (api: APIRequestContext) => (await api.post('/api/categories', { data: {} })).status()
  const orderWrite = async (api: APIRequestContext) => (await api.put('/api/admin/orders', { data: {} })).status()
  const status = async (api: APIRequestContext, url: string) => (await api.get(url)).status()

  expect([await write(admin), await write(editor), await write(viewer)]).toEqual([400, 400, 401])
  expect([await orderWrite(admin), await orderWrite(editor), await orderWrite(viewer)]).toEqual([400, 403, 403])
  expect([await status(editor, '/api/admin/orders?page=1'), await status(viewer, '/api/admin/orders?page=1')]).toEqual([200, 200])
  expect([await status(admin, '/api/admin/users'), await status(editor, '/api/admin/users'), await status(viewer, '/api/settings')]).toEqual([200, 403, 401])

  const settings = await (await admin.get('/api/settings')).json()
  expect(settings.smtpPassword).toBeNull()

  const self = await admin.put('/api/admin/users', { data: { id: users.admin, role: 'viewer' } })
  expect(self.status()).toBe(400)
})

test('wrong passwords are limited per account, correct ones are not', async ({ request }) => {
  const headers = { 'x-forwarded-for': ip() }
  const login = async (role: string, pass: string) =>
    (await request.post('/api/auth/login', { headers, data: { email: `${role}-${run}@example.test`, password: pass } })).status()

  for (let i = 0; i < 8; i += 1) expect(await login('customer', password)).toBe(200)
  for (let i = 0; i < 5; i += 1) expect(await login('customer', 'wrong')).toBe(401)
  expect(await login('customer', password)).toBe(429)
  // Another account at the same address still gets in.
  expect(await login('admin', password)).toBe(200)
})

test('demoting and blocking take effect at once', async ({ playwright, baseURL }) => {
  const admin = await signIn(playwright, baseURL, 'admin')
  const editor = await signIn(playwright, baseURL, 'editor')
  expect((await me(editor)).role).toBe('editor')

  await admin.put('/api/admin/users', { data: { id: users.editor, role: 'customer' } })
  expect((await editor.get('/api/admin/products')).status()).toBe(401)

  await admin.put('/api/admin/users', { data: { id: users.editor, status: 'blocked' } })
  expect(await me(editor)).toBeNull()
})

test('a password reset ends old sessions and guesses are limited', async ({ playwright, baseURL, request }) => {
  const viewer = await signIn(playwright, baseURL, 'viewer')
  expect(await me(viewer)).not.toBeNull()
  const email = `viewer-${run}@example.test`
  const reset = (resetCode: string) =>
    request.post('/api/auth/reset-password', {
      headers: { 'x-forwarded-for': ip() },
      data: { email, resetCode, newPassword: `New-${password}1` },
    })

  await prisma.user.update({
    where: { id: users.viewer },
    data: { resetCode: 'ABCD1234', resetCodeExpiry: new Date(Date.now() + 60_000) },
  })
  expect((await reset('ABCD1234')).status()).toBe(200)
  expect(await me(viewer)).toBeNull()

  let status = 0
  for (let i = 0; i < 12 && status !== 429; i += 1) status = (await reset('WRONG000')).status()
  expect(status).toBe(429)
})

test('the same checkout sent several times makes one order', async ({ request }) => {
  const { products } = await (await request.get('/api/products?limit=50')).json()
  const product = products.find((p: { price12mlOnline: number | null }) => p.price12mlOnline)
  const before = await prisma.order.count()
  const place = (key: string) =>
    request.post('/api/orders', {
      headers: { 'idempotency-key': key, 'x-forwarded-for': ip() },
      data: {
        items: [{ id: product.id, name: product.name, size: '12ml', quantity: 1, price: 1 }],
        paymentMethod: 'cod',
        shippingAddress: {
          firstName: 'Test', lastName: run, address1: 'x', city: 'x', state: 'x', zipCode: '1',
          country: 'PK', phone: '03000000000', email: `order-${run}@example.test`,
        },
      },
    })

  const key = randomUUID()
  const replies = await Promise.all([place(key), place(key), place(key)])
  replies.push(await place(key))
  const orders = await Promise.all(replies.map(async (r) => (await r.json()).order))
  orderNumbers.push(...new Set(orders.map((o) => o?.orderNumber).filter(Boolean)))

  expect(replies.map((r) => r.status())).toEqual([200, 200, 200, 200])
  expect(orderNumbers).toHaveLength(1)
  expect(await prisma.order.count()).toBe(before + 1)
  // The client claimed PKR 1; the server must charge the real price.
  expect(orders[0].subtotal).toBe(product.price12mlOnline)
})

test('a contact message reaches the admin', async ({ request }) => {
  const message = `Long message ${run} `.repeat(30)
  const send = (data: object) => request.post('/api/contact', { headers: { 'x-forwarded-for': ip() }, data })
  expect((await send({ name: 'A', email: 'bad', subject: 'order', message })).status()).toBe(400)
  const ok = await send({ name: 'Test Person', email: `c-${run}@example.test`, subject: 'order', message })
  expect(ok.status()).toBe(200)
  const saved = await prisma.notification.findFirst({ where: { message: { contains: `c-${run}@example.test` } } })
  await prisma.notification.deleteMany({ where: { id: saved?.id ?? '' } })
  expect(saved?.message).toContain(message.trim())
})

test('customers can change their own details only', async ({ playwright, baseURL, request }) => {
  expect((await request.put('/api/account', { data: { firstName: 'X' } })).status()).toBe(401)
  const customer = await signIn(playwright, baseURL, 'customer')
  const res = await customer.put('/api/account', {
    data: { firstName: 'New', lastName: 'Name', phone: '03001234567', role: 'admin' },
  })
  expect(res.status()).toBe(200)
  const user = await prisma.user.findUniqueOrThrow({ where: { id: users.customer } })
  expect([user.name, user.phone, user.role]).toEqual(['New Name', '03001234567', 'customer'])
})

test('health check answers', async ({ request }) => {
  expect(await (await request.get('/api/health')).json()).toEqual({ status: 'ok' })
})
