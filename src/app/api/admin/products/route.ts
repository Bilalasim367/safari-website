import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import prisma from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { cookies } from 'next/headers';
import { defaultSizeForType } from '@/lib/normalize';
import { resolveOnlinePrices } from '@/lib/size-pricing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function getAuth() {
  const cookieStore = await cookies();
  const token = cookieStore.get('access_token')?.value;
  if (!token) return null;
  const auth = await verifyToken(token);
  if (!auth || auth.role !== 'admin') return null;
  return auth;
}

export async function GET() {
  try {
    const auth = await getAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          image: true,
          categorySlug: true,
          inStock: true,
          isBestseller: true,
          isNew: true,
        },
      }),
      prisma.product.count(),
    ]);

    return NextResponse.json({ products, total }, {
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      }
    });
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { name, slug, price, image, categorySlug, size, description, inStock, isBestseller, isNew } = body;

    if (!name || !slug || !price) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const product = await prisma.product.create({
      data: {
        name,
        slug,
        description: description || `${name} - Luxury fragrance`,
        price: parseFloat(price),
        image: image || '',
        images: JSON.stringify(image ? [image] : []),
        categorySlug: categorySlug?.toLowerCase() || 'men',
        size: size || defaultSizeForType(undefined),
        sizePrices: JSON.stringify([]),
        // Storefront pricing reads only the online columns — never leave a
        // product without at least one, or it renders "Unavailable".
        ...resolveOnlinePrices({
          price: parseFloat(price),
          size: size || defaultSizeForType(undefined),
        }),
        inStock: inStock ?? true,
        isBestseller: isBestseller ?? false,
        isNew: isNew ?? false,
        notesTop: '[]',
        notesHeart: '[]',
        notesBase: '[]',
      },
    });

    revalidateTag('shop-products', 'max');
    revalidateTag('shop-products', { expire: 0 });
    revalidatePath('/', 'layout');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/shop/[slug]', 'page');
    revalidatePath('/collections');
    return NextResponse.json({ success: true, product: { id: product.id, name: product.name } });
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await getAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { id, ...data } = body;

    if (!id) {
      return NextResponse.json({ error: 'Product ID required' }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {};
    if (data.name) updateData.name = data.name;
    if (data.slug) updateData.slug = data.slug;
    if (data.price) updateData.price = parseFloat(data.price);
    if (data.image) updateData.image = data.image;
    if (data.description) updateData.description = data.description;
    if (data.categorySlug) updateData.categorySlug = data.categorySlug.toLowerCase();
    if (data.inStock !== undefined) updateData.inStock = data.inStock;
    if (data.isBestseller !== undefined) updateData.isBestseller = data.isBestseller;
    if (data.isNew !== undefined) updateData.isNew = data.isNew;
    if (data.price) {
      const parsed = parseFloat(data.price);
      // Price the volume this product actually sells: use the incoming
      // type/size when given, otherwise the product's stored ones — guessing
      // 12ml for a 50ml perfume would quote the wrong number.
      const existing = await prisma.product.findUnique({
        where: { id },
        select: { type: true, size: true },
      });
      const resolved = resolveOnlinePrices({
        price: parsed,
        type: data.type ?? existing?.type ?? null,
        size: data.size ?? existing?.size ?? null,
      });
      // Fill only what this update did not carry; never wipe a per-size price.
      for (const [key, value] of Object.entries(resolved)) {
        if (value !== null && updateData[key] === undefined) updateData[key] = value;
      }
    }

    await prisma.product.update({ where: { id }, data: updateData });

    revalidateTag('shop-products', 'max');
    revalidateTag('shop-products', { expire: 0 });
    revalidatePath('/', 'layout');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/shop/[slug]', 'page');
    revalidatePath('/collections');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await getAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Product ID required' }, { status: 400 });
    }

    await prisma.product.update({
      where: { id },
      data: { isActive: false },
    });

    revalidateTag('shop-products', 'max');
    revalidateTag('shop-products', { expire: 0 });
    revalidatePath('/', 'layout');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/shop/[slug]', 'page');
    revalidatePath('/collections');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}