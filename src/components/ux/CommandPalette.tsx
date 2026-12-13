// [Prinsip: 26. How Might We (HMW)] - Alternatif navigasi berkecepatan tinggi melalui Command Palette (Cmd+K / Ctrl+K).
// [Prinsip: 36. Findability] - Pencarian global dengan algoritma fuzzy matching, riwayat pencarian lokal, sorotan kata kunci, dan filter multi-kategori.
// [Prinsip: 55. Hick's Law] - Opsi disaring berdasarkan izin akses peran aktif dan dikategorikan secara ringkas.

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  X,
  Clock,
  ArrowRight,
  CornerDownLeft,
  Star,
  Trash2,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import {
  APP_NAVIGATION_CATALOG,
  UX_TAXONOMY_LABELS,
  canAccessNavigationItem,
} from '@/data/uxTaxonomy';
import type { UxCategoryTaxonomy } from '@/types/ux';
import {
  buildHighlightSegments,
  clearRecentSearches,
  fuzzyMatchQuery,
  getRecentSearches,
  saveRecentSearch,
} from '@/utils/fuzzySearch';
import {
  fuzzySearchItemsAsync,
  type FuzzySearchScoredId,
} from '@/utils/computeWorkerClient';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDialogAccessibility } from '@/hooks/useDialogAccessibility';
import { uxTelemetryService } from '@/services/uxTelemetryService';
import { ModalPortal } from '@/components/common/ModalPortal';
import { cn } from '@/utils/cn';

const COMMAND_PALETTE_OPEN_EVENT = 'tibyan:open-command-palette';

export function openCommandPalette(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_OPEN_EVENT));
}

