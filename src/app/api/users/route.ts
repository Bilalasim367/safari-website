import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyToken } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { cookies } from "next/headers";

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("access_token")?.value;
    const auth = token ? await verifyToken(token) : null;
    if (!auth || !can(auth.role, "users:manage")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    const where: Record<string, unknown> = { role: "customer" };
    if (status) where.status = status;

    const [users, orderGroups] = await Promise.all([
      prisma.user.findMany({
        where,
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
        orderBy: { createdAt: "desc" },
      }),
      prisma.order.groupBy({
        by: ["userId"],
        _count: true,
      }),
    ]);

    const countMap = new Map(
      orderGroups.filter((g) => g.userId).map((g) => [g.userId as string, g._count])
    );

    const result = users.map((user) => ({
      ...user,
      orders: countMap.get(user.id) ?? 0,
      totalSpent: 0,
    }));

    return NextResponse.json(result);
  } catch (error) {
    console.error("Error fetching users:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}