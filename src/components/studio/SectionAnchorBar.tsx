import React, { useRef, useState, useEffect, useCallback } from 'react';
import { scrollPreviewToSyncId } from '../../services/previewSync';
import { useGuideStore } from '../../store/useGuideStore';
import { getHandbookThemeConfig } from '../../services/handbookThemes';

export interface AnchorSectionItem {
  id: string;
  syncId: string;
  label: string;
  literaryLabel: string;
}

export const STUDIO_ANCHOR_SECTIONS: AnchorSectionItem[] = [
  { id: 'studio-sec-0', syncId: 'sync-hero', label: '🌟 基本', literaryLabel: '基本' },
  { id: 'studio-sec-1', syncId: 'sync-companions', label: '👥 旅伴', literaryLabel: '旅伴' },
  { id: 'studio-sec-2', syncId: 'sync-flights', label: '✈️ 航班', literaryLabel: '航班' },
  { id: 'studio-sec-3', syncId: 'sync-hotels', label: '🏨 飯店', literaryLabel: '飯店' },
  { id: 'studio-sec-4', syncId: 'sync-days', label: '🗓️ 行程', literaryLabel: '行程' },
  { id: 'studio-sec-5', syncId: 'sync-shopping', label: '🛍️ 購物', literaryLabel: '購物' },
  { id: 'studio-sec-6', syncId: 'sync-extras', label: '🎁 優惠券', literaryLabel: '優惠券' },
  { id: 'studio-sec-7', syncId: 'sync-extras', label: '📎 票券', literaryLabel: '票券' },
  { id: 'studio-sec-8', syncId: 'sync-notes', label: '📝 備註', literaryLabel: '備註' },
  { id: 'studio-sec-9', syncId: 'sync-expenses', label: '💰 費用統計', literaryLabel: '費用統計' },
];

export interface SectionAnchorBarProps {
  activeSectionId: string;
  onSelectSection: (sectionId: string) => void;
  onToggleAllSections?: () => void;
  showCoEditTab?: boolean;
}

/**
 * 質感快速章節跳轉錨點列：
 * - 手機端 (< md) 採方案 B 單章節分頁模式：2pt 微圓角分頁框、無遮字箭頭、自然橫向慣性滑動
 * - 桌機端 (md+) 維持原本左右微箭頭與「⇅ 展開/收合」
 */