export const CommandPalette: React.FC = () => {
  const navigate = useNavigate();
  const { roles, activeInstitution, shellKind } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 120);
  const [selectedCategory, setSelectedCategory] = useState<'all' | UxCategoryTaxonomy>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [workerMatches, setWorkerMatches] = useState<{
    queryKey: string;
    matches: FuzzySearchScoredId[];
  } | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => {
          const next = !prev;
          if (next) {
            setRecentSearches(getRecentSearches());
            uxTelemetryService.trackEvent('command_palette_open', 'navigation', {
              trigger: 'keyboard_shortcut',
            });
          }
          return next;
        });
      }
    };

    const onCustomOpen = () => {
      setRecentSearches(getRecentSearches());
      setIsOpen(true);
      uxTelemetryService.trackEvent('command_palette_open', 'navigation', {
        trigger: 'button',
      });
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, onCustomOpen);
    return () => {
      window.removeEventListener('keydown', onGlobalKeyDown);
      window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, onCustomOpen);
    };
  }, []);

  const handleClose = () => {
    setIsOpen(false);
    setQuery('');
    setActiveIndex(0);
  };

  useDialogAccessibility({
    isOpen,
    onClose: handleClose,
    containerRef: dialogRef,
    initialFocusRef: inputRef,
  });

  // Saring katalog rute secara ketat menggunakan scopeResolver agar pengguna tidak melihat menu di luar kewenangannya
  const authorizedRoutes = useMemo(() => {
    return APP_NAVIGATION_CATALOG.filter((item) =>
      canAccessNavigationItem(item, roles, activeInstitution?.id, shellKind)
    );
  }, [roles, activeInstitution?.id, shellKind]);

  const availableCategories = useMemo(() => {
    const present = new Set<UxCategoryTaxonomy>();
    authorizedRoutes.forEach((item) => present.add(item.taxonomy));
    return Array.from(present).sort(
      (a, b) => UX_TAXONOMY_LABELS[a].order - UX_TAXONOMY_LABELS[b].order
    );
  }, [authorizedRoutes]);

  const baseRoutes = useMemo(() => {
    if (!isOpen) return [];
    return selectedCategory === 'all'
      ? authorizedRoutes
      : authorizedRoutes.filter((r) => r.taxonomy === selectedCategory);
  }, [isOpen, authorizedRoutes, selectedCategory]);

  const trimmedDebouncedQuery = debouncedQuery.trim();
  const workerSearchKey = `${selectedCategory}|${isAr ? 'ar' : 'id'}|${trimmedDebouncedQuery}`;

  useEffect(() => {
    if (!isOpen || !trimmedDebouncedQuery || typeof Worker === 'undefined') {
      return;
    }

    let cancelled = false;
    const candidates = baseRoutes.map((item) => {
      const title = isAr ? item.labelAr : item.labelId;
      const desc = isAr ? item.descriptionAr : item.descriptionId;
      return {
        id: item.path,
        haystack: `${title} ${desc} ${item.keywords.join(' ')} ${item.path}`,
        recommended: item.recommended,
      };
    });

    void fuzzySearchItemsAsync(trimmedDebouncedQuery, candidates)
      .then((matches) => {
        if (!cancelled) {
          setWorkerMatches({ queryKey: workerSearchKey, matches });
        }
      })
      .catch(() => {
        // Fallback sinkron ditangani oleh useMemo di bawah
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, trimmedDebouncedQuery, workerSearchKey, baseRoutes, isAr]);

  const results = useMemo(() => {
    if (!isOpen) return [];

    if (!trimmedDebouncedQuery) {
      return baseRoutes.map((item) => ({ item, score: item.recommended ? 10 : 1 }));
    }

    if (typeof Worker !== 'undefined' && workerMatches?.queryKey === workerSearchKey) {
      const routeByPath = new Map(baseRoutes.map((item) => [item.path, item]));
      return workerMatches.matches
        .map((matched) => {
          const item = routeByPath.get(matched.id);
          return item ? { item, score: matched.score } : null;
        })
        .filter((entry): entry is { item: (typeof baseRoutes)[number]; score: number } =>
          Boolean(entry)
        );
    }

    return baseRoutes
      .map((item) => {
        const title = isAr ? item.labelAr : item.labelId;
        const desc = isAr ? item.descriptionAr : item.descriptionId;
        const hay = `${title} ${desc} ${item.keywords.join(' ')} ${item.path}`;
        const match = fuzzyMatchQuery(trimmedDebouncedQuery, hay);
        return { item, score: match.matched ? match.score : 0 };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [isOpen, baseRoutes, trimmedDebouncedQuery, workerMatches, workerSearchKey, isAr]);

  useEffect(() => {
    setActiveIndex(0);
  }, [debouncedQuery, selectedCategory]);

  const handleNavigateToItem = (path: string) => {
    if (query.trim().length >= 2) {
      setRecentSearches(saveRecentSearch(query));
    }
    uxTelemetryService.trackEvent('command_palette_navigate', 'navigation', {
      targetPath: path,
      usedQuery: Boolean(query.trim()),
    });
    handleClose();
    navigate(path);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIndex]?.item ?? results[0]?.item;
      if (target) {
        handleNavigateToItem(target.path);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[130] flex items-start justify-center p-3 sm:p-6 pt-12 sm:pt-20 bg-black/50"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleClose();
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'البحث السريع في التطبيق' : 'Pencarian Cepat & Navigasi'}
          data-testid="command-palette-dialog"
          className="w-full max-w-2xl rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] overflow-hidden"
        >
          {/* Search Input Header */}
          <div className="p-4 border-b border-[var(--nx-hairline)] flex items-center gap-2.5">
            <Search aria-hidden="true" className="w-5 h-5 opacity-70 shrink-0" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              data-testid="command-palette-input"
              aria-label={isAr ? 'ابحث عن خدمة أو صفحة' : 'Cari modul, menu, atau layanan'}
              placeholder={
                isAr
                  ? 'ابحث عن خدمة، صفحة، أو إعداد... (مثال: إجازة، راتب)'
                  : 'Ketik layanan, halaman, atau kata kunci... (mis. cuti, slip gaji, P208)'
              }
              className="flex-1 min-h-[44px] bg-transparent text-sm text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/50 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={isAr ? 'مسح البحث' : 'Hapus kata kunci'}
                className="min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center hover:bg-[var(--nx-surface-soft)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label={isAr ? 'إغلاق البحث السريع' : 'Tutup Pencarian Cepat'}
              data-testid="command-palette-close"
              className="min-w-[44px] min-h-[44px] rounded-full border border-[var(--nx-hairline)] inline-flex items-center justify-center hover:bg-[var(--nx-surface-soft)] cursor-pointer"
            >
              <span className="text-[11px] font-semibold px-1.5">ESC</span>
            </button>
          </div>

          {/* Filter Kategori Multi-Domain */}
          <div className="px-4 py-2.5 border-b border-[var(--nx-hairline)] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={cn(
                'min-h-[36px] px-3.5 rounded-full text-xs font-semibold shrink-0 border transition-colors cursor-pointer',
                selectedCategory === 'all'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white border-transparent'
                  : 'bg-[var(--nx-surface)] text-[var(--nx-ink)] border-[var(--nx-hairline)] hover:bg-[var(--nx-field)]'
              )}
            >
              {isAr ? 'الكل' : 'Semua'}
            </button>
            {availableCategories.slice(0, 6).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={cn(
                  'min-h-[36px] px-3.5 rounded-full text-xs font-semibold shrink-0 border transition-colors cursor-pointer',
                  selectedCategory === cat
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white border-transparent'
                    : 'bg-[var(--nx-surface)] text-[var(--nx-ink)] border-[var(--nx-hairline)] hover:bg-[var(--nx-field)]'
                )}
              >
                {isAr ? UX_TAXONOMY_LABELS[cat].ar : UX_TAXONOMY_LABELS[cat].id}
              </button>
            ))}
          </div>

          {/* Riwayat Pencarian Lokal */}
          {!query.trim() && recentSearches.length > 0 && (
            <div className="px-4 py-2.5 border-b border-[var(--nx-hairline)] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium opacity-70">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {isAr ? 'عمليات البحث الأخيرة:' : 'Terakhir dicari:'}
                </span>
                {recentSearches.map((recent) => (
                  <button
                    key={recent}
                    type="button"
                    onClick={() => setQuery(recent)}
                    className="min-h-[32px] px-2.5 rounded-full bg-[var(--nx-field)] text-xs font-medium hover:underline cursor-pointer"
                  >
                    {recent}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  clearRecentSearches();
                  setRecentSearches([]);
                }}
                aria-label={isAr ? 'حذف سجل البحث' : 'Bersihkan riwayat pencarian'}
                className="inline-flex items-center gap-1 min-h-[32px] px-2 text-[11px] opacity-70 hover:opacity-100 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span>{isAr ? 'مسح' : 'Hapus'}</span>
              </button>
            </div>
          )}

          {/* Daftar Hasil Pencarian dengan Sorotan Kecocokan */}
          <div className="max-h-[55dvh] overflow-y-auto p-2 space-y-1" role="listbox">
            {results.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2">
                <p className="text-sm font-semibold">
                  {isAr ? 'لم يتم العثور على نتائج مطابقة' : 'Belum ada modul yang cocok'}
                </p>
                <p className="text-xs opacity-70">
                  {isAr
                    ? 'جرب كلمة مفتاحية أقصر أو اختر تصنيفاً آخر.'
                    : 'Coba kata kunci lebih singkat (mis. cuti, gaji, pegawai) atau ubah kategori.'}
                </p>
              </div>
            ) : (
              results.map(({ item }, idx) => {
                const label = isAr ? item.labelAr : item.labelId;
                const desc = isAr ? item.descriptionAr : item.descriptionId;
                const catLabel = isAr
                  ? UX_TAXONOMY_LABELS[item.taxonomy].ar
                  : UX_TAXONOMY_LABELS[item.taxonomy].id;
                const titleSegments = buildHighlightSegments(label, debouncedQuery);
                const isSelected = idx === activeIndex;

                return (
                  <button
                    key={item.path}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleNavigateToItem(item.path)}
                    data-testid={`command-item-${item.path === '/' ? 'home' : item.path.replace(/\//g, '-')}`}
                    className={cn(
                      'w-full min-h-[52px] px-3.5 py-2.5 rounded-[16px] text-start flex items-center justify-between gap-3 transition-colors cursor-pointer border',
                      isSelected
                        ? 'bg-[var(--nx-field)] border-[var(--nx-ink)]'
                        : 'bg-transparent border-transparent hover:bg-[var(--nx-surface-soft)]'
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold truncate">
                          {titleSegments.map((seg, sIdx) =>
                            seg.matched ? (
                              <mark
                                key={sIdx}
                                className="bg-transparent text-[var(--nx-ink)] underline decoration-2 underline-offset-2 font-bold"
                              >
                                {seg.text}
                              </mark>
                            ) : (
                              <span key={sIdx}>{seg.text}</span>
                            )
                          )}
                        </span>
                        <span className="text-[11px] opacity-65 px-2 py-0.5 rounded-full border border-[var(--nx-hairline)]">
                          {catLabel}
                        </span>
                        {item.recommended && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--nx-hairline-strong)]">
                            <Star className="w-2.5 h-2.5" aria-hidden="true" />
                            {isAr ? 'موصى به' : 'Populer'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs opacity-75 truncate mt-0.5">{desc}</p>
                    </div>
                    <ArrowRight
                      aria-hidden="true"
                      className="w-4 h-4 opacity-60 shrink-0 rtl:rotate-180"
                    />
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Bantuan Keyboard */}
          <div className="px-4 py-2.5 border-t border-[var(--nx-hairline)] flex items-center justify-between text-[11px] opacity-75">
            <span className="inline-flex items-center gap-1.5">
              <CornerDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
              {isAr ? 'Enter للفتح • ↑↓ للتنقل' : 'Tekan Enter untuk membuka • ↑↓ untuk memilih'}
            </span>
            <span className="nx-tabular">
              {results.length} {isAr ? 'صفحة متاحة' : 'halaman tersedia'}
            </span>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
