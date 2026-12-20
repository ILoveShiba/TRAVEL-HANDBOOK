import React, { useEffect, useState, useRef, useCallback } from 'react';
import { GuideContainer } from './GuideContainer';
import { GuideAnchorBar } from './GuideAnchorBar';
import {
  exportGuideToPdf,
  setAllAccordionsOpen,
  restoreAccordionsByIds,
  subscribeAccordionChange,
} from '../../services/pdfExport';
import { downloadSingleHtml } from '../../services/singleFileCompiler';
import {
  publishPublicReadOnlyGuide,
  buildPublicViewShareMessage,
} from '../../services/publicShare';
import {
  buildModalReadProgressKey,
  loadReadProgress,
  saveReadProgress,
  collectOpenAccordionIds,
  isPdfPrintingInProgress,
} from '../../services/readProgress';
import {
  useGuideStore,
  generateShortTripCode,
  isSampleProjectId,
} from '../../store/useGuideStore';
import { useAuthStore } from '../../store/useAuthStore';
import { showAppAlert } from '../../store/useDialogStore';
import {
  getHandbookThemeConfig,
  normalizeHandbookTheme,
} from '../../services/handbookThemes';

export const PUBLIC_SHARED_FLAG_PREFIX = 'travel_public_shared_id_';

/**
 * 全版唯讀手冊預覽視窗 (PreviewModal)
 * - 支援從編輯器右下角「👁️ 即時預覽」或專案大廳「📖 翻閱手冊」開啟
 * - 頂部顯示專案標題、「唯讀」標籤與「編輯 / 全展開 / 全收合 / ✕」
 * - 底部提供「🔗 分享手冊（免登入唯讀連結）」、「📄 下載 PDF」與「💾 下載網頁」
 */