export const SectionAnchorBar: React.FC<SectionAnchorBarProps> = ({
  activeSectionId,
  onSelectSection,
  onToggleAllSections,
  showCoEditTab = false,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const tripType = useGuideStore((s) => s.tripType) || 'international';
  const appTheme = useGuideStore((s) => s.appTheme);
  const themeCfg = getHandbookThemeConfig(appTheme);
  const isDomestic = tripType === 'domestic';

  const updateScrollIndicators = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollIndicators();
    window.addEventListener('resize', updateScrollIndicators);
    return () => window.removeEventListener('resize', updateScrollIndicators);
  }, [updateScrollIndicators]);

  // 當 activeSectionId 改變時，平滑將對應膠囊按鈕捲動至錨點列中央
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const activeBtn = el.querySelector<HTMLButtonElement>(
      `button[data-anchor-id="${activeSectionId}"]`
    );
    if (activeBtn) {
      activeBtn.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
    const timer = window.setTimeout(updateScrollIndicators, 260);
    return () => window.clearTimeout(timer);
  }, [activeSectionId, updateScrollIndicators]);

  const scrollByDelta = (delta: number) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
      updateScrollIndicators();
    }
  };

  const sectionsList: AnchorSectionItem[] = showCoEditTab
    ? [
        {
          id: 'studio-sec-coedit',
          syncId: 'sync-hero',
          label: '🤝 共編設定',
          literaryLabel: '共編設定',
        },
        ...STUDIO_ANCHOR_SECTIONS,
      ]
    : STUDIO_ANCHOR_SECTIONS;

  const handleJumpToSection = (item: AnchorSectionItem) => {
    onSelectSection(item.id);
    requestAnimationFrame(() => {
      if (window.innerWidth < 768) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const el = document.getElementById(item.id);
      if (el) {
        const headerEl = document.getElementById('sticky-top-header');
        const headerH = headerEl ? headerEl.getBoundingClientRect().height : 136;
        const targetY = el.getBoundingClientRect().top + window.scrollY - headerH - 8;
        window.scrollTo({
          top: Math.max(0, targetY),
          behavior: 'smooth',
        });
      }
    });
    scrollPreviewToSyncId(item.syncId, true, true);
  };

  const handleToggleAllStudioSections = () => {
    if (onToggleAllSections) {
      onToggleAllSections();
      return;
    }
    const studio = document.getElementById('studio-panel');
    if (!studio) return;
    const allDetails = Array.from(
      studio.querySelectorAll<HTMLDetailsElement>('details[data-sync-section]')
    );
    const anyClosed = allDetails.some((d) => !d.open);
    allDetails.forEach((d) => {
      d.open = anyClosed;
    });
  };

  return (
    <div className={themeCfg.isLiterary ? 'pt-2 pb-2' : 'pt-1 pb-1.5'}>
      <div
        className={
          themeCfg.isLiterary
            ? 'flex items-center gap-1.5'
            : 'bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl p-1 shadow-xs flex items-center gap-1'
        }
      >
        {/* 可橫向滑動區域（手機端隱藏遮字箭頭改自然滑動；桌機端保留微箭頭） */}
        <div className="relative flex-1 min-w-0">
          {canScrollLeft && (
            <div className="hidden md:flex absolute left-0 top-0 bottom-0 z-10 items-center bg-gradient-to-r from-white via-white/95 to-transparent pr-4 rounded-l-lg">
              <button
                type="button"
                onClick={() => scrollByDelta(-160)}
                title="往左捲動章節列"
                className="w-6 h-6 rounded-full bg-white hover:bg-slate-100 border border-slate-300 shadow-xs text-slate-700 text-sm font-bold flex items-center justify-center cursor-pointer transition-colors"
              >
                ‹
              </button>
            </div>
          )}

          <div
            ref={scrollRef}
            onScroll={updateScrollIndicators}
            onWheel={handleWheel}
            className="flex items-center gap-1.5 md:gap-1 overflow-x-auto no-scrollbar px-0.5 scroll-smooth"
          >
            {sectionsList.map((navItem) => {
              const isCurrent = activeSectionId === navItem.id;
              const displayLabel = themeCfg.isLiterary
                ? navItem.id === 'studio-sec-2' && isDomestic
                  ? '交通'
                  : navItem.literaryLabel
                : navItem.id === 'studio-sec-2' && isDomestic
                  ? '🚆 交通'
                  : navItem.label;
              return (
                <button
                  key={navItem.id}
                  data-anchor-id={navItem.id}
                  type="button"
                  onClick={() => handleJumpToSection(navItem)}
                  className={`transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                    themeCfg.isLiterary
                      ? 'px-3.5 py-2 md:px-3 md:py-1.5 text-[13.5px] md:text-[12px] font-bold md:font-semibold'
                      : `px-3.5 py-2 md:px-2.5 md:py-1 text-[13.5px] md:text-[11.5px] font-bold ${
                          isCurrent
                            ? 'bg-[#c86d51] text-white border-[#c86d51] shadow-xs'
                            : 'bg-slate-50/80 hover:bg-slate-100 text-slate-700 border-slate-200/80 hover:border-slate-300'
                        }`
                  }`}
                  style={{
                    borderRadius: '2pt',
                    ...(themeCfg.isLiterary
                      ? isCurrent
                        ? {
                            backgroundColor: 'var(--ht-pill-active-bg)',
                            color: 'var(--ht-pill-active-text)',
                            borderColor: 'var(--ht-pill-active-bg)',
                          }
                        : {
                            backgroundColor: 'var(--ht-surface)',
                            color: 'var(--ht-ink-muted)',
                            borderColor: 'var(--ht-border)',
                          }
                      : undefined),
                  }}
                >
                  {displayLabel}
                </button>
              );
            })}
          </div>

          {canScrollRight && (
            <div className="hidden md:flex absolute right-0 top-0 bottom-0 z-10 items-center justify-end bg-gradient-to-l from-white via-white/95 to-transparent pl-4 rounded-r-lg">
              <button
                type="button"
                onClick={() => scrollByDelta(160)}
                title="往右捲動章節列"
                className="w-6 h-6 rounded-full bg-white hover:bg-slate-100 border border-slate-300 shadow-xs text-slate-700 text-sm font-bold flex items-center justify-center cursor-pointer transition-colors"
              >
                ›
              </button>
            </div>
          )}
        </div>

        {/* 固定右側的「展開/收合全部章節」分隔按鈕（僅桌機 md+ 顯示） */}
        <div
          className="hidden md:block pl-1 border-l border-slate-200 shrink-0"
          style={
            themeCfg.isLiterary
              ? { borderLeftColor: 'var(--ht-border-soft)' }
              : undefined
          }
        >
          <button
            type="button"
            onClick={handleToggleAllStudioSections}
            title="一鍵展開或收合左側全部章節"
            className="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-[#1a2a3a] text-slate-700 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            style={
              themeCfg.isLiterary
                ? {
                    backgroundColor: 'var(--ht-day-head-bg)',
                    color: 'var(--ht-ink-strong)',
                    borderRadius: '6px',
                  }
                : undefined
            }
          >
            ⇅ 展開/收合
          </button>
        </div>
      </div>
    </div>
  );
};
