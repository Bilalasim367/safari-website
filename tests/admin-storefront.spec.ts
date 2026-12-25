import { randomUUID } from 'crypto'
import { rm } from 'fs/promises'
import path from 'path'
import { expect, test, type Page } from '@playwright/test'
import { PrismaClient, type Settings } from '@prisma/client'
import bcrypt from 'bcryptjs'

/**
 * What the owner adds in the admin panel must appear on the site by itself.
 * Uses the real admin forms against the LOCAL database (npm run test:api) and
 * removes everything it creates.
 */
test.skip(process.env.INTEGRATION_DB !== '1', 'Set INTEGRATION_DB=1 (npm run test:api)')
test.describe.configure({ mode: 'serial' })

const prisma = new PrismaClient()
const run = randomUUID().slice(0, 8)
const password = `Test-${randomUUID()}`
const email = `owner-${run}@example.test`
const names = { own: `Zz Own ${run}`, other: `Zz Other ${run}`, deal: `Zz Deal ${run}`, category: `Zz Gifts ${run}` }
const categorySlug = `zz-gifts-${run}`
const orderNumbers: string[] = []
let page: Page
let before: Settings | null = null

const html = async (url: string) => (await page.request.get(url)).text()
const product = (name: string) => prisma.product.findFirstOrThrow({ where: { name } })
const deal = () => prisma.bundle.findFirstOrThrow({ where: { name: names.deal } })

test.beforeAll(async ({ browser }) => {
  before = await prisma.settings.findFirst()
  await prisma.user.create({
    data: { name: 'Test owner', email, password: await bcrypt.hash(password, 10), role: 'admin' },
  })
  page = await browser.newPage()
  await page.goto('/admin/login')
  await page.fill('#email', email)
  await page.fill('#password', password)
  await page.click('button[type=submit]')
  await page.waitForURL('**/admin/dashboard')
})

test.afterAll(async () => {
  await prisma.bundle.deleteMany({ where: { name: names.deal } })
  await prisma.product.deleteMany({ where: { name: { in: [names.own, names.other] } } })
  await prisma.category.deleteMany({ where: { slug: categorySlug } })
  await prisma.notification.deleteMany({ where: { OR: orderNumbers.map((n) => ({ message: { contains: n } })) } })
  await prisma.order.deleteMany({ where: { orderNumber: { in: orderNumbers } } })
  if (before && page) {
    const { shippingFee, freeShippingThreshold, taxRate } = before
    // Through the API so the site is refreshed and drops the test items too.
    await page.request.put('/api/settings', { data: { shippingFee, freeShippingThreshold, taxRate } })
  }
  await prisma.user.deleteMany({ where: { email } })
  await page?.close()
  await prisma.$disconnect()
})

async function addProduct(name: string, price: number, flags: string[] = []) {
  await page.goto('/admin/products/attar/new')
  await page.fill('#name', name)
  await page.fill('#price', String(price))
  await page.getByRole('button', { name: /Status/ }).click()
  for (const flag of flags) await page.locator('label', { hasText: flag }).first().click()
  await page.getByRole('button', { name: 'Create Product' }).first().click()
  await page.waitForURL('**/admin/products')
}

test('a new product appears on the site at once', async () => {
  await html('/') // Fill the page cache first: the save has to clear it.
  await addProduct(names.other, 1000)
  await addProduct(names.own, 1500, ['Our own product', 'Hot Selling'])

  const saved = await product(names.own)
  expect([saved.isFeatured, saved.isHotSelling, saved.price12mlOnline]).toEqual([true, true, 1500])

  const home = await html('/')
  expect(home).toContain('Our Own Products')
  expect(home).toContain(names.own)
  expect(await html('/shop?own=true')).toContain(names.own)
  expect(await html('/shop?own=true')).not.toContain(names.other)
  expect(await html('/shop?isHot=true')).toContain(names.own)
  expect(await html(`/shop/${saved.slug}`)).toContain('1,500')
})

test('a price change shows at once', async () => {
  const { id, slug } = await product(names.own)
  await page.goto(`/admin/products/${id}/edit`)
  await expect(page.locator('#price')).toHaveValue('1500')
  await page.fill('#price', '1700')
  await page.fill('#price12mlOnline', '1700')
  await page.getByRole('button', { name: 'Update Product' }).first().click()
  await page.waitForURL('**/admin/products')
  expect(await html(`/shop/${slug}`)).toContain('1,700')
  // The flags must survive an edit.
  expect((await product(names.own)).isHotSelling).toBe(true)
})

