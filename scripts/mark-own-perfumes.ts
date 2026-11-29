import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const OWN_PERFUME_NAMES = [
  'GREEN GARNET',
  'BLUE GARNET',
  'BULENT',
  'OUD EMRE',
  'SAFARI DUSK',
  'SERCAN',
  'CIHAN RED',
  'CIHAN BLACK',
  'BORAN 07',
  'ONYX GREEN',
];

async function main() {
  const apply = process.argv.includes('--apply');
  const products = await prisma.product.findMany({
    select: { id: true, name: true, slug: true, type: true, size: true, sizesAvailable: true, sizePrices: true, price12mlOnline: true, price50mlOnline: true, isActive: true },
  });

  const matches = products.filter((p) => OWN_PERFUME_NAMES.includes(p.name.trim().toUpperCase()));
  console.log(`Matched ${matches.length}/${OWN_PERFUME_NAMES.length}`);
  for (const p of matches) {
    console.log(`- ${p.name} | ${p.type} | ${p.size} | ${p.sizesAvailable} | p12=${p.price12mlOnline} p50=${p.price50mlOnline} | active=${p.isActive}`);
  }
  const missing = OWN_PERFUME_NAMES.filter((n) => !matches.some((p) => p.name.trim().toUpperCase() === n));
  if (missing.length) console.log('Missing:', missing);

  if (!apply) {
    console.log('Dry run. Pass --apply to update.');
    return;
  }

  for (const p of matches) {
    await prisma.product.update({
      where: { id: p.id },
      data: {
        type: 'Perfume',
        size: '50ml',
        sizesAvailable: '50ml',
        price12mlPhysical: null,
        price12mlOnline: null,
        // Keep 50ml price if present; do not fabricate.
        sizePrices: JSON.stringify([{ size: '50ml', price: p.price50mlOnline ?? 0 }]),
      },
    });
    console.log(`Updated: ${p.name}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
