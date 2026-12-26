import React, { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import type { ItemDef, Rarity } from '../types/game';
import {
  SHOP_PRICE_FILTER_OPTIONS,
  SHOP_RARITY_FILTER_OPTIONS,
  SHOP_SORT_OPTIONS,
  filterAndSortShopEntries,
  getVisibleShopCategories,
  type ShopCategoryId,
  type ShopPriceRange,
  type ShopSortMode,
} from '../utils/shopCategories';

interface ShopCatalogBrowserProps<T> {
  entries: T[];
  getItem: (entry: T) => ItemDef | undefined;
  getPrice: (entry: T, item: ItemDef) => number;
  getKey: (entry: T) => string;
  renderItem: (entry: T, item: ItemDef, price: number) => React.ReactNode;
  priceUnitLabel?: string;
  searchPlaceholder?: string;
  maxListClassName?: string;
  listClassName?: string;
  emptyMessage?: string;
  compact?: boolean;
}

export function ShopCatalogBrowser<T>({
  entries,
  getItem,
  getPrice,
  getKey,
  renderItem,
  priceUnitLabel = 'LT',
  searchPlaceholder = 'Tìm vật phẩm, nguyên tố...',
  maxListClassName = 'max-h-[26rem]',
  listClassName = 'space-y-2',
  emptyMessage = 'Không có vật phẩm phù hợp bộ lọc.',
  compact = false,
}: ShopCatalogBrowserProps<T>) {
  const [category, setCategory] = useState<ShopCategoryId>('all');
  const [search, setSearch] = useState('');
  const [rarity, setRarity] = useState<'all' | Rarity>('all');
  const [priceRange, setPriceRange] = useState<ShopPriceRange>('all');
  const [sortMode, setSortMode] = useState<ShopSortMode>('default');
  const [showFilters, setShowFilters] = useState(false);

  const categories = useMemo(
    () => getVisibleShopCategories(entries, getItem),
    [entries, getItem]
  );

  const effectiveCategory: ShopCategoryId = useMemo(() => {
    if (category === 'all') return 'all';
    return categories.some((c) => c.meta.id === category) ? category : 'all';
  }, [category, categories]);

  const availableRarities = useMemo(() => {
    const present = new Set<Rarity>();
    for (const e of entries) {
      const it = getItem(e);
      if (it) present.add(it.rarity);
    }
    return SHOP_RARITY_FILTER_OPTIONS.filter(
      (opt) => opt.id === 'all' || present.has(opt.id)
    );
  }, [entries, getItem]);

  const hasMeaningfulPriceRange = useMemo(() => {
    const prices = entries
      .map((e) => {
        const it = getItem(e);
        return it ? getPrice(e, it) : 0;
      })
      .filter((p) => p > 0);
    if (prices.length <= 1) return false;
    return Math.max(...prices) - Math.min(...prices) >= 120;
  }, [entries, getItem, getPrice]);

  const filtered = useMemo(
    () =>
      filterAndSortShopEntries(entries, {
        getItem,
        getPrice,
        category: effectiveCategory,
        search,
        rarity,
        priceRange: hasMeaningfulPriceRange ? priceRange : 'all',
        sortMode,
      }),
    [entries, getItem, getPrice, effectiveCategory, search, rarity, priceRange, hasMeaningfulPriceRange, sortMode]
  );

  const hasActiveFilter =
    search.trim().length > 0 ||
    rarity !== 'all' ||
    (hasMeaningfulPriceRange && priceRange !== 'all') ||
    sortMode !== 'default';

  const resetFilters = () => {
    setSearch('');
    setRarity('all');
    setPriceRange('all');
    setSortMode('default');
  };

  return (
    <div className="space-y-2.5">
      {/* Category tabs (auto-hidden when empty) */}
      {categories.length > 2 && (
        <div
          role="tablist"
          aria-label="Danh mục cửa hàng"
          className="flex max-w-full items-center gap-1 overflow-x-auto pb-0.5"
        >
          {categories.map(({ meta, count }) => {
            const active = meta.id === effectiveCategory;
            return (
              <button
                key={meta.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={meta.description}
                onClick={() => setCategory(meta.id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'border-[#d4a853] bg-[#2a2115] text-[#f2d99b]'
                    : 'border-[#3b4651]/70 bg-[#0c0b09]/70 text-[#9aa6b2] hover:border-[#a87f31]/60 hover:text-[#ede4d3]'
                }`}
              >
                <span>{compact ? meta.shortLabel : meta.label}</span>
                <span className={`font-mono text-[10px] font-tabular ${active ? 'text-[#4fd1b0]' : 'text-[#6f7b86]'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Search bar & filter toggle */}
      <div className="flex items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9d8e76]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-9 w-full rounded-lg border border-[#574534]/60 bg-[#0c0b09] pr-7 pl-8 text-xs text-[#ede4d3] placeholder:text-[#786b58] focus:border-[#d4a853] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute top-1/2 right-2 -translate-y-1/2 text-[#9d8e76] hover:text-[#ede4d3]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowFilters((p) => !p)}
          aria-expanded={showFilters}
          className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
            showFilters || hasActiveFilter
              ? 'border-[#d4a853]/75 bg-[#2a2115] text-[#f2d99b]'
              : 'border-[#574534]/60 bg-[#0c0b09] text-[#c8ba9f] hover:border-[#a87f31]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Lọc</span>
        </button>
      </div>

      {/* Collapsible filter & sort row */}
      {showFilters && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#3a454f]/70 bg-[#0c0f12]/80 p-2 text-[11px]">
          {availableRarities.length > 2 && (
            <select
              value={rarity}
              onChange={(e) => setRarity(e.target.value as 'all' | Rarity)}
              aria-label="Lọc theo phẩm chất"
              className="h-8 min-w-0 rounded-md border border-[#574534]/60 bg-[#12161b] px-2 text-[11px] text-[#ede4d3] focus:border-[#d4a853] focus:outline-none"
            >
              {availableRarities.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          )}

          {hasMeaningfulPriceRange && (
            <select
              value={priceRange}
              onChange={(e) => setPriceRange(e.target.value as ShopPriceRange)}
              aria-label="Lọc theo mức giá"
              className="h-8 min-w-0 rounded-md border border-[#574534]/60 bg-[#12161b] px-2 text-[11px] text-[#ede4d3] focus:border-[#d4a853] focus:outline-none"
            >
              {SHOP_PRICE_FILTER_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === 'all' ? p.label : `${p.label} ${priceUnitLabel}`}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as ShopSortMode)}
            aria-label="Sắp xếp hàng hóa"
            className="h-8 min-w-0 rounded-md border border-[#574534]/60 bg-[#12161b] px-2 text-[11px] text-[#ede4d3] focus:border-[#d4a853] focus:outline-none"
          >
            {SHOP_SORT_OPTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-8 rounded-md px-2 text-[11px] font-medium text-[#7ee3c7] hover:underline"
            >
              Đặt lại
            </button>
          )}
        </div>
      )}

      {/* Results list */}
      <div className={`${maxListClassName} overflow-y-auto pr-1 ${listClassName}`}>
        {filtered.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#3b4651] py-8 text-center text-xs text-[#9d8e76]">
            {emptyMessage}
          </div>
        ) : (
          filtered.map((entry) => {
            const item = getItem(entry);
            if (!item) return null;
            const price = getPrice(entry, item);
            return <React.Fragment key={getKey(entry)}>{renderItem(entry, item, price)}</React.Fragment>;
          })
        )}
      </div>
    </div>
  );
}
