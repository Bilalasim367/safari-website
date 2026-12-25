import Link from 'next/link';

const FILTERS = {
  genders: ['men', 'women', 'unisex'],
  productTypes: ['attar', 'perfume'],
};

interface SearchParams {
  category?: string;
  fragranceFamily?: string;
  minPrice?: string;
  maxPrice?: string;
  page?: string;
  sort?: string;
  type?: string;
  collection?: string;
  gender?: string;
  isBestseller?: string;
  isNew?: string;
  isHot?: string;
  own?: string;
}

export function FilterSection({
  title,
  options,
  labels,
  selected,
  paramKey,
  priceRanges,
  currentParams,
  headingClassName,
  rowClassName,
}: {
  title: string;
  options: string[];
  /** Text to show when it differs from the option's own value. */
  labels?: Record<string, string>;
  selected: string[];
  paramKey: string;
  priceRanges?: { label: string; min: number; max: number }[];
  currentParams: SearchParams;
  headingClassName?: string;
  rowClassName?: string;
}) {
  const buildHref = (option: string, isSelected: boolean) => {
    const sp = new URLSearchParams();
    for (const [key, val] of Object.entries(currentParams)) {
      if (!val || key === paramKey || key === 'page') continue;
      if (paramKey === 'price' && (key === 'minPrice' || key === 'maxPrice')) continue;
      sp.set(key, val);
    }

    if (paramKey === 'price' && priceRanges) {
      if (isSelected) return sp.size > 0 ? `/shop?${sp}` : '/shop';
      const range = priceRanges.find((r) => r.label === option);
      const newMin = range?.min ?? '';
      const newMax = range?.max === Infinity ? '' : range?.max ?? '';
      if (newMin !== '') sp.set('minPrice', String(newMin));
      if (newMax) sp.set('maxPrice', String(newMax));
      return `/shop?${sp.toString()}`;
    }

    const newSelected = isSelected
      ? selected.filter((s) => s !== option)
      : [...selected, option];

    if (newSelected.length === 0) {
      sp.delete(paramKey);
    } else {
      sp.set(paramKey, newSelected.join(','));
    }

    const qs = sp.toString();
    return qs ? `/shop?${qs}` : '/shop';
  };

  // Nothing to choose from until the admin adds some.
  if (options.length === 0) return null;

  return (
    <div className="mb-8">
      <h3 className={headingClassName ?? 'text-foreground text-xs font-bold uppercase tracking-[0.2em] mb-4'}>{title}</h3>
      <div className="space-y-3">
        {options.map((option) => {
          const isSelected = selected.includes(option);
          const href = buildHref(option, isSelected);

          return (
            <Link key={option} href={href} className={`flex items-center gap-3 group ${rowClassName ?? ''}`} prefetch={false}>
              <span
                className={`w-4 h-4 border flex items-center justify-center ${
                  isSelected
                    ? 'bg-foreground border-foreground'
                    : 'border-input'
                }`}
              >
                {isSelected && (
                  <svg className="w-3 h-3 text-background" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </span>
              <span className="text-muted-foreground group-hover:text-foreground transition-colors text-sm">
                {labels?.[option] ?? option.charAt(0).toUpperCase() + option.slice(1)}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export default FILTERS;