test('a new deal appears, stays in the bag and can be ordered', async () => {
  await page.goto('/admin/bundles/new')
  await page.fill('#name', names.deal)
  await page.fill('#price', '3000')
  for (const name of [names.own, names.other]) {
    await page.getByPlaceholder('Search products to add...').fill(name)
    await page.getByRole('button', { name: new RegExp(name) }).first().click()
  }
  await page.getByLabel(`Quantity of ${names.other}`).fill('2')
  await page.getByRole('button', { name: 'Create Deal' }).first().click()
  await page.waitForURL('**/admin/bundles')

  const saved = await deal()
  // 1700 + 2 x 1000, worked out from the products.
  expect(saved.originalPrice).toBe(3700)
  expect(await html('/')).toContain(names.deal)
  expect(await html('/bundles')).toContain(names.deal)

  await page.goto(`/bundles/${saved.slug}`)
  const refreshed = page.waitForResponse((res) => res.url().includes('/api/products/batch'))
  await page.getByRole('button', { name: 'Add to Cart' }).click()
  await refreshed
  await expect(page.getByText('Your bag (1)')).toBeVisible()
  await page.reload()
  await page.waitForTimeout(1000)
  const cart = await page.evaluate(() => JSON.parse(localStorage.getItem('safari-cart') || '[]'))
  expect(cart).toMatchObject([{ id: saved.id, price: 3000, unavailable: false }])

  const res = await orderDeal(saved.id)
  const { order } = await res.json()
  orderNumbers.push(order.orderNumber)
  expect(order.subtotal).toBe(3000)
  const [line] = await prisma.orderItem.findMany({ where: { order: { orderNumber: order.orderNumber } } })
  expect(line.name).toContain(names.own)
  expect(line.name).toContain(`${names.other} x2`)
})

const orderDeal = (id: string) =>
  page.request.post('/api/orders', {
    data: {
      items: [{ id, name: 'x', size: 'Deal', quantity: 1, price: 1 }],
      paymentMethod: 'cod',
      shippingAddress: {
        firstName: 'Test', lastName: run, address1: 'x', city: 'x', state: 'x', zipCode: '1',
        country: 'PK', phone: '03000000000', email,
      },
    },
  })

test('settings change the total the customer sees and pays', async () => {
  const put = await page.request.put('/api/settings', {
    data: { shippingFee: 333, freeShippingThreshold: 0, taxRate: 10 },
  })
  expect(put.ok()).toBe(true)
  await page.goto('/checkout')
  await expect(page.getByText('PKR 333')).toBeVisible()
  await expect(page.getByText('PKR 3,633')).toBeVisible()

  const { order } = await (await orderDeal((await deal()).id)).json()
  orderNumbers.push(order.orderNumber)
  expect(order.total).toBe(3633)
})

test('switching a product off hides its deal and refuses the order', async () => {
  const { id } = await product(names.other)
  const saved = await deal()
  await page.goto(`/admin/products/${id}/edit`)
  await expect(page.locator('#name')).toHaveValue(names.other)
  await page.getByRole('button', { name: /Status/ }).click()
  await page.locator('label', { hasText: /^Active$/ }).click()
  await page.getByRole('button', { name: 'Update Product' }).first().click()
  await page.waitForURL('**/admin/products')

  expect(await html('/bundles')).not.toContain(names.deal)
  expect((await page.request.get(`/bundles/${saved.slug}`)).status()).toBe(404)
  expect((await orderDeal(saved.id)).status()).toBe(400)
})

test('a new category appears in the menu once it has a product', async () => {
  const created = await page.request.post('/api/categories', { data: { name: names.category, slug: categorySlug } })
  expect(created.ok()).toBe(true)
  const { id } = await product(names.own)
  await page.goto(`/admin/products/${id}/edit`)
  await page.locator('#category').selectOption(categorySlug)
  await page.getByRole('button', { name: 'Update Product' }).first().click()
  await page.waitForURL('**/admin/products')

  expect(await html('/')).toContain(`/shop?category=${categorySlug}`)
  expect(await html(`/shop?category=${categorySlug}`)).toContain(names.own)
  const category = await created.json()
  expect((await page.request.delete(`/api/categories?id=${category.id}`)).status()).toBe(409)
})

test('an image uploaded to this server can be opened', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const res = await page.request.post('/api/admin/homepage/upload', {
    multipart: { file: { name: 'dot.png', mimeType: 'image/png', buffer: png } },
  })
  const { url } = await res.json()
  try {
    const image = await page.request.get(url)
    expect(image.status()).toBe(200)
    expect(image.headers()['content-type']).toBe('image/png')
  } finally {
    await rm(path.join(process.cwd(), 'public', url), { force: true })
  }
})

test('notifications show the new order', async () => {
  await page.goto('/admin/notifications')
  await expect(page.getByText(new RegExp(orderNumbers[0])).first()).toBeVisible()
})

test('deleting a product removes it from the site', async () => {
  const { slug } = await product(names.own)
  await page.goto('/admin/products')
  await page.getByPlaceholder('Search by name...').fill(names.own)
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('row', { name: new RegExp(names.own) }).getByRole('button', { name: /Delete/i }).click()
  await expect.poll(async () => (await product(names.own)).isActive).toBe(false)
  expect(await html('/')).not.toContain(names.own)
  expect((await page.request.get(`/shop/${slug}`)).status()).toBe(404)
})
