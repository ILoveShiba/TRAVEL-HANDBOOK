import React, { useRef, useState, useMemo, useEffect } from 'react';
import { useGuideStore } from '../../store/useGuideStore';
import { useAuthStore } from '../../store/useAuthStore';
import { showAppAlert } from '../../store/useDialogStore';
import { ProjectMeta } from '../../types/guide';
import { AdminMembersPanel } from './AdminMembersPanel';
import { isFirebaseDbConfigured } from '../../services/envConfig';
import { getHandbookThemeConfig } from '../../services/handbookThemes';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import {
  compressImageFileToDataUrl,
  PRESET_COVERS,
} from '../../services/imageUtils';

type HubSortField = 'startDate' | 'title' | 'updatedAt' | 'createdAt';
type HubSortOrder = 'asc' | 'desc';
type HubViewMode = 'card' | 'list';

const HUB_VIEW_MODE_KEY = 'travel_hub_view_mode';

function formatProjectDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

function computeTripDurationBadge(startDate?: string, endDate?: string): string | null {
  if (!startDate || !endDate) return null;
  const s = new Date(startDate);
  const e = new Date(endDate);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return null;
  const diffDays = Math.round((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  if (diffDays <= 0) return null;
  if (diffDays === 1) return '1 日遊';
  return `${diffDays}天${diffDays - 1}夜`;
}

function computeCountdownLabel(
  startDate: string | undefined,
  endDate: string | undefined,
  todayStr: string
): { label: string; isOngoing: boolean } {
  if (startDate && endDate && startDate <= todayStr && todayStr <= endDate) {
    return { label: '🔥 旅行中', isOngoing: true };
  }
  if (startDate) {
    const startMs = Date.parse(`${startDate}T00:00:00`);
    const todayMs = Date.parse(`${todayStr}T00:00:00`);
    if (Number.isFinite(startMs) && Number.isFinite(todayMs)) {
      const diff = Math.round((startMs - todayMs) / (24 * 60 * 60 * 1000));
      if (diff === 0) return { label: '✨ 今天出發', isOngoing: true };
      if (diff === 1) return { label: '✨ 明天出發', isOngoing: false };
      if (diff > 1) return { label: `✨ ${diff} 天後出發`, isOngoing: false };
    }
  }
  return { label: '🧳 籌備中', isOngoing: false };
}

export interface ProjectHubViewProps {
  onOpenMobileMenu?: () => void;
}

export const ProjectHubView: React.FC<ProjectHubViewProps> = ({
  onOpenMobileMenu,
}) => {
  const projects = useGuideStore((s) => s.projects);
  const trashedProjects = useGuideStore((s) => s.trashedProjects);
  const hubTab = useGuideStore((s) => s.hubTab);
  const setHubTab = useGuideStore((s) => s.setHubTab);
  const openProjectInGenerator = useGuideStore((s) => s.openProjectInGenerator);
  const openProjectInPreviewModal = useGuideStore((s) => s.openProjectInPreviewModal);
  const createNewBlankTripAndEnter = useGuideStore((s) => s.createNewBlankTripAndEnter);
  const deleteProjectFromHub = useGuideStore((s) => s.deleteProjectFromHub);
  const deleteAllProjectsToTrash = useGuideStore((s) => s.deleteAllProjectsToTrash);
  const restoreProjectFromTrash = useGuideStore((s) => s.restoreProjectFromTrash);
  const permanentlyDeleteFromTrash = useGuideStore((s) => s.permanentlyDeleteFromTrash);
  const emptyTrash = useGuideStore((s) => s.emptyTrash);
  const updateProjectCover = useGuideStore((s) => s.updateProjectCover);
  const appTheme = useGuideStore((s) => s.appTheme);
  const setThemeModalOpen = useGuideStore((s) => s.setThemeModalOpen);
  const themeCfg = getHandbookThemeConfig(appTheme);
  const activeView = useGuideStore((s) => s.activeView);
  const autoPullHubFromCloudIfConfigured = useGuideStore(
    (s) => s.autoPullHubFromCloudIfConfigured
  );
  const pruneDeletedSharedProjectsForCollaborator = useGuideStore(
    (s) => s.pruneDeletedSharedProjectsForCollaborator
  );
  const refreshOwnerCoEditingProjectsFromCloud = useGuideStore(
    (s) => s.refreshOwnerCoEditingProjectsFromCloud
  );

  const currentUser = useAuthStore((s) => s.currentUser);
  const settings = useAuthStore((s) => s.settings);
  const logout = useAuthStore((s) => s.logout);

  const [sortField, setSortField] = useState<HubSortField>('startDate');
  const [sortOrder, setSortOrder] = useState<HubSortOrder>('asc');
  const [viewMode, setViewMode] = useState<HubViewMode>(() => {
    try {
      return localStorage.getItem(HUB_VIEW_MODE_KEY) === 'list' ? 'list' : 'card';
    } catch {
      return 'card';
    }
  });
  const [isDeleteMode, setIsDeleteMode] = useState<boolean>(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState<boolean>(false);
  const isMobile = useIsMobileViewport();

  const handleSetViewMode = (mode: HubViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(HUB_VIEW_MODE_KEY, mode);
    } catch {}
  };
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  // 更換封面圖片彈窗狀態
  const [coverModalProject, setCoverModalProject] = useState<ProjectMeta | null>(null);
  const [coverDraftUrl, setCoverDraftUrl] = useState<string>('');
  const [isCompressingCover, setIsCompressingCover] = useState<boolean>(false);
  const coverUploadInputRef = useRef<HTMLInputElement>(null);

  // 登入或進入大廳時，依序從雲端拉取個人大廳備份 → 巡檢被刪除共編專案 → 拉取所有共編房間的最新內容（確保共編房間最新儲存永遠蓋過舊大廳快取）
  useEffect(() => {
    if (currentUser && activeView === 'hub') {
      autoPullHubFromCloudIfConfigured();
    }
  }, [currentUser?.userId, activeView]);

  // 在大廳視窗重新獲得焦點或每 15 秒定期巡檢「受邀參與的他人共編專案」與主人端的「共編人清單」
  useEffect(() => {
    if (!currentUser || activeView !== 'hub') return;
    const onFocus = () => {
      pruneDeletedSharedProjectsForCollaborator();
      refreshOwnerCoEditingProjectsFromCloud();
    };
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(() => {
      pruneDeletedSharedProjectsForCollaborator();
      refreshOwnerCoEditingProjectsFromCloud();
    }, 15000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, [currentUser?.userId, activeView]);

  const today = useMemo(() => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const sortProjectList = (list: ProjectMeta[]): ProjectMeta[] => {
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'title') {
        cmp = (a.title || '').localeCompare(b.title || '', 'zh-Hant-TW', {
          numeric: true,
        });
      } else if (sortField === 'updatedAt') {
        cmp = (a.updatedAt || a.createdAt || '').localeCompare(b.updatedAt || b.createdAt || '');
      } else if (sortField === 'createdAt') {
        cmp = (a.createdAt || a.updatedAt || '').localeCompare(b.createdAt || b.updatedAt || '');
      } else {
        const da = a.startDate || '';
        const db = b.startDate || '';
        cmp = da.localeCompare(db);
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });
  };

  const activeProjects = useMemo(
    () => sortProjectList(projects.filter((p) => !p.endDate || p.endDate >= today)),
    [projects, today, sortField, sortOrder]
  );

  const completedProjects = useMemo(
    () => sortProjectList(projects.filter((p) => Boolean(p.endDate && p.endDate < today))),
    [projects, today, sortField, sortOrder]
  );

  const renderCard = (project: ProjectMeta, isCompleted: boolean) => {
    const coverUrl =
      project.cover ||
      'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=600&q=80';

    const isSharedProject = Boolean(project.isSharedWithMe);

    const isTravelingNow =
      !isCompleted &&
      Boolean(project.startDate) &&
      Boolean(project.endDate) &&
      project.startDate <= today &&
      today <= project.endDate;

    return (
      <div
        key={project.id}
        className={`hub-project-card bg-white border rounded-[14px] overflow-hidden shadow-sm hover:-translate-y-1 hover:shadow-md transition-all flex flex-col ${
          isDeleteMode
            ? 'border-rose-300 ring-2 ring-rose-200/80'
            : 'border-slate-200'
        }`}
      >
        <div
          className="h-[135px] bg-cover bg-center relative bg-slate-300 group"
          style={{ backgroundImage: `url('${coverUrl}')` }}
        >
          {/* 左上角：僅專案擁有者可更換封面圖片（受邀共編專案不開放非擁有者更換） */}
          {!isSharedProject && (
            <button
              type="button"
              onClick={() => {
                setCoverModalProject(project);
                setCoverDraftUrl(project.cover || '');
              }}
              title="更換此專案的封面圖片（支援上傳本機照片、貼上網址或選擇主題圖庫）"
              className="absolute top-2.5 left-2.5 text-xs px-2.5 py-1 rounded-md font-semibold bg-slate-900/75 hover:bg-blue-600 text-white backdrop-blur-xs transition-colors cursor-pointer inline-flex items-center gap-1 shadow-xs"
            >
              <span>🖼️ 更換封面</span>
            </button>
          )}

          <span
            className={`absolute top-2.5 right-2.5 text-xs px-2.5 py-1 rounded-md font-semibold text-white shadow-xs ${
              isCompleted
                ? 'bg-slate-500/85'
                : isTravelingNow
                  ? 'bg-emerald-600/95 ring-2 ring-emerald-300/70'
                  : 'bg-slate-900/75'
            }`}
          >
            {isCompleted ? '已完結' : isTravelingNow ? '✈️ 旅行中' : '籌備中'}
          </span>

          {/* 共編識別徽章：受邀顯示擁有者、自己開啟共編顯示「👥 共編中」 */}
          {isSharedProject ? (
            <div className="absolute bottom-2 left-2.5">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-slate-900/75 text-white shadow-xs backdrop-blur-xs inline-flex items-center gap-1">
                <span>👤 {project.ownerName || '旅伴'}</span>
              </span>
            </div>
          ) : (
            project.isCoEditing && (
              <div className="absolute bottom-2 left-2.5">
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-emerald-700/90 text-white shadow-xs backdrop-blur-xs inline-flex items-center gap-1">
                  <span>👥 共編中</span>
                </span>
              </div>
            )
          )}
        </div>

        <div className="p-4 flex-1 flex flex-col">
          <div className="text-[1.1rem] font-bold text-slate-900 mb-1.5 line-clamp-1">
            {project.title}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[0.83rem] text-slate-500 mb-1.5">
            <span
              className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                project.tripType === 'domestic'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-sky-50 text-sky-800 border-sky-200'
              }`}
            >
              {project.tripType === 'domestic' ? '🚗 國內' : '✈️ 國外'}
            </span>
            <span>
              📅 {project.startDate || '未定'} ~ {project.endDate || '未定'}
            </span>
            {computeTripDurationBadge(project.startDate, project.endDate) && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                {computeTripDurationBadge(project.startDate, project.endDate)}
              </span>
            )}
          </div>

          {project.companions && project.companions.trim() ? (
            <div className="text-xs text-slate-600 mb-2 line-clamp-1">
              👥 旅伴：{project.companions.trim()}
            </div>
          ) : (
            <div className="mb-1.5" />
          )}

          <div className="text-[11px] text-slate-400 space-y-0.5 mb-3 pt-1.5 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span>🕒 建立：{formatProjectDateTime(project.createdAt)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>✏️ 修改：{formatProjectDateTime(project.updatedAt || project.createdAt)}</span>
            </div>
          </div>

          <div className="mt-auto flex items-center gap-2">
            {/* 僅籌備與進行中專案顯示「編輯行程」；典藏回憶僅顯示「翻閱手冊」 */}
            {!isCompleted && (
              <button
                type="button"
                onClick={() => openProjectInGenerator(project.id, false)}
                className="flex-1 text-center py-2 px-2.5 text-[0.85rem] rounded-md font-semibold bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors cursor-pointer"
              >
                ✏️ 編輯行程
              </button>
            )}
            <button
              type="button"
              onClick={() => openProjectInPreviewModal(project.id)}
              className="flex-1 text-center py-2 px-2.5 text-[0.85rem] rounded-md font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
            >
              📖 翻閱手冊
            </button>
            {isDeleteMode && (
              <button
                type="button"
                onClick={() => {
                  setConfirmDialog({
                    title: '🗑️ 移至刪除暫存區提醒',
                    message: `確定要刪除「${project.title}」嗎？\n\n系統會先將此專案與本機 JSON 檔案移至「刪除暫存區」保留 10 天，10 天後才會自動永久刪除，期間內您隨時可以一鍵還原！`,
                    confirmLabel: '確定移至暫存區 (保留10天)',
                    onConfirm: () => {
                      deleteProjectFromHub(project.id);
                      if (projects.length <= 1) {
                        setIsDeleteMode(false);
                      }
                    },
                  });
                }}
                title="移至刪除暫存區（保留 10 天後自動刪除）"
                className="w-[38px] py-2 text-center text-[0.85rem] rounded-md font-bold bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer shrink-0 shadow-xs"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderListRow = (project: ProjectMeta, isCompleted: boolean) => {
    const coverUrl =
      project.cover ||
      'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=600&q=80';
    const isSharedProject = Boolean(project.isSharedWithMe);
    const isTravelingNow =
      !isCompleted &&
      Boolean(project.startDate) &&
      Boolean(project.endDate) &&
      project.startDate <= today &&
      today <= project.endDate;
    const durationBadge = computeTripDurationBadge(project.startDate, project.endDate);

    return (
      <div
        key={project.id}
        className={`hub-project-row bg-white border rounded-xl p-3 shadow-2xs hover:shadow-sm transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isDeleteMode
            ? 'border-rose-300 ring-2 ring-rose-200/70'
            : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        {/* 左側：縮圖 ＋ 專案資訊 */}
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
          <div
            className="w-20 h-14 sm:w-24 sm:h-16 rounded-lg bg-cover bg-center bg-slate-200 shrink-0 relative overflow-hidden group"
            style={{ backgroundImage: `url('${coverUrl}')` }}
          >
            {!isSharedProject && (
              <button
                type="button"
                onClick={() => {
                  setCoverModalProject(project);
                  setCoverDraftUrl(project.cover || '');
                }}
                title="更換封面圖片"
                className="absolute inset-0 bg-slate-900/55 opacity-0 group-hover:opacity-100 text-white text-[10.5px] font-bold flex items-center justify-center transition-opacity cursor-pointer"
              >
                🖼️ 換封面
              </button>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-sm sm:text-[15px] text-slate-900 truncate max-w-full">
                {project.title}
              </span>
              <span
                className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                  project.tripType === 'domestic'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-sky-50 text-sky-800 border-sky-200'
                }`}
              >
                {project.tripType === 'domestic' ? '🚗 國內' : '✈️ 國外'}
              </span>
              <span
                className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full text-white shrink-0 ${
                  isCompleted
                    ? 'bg-slate-500'
                    : isTravelingNow
                      ? 'bg-emerald-600'
                      : 'bg-slate-800'
                }`}
              >
                {isCompleted ? '已完結' : isTravelingNow ? '✈️ 旅行中' : '籌備中'}
              </span>
              {isSharedProject ? (
                <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 shrink-0">
                  👤 {project.ownerName || '旅伴'}
                </span>
              ) : (
                project.isCoEditing && (
                  <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                    👥 共編中
                  </span>
                )
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600">
              <span>
                📅 {project.startDate || '未定'} ~ {project.endDate || '未定'}
              </span>
              {durationBadge && (
                <span className="text-[10.5px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  {durationBadge}
                </span>
              )}
              {project.companions && project.companions.trim() && (
                <span className="truncate max-w-[260px]">
                  👥 {project.companions.trim()}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
              <span>🕒 建立：{formatProjectDateTime(project.createdAt)}</span>
              <span>✏️ 修改：{formatProjectDateTime(project.updatedAt || project.createdAt)}</span>
            </div>
          </div>
        </div>

        {/* 右側：操作按鈕 */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isSharedProject && (
            <button
              type="button"
              onClick={() => {
                setCoverModalProject(project);
                setCoverDraftUrl(project.cover || '');
              }}
              title="更換封面圖片"
              className="sm:hidden px-2.5 py-1.5 text-xs rounded-md font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
            >
              🖼️
            </button>
          )}
          {!isCompleted && (
            <button
              type="button"
              onClick={() => openProjectInGenerator(project.id, false)}
              className="px-3 py-1.5 text-xs sm:text-[13px] rounded-md font-semibold bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              ✏️ 編輯行程
            </button>
          )}
          <button
            type="button"
            onClick={() => openProjectInPreviewModal(project.id)}
            className="px-3 py-1.5 text-xs sm:text-[13px] rounded-md font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            📖 翻閱手冊
          </button>
          {isDeleteMode && (
            <button
              type="button"
              onClick={() => {
                setConfirmDialog({
                  title: '🗑️ 移至刪除暫存區提醒',
                  message: `確定要刪除「${project.title}」嗎？\n\n系統會先將此專案與本機 JSON 檔案移至「刪除暫存區」保留 10 天，10 天後才會自動永久刪除，期間內您隨時可以一鍵還原！`,
                  confirmLabel: '確定移至暫存區 (保留10天)',
                  onConfirm: () => {
                    deleteProjectFromHub(project.id);
                    if (projects.length <= 1) {
                      setIsDeleteMode(false);
                    }
                  },
                });
              }}
              title="移至刪除暫存區（保留 10 天後自動刪除）"
              className="px-2.5 py-1.5 text-xs rounded-md font-bold bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer shrink-0 shadow-xs"
            >
              ✕
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderProjectCollection = (
    list: ProjectMeta[],
    resolveCompleted: (p: ProjectMeta) => boolean
  ) =>
    viewMode === 'list' ? (
      <div className="space-y-2.5">
        {list.map((p) => renderListRow(p, resolveCompleted(p)))}
      </div>
    ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {list.map((p) => renderCard(p, resolveCompleted(p)))}
      </div>
    );

  const isAdmin = currentUser?.role === 'admin';
  const cloudConnected = isFirebaseDbConfigured();
  const showMembersTab = isAdmin && hubTab === 'members';
  const showActiveSection = !showMembersTab && (hubTab === 'all' || hubTab === 'active');
  const showCompletedSection = !showMembersTab && (hubTab === 'all' || hubTab === 'completed');
  const showTrashSection = !showMembersTab && (hubTab === 'all' || hubTab === 'trash');

  const pageHeading =
    showMembersTab
      ? '🛡️ 會員管理'
      : hubTab === 'active'
        ? '🧳 籌備專案'
        : hubTab === 'completed'
          ? '📜 典藏專案'
          : hubTab === 'trash'
            ? '🗑️ 刪除暫存區'
            : '✈️ 旅遊手冊管理中心';

  const mobileActiveTab: 'active' | 'completed' | 'trash' =
    hubTab === 'completed' ? 'completed' : hubTab === 'trash' ? 'trash' : 'active';

  const promptMoveProjectToTrash = (project: ProjectMeta) => {
    setConfirmDialog({
      title: '🗑️ 移至刪除暫存區提醒',
      message: `確定要刪除「${project.title}」嗎？\n\n系統會先將此專案與本機 JSON 檔案移至「刪除暫存區」保留 10 天，10 天後才會自動永久刪除，期間內您隨時可以一鍵還原！`,
      confirmLabel: '確定移至暫存區 (保留10天)',
      onConfirm: () => {
        deleteProjectFromHub(project.id);
        if (projects.length <= 1) {
          setIsDeleteMode(false);
        }
      },
    });
  };

  const renderMobileHubView = () => {
    const firstActive = activeProjects[0] || null;
    const restActive = activeProjects.slice(1);
    const defaultCover =
      'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=900&q=80';
    const userInitial = (currentUser?.username || '旅').trim().charAt(0) || '旅';

    return (
      <div className="min-h-screen bg-slate-50 pb-24">
        {/* 方案 1：極簡單列頂部 App Header */}
        <header
          className="sticky top-0 z-30 text-white px-3.5 py-2.5 shadow-sm"
          style={
            themeCfg.isLiterary
              ? {
                  background: themeCfg.headerBannerBg,
                  borderBottom: `2px solid ${themeCfg.headerAccentBorder}`,
                }
              : {
                  background: '#0f172a',
                  borderBottom: '1px solid #1e293b',
                }
          }
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {currentUser?.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.username}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full border border-white/40 shrink-0 shadow-xs"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-white text-slate-800 font-extrabold text-sm inline-flex items-center justify-center shrink-0 shadow-xs">
                  {userInitial}
                </span>
              )}
              <div className="min-w-0">
                <div className="text-[15.5px] font-extrabold leading-tight truncate">
                  {showMembersTab ? '🛡️ 會員管理' : '旅遊手冊大廳'}
                </div>
                <div className="text-[11px] opacity-90 truncate">
                  {currentUser?.username} · ☁️ {cloudConnected ? '已同步' : '本機模式'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {showMembersTab ? (
                <button
                  type="button"
                  onClick={() => setHubTab('all')}
                  className="h-8 px-2.5 rounded-lg bg-black/20 border border-white/25 text-white text-xs font-bold cursor-pointer"
                >
                  ← 返回大廳
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setThemeModalOpen(true)}
                  title="版面設定"
                  className="h-8 px-2.5 rounded-lg bg-black/20 border border-white/25 text-white text-xs font-bold cursor-pointer"
                >
                  🎨
                </button>
              )}
              {onOpenMobileMenu && (
                <button
                  type="button"
                  onClick={onOpenMobileMenu}
                  title="開啟選單"
                  className="h-8 px-2.5 rounded-lg bg-black/20 border border-white/25 text-white text-sm font-bold cursor-pointer"
                >
                  ☰
                </button>
              )}
            </div>
          </div>
        </header>

        {/* 方案 1：2pt 圓角分段頁籤 ＋ 右側「⇅ 篩選」 */}
        {!showMembersTab && (
          <div className="sticky top-[56px] z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { key: 'active' as const, label: `籌備中 (${activeProjects.length})` },
                { key: 'completed' as const, label: `典藏 (${completedProjects.length})` },
                { key: 'trash' as const, label: `暫存 (${trashedProjects.length})` },
              ].map((t) => {
                const active = mobileActiveTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setHubTab(t.key)}
                    style={{
                      borderRadius: '2pt',
                      ...(active && themeCfg.isLiterary
                        ? {
                            backgroundColor: themeCfg.primaryBtnBg,
                            borderColor: themeCfg.primaryBtnBg,
                            color: themeCfg.primaryBtnText,
                          }
                        : undefined),
                    }}
                    className={`px-3 py-1.5 text-[13px] font-extrabold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#c86d51] border-[#c86d51] text-white shadow-2xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {isDeleteMode ? (
              <button
                type="button"
                onClick={() => setIsDeleteMode(false)}
                style={{ borderRadius: '2pt' }}
                className="px-2.5 py-1.5 text-[12.5px] font-extrabold bg-rose-600 text-white border border-rose-600 whitespace-nowrap shrink-0 cursor-pointer"
              >
                ✓ 完成刪除
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMobileFilterOpen(true)}
                style={{ borderRadius: '2pt' }}
                className="px-2.5 py-1.5 text-[12.5px] font-extrabold bg-white text-slate-700 border border-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                ⇅ 篩選
              </button>
            )}
          </div>
        )}

        <div className="px-3 pt-3.5">
          {showMembersTab ? (
            <AdminMembersPanel />
          ) : mobileActiveTab === 'active' ? (
            /* ==================== 籌備中：採用方案 2（近期出發焦點大卡 ＋ 其餘精簡橫式清單） ==================== */
            <div className="space-y-4">
              {!firstActive ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-slate-500 text-sm">
                  目前沒有籌備或進行中的旅程，點擊右下角「＋ 開啟新旅程」立即規劃！
                </div>
              ) : (
                <>
                  {/* 最近一趟旅程・焦點主卡 */}
                  <div>
                    <div className="text-[13px] font-extrabold text-slate-500 mb-2 px-0.5">
                      ✨ 最近一趟旅程
                    </div>
                    {(() => {
                      const p = firstActive;
                      const coverUrl = p.cover || defaultCover;
                      const cd = computeCountdownLabel(p.startDate, p.endDate, today);
                      const dur = computeTripDurationBadge(p.startDate, p.endDate);
                      const isShared = Boolean(p.isSharedWithMe);
                      return (
                        <div
                          className={`bg-white rounded-2xl overflow-hidden shadow-md border ${
                            isDeleteMode ? 'border-rose-300 ring-2 ring-rose-200' : 'border-slate-200'
                          }`}
                        >
                          <div
                            className="relative h-40 bg-cover bg-center bg-slate-200"
                            style={{ backgroundImage: `url('${coverUrl}')` }}
                          >
                            <div className="absolute inset-0 bg-gradient-to-b from-slate-900/15 via-slate-900/15 to-slate-900/75" />
                            <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                              <span
                                className={`text-[11.5px] font-extrabold px-2.5 py-0.5 rounded-full text-white backdrop-blur-xs ${
                                  cd.isOngoing ? 'bg-emerald-600/90' : 'bg-slate-900/65'
                                }`}
                              >
                                {cd.label}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {isShared ? (
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-600/85 text-white">
                                    👤 {p.ownerName || '旅伴'}
                                  </span>
                                ) : (
                                  p.isCoEditing && (
                                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-600/90 text-white">
                                      👥 共編中
                                    </span>
                                  )
                                )}
                                {!isShared && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCoverModalProject(p);
                                      setCoverDraftUrl(p.cover || '');
                                    }}
                                    title="更換封面"
                                    className="w-7 h-7 rounded-full bg-slate-900/55 text-white text-xs inline-flex items-center justify-center cursor-pointer"
                                  >
                                    🖼️
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="absolute left-3 right-3 bottom-2.5 text-white">
                              <h3 className="text-[18px] font-extrabold leading-snug line-clamp-2 drop-shadow-xs">
                                {p.title}
                              </h3>
                              <div className="text-[12.5px] opacity-95 mt-0.5">
                                📅 {p.startDate || '未定'} ~ {p.endDate || '未定'}
                                {dur ? ` · ${dur}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="p-3 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openProjectInGenerator(p.id, false)}
                              className="flex-1 h-11 rounded-xl bg-[#38516D] hover:bg-[#2c4157] text-white text-[14.5px] font-extrabold cursor-pointer"
                            >
                              ✏️ 編輯行程
                            </button>
                            <button
                              type="button"
                              onClick={() => openProjectInPreviewModal(p.id)}
                              className="flex-1 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[14.5px] font-extrabold cursor-pointer"
                            >
                              📖 翻閱手冊
                            </button>
                            {isDeleteMode && (
                              <button
                                type="button"
                                onClick={() => promptMoveProjectToTrash(p)}
                                className="w-11 h-11 rounded-xl bg-rose-600 text-white text-sm font-extrabold cursor-pointer shrink-0"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* 其餘籌備中旅程：精簡左圖右文橫式卡片 */}
                  {restActive.length > 0 && (
                    <div>
                      <div className="text-[13px] font-extrabold text-slate-500 mb-2 px-0.5">
                        🧳 其他籌備中旅程（{restActive.length}）
                      </div>
                      <div className="space-y-2.5">
                        {restActive.map((p) => {
                          const coverUrl = p.cover || defaultCover;
                          const cd = computeCountdownLabel(p.startDate, p.endDate, today);
                          const isShared = Boolean(p.isSharedWithMe);
                          return (
                            <div
                              key={p.id}
                              className={`bg-white rounded-2xl p-2.5 border shadow-2xs flex items-center gap-2.5 ${
                                isDeleteMode ? 'border-rose-300 ring-1 ring-rose-200' : 'border-slate-200'
                              }`}
                            >
                              <div
                                onClick={() => {
                                  if (!isShared) {
                                    setCoverModalProject(p);
                                    setCoverDraftUrl(p.cover || '');
                                  }
                                }}
                                className="w-[70px] h-[70px] rounded-xl bg-cover bg-center bg-slate-200 shrink-0 relative overflow-hidden"
                                style={{ backgroundImage: `url('${coverUrl}')` }}
                              />

                              <div
                                onClick={() => openProjectInGenerator(p.id, false)}
                                className="flex-1 min-w-0 cursor-pointer space-y-1"
                              >
                                <div className="text-[15px] font-extrabold text-slate-900 truncate">
                                  {p.title}
                                </div>
                                <div className="text-[12px] text-slate-500 truncate">
                                  📅 {p.startDate || '未定'} ~ {p.endDate || '未定'}
                                </div>
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                    {cd.label}
                                  </span>
                                  {isShared ? (
                                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                                      👤 {p.ownerName || '旅伴'}
                                    </span>
                                  ) : (
                                    p.isCoEditing && (
                                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                                        👥 共編
                                      </span>
                                    )
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-col gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openProjectInGenerator(p.id, false)}
                                  className="px-3 py-1.5 rounded-lg bg-[#38516D] text-white text-[12.5px] font-extrabold cursor-pointer"
                                >
                                  編輯
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openProjectInPreviewModal(p.id)}
                                  className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[12.5px] font-extrabold cursor-pointer"
                                >
                                  翻閱
                                </button>
                                {isDeleteMode && (
                                  <button
                                    type="button"
                                    onClick={() => promptMoveProjectToTrash(p)}
                                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[12.5px] font-extrabold cursor-pointer"
                                  >
                                    刪除
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : mobileActiveTab === 'completed' ? (
            /* ==================== 典藏回憶：方案 1 大圖質感卡（僅顯示翻閱手冊） ==================== */
            <div className="space-y-3.5">
              {completedProjects.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-slate-500 text-sm">
                  尚無已完結的過往旅程紀錄
                </div>
              ) : (
                completedProjects.map((p) => {
                  const coverUrl = p.cover || defaultCover;
                  const dur = computeTripDurationBadge(p.startDate, p.endDate);
                  return (
                    <div
                      key={p.id}
                      className={`bg-white rounded-2xl overflow-hidden shadow-sm border ${
                        isDeleteMode ? 'border-rose-300 ring-2 ring-rose-200' : 'border-slate-200'
                      }`}
                    >
                      <div
                        className="relative h-36 bg-cover bg-center bg-slate-200"
                        style={{ backgroundImage: `url('${coverUrl}')` }}
                      >
                        <div className="absolute inset-0 bg-gradient-to-b from-slate-900/10 to-slate-900/75" />
                        <div className="absolute top-2.5 left-2.5">
                          <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-slate-900/65 text-white">
                            📜 典藏回憶
                          </span>
                        </div>
                        <div className="absolute left-3 right-3 bottom-2.5 text-white">
                          <h3 className="text-[17px] font-extrabold leading-snug line-clamp-2">
                            {p.title}
                          </h3>
                          <div className="text-[12px] opacity-95 mt-0.5">
                            📅 {p.startDate || '未定'} ~ {p.endDate || '未定'}
                            {dur ? ` · ${dur}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="p-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openProjectInPreviewModal(p.id)}
                          className="flex-1 h-10 rounded-xl text-white text-[14px] font-extrabold cursor-pointer"
                          style={
                            themeCfg.isLiterary
                              ? { background: themeCfg.headerBannerBg }
                              : { background: '#38516D' }
                          }
                        >
                          📖 翻閱手冊
                        </button>
                        {isDeleteMode && (
                          <button
                            type="button"
                            onClick={() => promptMoveProjectToTrash(p)}
                            className="w-10 h-10 rounded-xl bg-rose-600 text-white text-sm font-extrabold cursor-pointer shrink-0"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            /* ==================== 刪除暫存區 ==================== */
            <div className="space-y-3">
              {trashedProjects.length > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDialog({
                        title: '🚨 永久清空暫存區提醒',
                        message: `確定要立即永久刪除暫存區內的全部 ${trashedProjects.length} 筆專案嗎？\n\n注意：清空後將一併從本機硬碟暫存資料夾移除，無法再還原！`,
                        confirmLabel: '確定永久清空',
                        onConfirm: () => emptyTrash(),
                      });
                    }}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold cursor-pointer"
                  >
                    🔥 立即清空暫存區
                  </button>
                </div>
              )}
              {trashedProjects.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-slate-500 text-sm">
                  🗑️ 刪除暫存區目前是空的（刪除的專案會保留 10 天）
                </div>
              ) : (
                trashedProjects.map((entry) => {
                  const remainMs = Math.max(
                    0,
                    new Date(entry.expiresAt).getTime() - Date.now()
                  );
                  const remainDays = Math.max(
                    1,
                    Math.ceil(remainMs / (24 * 60 * 60 * 1000))
                  );
                  return (
                    <div
                      key={entry.project.id}
                      className="bg-white border border-rose-200 rounded-2xl p-4 shadow-2xs space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11.5px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                          ⏳ 剩餘 {remainDays} 天自動刪除
                        </span>
                        <span className="text-[11.5px] text-slate-400">
                          刪除於 {new Date(entry.deletedAt).toLocaleDateString('zh-TW')}
                        </span>
                      </div>
                      <div className="text-[15.5px] font-extrabold text-slate-900">
                        {entry.project.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        📅 {entry.project.startDate || '未定'} ~ {entry.project.endDate || '未定'}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => restoreProjectFromTrash(entry.project.id)}
                          className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer"
                        >
                          ↩️ 還原專案
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDialog({
                              title: '🚨 永久刪除此專案提醒',
                              message: `確定要立即永久刪除「${entry.project.title}」嗎？\n永久刪除後將無法從暫存區恢復！`,
                              confirmLabel: '立即永久刪除',
                              onConfirm: () => permanentlyDeleteFromTrash(entry.project.id),
                            });
                          }}
                          className="px-4 py-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-extrabold cursor-pointer"
                        >
                          永久刪除
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* 右下角懸浮「＋ 開啟新旅程」主鈕 */}
        {!showMembersTab && !isDeleteMode && (
          <button
            type="button"
            onClick={createNewBlankTripAndEnter}
            className="fixed right-4 z-30 h-12 px-5 rounded-full text-white text-[14.5px] font-extrabold shadow-xl inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              bottom: 'max(18px, calc(env(safe-area-inset-bottom, 0px) + 14px))',
              background: themeCfg.isLiterary
                ? themeCfg.headerBannerBg
                : 'linear-gradient(90deg, #c86d51 0%, #b55e43 100%)',
            }}
          >
            <span>＋ 開啟新旅程</span>
          </button>
        )}

        {/* 手機大廳「⇅ 篩選與排序」底部抽屜 */}
        {mobileFilterOpen && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex flex-col justify-end"
            onClick={() => setMobileFilterOpen(false)}
          >
            <div
              className="bg-white rounded-t-[22px] p-5 space-y-4 shadow-2xl"
              style={{
                paddingBottom: 'max(24px, calc(env(safe-area-inset-bottom, 0px) + 18px))',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h4 className="text-[16px] font-extrabold text-slate-900">⇅ 排序與專案管理</h4>
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(false)}
                  className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-500">排序依據</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { val: 'startDate' as const, label: '出發日期' },
                    { val: 'updatedAt' as const, label: '修改時間' },
                    { val: 'createdAt' as const, label: '建立時間' },
                    { val: 'title' as const, label: '手冊標題' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setSortField(opt.val)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border cursor-pointer ${
                        sortField === opt.val
                          ? 'bg-[#38516D] text-white border-[#38516D]'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-500">排序方向</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSortOrder('asc')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border cursor-pointer ${
                      sortOrder === 'asc'
                        ? 'bg-[#38516D] text-white border-[#38516D]'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {sortField === 'startDate'
                      ? '由近到遠'
                      : sortField === 'title'
                        ? 'A → Z'
                        : '由舊到新'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortOrder('desc')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border cursor-pointer ${
                      sortOrder === 'desc'
                        ? 'bg-[#38516D] text-white border-[#38516D]'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {sortField === 'startDate'
                      ? '由遠到近'
                      : sortField === 'title'
                        ? 'Z → A'
                        : '由新到舊'}
                  </button>
                </div>
              </div>

              {projects.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileFilterOpen(false);
                    setIsDeleteMode(true);
                  }}
                  className="w-full py-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-extrabold cursor-pointer"
                >
                  🗑️ 進入批次刪除模式
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div id="hub-view" className={`min-h-screen bg-slate-50 no-print ${isMobile ? '' : 'px-4 pt-5 pb-20'}`}>
      {isMobile ? (
        renderMobileHubView()
      ) : (
      <div className="max-w-[1080px] mx-auto">
        {/* 會員／管理者資訊與全域儲存狀態頂部列 */}
        <div
          className="bg-slate-900 text-white rounded-xl px-4 py-2.5 mb-6 flex flex-wrap items-center justify-between gap-2 shadow-sm"
          style={
            themeCfg.isLiterary
              ? {
                  background: themeCfg.headerTopBg,
                  borderBottom: `2px solid ${themeCfg.headerAccentBorder}`,
                }
              : undefined
          }
        >
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {onOpenMobileMenu && (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                title="開啟左側選單"
                className="md:hidden bg-slate-800 hover:bg-slate-700 text-white px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer"
              >
                ☰ 選單
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 font-bold bg-blue-600/30 border border-blue-400/40 text-blue-200 px-2.5 py-1 rounded-full">
              {currentUser?.avatarUrl && (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.username}
                  referrerPolicy="no-referrer"
                  className="w-4 h-4 rounded-full border border-blue-300/60 shrink-0"
                />
              )}
              <span>
                {currentUser?.role === 'admin'
                  ? `🛡️ 管理者：${currentUser?.username}`
                  : currentUser?.authProvider === 'google'
                    ? `G 會員：${currentUser?.username}`
                    : `👤 會員：${currentUser?.username}`}
              </span>
            </span>

            <span className="inline-flex items-center gap-1 text-slate-300">
              <span>
                ☁️ 雲端同步 {cloudConnected ? '(已連線)' : '(未設定 .env)'}
                {settings.localFolderName ? ` · 📂 ${settings.localFolderName}` : ''}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setThemeModalOpen(true)}
              className="bg-white/15 hover:bg-white/25 text-white border border-white/25 px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="切換全站與手冊版面主題"
            >
              <span>🎨 版面設定</span>
              <span className="hidden sm:inline text-[10.5px] opacity-85">
                ({themeCfg.shortName})
              </span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setHubTab(showMembersTab ? 'all' : 'members')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer border ${
                  showMembersTab
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-400'
                    : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-slate-700'
                }`}
              >
                <span>{showMembersTab ? '🏠 返回大廳' : '🛡️ 會員管理'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => logout()}
              className="bg-rose-950/80 hover:bg-rose-900 text-rose-200 border border-rose-800/60 px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>🚪 登出</span>
            </button>
          </div>
        </div>

        {/* 頂部標題列 */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-7">
          <div>
            <h1 className="text-2xl sm:text-[1.6rem] font-bold text-slate-900 flex items-center gap-2">
              <span>{pageHeading}</span>
            </h1>
          </div>

          {!showMembersTab && (
            <div className="flex flex-wrap items-center gap-2">
            {/* 顯示模式切換：卡片 / 清單 */}
            <div
              className="h-[38px] inline-flex items-center bg-white border border-slate-300 rounded-lg p-0.5 text-xs font-bold shadow-2xs"
              role="group"
              aria-label="顯示模式切換"
            >
              <button
                type="button"
                onClick={() => handleSetViewMode('card')}
                className={`h-full px-3 rounded-md transition-colors cursor-pointer inline-flex items-center gap-1 ${
                  viewMode === 'card'
                    ? 'bg-[#334155] text-[#fde68a] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                style={
                  viewMode === 'card' && themeCfg.isLiterary
                    ? {
                        background: themeCfg.topbarBg,
                        color: themeCfg.topbarTitleColor,
                      }
                    : undefined
                }
              >
                <span>▦ 卡片</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetViewMode('list')}
                className={`h-full px-3 rounded-md transition-colors cursor-pointer inline-flex items-center gap-1 ${
                  viewMode === 'list'
                    ? 'bg-[#334155] text-[#fde68a] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                style={
                  viewMode === 'list' && themeCfg.isLiterary
                    ? {
                        background: themeCfg.topbarBg,
                        color: themeCfg.topbarTitleColor,
                      }
                    : undefined
                }
              >
                <span>☰ 清單</span>
              </button>
            </div>

            {/* 專案排序下拉選單與正序／倒序切換 */}
            <div className="h-[38px] inline-flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-3 text-xs font-bold text-slate-700 shadow-2xs">
              <span className="text-slate-500">🔃 排序：</span>
              <select
                value={sortField}
                onChange={(e) => setSortField(e.target.value as HubSortField)}
                className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="startDate">出發日期</option>
                <option value="title">手冊標題</option>
                <option value="updatedAt">修改時間</option>
                <option value="createdAt">建立時間</option>
              </select>
              <span className="text-slate-300">|</span>
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as HubSortOrder)}
                className="bg-transparent font-bold text-[#334155] focus:outline-none cursor-pointer"
              >
                <option value="asc">
                  {sortField === 'startDate'
                    ? '由近到遠'
                    : sortField === 'title'
                      ? 'A → Z'
                      : '由舊到新'}
                </option>
                <option value="desc">
                  {sortField === 'startDate'
                    ? '由遠到近'
                    : sortField === 'title'
                      ? 'Z → A'
                      : '由新到舊'}
                </option>
              </select>
            </div>

            {projects.length > 0 && (
              <button
                type="button"
                onClick={() => setIsDeleteMode((prev) => !prev)}
                className={`h-[38px] px-3.5 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer border shadow-2xs ${
                  isDeleteMode
                    ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700'
                    : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'
                }`}
              >
                <span>{isDeleteMode ? '✓ 完成刪除' : '🗑️ 刪除'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={createNewBlankTripAndEnter}
              className="h-[38px] px-4 rounded-lg bg-[#c86d51] hover:bg-[#b55e43] border border-[#c86d51] text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
              style={
                themeCfg.isLiterary
                  ? {
                      backgroundColor: themeCfg.primaryBtnBg,
                      borderColor: themeCfg.primaryBtnBg,
                      color: themeCfg.primaryBtnText,
                    }
                  : undefined
              }
            >
              <span>➕ 開啟新旅程</span>
            </button>
          </div>
          )}
        </div>

        {/* 管理者專屬：🛡️ 白名單與會員統一管理面板 */}
        {showMembersTab && <AdminMembersPanel />}

        {/* 籌備與進行中專案 */}
        {showActiveSection && (
          <>
            <div className="text-[1.15rem] font-semibold my-6 mb-4 flex items-center gap-2 text-slate-700">
              <span>🧳 籌備與進行中專案</span>
              <span className="text-xs bg-slate-200 text-slate-600 px-2.5 py-0.5 rounded-full">
                {activeProjects.length}
              </span>
            </div>

            {activeProjects.length > 0 ? (
              renderProjectCollection(activeProjects, () => false)
            ) : (
              <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center text-slate-400 text-sm">
                目前沒有籌備或進行中的旅程，點擊右上角「➕ 開啟新旅程」立即開始規劃！
              </div>
            )}
          </>
        )}

        {/* 典藏回憶｜已完成專案 */}
        {showCompletedSection && (
          <>
            <div className="text-[1.15rem] font-semibold mt-9 mb-4 flex items-center gap-2 text-slate-700">
              <span>📜 典藏回憶｜已完成專案</span>
              <span className="text-xs bg-slate-200 text-slate-600 px-2.5 py-0.5 rounded-full">
                {completedProjects.length}
              </span>
            </div>

            {completedProjects.length > 0 ? (
              renderProjectCollection(completedProjects, () => true)
            ) : (
              <div className="bg-white border border-dashed border-slate-300 rounded-xl p-6 text-center text-slate-400 text-sm">
                尚無已完結的過往旅程紀錄
              </div>
            )}
          </>
        )}

        {/* 刪除暫存區 */}
        {showTrashSection && (
        <details
          open={hubTab === 'trash' || trashedProjects.length > 0}
          className="mt-10 bg-white border border-rose-200 rounded-xl overflow-hidden shadow-2xs"
        >
          <summary className="px-4 py-3 bg-rose-50/70 border-b border-rose-100 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-rose-900">
                🗑️ 刪除暫存區
              </span>
              <span className="text-xs font-bold bg-rose-200 text-rose-900 px-2.5 py-0.5 rounded-full">
                {trashedProjects.length}
              </span>
            </div>

            {trashedProjects.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setConfirmDialog({
                    title: '🚨 永久清空暫存區提醒',
                    message: `確定要立即永久刪除暫存區內的全部 ${trashedProjects.length} 筆專案嗎？\n\n注意：清空後將一併從本機硬碟暫存資料夾移除，無法再還原！`,
                    confirmLabel: '確定永久清空',
                    onConfirm: () => emptyTrash(),
                  });
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white px-3 py-1 rounded-lg text-xs font-bold cursor-pointer"
              >
                🔥 立即清空暫存區
              </button>
            )}
          </summary>

          <div className="p-4">
            {trashedProjects.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {trashedProjects.map((entry) => {
                  const remainMs = Math.max(
                    0,
                    new Date(entry.expiresAt).getTime() - Date.now()
                  );
                  const remainDays = Math.max(
                    1,
                    Math.ceil(remainMs / (24 * 60 * 60 * 1000))
                  );
                  return (
                    <div
                      key={entry.project.id}
                      className="border border-slate-200 bg-slate-50 rounded-xl p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                            ⏳ 剩餘 {remainDays} 天自動刪除
                          </span>
                          <span className="text-[11px] text-slate-400">
                            刪除於 {new Date(entry.deletedAt).toLocaleDateString('zh-TW')}
                          </span>
                        </div>
                        <div className="font-bold text-slate-800 text-sm line-clamp-1">
                          {entry.project.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          📅 {entry.project.startDate || '未定'} ~ {entry.project.endDate || '未定'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-200/80">
                        <button
                          type="button"
                          onClick={() => restoreProjectFromTrash(entry.project.id)}
                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          ↩️ 還原專案
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDialog({
                              title: '🚨 永久刪除此專案提醒',
                              message: `確定要立即永久刪除「${entry.project.title}」嗎？\n永久刪除後將無法從暫存區恢復！`,
                              confirmLabel: '立即永久刪除',
                              onConfirm: () =>
                                permanentlyDeleteFromTrash(entry.project.id),
                            });
                          }}
                          className="py-1.5 px-2.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 text-xs font-bold cursor-pointer"
                        >
                          永久刪除
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center text-slate-400 text-xs py-2">
                目前沒有已刪除的專案（刪除的專案會在此保留 10 天）
              </div>
            )}
          </div>
        </details>
        )}
      </div>
      )}

      {/* 更換專案封面圖片彈窗（支援上傳本機照片自動轉 Base64 同步雲端、貼上圖片網址、或套用精選主題圖庫） */}
      {coverModalProject && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCoverModalProject(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  🖼️ 更換專案封面圖片
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  專案名稱：<span className="font-bold text-blue-600">{coverModalProject.title}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCoverModalProject(null)}
                className="text-slate-400 hover:text-slate-700 px-2 py-1 rounded-lg text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* 即時封面預覽區 */}
            <div className="mb-4">
              <div className="text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                <span>目前封面預覽：</span>
                {coverDraftUrl.startsWith('data:image/') && (
                  <span className="text-[11px] text-emerald-700 font-semibold">
                    ✓ 本機照片已壓縮內嵌（換瀏覽器或雲端同步皆可直接顯示）
                  </span>
                )}
              </div>
              <div
                className="h-40 w-full rounded-xl bg-cover bg-center border border-slate-200 bg-slate-100 shadow-inner"
                style={{
                  backgroundImage: `url('${
                    coverDraftUrl.trim() ||
                    'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=720&q=80'
                  }')`,
                }}
              />
            </div>

            {/* 方式一：從電腦或手機上傳照片 */}
            <div className="mb-4 bg-blue-50/60 border border-blue-200 rounded-xl p-3.5">
              <div className="text-xs font-bold text-blue-950 mb-1">
                📁 方式 1：上傳本機照片（自動壓縮並同步雲端）
              </div>
              <p className="text-[11px] text-slate-600 mb-2">
                💡 建議尺寸：橫向照片（比例 16:9 或 5:2，如 1200×480 px），主體置中即可避免上下被裁切。
              </p>
              <input
                ref={coverUploadInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setIsCompressingCover(true);
                  try {
                    const dataUrl = await compressImageFileToDataUrl(file);
                    setCoverDraftUrl(dataUrl);
                  } catch (err: any) {
                    showAppAlert(err?.message || '圖片處理失敗', {
                      title: '圖片上傳失敗',
                      danger: true,
                    });
                  } finally {
                    setIsCompressingCover(false);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                disabled={isCompressingCover}
                onClick={() => coverUploadInputRef.current?.click()}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shadow-2xs"
              >
                <span>{isCompressingCover ? '⏳ 處理中...' : '📁 選擇照片上傳'}</span>
              </button>
            </div>

            {/* 方式二：貼上網路圖片網址 */}
            <div className="mb-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                🔗 方式 2：貼上網路圖片網址 (URL)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  placeholder="https://images.unsplash.com/..."
                  value={
                    coverDraftUrl.startsWith('data:image/')
                      ? ''
                      : coverDraftUrl
                  }
                  onChange={(e) => setCoverDraftUrl(e.target.value)}
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm bg-white focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            {/* 方式三：一鍵套用內建 14 張精選封面（純圖片無文字標籤） */}
            <div className="mb-5">
              <div className="text-xs font-bold text-slate-700 mb-2">
                🎨 方式 3：或點選下方精選封面
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {PRESET_COVERS.map((presetUrl, idx) => (
                  <button
                    key={presetUrl}
                    type="button"
                    onClick={() => setCoverDraftUrl(presetUrl)}
                    className={`relative h-16 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                      coverDraftUrl === presetUrl
                        ? 'border-blue-600 ring-2 ring-blue-300 scale-[1.02]'
                        : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <img
                      src={presetUrl}
                      alt={`精選封面 ${idx + 1}`}
                      className="w-full h-full object-cover block"
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setCoverModalProject(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  updateProjectCover(coverModalProject.id, coverDraftUrl);
                  setCoverModalProject(null);
                }}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                💾 儲存封面圖片
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 刪除／一鍵刪除防誤刪確認提醒視窗 */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-2">
              {confirmDialog.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line leading-relaxed mb-5">
              {confirmDialog.message}
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  fn();
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
