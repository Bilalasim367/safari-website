import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { cookies } from 'next/headers';
import prisma from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { sendOrderConfirmationEmail } from '@/lib/email';
import { priceCartLine } from '@/lib/order-pricing';
import { DEAL_LINE_SELECT, dealOrderName, dealSizeLabel, isDealAvailable } from '@/lib/deals';
import { sendMetaPurchaseEvent } from '@/lib/meta';
import { sendOrderEmail } from '@/lib/notify';
import { ownerMailBreaker } from '@/lib/circuit-breaker';
import { resolveDeliveryCharge } from '@/lib/delivery';
import { logEvent } from '@/lib/logger';
import { checkRateLimit, clientIp } from '@/lib/rateLimit';


function generateOrderNumber() {
  const prefix = 'SAF';
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${timestamp}-${random}`;
}

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9-]{16,100}$/;

/**
 * The order id for a checkout attempt. Deriving it from the browser's key lets
 * the primary key itself reject a second copy, even when two requests race.
 */
function orderIdForKey(key: string): string {
  return `idem_${createHash('sha256').update(key).digest('hex').slice(0, 40)}`;
}

type OrderTotals = {
  id: string;
  orderNumber: string;
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
};

function orderPlaced({ id, orderNumber, subtotal, shipping, tax, total }: OrderTotals) {
  return NextResponse.json({
    success: true,
    message: 'Order placed successfully',
    order: { id, orderNumber, subtotal, shipping, tax, total },
  });
}

const ATTRIBUTION_KEYS = [
  'fbclid',
  'fbc',
  'fbp',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'landingPage',
  'referrer',
  'capturedAt',
] as const;

/** Whitelist and length-limit marketing attribution from the browser. */
function sanitizeAttribution(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const key of ATTRIBUTION_KEYS) {
    const entry = source[key];
    if (typeof entry === 'string' && entry.trim()) {
      result[key] = entry.trim().slice(0, 500);
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

interface OrderItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  size: string;
  image: string;
}

const VALID_PAYMENT_METHODS = ['cod'];

export async function POST(request: Request) {
  try {
    // Generous on purpose: many customers share one mobile-network address.
    const ip = clientIp(request);
    if (ip !== 'unknown' && !checkRateLimit(`order:${ip}`, 30, 10 * 60 * 1000)) {
      return NextResponse.json(
        { success: false, message: 'Too many orders from this network. Please try again in a few minutes.' },
        { status: 429 }
      );
    }

    const cookieStore = await cookies();
    const token = cookieStore.get('access_token')?.value;
    let userId: string | null = null;

    // Guest checkout allowed: auth is optional
    if (token) {
      const payload = await verifyToken(token);
      if (payload?.userId) {
        userId = payload.userId;
      }
    }

    const body = await request.json();
    const { items, shippingAddress, paymentMethod } = body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Cart is empty' },
        { status: 400 }
      );
    }

    if (!shippingAddress) {
      return NextResponse.json(
        { success: false, message: 'Shipping address is required' },
        { status: 400 }
      );
    }

    if (!userId && !shippingAddress.email) {
      return NextResponse.json(
        { success: false, message: 'Email address is required to place an order' },
        { status: 400 }
      );
    }

    if (!paymentMethod || !VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return NextResponse.json(
        { success: false, message: 'Invalid payment method' },
        { status: 400 }
      );
    }

    // A retry of a checkout that already went through gets the same order back.
    const rawKey = request.headers.get('idempotency-key');
    const orderId = rawKey && IDEMPOTENCY_KEY_PATTERN.test(rawKey) ? orderIdForKey(rawKey) : undefined;
    if (orderId) {
      const previous = await prisma.order.findUnique({ where: { id: orderId } });
      if (previous) {
        logEvent('info', 'order.replayed', { orderNumber: previous.orderNumber });
        return orderPlaced(previous);
      }
    }

    // Server-side pricing: never trust client-supplied prices
    const productIds = [...new Set(items.map((item: OrderItem) => item.id).filter(Boolean))];
    const [products, deals, settings, user] = await Promise.all([
      prisma.product.findMany({
        where: { id: { in: productIds }, isActive: true },
      }),
      prisma.bundle.findMany({ where: { id: { in: productIds } }, select: DEAL_LINE_SELECT }),
      prisma.settings.findFirst(),
      userId ? prisma.user.findUnique({ where: { id: userId } }) : Promise.resolve(null),
    ]);
    const productMap = new Map(products.map((p) => [p.id, p]));
    const dealMap = new Map(deals.map((deal) => [deal.id, deal]));

    const validatedItems: OrderItem[] = [];
    for (const item of items as OrderItem[]) {
      const quantity = Math.min(Math.max(parseInt(String(item.quantity)) || 1, 1), 99);

      // A deal is one line at the deal price, naming everything inside it.
      const deal = dealMap.get(item.id);
      if (deal) {
        if (!isDealAvailable(deal)) {
          return NextResponse.json(
            { success: false, message: `Currently unavailable: ${deal.name}`, code: 'unavailable' },
            { status: 400 }
          );
        }
        validatedItems.push({
          id: deal.id,
          name: dealOrderName(deal),
          price: deal.price,
          quantity,
          size: dealSizeLabel(deal),
          image: deal.image || '',
        });
        continue;
      }

      const product = productMap.get(item.id);
      // Unknown id, or a product that has been deactivated: both mean this
      // line cannot be bought. `productMap` is built from an `isActive: true`
      // query, so an inactive product is absent here.
      if (!product) {
        return NextResponse.json(
          { success: false, message: `Invalid item in cart: ${item.name || item.id}` },
          { status: 400 }
        );
      }

      // Price and size both come from the CURRENT DB row for the size the
      // customer actually selected. The client's `price` is ignored entirely,
      // and `item.size` is validated against the sizes this product offers so
      // a tampered payload cannot buy 6ml at the 50ml price (or vice versa).
      const priced = priceCartLine(product, item.size);
      if (!priced.ok) {
        return NextResponse.json(
          { success: false, message: priced.message, code: priced.code },
          { status: 400 }
        );
      }

      validatedItems.push({
        id: product.id,
        name: product.name,
        price: priced.price,
        quantity,
        // Store the size that was actually charged, not the one the client
        // claimed, so fulfilment and the invoice match the amount paid.
        size: priced.size,
        image: product.image || item.image || '',
      });
    }

    const taxRate = settings?.taxRate ?? 0;

    const subtotal = validatedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    // Flat delivery charge (PKR 250 by default) shown on the customer bill.
    // Never folded into product prices.
    const shipping = resolveDeliveryCharge(subtotal, settings);
    const tax = Math.round(subtotal * (taxRate / 100) * 100) / 100;
    const total = Math.round((subtotal + shipping + tax) * 100) / 100;

    const orderNumber = generateOrderNumber();

    let customerEmail = shippingAddress.email || 'guest@example.com';
    if (user) customerEmail = user.email;

    const customerName = shippingAddress.firstName + ' ' + shippingAddress.lastName

    const attribution = sanitizeAttribution(body.attribution);
    const cookieFbp = cookieStore.get('_fbp')?.value || null;
    const cookieFbc = cookieStore.get('_fbc')?.value || null;

    const order = await prisma.order.create({
      data: {
        id: orderId,
        orderNumber,
        userId,
        customerName,
        customerEmail,
        customerPhone: shippingAddress.phone || null,
        subtotal,
        shipping,
        tax,
        total,
        status: 'pending',
        paymentStatus: 'pending',
        shippingAddress: JSON.stringify(shippingAddress),
        attribution: attribution
          ? JSON.stringify({
              ...attribution,
              fbp: cookieFbp || attribution.fbp,
              fbc: cookieFbc || attribution.fbc,
            })
          : null,
        items: {
          create: validatedItems.map((item) => ({
            productId: item.id,
            name: item.name,
            price: item.price,
            quantity: item.quantity,
            size: item.size,
            image: item.image,
          })),
        },
      },
      include: { items: true },
    }).catch(async (error: unknown) => {
      // The same checkout was submitted twice at once and the other one won.
      if (orderId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await prisma.order.findUnique({ where: { id: orderId } });
        if (winner) return { duplicateOf: winner };
      }
      throw error;
    });
    if ('duplicateOf' in order) {
      logEvent('info', 'order.replayed', { orderNumber: order.duplicateOf.orderNumber });
      return orderPlaced(order.duplicateOf);
    }
    logEvent('info', 'order.created', { orderNumber, total, items: validatedItems.length, guest: !userId });

    // Server-side Purchase, deduplicated with the browser Pixel event via
    // event_id = orderNumber. Fire-and-forget: tracking must not block checkout.
    void sendMetaPurchaseEvent(
      {
        orderNumber,
        total,
        customerEmail,
        customerName,
        customerPhone: shippingAddress.phone || null,
        userId,
        address: shippingAddress as Record<string, string>,
        items: validatedItems.map((item) => ({
          id: item.id,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          size: item.size,
        })),
        attribution: attribution
          ? { ...attribution, fbp: cookieFbp, fbc: cookieFbc }
          : { fbp: cookieFbp, fbc: cookieFbc },
      },
      {
        ip:
          request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
          request.headers.get('x-real-ip') ||
          null,
        userAgent: request.headers.get('user-agent'),
        eventSourceUrl: request.headers.get('referer') || undefined,
        cookieFbp,
        cookieFbc,
      }
    ).catch((error) => console.error('Meta CAPI Purchase failed:', error));

    await prisma.notification.create({
      data: {
        type: 'order',
        title: 'New Order',
        message: `Order ${orderNumber} placed by ${customerName}`,
      },
    });

    if (userId) {
      await prisma.cartItem.deleteMany({ where: { userId } });
    }

    sendOrderConfirmationEmail(
      customerEmail,
      customerName,
      orderNumber,
      validatedItems,
      subtotal,
      shipping,
      tax,
      total,
      shippingAddress
    ).catch(e => console.error('Order confirmation email failed:', e))

    // Owner notification — new order email to admin
    ownerMailBreaker.run(() => sendOrderEmail(order)).catch(e => console.error('Owner notification email failed:', e))

    return orderPlaced(order);
  } catch (error) {
    console.error('Order creation error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create order' },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('access_token')?.value;

    if (!token) {
      return NextResponse.json({ success: false, orders: [] }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || !payload.userId) {
      return NextResponse.json({ success: false, orders: [] }, { status: 401 });
    }

    const orders = await prisma.order.findMany({
      where: { userId: payload.userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        total: true,
        trackingNumber: true,
        createdAt: true,
        _count: { select: { items: true } },
      },
    });

    return NextResponse.json({
      success: true,
      orders: orders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        total: order.total,
        itemCount: order._count.items,
        trackingNumber: order.trackingNumber,
        createdAt: order.createdAt,
      })),
    });
  } catch (error) {
    console.error('Error fetching orders:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch orders' },
      { status: 500 }
    );
  }
}