import React, { useEffect, useState, useCallback, useRef } from 'react';
import { GuideContainer } from './GuideContainer';
import { GuideAnchorBar } from './GuideAnchorBar';
import {
  setAllAccordionsOpen,
  restoreAccordionsByIds,
  subscribeAccordionChange,
} from '../../services/pdfExport';
import { fetchPublicReadOnlyGuide } from '../../services/publicShare';
import {
  buildPublicReadProgressKey,
  loadReadProgress,
  saveReadProgress,
  collectOpenAccordionIds,
  isPdfPrintingInProgress,
} from '../../services/readProgress';
import { useGuideStore } from '../../store/useGuideStore';
import { TravelGuideData } from '../../types/guide';
import {
  getHandbookThemeConfig,
  normalizeHandbookTheme,
} from '../../services/handbookThemes';

export interface PublicGuideViewProps {
  shareId: string;
}

/**
 * 免登入全版唯讀旅遊手冊檢視器（透過 ?view=<shareId> 直接開啟）
 * - 完全跳過登入與註冊流程，僅以記憶體載入手冊供翻閱、下載 PDF 與下載離線網頁
 * - 不寫入 localStorage，不影響任何使用者本地專案資料
 */
export const PublicGuideView: React.FC<PublicGuideViewProps> = ({ shareId }) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [loadedGuide, setLoadedGuide] = useState<TravelGuideData | null>(null);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>('');

  const bodyRef = useRef<HTMLDivElement>(null);
  const hasRestoredInitialRef = useRef<boolean>(false);
  const progressKey = buildPublicReadProgressKey(shareId);
  const purchasedStorageKey = `public_view_shopping_purchased_${shareId}`;

  const loadLocalPurchasedMap = useCallback((): Record<string, boolean> => {
    try {
      const raw = localStorage.getItem(purchasedStorageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }, [purchasedStorageKey]);

  const handlePublicToggleShoppingPurchased = useCallback(
    (itemId: string, purchased: boolean) => {
      const nextMap = { ...loadLocalPurchasedMap(), [itemId]: purchased };
      try {
        localStorage.setItem(purchasedStorageKey, JSON.stringify(nextMap));
      } catch {}
      const curShopping = useGuideStore.getState().shopping || [];
      useGuideStore.setState({
        shopping: curShopping.map((item) =>
          item.id === itemId ? { ...item, purchased } : item
        ),
      });
    },
    [loadLocalPurchasedMap, purchasedStorageKey]
  );

  const guideTitle = useGuideStore((s) => s.guideTitle);
  const handbookTheme = normalizeHandbookTheme(useGuideStore((s) => s.appTheme));
  const themeCfg = getHandbookThemeConfig(handbookTheme);

  const persistCurrentReadState = useCallback(() => {
    if (!hasRestoredInitialRef.current || isPdfPrintingInProgress()) return;
    const openIds = collectOpenAccordionIds(bodyRef.current || document);
    const currentScrollY =
      typeof window !== 'undefined' ? window.scrollY || window.pageYOffset || 0 : 0;
    saveReadProgress(progressKey, openIds, currentScrollY);
  }, [progressKey]);

  const loadGuide = useCallback(
    async (silent = false) => {
      if (!silent) {
        if (!loadedGuide) setLoading(true);
        else setRefreshing(true);
        setErrorMsg('');
      }
      const res = await fetchPublicReadOnlyGuide(shareId);
      if (!res.ok || !res.guideData) {
        if (!silent) {
          setErrorMsg(res.message || '找不到此旅遊手冊。');
          setLoadedGuide(null);
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }

      const g = res.guideData;
      const isInitialLoad = !loadedGuide;
      setLoadedGuide(g);
      if (res.updatedAt) {
        try {
          const dt = new Date(res.updatedAt);
          if (!isNaN(dt.getTime())) {
            setLastUpdatedLabel(
              dt.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })
            );
          }
        } catch {}
      }

      const localPurchasedMap = loadLocalPurchasedMap();
      const mergedShopping = (Array.isArray(g.shopping) ? g.shopping : []).map((item) =>
        Object.prototype.hasOwnProperty.call(localPurchasedMap, item.id)
          ? { ...item, purchased: Boolean(localPurchasedMap[item.id]) }
          : item
      );

      const sharedTheme = normalizeHandbookTheme(g.handbookTheme);
      // 僅更新記憶體內狀態供唯讀預覽元件渲染（包含分享當下鎖定的主題），完全不寫入本機 localStorage
      useGuideStore.setState({
        appTheme: sharedTheme,
        handbookTheme: sharedTheme,
        tripType: g.tripType || 'international',
        guideTitle: g.guideTitle || '',
        guideSubtitle: g.guideSubtitle || '',
        guideSummary: g.guideSummary || '',
        companions: g.companions || '',
        startDate: g.startDate || '',
        endDate: g.endDate || '',
        coverUrl: g.coverUrl || '',
        flights: Array.isArray(g.flights) ? g.flights : [],
        flightInTime: g.flightInTime || '',
        flightInNo: g.flightInNo || '',
        flightInDep: g.flightInDep || '',
        flightInArr: g.flightInArr || '',
        flightOutTime: g.flightOutTime || '',
        flightOutNo: g.flightOutNo || '',
        flightOutDep: g.flightOutDep || '',
        flightOutArr: g.flightOutArr || '',
        hotels: Array.isArray(g.hotels) ? g.hotels : [],
        days: Array.isArray(g.days) ? g.days : [],
        shopping: mergedShopping,
        coupons: Array.isArray(g.coupons) ? g.coupons : [],
        docs: Array.isArray(g.docs) ? g.docs : [],
        generalNote: g.generalNote || '',
        expenseTargetCurrency: g.expenseTargetCurrency || 'TWD',
        expenseRateMode: g.expenseRateMode === 'cash' ? 'cash' : 'spot',
        firebaseDbUrl: '',
        firebaseRoomId: shareId,
        isCoEditing: false,
      });

      try {
        document.title = `${g.guideTitle || '旅遊手冊'} | 唯讀手冊`;
      } catch {}

      setLoading(false);
      setRefreshing(false);
      if (isInitialLoad) {
        hasRestoredInitialRef.current = false;
        setTimeout(() => {
          const saved = loadReadProgress(progressKey);
          if (saved) {
            // 第一階段：先還原上次展開／收合狀態，撐開正確高度
            restoreAccordionsByIds(saved.openIds);
            // 第二階段：等待瀏覽器完成排版後再瞬間定位至上次瀏覽位置
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                setTimeout(() => {
                  window.scrollTo({ top: saved.scrollY, behavior: 'auto' });
                  hasRestoredInitialRef.current = true;
                }, 40);
              });
            });
          } else {
            setAllAccordionsOpen(false, false);
            hasRestoredInitialRef.current = true;
          }
        }, 60);
      }
    },
    [shareId, loadedGuide, progressKey]
  );

  useEffect(() => {
    hasRestoredInitialRef.current = false;
    loadGuide(false);
  }, [shareId]);

  // 記錄折疊開合狀態、捲動位置（180ms 防抖）與離開／鎖屏前補存（僅存於個人裝置本機）
  useEffect(() => {
    if (loading || errorMsg) return;

    let scrollTimer: number | null = null;
    const onScroll = () => {
      if (!hasRestoredInitialRef.current || isPdfPrintingInProgress()) return;
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        persistCurrentReadState();
      }, 180);
    };

    const unsubscribeAccordion = subscribeAccordionChange(() => {
      persistCurrentReadState();
    });

    const onVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        persistCurrentReadState();
      }
    };
    const onPageHide = () => {
      persistCurrentReadState();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityOrHide);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      unsubscribeAccordion();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityOrHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [loading, errorMsg, persistCurrentReadState]);

  // 切回分頁（手機喚醒 Safari）或每 30 秒靜默檢查最新版本，自動更新手冊內容
  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        loadGuide(true);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadGuide(true);
      }
    }, 30000);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(timer);
    };
  }, [loadGuide]);

  return (
    <div
      id="preview-modal-overlay"
      data-handbook-theme={handbookTheme}
      className="handbook-theme-root min-h-[100dvh] bg-[#f7f6f3] flex flex-col w-full"
    >
      <div
        id="preview-modal-dialog"
        className="w-full flex-1 flex flex-col bg-[#f7f6f3]"
      >
        {/* 頂部常駐置頂標題列 ＋ 快速章節跳轉選單（原生頁面捲動） */}
        <div id="public-guide-sticky-header" className="sticky top-0 z-40 shrink-0 no-print shadow-xs">
          <div
            className="text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
            style={{
              background: themeCfg.topbarBg,
              borderBottom: `2px solid ${themeCfg.topbarBorderColor}`,
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="text-base font-bold truncate"
                style={{ color: themeCfg.topbarTitleColor }}
              >
                {loading ? '載入旅遊手冊中...' : guideTitle || '旅遊手冊'}
              </span>
              <span className="text-[11px] bg-black/25 text-white/90 px-2 py-0.5 rounded-full border border-white/20 whitespace-nowrap shrink-0">
                唯讀
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!loading && !errorMsg && (
                <>
                  <button
                    type="button"
                    onClick={() => setAllAccordionsOpen(true)}
                    title="展開全部章節"
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
                  >
                    全展開
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllAccordionsOpen(false)}
                    title="收合全部章節"
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
                  >
                    全收合
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={refreshing}
                onClick={() => loadGuide(false)}
                title={
                  lastUpdatedLabel
                    ? `重新讀取最新手冊內容（最後更新 ${lastUpdatedLabel}）`
                    : '重新讀取最新手冊內容'
                }
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-55 text-slate-200 border border-slate-700 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
              >
                {refreshing ? '⏳ 更新中' : '🔄 更新'}
              </button>
            </div>
          </div>

          {!loading && !errorMsg && <GuideAnchorBar stickyOffsetPx={104} />}
        </div>

        {/* 中間內容區（選項 A：全版畫面＋內容寬版置中 max-w-5xl，底部保留安全留白） */}
        <div
          id="preview-modal-body"
          ref={bodyRef}
          className="flex-1 px-3 py-3 sm:px-6 sm:py-4 pb-10"
        >
          <div className="max-w-5xl mx-auto">
            {loading ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-xs mt-6">
                <div className="text-2xl mb-2">✈️</div>
                <div className="text-sm font-bold text-slate-700">
                  正在載入旅遊手冊，請稍候...
                </div>
              </div>
            ) : errorMsg ? (
              <div className="bg-white border border-rose-200 rounded-2xl p-10 text-center shadow-xs mt-6 space-y-3">
                <div className="text-3xl">📭</div>
                <div className="text-base font-bold text-slate-900">無法開啟此旅遊手冊</div>
                <p className="text-sm text-rose-700">{errorMsg}</p>
                <div className="pt-2 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadGuide(false)}
                    className="px-4 py-2 rounded-xl bg-[#475569] hover:bg-[#334155] text-white text-xs font-bold cursor-pointer"
                  >
                    🔄 重新載入
                  </button>
                  <a
                    href={window.location.origin + window.location.pathname}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                  >
                    前往系統首頁
                  </a>
                </div>
              </div>
            ) : (
              <GuideContainer
                isEditable={false}
                isModalView={true}
                onToggleShoppingPurchased={handlePublicToggleShoppingPurchased}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
