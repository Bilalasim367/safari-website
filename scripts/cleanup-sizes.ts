import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type Row = {
  id: string;
  name: string;
  type: string | null;
  size: string | null;
  sizesAvailable: string | null;
  sizePrices: string | null;
  price3mlPhysical: number | null;
  price6mlPhysical: number | null;
  price12mlPhysical: number | null;
  price50mlPhysical: number | null;
  price3mlOnline: number | null;
  price6mlOnline: number | null;
  price12mlOnline: number | null;
  price50mlOnline: number | null;
};

function normalizeSize(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, '');
}

function canonicalSize(type: string | null | undefined) {
  return (type || '').toLowerCase() === 'perfume' ? '50ml' : '12ml';
}

function cleanSizesAvailable(raw: string | null, allowed: string[]) {
  const parts = (raw || '').split(',').map(normalizeSize).filter(Boolean);
  const kept = parts.filter((p) => allowed.includes(p));
  const uniq = [...new Set(kept.length ? kept : allowed)];
  return uniq.join(',');
}

function cleanSizePrices(raw: string | null, allowed: string[]) {
  if (!raw) return '[]';
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return '[]';
    const kept = arr.filter((e: unknown) => {
      if (!e || typeof e !== 'object') return false;
      const size = normalizeSize(String((e as { size?: unknown }).size || ''));
      return allowed.includes(size);
    });
    return JSON.stringify(kept);
  } catch {
    return '[]';
  }
}

async function main() {
  const apply = process.argv.includes('--apply');
  const products = (await prisma.product.findMany({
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
  })) as Row[];

  let changed = 0;
  const report: Array<Record<string, unknown>> = [];

  for (const p of products) {
    const isPerfume = (p.type || '').toLowerCase() === 'perfume';
    const allowed = [isPerfume ? '50ml' : '12ml'];
    const targetSize = canonicalSize(p.type);
    const data: Record<string, unknown> = {};

    if (normalizeSize(p.size || '') !== targetSize) data.size = targetSize;

    const newSA = cleanSizesAvailable(p.sizesAvailable, allowed);
    if ((p.sizesAvailable || '') !== newSA) data.sizesAvailable = newSA;

    const newSP = cleanSizePrices(p.sizePrices, allowed);
    if ((p.sizePrices || '') !== newSP) data.sizePrices = newSP;

    if (p.price3mlPhysical != null) data.price3mlPhysical = null;
    if (p.price6mlPhysical != null) data.price6mlPhysical = null;
    if (p.price3mlOnline != null) data.price3mlOnline = null;
    if (p.price6mlOnline != null) data.price6mlOnline = null;

    if (!isPerfume) {
      if (p.price50mlPhysical != null) data.price50mlPhysical = null;
      if (p.price50mlOnline != null) data.price50mlOnline = null;
    } else {
      if (p.price12mlPhysical != null) data.price12mlPhysical = null;
      if (p.price12mlOnline != null) data.price12mlOnline = null;
    }

    if (Object.keys(data).length) {
      changed++;
      report.push({
        name: p.name,
        type: p.type,
        from: {
          size: p.size,
          sizesAvailable: p.sizesAvailable,
          p3: p.price3mlOnline,
          p6: p.price6mlOnline,
          p12: p.price12mlOnline,
          p50: p.price50mlOnline,
        },
        to: data,
      });
      if (apply) await prisma.product.update({ where: { id: p.id }, data });
    }
  }

  console.log(apply ? 'APPLIED' : 'DRY_RUN', 'changed', changed, 'of', products.length);
  for (const r of report.slice(0, 60)) console.log(JSON.stringify(r));
  if (report.length > 60) console.log('... and', report.length - 60, 'more');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
