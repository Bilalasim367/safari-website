import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type Row = {
  id: string;
  name: string;
  slug: string;
  type: string | null;
  size: string | null;
  sizesAvailable: string | null;
  sizePrices: string | null;
  price: number;
  price3mlPhysical: number | null;
  price6mlPhysical: number | null;
  price12mlPhysical: number | null;
  price50mlPhysical: number | null;
  price3mlOnline: number | null;
  price6mlOnline: number | null;
  price12mlOnline: number | null;
  price50mlOnline: number | null;
  isActive: boolean;
};

function normalizeSize(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, '');
}

function isTester(p: Row) {
  const hay = `${p.name} ${p.slug} ${p.size || ''}`.toLowerCase();
  return hay.includes('tester') || normalizeSize(p.size || '') === '5ml';
}

function cleanSizePrices(raw: string | null, allowed: string[]) {
  let arr: Array<Record<string, unknown>> = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed.filter((e) => e && typeof e === 'object') as Array<Record<string, unknown>>;
    } catch {
      arr = [];
    }
  }
  const bySize = new Map<string, Record<string, unknown>>();
  for (const e of arr) {
    const s = normalizeSize(String(e.size || ''));
    if (allowed.includes(s) && !bySize.has(s)) bySize.set(s, { ...e, size: s });
  }
  // Keep only allowed entries; do not invent fake prices.
  return JSON.stringify(allowed.map((s) => bySize.get(s) || { size: s, price: 0 }));
}

async function main() {
  const apply = process.argv.includes('--apply');
  const products = (await prisma.product.findMany({
    select: {
      id: true, name: true, slug: true, type: true, size: true, sizesAvailable: true, sizePrices: true,
      price: true, price3mlPhysical: true, price6mlPhysical: true, price12mlPhysical: true, price50mlPhysical: true,
      price3mlOnline: true, price6mlOnline: true, price12mlOnline: true, price50mlOnline: true, isActive: true,
    },
  })) as Row[];

  const report: Array<Record<string, unknown>> = [];
  let changed = 0;

  for (const p of products) {
    const tester = isTester(p);
    const data: Record<string, unknown> = {};

    // Always remove 3ml/6ml
    if (p.price3mlPhysical != null) data.price3mlPhysical = null;
    if (p.price6mlPhysical != null) data.price6mlPhysical = null;
    if (p.price3mlOnline != null) data.price3mlOnline = null;
    if (p.price6mlOnline != null) data.price6mlOnline = null;

    if (tester) {
      // Tester boxes: preserve 5ml, clean legacy fields
      const allowed = ['5ml'];
      if (normalizeSize(p.size || '') !== '5ml') data.size = '5ml';
      const sa = '5ml';
      if ((p.sizesAvailable || '') !== sa) data.sizesAvailable = sa;
      const sp = cleanSizePrices(p.sizePrices, allowed);
      if ((p.sizePrices || '') !== sp) data.sizePrices = sp;
      if (p.price12mlPhysical != null) data.price12mlPhysical = null;
      if (p.price12mlOnline != null) data.price12mlOnline = null;
      if (p.price50mlPhysical != null) data.price50mlPhysical = null;
      if (p.price50mlOnline != null) data.price50mlOnline = null;
      // Keep type as Attar for tester boxes unless already something else intentional; normalize to Attar.
      if ((p.type || '') !== 'Attar') data.type = 'Attar';
    } else {
      // All other local products become Attar. Attars get 12ml default + optional 50ml toggle.
      const allowed = ['12ml', '50ml'];
      if ((p.type || '') !== 'Attar') data.type = 'Attar';
      if (normalizeSize(p.size || '') !== '12ml') data.size = '12ml';
      const sa = '12ml,50ml';
      if ((p.sizesAvailable || '') !== sa) data.sizesAvailable = sa;
      const sp = cleanSizePrices(p.sizePrices, allowed);
      if ((p.sizePrices || '') !== sp) data.sizePrices = sp;
      // Keep 12ml/50ml online prices if present; do not fabricate. Base price stays as-is.
    }

    if (Object.keys(data).length > 0) {
      changed++;
      report.push({
        id: p.id,
        name: p.name,
        from: { type: p.type, size: p.size, sizesAvailable: p.sizesAvailable, p3: p.price3mlOnline, p6: p.price6mlOnline, p12: p.price12mlOnline, p50: p.price50mlOnline },
        to: data,
        tester,
      });
      if (apply) await prisma.product.update({ where: { id: p.id }, data });
    }
  }

  console.log(apply ? 'APPLIED' : 'DRY_RUN', { changed, total: products.length });
  for (const r of report.slice(0, 40)) console.log(JSON.stringify(r));
  if (report.length > 40) console.log(`... and ${report.length - 40} more`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
