import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { cookies } from 'next/headers';
import type { Prisma } from '@prisma/client';
import { clampInt } from '@/lib/pagination';
import { sendOrderShippedEmail } from '@/lib/email';

const PAGE_SIZE = 30;
const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

/**
 * With `page`, returns one page plus totals (`q` and `status` filter it).
 * Without `page`, returns every order, which the dashboard totals rely on.
 */
export async function GET(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('access_token')?.value;

    if (!token) {
      return NextResponse.json({ success: false, orders: [] }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || !can(payload.role, 'orders:read')) {
      return NextResponse.json({ success: false, orders: [] }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const paged = searchParams.has('page');
    const page = clampInt(searchParams.get('page'), 1, 1, 10000);
    const q = (searchParams.get('q') || '').trim().slice(0, 100);
    const statusParam = searchParams.get('status') || '';
    const where: Prisma.OrderWhereInput = {
      ...(ORDER_STATUSES.includes(statusParam) ? { status: statusParam } : {}),
      ...(q ? { OR: [{ orderNumber: { contains: q } }, { customerName: { contains: q } }] } : {}),
    };

    const orders = await prisma.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(paged ? { skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE } : {}),
      select: {
        id: true,
        orderNumber: true,
        customerName: true,
        customerEmail: true,
        subtotal: true,
        shipping: true,
        tax: true,
        total: true,
        status: true,
        paymentStatus: true,
        trackingNumber: true,
        shippedAt: true,
        shippingAddress: true,
        createdAt: true,
        updatedAt: true,
        items: {
          select: {
            id: true,
            name: true,
            price: true,
            quantity: true,
            size: true,
            image: true,
          },
        },
      },
    });

    const [matching, statusCounts] = paged
      ? await Promise.all([
          prisma.order.count({ where }),
          prisma.order.groupBy({ by: ['status'], _count: true }),
        ])
      : [orders.length, []];

    const parseAddress = (raw: string | null) => {
      if (!raw) return null;
      try { return JSON.parse(raw); } catch { return raw; }
    };

    return NextResponse.json({
      success: true,
      orders: orders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        items: order.items.map((item) => ({
          id: item.id,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          size: item.size,
          image: item.image,
        })),
        subtotal: order.subtotal,
        shipping: order.shipping,
        tax: order.tax,
        total: order.total,
        status: order.status,
        paymentStatus: order.paymentStatus,
        trackingNumber: order.trackingNumber,
        shippedAt: order.shippedAt,
        shippingAddress: parseAddress(order.shippingAddress),
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      })),
      page,
      totalPages: paged ? Math.max(1, Math.ceil(matching / PAGE_SIZE)) : 1,
      statusCounts: Object.fromEntries(statusCounts.map((s) => [s.status, s._count])),
    });
  } catch (error) {
    console.error('Error fetching orders:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch orders' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('access_token')?.value;

    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || !can(payload.role, 'orders:write')) {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { id, status, paymentStatus, trackingNumber } = body;

    if (!id) {
      return NextResponse.json({ success: false, message: 'Order ID required' }, { status: 400 });
    }

    const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'];

    if (status !== undefined && !ORDER_STATUSES.includes(status)) {
      return NextResponse.json({ success: false, message: 'Invalid order status' }, { status: 400 });
    }
    if (paymentStatus !== undefined && !PAYMENT_STATUSES.includes(paymentStatus)) {
      return NextResponse.json({ success: false, message: 'Invalid payment status' }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {};
    if (status) updateData.status = status;
    if (paymentStatus) updateData.paymentStatus = paymentStatus;
    if (trackingNumber !== undefined) updateData.trackingNumber = trackingNumber;
    if (status === 'shipped') updateData.shippedAt = new Date();

    const order = await prisma.order.update({
      where: { id },
      data: updateData,
    });

    if (!order) {
      return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    }

    if (status === 'shipped' && trackingNumber) {
      const origin = request.headers.get('origin') || 'http://localhost:3000'
      const trackUrl = `${origin}/track?order=${order.orderNumber}`
      sendOrderShippedEmail(
        order.customerEmail,
        order.customerName,
        order.orderNumber,
        trackingNumber,
        trackUrl
      ).catch(e => console.error('Auto ship email failed:', e))
    }

    return NextResponse.json({
      success: true,
      message: 'Order updated',
    });
  } catch (error) {
    console.error('Error updating order:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update order' },
      { status: 500 }
    );
  }
}