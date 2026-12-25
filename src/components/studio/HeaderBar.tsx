import React, { useRef, useState, useEffect } from 'react';
import {
  useGuideStore,
  generateShortTripCode,
  isLegacyLongTripId,
  isSampleProjectId,
} from '../../store/useGuideStore';
import { useAuthStore } from '../../store/useAuthStore';
import { showAppAlert, showAppConfirm } from '../../store/useDialogStore';
import { getHandbookThemeConfig } from '../../services/handbookThemes';

export interface HeaderBarProps {
  lastSavedAt: string;
  onEnableCoEditing?: () => void;
  onOpenMobileMenu?: () => void;
  onGuardNavigation?: (onProceed: () => void) => void;
  anchorBar?: React.ReactNode;
}

/**
 * 置頂常駐導覽、標題與快速章節跳轉列 (#sticky-top-header)：
 * - 固定於畫面最上方 (sticky top-0 z-40)
 * - 僅專案擁有者顯示「🤝 開啟共同編輯 / 👥 共同編輯開啟中」按鈕
 * - 雲端上傳與新專案 Room ID 編碼統一由右下角「💾 儲存」觸發
 */
export const HeaderBar: React.FC<HeaderBarProps> = ({
  lastSavedAt,
  onEnableCoEditing,
  onOpenMobileMenu,
  onGuardNavigation,
  anchorBar,
}) => {
  const guideTitle = useGuideStore((s) => s.guideTitle);
  const currentProjectId = useGuideStore((s) => s.currentProjectId);
  const isUnsavedNewProject = useGuideStore((s) => s.isUnsavedNewProject);
  const firebaseRoomId = useGuideStore((s) => s.firebaseRoomId);
  const ownerId = useGuideStore((s) => s.ownerId);
  const isCoEditing = useGuideStore((s) => s.isCoEditing);
  const projects = useGuideStore((s) => s.projects);
  const updateField = useGuideStore((s) => s.updateField);
  const returnToHub = useGuideStore((s) => s.returnToHub);
  const saveCurrentProjectToHub = useGuideStore((s) => s.saveCurrentProjectToHub);
  const createNewBlankTripAndEnter = useGuideStore((s) => s.createNewBlankTripAndEnter);
  const getSnapshot = useGuideStore((s) => s.getSnapshot);
  const importFromJSON = useGuideStore((s) => s.importFromJSON);
  const resetToDefault = useGuideStore((s) => s.resetToDefault);
  const disableCoEditingForCurrentProject = useGuideStore(
    (s) => s.disableCoEditingForCurrentProject
  );
  const appTheme = useGuideStore((s) => s.appTheme);
  const themeCfg = getHandbookThemeConfig(appTheme);

  const currentUser = useAuthStore((s) => s.currentUser);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = menuRef.current && menuRef.current.contains(target);
      const inMobile = mobileMenuRef.current && mobileMenuRef.current.contains(target);
      if (!inDesktop && !inMobile) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleExportJson = () => {
    setMoreMenuOpen(false);
    const data = getSnapshot();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateSuffix = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `${(data.guideTitle || 'travel_guide').replace(/[\\/:*?"<>|]/g, '_')}_${dateSuffix}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMoreMenuOpen(false);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        importFromJSON(parsed);
        showAppAlert('🎉 行程資料匯入成功！（請點擊右下角「💾 儲存」正式建立並上傳至雲端）', {
          title: '資料匯入完成',
        });
      } catch {
        showAppAlert('JSON 格式錯誤，請確認檔案！', {
          title: '匯入失敗',
          danger: true,
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClearProject = async () => {
    setMoreMenuOpen(false);
    const ok = await showAppConfirm('確定要清空本專案已填寫的所有明細內容嗎？', {
      title: '🗑️ 清空本專案內容確認',
      confirmLabel: '確定清空',
      danger: true,
    });
    if (ok) {
      resetToDefault();
    }
  };

  const currentProjectMeta = projects.find((p) => p.id === currentProjectId);
  const isSharedWithMe = Boolean(currentProjectMeta?.isSharedWithMe);
  const isProjectOwner =
    !isSharedWithMe && (!ownerId || ownerId === currentUser?.userId);
  const activeRoomId = (firebaseRoomId || currentProjectMeta?.roomId || '').trim();
  // 新建專案尚未按過「💾 儲存」正式建檔（尚未編碼 Room ID）前，不顯示開啟共同編輯按鈕
  const isFormallySaved = !isUnsavedNewProject && Boolean(activeRoomId);
  const coEditActive = Boolean(isCoEditing || isSharedWithMe);

  const runGuarded = (action: () => void) => {
    if (onGuardNavigation) {
      onGuardNavigation(action);
    } else {
      action();
    }
  };

  const handleToggleCoEditing = async () => {
    const nextVal = !isCoEditing;
    if (!nextVal) {
      const ok = await showAppConfirm(
        '確定要關閉此專案的共同編輯嗎？\n\n關閉後將立即下架雲端共編房間，所有已加入的共編旅伴將自動退出並從大廳移除此專案（您的個人專案資料不受影響）。',
        {
          title: '🔒 關閉共同編輯確認',
          confirmLabel: '確定關閉共編',
          danger: true,
        }
      );
      if (!ok) {
        return;
      }
      await disableCoEditingForCurrentProject();
      return;
    }
    if (isLegacyLongTripId(activeRoomId) || isSampleProjectId(activeRoomId)) {
      const existingIds = projects.flatMap((p) => [
        p.id,
        p.roomId || '',
        p.publicShareId || '',
      ]);
      const shortCode = generateShortTripCode(existingIds);
      updateField('firebaseRoomId', shortCode);
    }
    updateField('isCoEditing', true);
    saveCurrentProjectToHub();
    if (onEnableCoEditing) {
      onEnableCoEditing();
    }
  };

  const renderMoreMenuDropdown = () => (
    <div className="absolute right-0 mt-1.5 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-50 text-slate-700 text-xs font-semibold">
      {isUnsavedNewProject ? (
        <>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full text-left px-3.5 py-2.5 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
          >
            <span>📤 資料匯入 (JSON)</span>
          </button>
          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            onClick={handleClearProject}
            className="w-full text-left px-3.5 py-2.5 hover:bg-rose-50 text-rose-600 font-bold flex items-center gap-2 cursor-pointer"
          >
            <span>🗑️ 清空本專案內容</span>
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={handleExportJson}
          className="w-full text-left px-3.5 py-2.5 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
        >
          <span>📥 資料備份 (JSON)</span>
        </button>
      )}
    </div>
  );

  return (
    <header
      id="sticky-top-header"
      className="sticky top-0 z-40 bg-[#f4f6f8]/95 backdrop-blur-md border-b border-slate-300 shadow-sm no-print"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleImportJson}
      />

      {/* ==================== 手機版 (< md) 單列極簡頂部列 ==================== */}
      <nav
        className="md:hidden bg-[#0f172a] text-white px-2.5 py-2 border-b border-slate-800/80"
        style={
          themeCfg.isLiterary
            ? {
                background: themeCfg.headerBannerBg,
                borderBottomColor: themeCfg.headerAccentBorder,
              }
            : undefined
        }
      >
        <div className="flex items-center justify-between gap-1.5 min-h-[34px]">
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenMobileMenu && (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                title="開啟側邊選單"
                className="w-8 h-8 rounded-lg bg-black/20 hover:bg-black/30 border border-white/20 text-white text-sm font-bold inline-flex items-center justify-center cursor-pointer"
              >
                ☰
              </button>
            )}
            <button
              type="button"
              onClick={() => runGuarded(() => returnToHub())}
              className="h-8 px-2.5 rounded-lg bg-black/20 hover:bg-black/30 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              ← 大廳
            </button>
          </div>

          <div
            className="flex-1 min-w-0 text-center text-[13.5px] font-extrabold truncate px-1 inline-flex items-center justify-center gap-1.5"
            style={
              themeCfg.isLiterary
                ? { color: themeCfg.headerBannerTitle }
                : { color: '#f4d068' }
            }
          >
            {coEditActive && (
              <span
                title="共同編輯開啟中"
                className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_0_2px_rgba(74,222,128,0.35)]"
              />
            )}
            <span className="truncate">{guideTitle.trim() || '未命名新旅程'}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isProjectOwner && isFormallySaved && (
              <button
                type="button"
                onClick={handleToggleCoEditing}
                title={coEditActive ? '共同編輯開啟中（點擊關閉）' : '開啟共同編輯'}
                className={`h-8 px-2 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1 border whitespace-nowrap ${
                  coEditActive
                    ? 'bg-emerald-600 border-emerald-300/60 text-white'
                    : 'bg-black/20 border-white/25 text-white'
                }`}
              >
                <span>{coEditActive ? '👥 共編' : '🤝 共編'}</span>
              </button>
            )}

            <div ref={mobileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                className="h-8 px-2 rounded-lg bg-black/20 hover:bg-black/30 border border-white/25 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>⚡</span>
              </button>
              {moreMenuOpen && renderMoreMenuDropdown()}
            </div>
          </div>
        </div>
      </nav>

      {/* ==================== 桌機版 (md+) 雙層頂部列（維持原版不動） ==================== */}
      <nav
        id="mini-nav"
        className="hidden md:block bg-[#0f172a] text-white px-4 py-1.5 border-b border-slate-800"
        style={
          themeCfg.isLiterary
            ? {
                background: themeCfg.headerTopBg,
                borderBottomColor: themeCfg.sidebarBorder,
              }
            : undefined
        }
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 min-h-[26px]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => runGuarded(() => returnToHub())}
              className="bg-blue-600 hover:bg-blue-500 text-white border border-blue-400/40 px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              ⬅ 返回大廳
            </button>

            <span
              id="navCurrentTripName"
              className="text-[13px] font-semibold text-[#f4d068] truncate inline-flex items-center gap-1.5"
              style={
                themeCfg.isLiterary
                  ? { color: themeCfg.sidebarTitleColor }
                  : undefined
              }
            >
              {currentUser?.avatarUrl && (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.username}
                  referrerPolicy="no-referrer"
                  className="w-4 h-4 rounded-full border border-slate-500 shrink-0"
                />
              )}
              <span className="truncate">
                [{currentUser?.username}] {guideTitle.trim() || '未命名新旅程'}
              </span>
            </span>

            <span
              id="saveStatus"
              className={`hidden sm:inline-flex items-center text-[11px] whitespace-nowrap ${
                themeCfg.isLiterary ? 'text-white/75' : 'text-slate-400'
              }`}
            >
              {isUnsavedNewProject
                ? '· 📝 新專案（尚未儲存）'
                : lastSavedAt
                  ? `· 💾 本機暫存 (${lastSavedAt})`
                  : '· 💾 編輯中（按儲存上傳雲端）'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => runGuarded(() => createNewBlankTripAndEnter())}
              className="bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-600 px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              ＋ 新旅程
            </button>
          </div>
        </div>
      </nav>

      {/* 第二層（僅桌機 md+ 顯示）：精簡標題橫幅與主功能列 */}
      <div className="hidden md:block max-w-7xl mx-auto px-3 pt-1.5 pb-1">
        <div
          className="bg-gradient-to-r from-[#0d1b2a] via-[#1b263b] to-[#0d1b2a] text-white px-3.5 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2 shadow-xs"
          style={
            themeCfg.isLiterary
              ? {
                  background: themeCfg.headerBannerBg,
                  borderBottom: `2px solid ${themeCfg.headerAccentBorder}`,
                }
              : undefined
          }
        >
          <h1
            className={`m-0 text-sm sm:text-[16.5px] font-bold text-[#f4d068] flex items-center gap-1.5 ${
              themeCfg.isLiterary ? 'font-serif tracking-wider' : ''
            }`}
            style={
              themeCfg.isLiterary
                ? { color: themeCfg.headerBannerTitle }
                : undefined
            }
          >
            <span>旅行手冊製作系統</span>
          </h1>

          {/* 主按鈕：僅專案擁有者且已按過「💾 儲存」正式建檔後才顯示「開啟共同編輯」 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {isProjectOwner && isFormallySaved && (
              <button
                type="button"
                onClick={handleToggleCoEditing}
                className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer inline-flex items-center gap-1 border transition-colors shadow-xs ${
                  coEditActive
                    ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-400 text-white'
                    : 'bg-blue-600 hover:bg-blue-500 border-blue-400/60 text-white'
                }`}
              >
                {coEditActive ? '👥 共同編輯開啟中' : '🤝 開啟共同編輯'}
              </button>
            )}

            {/* ⚡ 快捷功能收納選單：新建草稿時僅顯示「資料匯入 / 清空本專案內容」；建立儲存後僅顯示「資料備份」 */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                className="bg-slate-700 hover:bg-slate-600 border border-slate-500 text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <span>⚡ 快捷功能</span>
              </button>

              {moreMenuOpen && renderMoreMenuDropdown()}
            </div>
          </div>
        </div>
      </div>

      {/* 第三層：常駐置頂「快速章節跳轉錨點列 / 手機單章節分頁列」 */}
      {anchorBar && (
        <div className="max-w-4xl mx-auto px-2.5 md:px-5">
          {anchorBar}
        </div>
      )}
    </header>
  );
};
