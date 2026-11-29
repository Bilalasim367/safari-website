import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const apply = process.argv.includes('--apply');
  const where: any = { type: 'Attar', NOT: { size: '5ml' } };
  const rows = await prisma.product.findMany({ where, select: { id: true, name: true, size: true, sizesAvailable: true, price50mlOnline: true, price50mlPhysical: true, sizePrices: true } });
  console.log('rows', rows.length);
  console.log(rows.slice(0, 10).map(r => ({ name: r.name, size: r.size, sizesAvailable: r.sizesAvailable, price50mlOnline: r.price50mlOnline })));
  if (!apply) { console.log('dry-run'); return; }
  let changed = 0;
  for (const r of rows) {
    let sizePrices = r.sizePrices;
    try {
      const arr = JSON.parse(r.sizePrices || '[]');
      if (Array.isArray(arr)) sizePrices = JSON.stringify(arr.filter((e: any) => String(e?.size).toLowerCase() !== '50ml'));
    } catch {}
    await prisma.product.update({
      where: { id: r.id },
      data: { sizesAvailable: '12ml', price50mlOnline: null, price50mlPhysical: null, sizePrices },
    });
    changed++;
  }
  console.log('updated', changed);
}
main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
