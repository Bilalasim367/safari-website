import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/admin-guard';
import { invalidateUserSession } from '@/lib/auth';
import { clampInt } from '@/lib/pagination';
import { ASSIGNABLE_ROLES, STAFF_ROLES } from '@/lib/permissions';

const PAGE_SIZE = 30;
const USER_STATUSES = ['active', 'blocked'];

/**
 * Customers or team members, one page at a time.
 * Query: `group=team`, `q`, `status`, `page`.
 */
export async function GET(request: Request) {
  try {
    if (!(await requirePermission('users:manage'))) {
      return NextResponse.json({ success: false, users: [] }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const page = clampInt(searchParams.get('page'), 1, 1, 10000);
    const q = (searchParams.get('q') || '').trim().slice(0, 100);
    const status = searchParams.get('status') || '';

    const group: Prisma.UserWhereInput =
      searchParams.get('group') === 'team'
        ? { role: { in: [...STAFF_ROLES] } }
        : { role: 'customer' };
    const where: Prisma.UserWhereInput = {
      ...group,
      ...(USER_STATUSES.includes(status) ? { status } : {}),
      ...(q ? { OR: [{ name: { contains: q } }, { email: { contains: q } }] } : {}),
    };

    const [users, matching, statusCounts] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          avatar: true,
          role: true,
          status: true,
          createdAt: true,
          lastLogin: true,
        },
      }),
      prisma.user.count({ where }),
      prisma.user.groupBy({ by: ['status'], where: group, _count: true }),
    ]);

    // Totals are summed by the database, for the users on this page only.
    const orderStats = await prisma.order.groupBy({
      by: ['userId'],
      where: { userId: { in: users.map((u) => u.id) } },
      _count: true,
      _sum: { total: true },
    });
    const statsMap = new Map(orderStats.map((s) => [s.userId, s]));
    const countOf = (value: string) =>
      statusCounts.find((s) => s.status === value)?._count ?? 0;

    return NextResponse.json({
      success: true,
      users: users.map((user) => ({
        ...user,
        phone: user.phone || '',
        orders: statsMap.get(user.id)?._count ?? 0,
        totalSpent: statsMap.get(user.id)?._sum.total ?? 0,
      })),
      page,
      totalPages: Math.max(1, Math.ceil(matching / PAGE_SIZE)),
      counts: {
        total: statusCounts.reduce((sum, s) => sum + s._count, 0),
        active: countOf('active'),
        blocked: countOf('blocked'),
      },
    });
  } catch (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch users' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const admin = await requirePermission('users:manage');
    if (!admin) {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    const { id, status, role } = await request.json();

    if (typeof id !== 'string' || !id) {
      return NextResponse.json({ success: false, message: 'User ID required' }, { status: 400 });
    }
    if (status === undefined && role === undefined) {
      return NextResponse.json({ success: false, message: 'Nothing to update' }, { status: 400 });
    }
    if (status !== undefined && !USER_STATUSES.includes(status)) {
      return NextResponse.json({ success: false, message: 'Invalid user status' }, { status: 400 });
    }
    if (role !== undefined && !ASSIGNABLE_ROLES.includes(role)) {
      return NextResponse.json({ success: false, message: 'Invalid role' }, { status: 400 });
    }
    // Also guarantees the store always keeps at least one working admin.
    if (id === admin.userId) {
      return NextResponse.json(
        { success: false, message: 'You cannot change your own access' },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
    }

    await prisma.user.update({ where: { id }, data: { status, role } });
    invalidateUserSession(id);

    return NextResponse.json({ success: true, message: 'User updated' });
  } catch (error) {
    console.error('Error updating user:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update user' },
      { status: 500 }
    );
  }
}
