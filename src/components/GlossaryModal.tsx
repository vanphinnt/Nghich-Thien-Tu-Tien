import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Search, X } from 'lucide-react';
import {
  GLOSSARY_CATEGORIES,
  GLOSSARY_ENTRIES,
  type GlossaryCategoryId,
  filterGlossaryEntries,
} from '../data/glossaryData';

interface GlossaryModalProps {
  open: boolean;
  onClose: () => void;
}

export const GlossaryModal: React.FC<GlossaryModalProps> = ({ open, onClose }) => {
  const [category, setCategory] = useState<GlossaryCategoryId>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filtered = useMemo(
    () => filterGlossaryEntries(GLOSSARY_ENTRIES, category, query),
    [category, query]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Từ điển thuật ngữ và chữ viết tắt"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#a87f31]/65 bg-[#12161b] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#2e3b46] bg-[#161c22] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <BookOpen className="h-5 w-5 shrink-0 text-[#f2d99b]" />
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-bold text-[#f2d99b] sm:text-lg">
                Thuật Ngữ & Giải Thích Ký Hiệu
              </h2>
              <p className="truncate text-[11px] text-[#9aa6b2]">
                Tra cứu {GLOSSARY_ENTRIES.length} từ viết tắt, chỉ số và cơ chế trong game
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng từ điển thuật ngữ"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#3a4a57] bg-[#0c0f12] text-[#c3cdd6] transition-colors hover:border-[#d4a853] hover:text-[#f2d99b]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Categories */}
        <div className="space-y-2.5 border-b border-[#24303a] bg-[#0f1419] px-4 py-3 sm:px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7d8d9b]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm HP, LT, CH, KĐ, Đan Độc, 72×..."
              className="h-10 w-full rounded-lg border border-[#3a4a57] bg-[#0c0f12] pr-9 pl-9 text-xs text-[#ede4d3] placeholder:text-[#6f7f8c] focus:border-[#d4a853] focus:outline-none sm:text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Xóa từ khóa"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#7d8d9b] hover:text-[#ede4d3]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {GLOSSARY_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              const count =
                cat.id === 'all'
                  ? GLOSSARY_ENTRIES.length
                  : GLOSSARY_ENTRIES.filter((e) => e.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'border-[#d4a853] bg-[#d4a853]/18 text-[#f2d99b]'
                      : 'border-[#2e3b46] bg-[#141a20] text-[#b4c0ca] hover:border-[#6e7e8c]'
                  }`}
                >
                  {cat.label}{' '}
                  <span className="ml-0.5 text-[10px] opacity-75 font-tabular">({count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Entries list */}
        <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#9aa6b2]">
              Không tìm thấy thuật ngữ phù hợp với &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {filtered.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-[#2e3b46] bg-[#161c22]/85 p-3"
                >
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="rounded border border-[#d4a853]/55 bg-[#251f16] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#f2d99b]">
                      {entry.abbr}
                    </span>
                    <span className="text-xs font-semibold text-[#f4ecdd]">{entry.fullName}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#c3cdd6]">
                    {entry.summary}
                  </p>
                  {entry.example && (
                    <div className="mt-1.5 rounded bg-[#0c0f12]/70 px-2 py-1 text-[10px] text-[#7ee3c7]">
                      Ví dụ: {entry.example}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
