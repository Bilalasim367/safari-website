import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const products = await prisma.product.findMany({
    select: {
      id: true,
      name: true,
      type: true,
      size: true,
      sizesAvailable: true,
      sizePrices: true,
      price3mlPhysical: true,
      price6mlPhysical: true,
      price12mlPhysical: true,
      price50mlPhysical: true,
      price3mlOnline: true,
      price6mlOnline: true,
      price12mlOnline: true,
      price50mlOnline: true,
    },
  });

  console.log('TOTAL', products.length);
  const attars = products.filter((p) => (p.type || '').toLowerCase() === 'attar');
  const perfumes = products.filter((p) => (p.type || '').toLowerCase() === 'perfume');
  console.log('ATTARS', attars.length, 'PERFUMES', perfumes.length);

  const badAttarSize = attars.filter((p) => (p.size || '').toLowerCase() !== '12ml');
  console.log('ATTAR_NOT_12ML', badAttarSize.length);
  for (const p of badAttarSize.slice(0, 30)) {
    console.log(' BAD_ATTAR_SIZE', p.type, '|', p.size, '|', p.sizesAvailable, '|', p.name);
  }

  const attarHas50 = attars.filter(
    (p) =>
      /(^|\D)50\s*ml/i.test(p.sizesAvailable || '') ||
      /"size"\s*:\s*"50\s*ml"/i.test(p.sizePrices || '') ||
      p.price50mlPhysical != null ||
      p.price50mlOnline != null ||
      (p.size || '').toLowerCase() === '50ml'
  );
  console.log('ATTAR_HAS_50ML', attarHas50.length);
  for (const p of attarHas50.slice(0, 30)) {
    console.log(
      ' ATTAR_50',
      p.size,
      '|',
      p.sizesAvailable,
      '|',
      p.price50mlOnline,
      '|',
      p.name
    );
  }

  const has3or6 = products.filter(
    (p) =>
      /(^|\D)3\s*ml/i.test(p.sizesAvailable || '') ||
      /(^|\D)6\s*ml/i.test(p.sizesAvailable || '') ||
      /"size"\s*:\s*"3\s*ml"/i.test(p.sizePrices || '') ||
      /"size"\s*:\s*"6\s*ml"/i.test(p.sizePrices || '') ||
      p.price3mlPhysical != null ||
      p.price6mlPhysical != null ||
      p.price3mlOnline != null ||
      p.price6mlOnline != null ||
      ['3ml', '6ml', '4ml'].includes((p.size || '').toLowerCase())
  );
  console.log('HAS_3ML_OR_6ML', has3or6.length);
  for (const p of has3or6.slice(0, 30)) {
    console.log(
      ' HAS3_6',
      p.type,
      '|',
      p.size,
      '|',
      p.sizesAvailable,
      '|',
      p.price3mlOnline,
      p.price6mlOnline,
      '|',
      p.name
    );
  }

  const sizeDist = new Map<string, number>();
  for (const p of products) {
    const k = (p.size || '<empty>').toLowerCase();
    sizeDist.set(k, (sizeDist.get(k) || 0) + 1);
  }
  console.log(
    'SIZE_DIST',
    [...sizeDist.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(', ')
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
