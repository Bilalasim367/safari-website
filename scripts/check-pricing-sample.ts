import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const attar = await prisma.product.findFirst({
    where: { type: 'Attar' },
    select: { name: true, type: true, size: true, price: true, price12mlOnline: true, price50mlOnline: true, sizesAvailable: true, sizePrices: true },
  });
  const perfume = await prisma.product.findFirst({
    where: { type: 'Perfume' },
    select: { name: true, type: true, size: true, price: true, price12mlOnline: true, price50mlOnline: true, sizesAvailable: true, sizePrices: true },
  });
  console.log('ATTAR', JSON.stringify(attar, null, 2));
  console.log('PERFUME', JSON.stringify(perfume, null, 2));
}
main().catch(console.error).finally(() => prisma.$disconnect());
