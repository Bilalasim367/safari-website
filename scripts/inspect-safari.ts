import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const own = await prisma.product.findMany({
    where: { OR: [{ name: { contains: 'Safari' } }, { slug: { contains: 'safari' } }] },
    select: { id: true, name: true, type: true, size: true, isActive: true, slug: true, impressionOf: true },
    orderBy: { name: 'asc' },
  });
  console.log('OWN', JSON.stringify(own, null, 2));
  const perfumeNames = await prisma.product.findMany({
    where: { type: 'Perfume', isActive: true },
    select: { name: true, slug: true, impressionOf: true },
    orderBy: { name: 'asc' },
  });
  console.log('PERFUME_COUNT', perfumeNames.length);
  for (const p of perfumeNames) console.log(p.name + ' | ' + (p.impressionOf || ''));
}
main().catch(e=>{console.error(e); process.exit(1)}).finally(()=>prisma.$disconnect());
