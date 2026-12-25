import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyToken } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { normalizeGender, normalizeType } from "@/lib/normalize";
import { cookies } from "next/headers";
import { revalidateCatalog } from "@/lib/revalidate-storefront";
import { PUBLIC_PRODUCT_SELECT } from "@/lib/public-product";

function jsonOrUndefined(val: unknown): string | undefined {
  if (val === undefined || val === null) return undefined;
  if (typeof val === "string") return val;
  return JSON.stringify(val);
}

async function getAuth() {
  const cookieStore = await cookies();
  const token = cookieStore.get("access_token")?.value;
  if (!token) return null;
  return verifyToken(token);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const product = await prisma.product.findUnique({
      where: { id },
      select: PUBLIC_PRODUCT_SELECT,
    });

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json(product);
  } catch (error) {
    console.error("Error fetching product:", error);
    return NextResponse.json({ error: "Failed to fetch product" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuth();
    if (!auth || !can(auth.role, "catalog:write")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    // Find category by slug if provided
    let categoryId = undefined;
    if (body.categorySlug) {
      const category = await prisma.category.findUnique({
        where: { slug: body.categorySlug }
      });
      categoryId = category?.id;
    }

    const product = await prisma.product.update({
      where: { id },
      data: {
        name: body.name,
        slug: body.slug,
        description: body.description,
        price: body.price,
        originalPrice: body.originalPrice,
        image: body.image,
        images: jsonOrUndefined(body.images),
        categoryId: categoryId ?? null,
        size: body.size,
        sizePrices: jsonOrUndefined(body.sizePrices),
        fragranceFamily: body.fragranceFamily,
        notesTop: jsonOrUndefined(body.notesTop),
        notesHeart: jsonOrUndefined(body.notesHeart),
        notesBase: jsonOrUndefined(body.notesBase),
        inStock: body.inStock,
        isBestseller: body.isBestseller,
        isNew: body.isNew,
        gender: body.gender ? normalizeGender(body.gender) : undefined,
        type: body.type ? normalizeType(body.type) : undefined,
      },
      include: { category: true },
    });

    revalidateCatalog();
    return NextResponse.json(product);
  } catch (error) {
    console.error("Error updating product:", error);
    return NextResponse.json({ error: "Failed to update product" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuth();
    if (!auth || !can(auth.role, "catalog:write")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    await prisma.product.delete({ where: { id } });

    revalidateCatalog();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting product:", error);
    return NextResponse.json({ error: "Failed to delete product" }, { status: 500 });
  }
}