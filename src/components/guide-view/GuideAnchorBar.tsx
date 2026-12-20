import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useGuideStore } from '../../store/useGuideStore';
import {
  setAccordionExclusiveInGroup,
  subscribeAccordionChange,
} from '../../services/pdfExport';
import { hasAnyExpenseData } from '../../services/exchangeRates';
import { getHandbookThemeConfig } from '../../services/handbookThemes';

export interface GuideAnchorItem {
  id: string;
  domId: string;
  accordionId?: string;
  label: string;
  literaryLabel: string;
}

export interface GuideAnchorBarProps {
  /** PreviewModal 使用內部捲動容器 ref；PublicGuideView 則傳入 undefined 使用 window 捲動 */
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  /** 頂部額外預留高度（用於 window sticky header 補償） */
  stickyOffsetPx?: number;
}

/**
 * 唯讀預覽（PreviewModal）與公開分享手冊（?view=）共用快速章節導覽列：
 * - 自動依據當前手冊有內容的章節動態顯示膠囊按鈕
 * - 點擊按鈕自動互斥展開目標章節並平滑捲動到位，與閱讀進度記憶完全相容
 * - 支援滑鼠滾輪橫向滑動與左右微箭頭，列印時自動隱藏 (no-print)
 */
export const GuideAnchorBar: React.FC<GuideAnchorBarProps> = ({
  scrollContainerRef,
  stickyOffsetPx = 12,
}) => {
  const tripType = useGuideStore((s) => s.tripType) || 'international';
  const handbookTheme = useGuideStore((s) => s.appTheme) || 'classic';
  const isLiterary = getHandbookThemeConfig(handbookTheme).isLiterary;
  const flights = useGuideStore((s) => s.flights);
  const hotels = useGuideStore((s) => s.hotels);
  const days = useGuideStore((s) => s.days);
  const shopping = useGuideStore((s) => s.shopping);
  const coupons = useGuideStore((s) => s.coupons);
  const docs = useGuideStore((s) => s.docs);
  const generalNote = useGuideStore((s) => s.generalNote) || '';

  const isDomestic = tripType === 'domestic';

  const navItems = useMemo<GuideAnchorItem[]>(() => {
    const items: GuideAnchorItem[] = [
      { id: 'hero', domId: 'preview-sync-hero', label: '🌟 基本', literaryLabel: '基本' },
    ];

    const hasFlights = (flights || []).some(
      (f) =>
        Boolean(f.flightNo?.trim()) ||
        Boolean(f.time?.trim()) ||
        Boolean(f.dep?.trim()) ||
        Boolean(f.arr?.trim())
    );
    if (hasFlights) {
      items.push({
        id: 'flights',
        domId: 'preview-sync-flights',
        accordionId: 'sync-flights',
        label: isDomestic ? '🚆 交通' : '✈️ 航班',
        literaryLabel: isDomestic ? '交通' : '航班',
      });
    }

    const hasHotels = (hotels || []).some(
      (h) =>
        Boolean(h.name?.trim()) ||
        Boolean(h.engName?.trim()) ||
        Boolean(h.checkIn?.trim()) ||
        Boolean(h.checkOut?.trim()) ||
        Boolean(h.address?.trim()) ||
        Boolean(h.trans?.trim())
    );
    if (hasHotels) {
      items.push({
        id: 'hotels',
        domId: 'preview-sync-hotels',
        accordionId: 'sync-hotels',
        label: '🏨 飯店',
        literaryLabel: '飯店',
      });
    }

    if ((days || []).length > 0) {
      items.push({
        id: 'days',
        domId: 'preview-sync-days',
        accordionId: 'sync-days',
        label: '🗓️ 行程',
        literaryLabel: '行程',
      });
    }

    const hasShopping = (shopping || []).some(
      (s) => Boolean(s.cat?.trim()) || Boolean(s.desc?.trim())
    );
    if (hasShopping) {
      items.push({
        id: 'shopping',
        domId: 'preview-sync-shopping',
        accordionId: 'sync-shopping',
        label: '🛍️ 購物',
        literaryLabel: '購物',
      });
    }

    const hasCoupons = (coupons || []).some(
      (c) => Boolean(c.title?.trim()) || Boolean(c.desc?.trim()) || Boolean(c.url?.trim())
    );
    const hasDocs = (docs || []).some(
      (d) => Boolean(d.title?.trim()) || Boolean(d.note?.trim()) || Boolean(d.linkUrl?.trim())
    );
    if (hasCoupons && hasDocs) {
      items.push({
        id: 'extras',
        domId: 'preview-sync-extras',
        accordionId: 'sync-extras',
        label: '🎟️ 優惠/票券',
        literaryLabel: '票券',
      });
    } else if (hasCoupons) {
      items.push({
        id: 'extras',
        domId: 'preview-sync-extras',
        accordionId: 'sync-extras',
        label: '🎁 優惠券',
        literaryLabel: '優惠券',
      });
    } else if (hasDocs) {
      items.push({
        id: 'extras',
        domId: 'preview-sync-extras',
        accordionId: 'sync-extras',
        label: '📎 票券',
        literaryLabel: '票券',
      });
    }

    if (generalNote.trim().length > 0) {
      items.push({
        id: 'notes',
        domId: 'preview-sync-notes',
        accordionId: 'sync-notes',
        label: '📝 備註',
        literaryLabel: '備註',
      });
    }

    if (hasAnyExpenseData({ tripType, flights, hotels, shopping, docs })) {
      items.push({
        id: 'expenses',
        domId: 'preview-sync-expenses',
        accordionId: 'sync-expenses',
        label: '💰 費用統計',
        literaryLabel: '費用統計',
      });
    }

    return items;
  }, [tripType, isDomestic, flights, hotels, days, shopping, coupons, docs, generalNote]);

  const [activeId, setActiveId] = useState<string>('hero');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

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
  }, [updateScrollIndicators, navItems.length]);

  // 當使用者手動展開某個章節手風琴時，自動將對應選單膠囊高亮
  useEffect(() => {
    const unsub = subscribeAccordionChange(() => {
      const rootEl = scrollContainerRef?.current || document;
      const openSection = rootEl.querySelector<HTMLElement>(
        'details[data-accordion-open="true"][data-accordion-id]'
      );
      const openAccId = openSection?.getAttribute('data-accordion-id');
      if (openAccId) {
        const matched = navItems.find((n) => n.accordionId === openAccId);
        if (matched) setActiveId(matched.id);
      }
    });
    return unsub;
  }, [navItems, scrollContainerRef]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const activeBtn = el.querySelector<HTMLButtonElement>(
      `button[data-guide-nav-id="${activeId}"]`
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
  }, [activeId, updateScrollIndicators]);

  const scrollByDelta = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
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

  const handleJump = (item: GuideAnchorItem) => {
    setActiveId(item.id);
    if (item.accordionId) {
      setAccordionExclusiveInGroup('preview-section', item.accordionId);
    }

    requestAnimationFrame(() => {
      const container = scrollContainerRef?.current;
      if (item.id === 'hero') {
        if (container) {
          container.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      const targetEl = (container || document).querySelector<HTMLElement>(
        `#${item.domId}`
      );
      if (!targetEl) return;

      if (container) {
        const containerRect = container.getBoundingClientRect();
        const targetRect = targetEl.getBoundingClientRect();
        const nextTop = container.scrollTop + (targetRect.top - containerRect.top) - 10;
        container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
      } else {
        const stickyHeader = document.getElementById('public-guide-sticky-header');
        const headerH = stickyHeader
          ? stickyHeader.getBoundingClientRect().height
          : stickyOffsetPx;
        const targetY = targetEl.getBoundingClientRect().top + window.scrollY - headerH - 10;
        window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
      }
    });
  };

  if (navItems.length <= 1) return null;

  return (
    <div
      className={
        isLiterary
          ? 'px-3 sm:px-6 pt-2.5 pb-2 shrink-0 no-print'
          : 'bg-[#f7f6f3]/95 backdrop-blur-md border-b border-slate-200/90 px-3 sm:px-6 py-1.5 shrink-0 no-print'
      }
      style={
        isLiterary
          ? {
              background: 'transparent',
            }
          : undefined
      }
    >
      <div className="max-w-5xl mx-auto">
        <div
          className={
            isLiterary
              ? 'flex items-center pb-2.5'
              : 'bg-white border border-slate-200/90 rounded-full p-1 shadow-2xs flex items-center'
          }
          style={
            isLiterary
              ? { borderBottom: '1px solid var(--ht-border)' }
              : undefined
          }
        >
          <div className="relative flex-1 min-w-0">
            {canScrollLeft && (
              <div className="absolute left-0 top-0 bottom-0 z-10 flex items-center bg-gradient-to-r from-white via-white/95 to-transparent pr-3 rounded-l-full">
                <button
                  type="button"
                  onClick={() => scrollByDelta(-160)}
                  title="往左捲動選單"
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
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-0.5 scroll-smooth"
            >
              {navItems.map((item) => {
                const isCurrent = activeId === item.id;
                if (isLiterary) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-guide-nav-id={item.id}
                      onClick={() => handleJump(item)}
                      className="px-3.5 py-1.5 rounded-[5px] text-[12.5px] font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0"
                      style={
                        isCurrent
                          ? {
                              background: 'var(--ht-pill-active-bg)',
                              color: 'var(--ht-pill-active-text)',
                              border: '1px solid var(--ht-pill-active-bg)',
                            }
                          : {
                              background: 'var(--ht-surface)',
                              color: 'var(--ht-ink-muted)',
                              border: '1px solid var(--ht-border)',
                            }
                      }
                    >
                      {item.literaryLabel}
                    </button>
                  );
                }
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-guide-nav-id={item.id}
                    onClick={() => handleJump(item)}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                      isCurrent
                        ? 'bg-[#c86d51] text-white border-[#c86d51] shadow-xs'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {canScrollRight && (
              <div className="absolute right-0 top-0 bottom-0 z-10 flex items-center justify-end bg-gradient-to-l from-white via-white/95 to-transparent pl-3 rounded-r-full">
                <button
                  type="button"
                  onClick={() => scrollByDelta(160)}
                  title="往右捲動選單"
                  className="w-6 h-6 rounded-full bg-white hover:bg-slate-100 border border-slate-300 shadow-xs text-slate-700 text-sm font-bold flex items-center justify-center cursor-pointer transition-colors"
                >
                  ›
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