export const PreviewModal: React.FC = () => {
  const isPreviewModalOpen = useGuideStore((s) => s.isPreviewModalOpen);
  const setPreviewModalOpen = useGuideStore((s) => s.setPreviewModalOpen);
  const activeView = useGuideStore((s) => s.activeView);
  const currentProjectId = useGuideStore((s) => s.currentProjectId);
  const firebaseRoomId = useGuideStore((s) => s.firebaseRoomId);
  const publicShareId = useGuideStore((s) => s.publicShareId) || '';
  const projects = useGuideStore((s) => s.projects);
  const openProjectInGenerator = useGuideStore((s) => s.openProjectInGenerator);
  const guideTitle = useGuideStore((s) => s.guideTitle);
  const appTheme = normalizeHandbookTheme(useGuideStore((s) => s.appTheme));
  const themeCfg = getHandbookThemeConfig(appTheme);
  const startDate = useGuideStore((s) => s.startDate);
  const updateField = useGuideStore((s) => s.updateField);
  const getSnapshot = useGuideStore((s) => s.getSnapshot);
  const saveCurrentProjectToHub = useGuideStore((s) => s.saveCurrentProjectToHub);
  const currentUser = useAuthStore((s) => s.currentUser);

  const [isSharing, setIsSharing] = useState(false);
  const [shareToast, setShareToast] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);
  const isRestoredRef = useRef<boolean>(false);

  const progressKey = buildModalReadProgressKey(
    currentUser?.userId || 'anon',
    currentProjectId || 'default'
  );

  const persistCurrentModalProgress = useCallback(() => {
    if (!isPreviewModalOpen || !isRestoredRef.current || isPdfPrintingInProgress()) return;
    const container = bodyRef.current;
    const openIds = collectOpenAccordionIds(container || document);
    const scrollY = container ? container.scrollTop : 0;
    saveReadProgress(progressKey, openIds, scrollY);
  }, [isPreviewModalOpen, progressKey]);

  // 開啟站內唯讀預覽時，依目前帳號＋專案還原上次的展開／收合狀態與捲動位置
  useEffect(() => {
    if (!isPreviewModalOpen) {
      isRestoredRef.current = false;
      return;
    }

    setShareToast('');
    isRestoredRef.current = false;

    const timer = window.setTimeout(() => {
      const saved = loadReadProgress(progressKey);
      if (saved) {
        restoreAccordionsByIds(saved.openIds);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (bodyRef.current) {
              bodyRef.current.scrollTop = saved.scrollY;
            }
            isRestoredRef.current = true;
          });
        });
      } else {
        setAllAccordionsOpen(false, false);
        if (bodyRef.current) {
          bodyRef.current.scrollTop = 0;
        }
        isRestoredRef.current = true;
      }
    }, 60);

    return () => window.clearTimeout(timer);
  }, [isPreviewModalOpen, progressKey]);

  // 監聽折疊變更、容器捲動（180ms 防抖）與切換分頁／關閉前補存閱讀進度
  useEffect(() => {
    if (!isPreviewModalOpen) return;
    const container = bodyRef.current;
    let scrollTimer: number | null = null;

    const onScroll = () => {
      if (!isRestoredRef.current || isPdfPrintingInProgress()) return;
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        persistCurrentModalProgress();
      }, 180);
    };

    const unsubscribeAccordion = subscribeAccordionChange(() => {
      persistCurrentModalProgress();
    });

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        persistCurrentModalProgress();
      }
    };
    const onPageHide = () => {
      persistCurrentModalProgress();
    };

    container?.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      unsubscribeAccordion();
      container?.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [isPreviewModalOpen, persistCurrentModalProgress]);

  if (!isPreviewModalOpen) return null;

  const handleCloseModal = () => {
    persistCurrentModalProgress();
    setPreviewModalOpen(false);
  };

  const handleEditGuide = () => {
    persistCurrentModalProgress();
    setPreviewModalOpen(false);
    if (activeView === 'hub' && currentProjectId) {
      openProjectInGenerator(currentProjectId, false);
    }
  };

  const handleDownloadPdf = () => {
    exportGuideToPdf();
  };

  const handleDownloadHtml = () => {
    downloadSingleHtml(getSnapshot());
  };

  const copyTextToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  };

  const handleShareReadOnlyHandbook = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const snapshot = getSnapshot();
      const existingMeta = projects.find((p) => p.id === currentProjectId);
      const storedShareKey = currentProjectId
        ? `${PUBLIC_SHARED_FLAG_PREFIX}${currentProjectId}`
        : '';
      let savedShareId = '';
      if (storedShareKey) {
        try {
          savedShareId = localStorage.getItem(storedShareKey) || '';
        } catch {}
      }

      const isSample = Boolean(currentProjectId && isSampleProjectId(currentProjectId));
      const allUsedIds = projects.flatMap((p) => [
        p.id,
        p.roomId || '',
        p.publicShareId || '',
      ]);
      const candidateShareId = (
        publicShareId ||
        savedShareId ||
        existingMeta?.publicShareId ||
        (!isSample ? firebaseRoomId : '') ||
        (!isSample ? existingMeta?.roomId : '') ||
        (!isSample ? currentProjectId : '') ||
        ''
      ).trim();
      const shareId =
        candidateShareId && !isSampleProjectId(candidateShareId)
          ? candidateShareId
          : generateShortTripCode(allUsedIds);

      const res = await publishPublicReadOnlyGuide(shareId, {
        ...snapshot,
        publicShareId: shareId,
        handbookTheme: appTheme,
      });
      if (!res.ok) {
        await showAppAlert(`⚠️ ${res.message}`, {
          title: '分享發佈失敗',
          danger: true,
        });
        return;
      }

      if (storedShareKey) {
        try {
          localStorage.setItem(storedShareKey, shareId);
          localStorage.setItem(`travel_public_shared_theme_${shareId}`, appTheme);
        } catch {}
      } else {
        try {
          localStorage.setItem(`travel_public_shared_theme_${shareId}`, appTheme);
        } catch {}
      }
      if (publicShareId !== shareId) {
        updateField('publicShareId', shareId);
      }

      const { text } = buildPublicViewShareMessage(
        shareId,
        snapshot.guideTitle || guideTitle,
        snapshot.startDate || startDate || existingMeta?.startDate
      );
      await copyTextToClipboard(text);
      setShareToast('✅ 已複製連結！');
      window.setTimeout(() => setShareToast(''), 3000);
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div
      id="preview-modal-overlay"
      data-handbook-theme={appTheme}
      className="handbook-theme-root fixed inset-0 z-50 bg-[#f7f6f3] w-full flex flex-col overflow-hidden preview-fullscreen-shell"
    >
      <div
        id="preview-modal-dialog"
        className="w-full h-full flex flex-col overflow-hidden bg-[#f7f6f3]"
      >
        {/* 全版頂部標題列 */}
        <div
          className="text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 no-print shadow-xs"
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
              {guideTitle || '未命名旅程'}
            </span>
            <span className="text-[11px] bg-black/25 text-white/90 px-2 py-0.5 rounded-full border border-white/20 whitespace-nowrap shrink-0">
              唯讀
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleEditGuide}
              title="切換至編輯器修改此手冊"
              className="bg-blue-600/90 hover:bg-blue-500 text-white border border-blue-400/40 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors"
            >
              編輯
            </button>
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
            <button
              type="button"
              onClick={handleCloseModal}
              title="關閉預覽"
              className="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ml-0.5"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 唯讀預覽快速章節跳轉選單 */}
        <GuideAnchorBar scrollContainerRef={bodyRef} />

        {/* 全版中間捲動區（選項 A：內容寬版置中 max-w-5xl） */}
        <div
          id="preview-modal-body"
          ref={bodyRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 sm:px-6 sm:py-4"
        >
          <div className="max-w-5xl mx-auto">
            <GuideContainer isEditable={false} isModalView={true} />
          </div>
        </div>

        {/* 底部固定列：「🔗 分享手冊（免登入唯讀）」、「📄 下載 PDF」、「💾 下載網頁」（含 iPhone 底部安全區間距） */}
        <div className="bg-white border-t border-slate-200 px-3 sm:px-4 pt-2.5 preview-safe-bottom flex flex-wrap items-center justify-center gap-2 sm:gap-3 shrink-0 no-print">
          <button
            type="button"
            disabled={isSharing}
            onClick={handleShareReadOnlyHandbook}
            title="產生免登入唯讀手冊分享連結並複製邀請訊息"
            className={`flex-1 min-w-[130px] max-w-xs py-2.5 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-bold text-white transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-60 ${
              shareToast
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-[#c86d51] hover:bg-[#b55e43]'
            }`}
          >
            <span>{isSharing ? '⏳ 產生中...' : shareToast || '🔗 分享手冊'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="flex-1 min-w-[120px] max-w-xs py-2.5 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-bold text-white bg-slate-700 hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs"
          >
            📄 下載 PDF
          </button>

          <button
            type="button"
            onClick={handleDownloadHtml}
            className="flex-1 min-w-[120px] max-w-xs py-2.5 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-bold text-white bg-[#1a2a3a] hover:bg-[#0f172a] transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs"
          >
            💾 下載網頁
          </button>
        </div>
      </div>
    </div>
  );
};
