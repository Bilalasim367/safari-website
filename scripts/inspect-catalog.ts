import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const perfumes = await prisma.product.findMany({
    where: { type: 'Perfume' },
    select: { id: true, name: true, slug: true, size: true, sizesAvailable: true, price: true, isActive: true, impressionOf: true },
    orderBy: { name: 'asc' },
  });
  console.log('===PERFUMES===');
  console.log(JSON.stringify(perfumes, null, 2));

  const testers = await prisma.product.findMany({
    where: { OR: [{ size: '5ml' }, { name: { contains: 'Tester' } }, { slug: { contains: 'tester' } }] },
    select: { id: true, name: true, type: true, size: true, sizesAvailable: true, isActive: true, slug: true, price: true },
    orderBy: { name: 'asc' },
  });
  console.log('===TESTERS===');
  console.log(JSON.stringify(testers, null, 2));

  const bundles = await prisma.bundle.findMany({
    include: { items: { include: { product: { select: { id: true, name: true, type: true, size: true, slug: true } } } } },
    orderBy: { name: 'asc' },
  });
  console.log('===BUNDLES===');
  console.log(JSON.stringify(bundles, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
