import React, { useState } from 'react';
import { useGuideStore } from '../../store/useGuideStore';
import { useAuthStore } from '../../store/useAuthStore';
import { showAppAlert, showAppConfirm } from '../../store/useDialogStore';
import { SyncStatus } from '../../hooks/useCloudSync';

export interface CloudConfigSectionProps {
  syncStatus: SyncStatus;
  syncMessage: string;
  lastSyncedAt: string;
  onPushNow: () => Promise<boolean> | void;
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
  onRequestOpen?: () => void;
}

/**
 * 單一專案共編設定與專屬連結分享區塊（僅專案擁有者可見）：
 * - 不在前端介面暴露共編房間 ID，僅提供一鍵複製邀請訊息與純網址
 * - 移除立即推播與同步最新按鈕，雲端上傳完全統一由右下角「💾 儲存」觸發
 * - 提供預設收合的「👥 共編人清單 (N)」與「🚫 已移出封鎖名單」管理
 */
export const CloudConfigSection: React.FC<CloudConfigSectionProps> = ({
  syncMessage,
  lastSyncedAt,
  onPushNow,
  isActive = false,
  isOpen = false,
  onToggleOpen,
  onRequestOpen,
}) => {
  const firebaseRoomId = useGuideStore((s) => s.firebaseRoomId);
  const currentProjectId = useGuideStore((s) => s.currentProjectId);
  const guideTitle = useGuideStore((s) => s.guideTitle);
  const startDate = useGuideStore((s) => s.startDate);
  const ownerId = useGuideStore((s) => s.ownerId);
  const isCoEditing = useGuideStore((s) => s.isCoEditing);
  const collaborators = useGuideStore((s) => s.collaborators) || [];
  const kickedCollaboratorIds = useGuideStore((s) => s.kickedCollaboratorIds) || [];
  const projects = useGuideStore((s) => s.projects);
  const removeCollaboratorByOwner = useGuideStore((s) => s.removeCollaboratorByOwner);
  const unblockCollaboratorByOwner = useGuideStore((s) => s.unblockCollaboratorByOwner);

  const currentUser = useAuthStore((s) => s.currentUser);

  const [copiedToast, setCopiedToast] = useState(false);
  const [copiedUrlOnlyToast, setCopiedUrlOnlyToast] = useState(false);
  const [showCollabList, setShowCollabList] = useState(false);

  const currentProjectMeta = projects.find((p) => p.id === currentProjectId);
  const isSharedWithMe = Boolean(currentProjectMeta?.isSharedWithMe);

  // 僅專案擁有者（且已開啟共同編輯）才顯示共編設定區塊；其他共編會員完全隱藏
  const isProjectOwner =
    !isSharedWithMe && (!ownerId || ownerId === currentUser?.userId);

  if (!isProjectOwner || !isCoEditing) {
    return null;
  }

  const effectiveRoomId = (firebaseRoomId || currentProjectMeta?.roomId || '').trim();
  const activeCollaborators =
    collaborators.length > 0
      ? collaborators
      : currentProjectMeta?.collaborators || [];

  const formatZhDate = (rawDate?: string): string => {
    const clean = (rawDate || '').trim();
    const match = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (!match) return '';
    return `${match[1]}年${match[2].padStart(2, '0')}月${match[3].padStart(2, '0')}日`;
  };

  const buildShareUrl = (): string => {
    const baseUrl = window.location.origin + window.location.pathname;
    return `${baseUrl}?room=${encodeURIComponent(effectiveRoomId)}`;
  };

  const buildShareInviteText = (shareUrl: string): string => {
    const zhDate = formatZhDate(startDate || currentProjectMeta?.startDate);
    const tripTitle =
      (guideTitle || currentProjectMeta?.title || '').trim() || '這趟精彩旅程';
    const openingLine = zhDate
      ? `我們即將在 ${zhDate} 一起出發「${tripTitle}」！`
      : `我們即將一起出發「${tripTitle}」！`;

    return [
      'HELLO!! 🧳✨',
      openingLine,
      '以下這份是我們的專屬旅遊手冊，點連結就能查看最新行程，也能一起共同編輯：',
      '',
      `👉 ${shareUrl}`,
      '💡 開啟後請以已核准的白名單 Google 帳號登入即可加入共編（建議使用 Chrome / Safari 開啟）！',
    ].join('\n');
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

  const handleCopyShareLink = async () => {
    if (!effectiveRoomId) {
      await showAppAlert('💡 請先點擊右下角「💾 儲存」儲存專案後，再複製共編連結！', {
        title: '尚未儲存專案',
      });
      return;
    }
    try {
      await onPushNow();
    } catch {}

    const shareUrl = buildShareUrl();
    const inviteText = buildShareInviteText(shareUrl);
    await copyTextToClipboard(inviteText);

    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 3000);
  };

  const handleCopyPureUrl = async () => {
    if (!effectiveRoomId) {
      await showAppAlert('💡 請先點擊右下角「💾 儲存」儲存專案後，再複製共編連結！', {
        title: '尚未儲存專案',
      });
      return;
    }
    try {
      await onPushNow();
    } catch {}

    const shareUrl = buildShareUrl();
    await copyTextToClipboard(shareUrl);

    setCopiedUrlOnlyToast(true);
    setTimeout(() => setCopiedUrlOnlyToast(false), 2500);
  };

  const isHighlighted = Boolean(isActive || isOpen);

  return (
    <details
      id="studio-sec-coedit"
      open={isOpen}
      className={`group rounded-lg overflow-hidden mb-2 transition-all duration-150 ${
        isHighlighted
          ? 'bg-[#fffcf9] border-2 border-[#c86d51] ring-2 ring-[#c86d51]/25 shadow-md'
          : 'bg-white border border-[#dcd7d0] shadow-2xs'
      }`}
    >
      <summary
        onClick={(e) => {
          e.preventDefault();
          onToggleOpen?.();
        }}
        className={`list-none cursor-pointer select-none flex flex-wrap items-center justify-between gap-1.5 px-3 py-2 transition-colors ${
          isHighlighted
            ? 'bg-[#334155] text-[#fde68a]'
            : 'bg-[#475569] hover:bg-[#3b495c] text-[#f8fafc]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="text-[14px] leading-tight font-bold border-l-4 border-[#c86d51] pl-2">
            共編設定
          </div>
          {isHighlighted && (
            <span title="目前編輯中" className="text-xs leading-none shrink-0">
              ✏️
            </span>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              if (!isOpen) {
                onRequestOpen?.();
                setShowCollabList(true);
              } else {
                setShowCollabList((prev) => !prev);
              }
            }}
            className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
              showCollabList && isOpen
                ? 'bg-[#c86d51] border-[#c86d51] text-white'
                : 'bg-white/15 border-white/25 text-slate-100 hover:bg-white/25'
            }`}
          >
            <span>👥 共編人清單 ({activeCollaborators.length})</span>
            <span className="text-[10px]">{showCollabList && isOpen ? '▲' : '▼'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyShareLink}
            className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-md border cursor-pointer transition-colors ${
              copiedToast
                ? 'bg-[#c86d51] border-[#c86d51] text-white'
                : 'bg-white/15 border-white/25 text-slate-100 hover:bg-white/25'
            }`}
          >
            <span>
              {copiedToast ? '✅ 已複製邀請訊息！' : '🔗 複製共編連結'}
            </span>
          </button>

          <span className="text-xs text-slate-300 font-semibold group-open:rotate-180 transition-transform ml-0.5 pointer-events-none">
            ▼
          </span>
        </div>
      </summary>

      <div className="p-2.5">
        {/* 點擊「👥 共編人清單」後展開的名單與封鎖管理面板 */}
        {showCollabList && (
          <div className="mb-2.5 bg-white border border-slate-200 rounded-lg p-2.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-800 mb-1.5 pb-1 border-b border-slate-100">
              <span>👥 已加入此專案的白名單共編旅伴（共 {activeCollaborators.length} 人）</span>
              <button
                type="button"
                onClick={() => setShowCollabList(false)}
                className="text-slate-400 hover:text-slate-600 text-[11px] cursor-pointer"
              >
                收起 ▲
              </button>
            </div>

            {activeCollaborators.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                {activeCollaborators.map((collab) => {
                  const timeStr = collab.lastActiveAt
                    ? new Date(collab.lastActiveAt).toLocaleString('zh-TW', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '';
                  return (
                    <div
                      key={`${collab.role}_${collab.userId}_${collab.name}`}
                      className="py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded shrink-0 bg-blue-100 text-blue-800">
                          👤 會員
                        </span>
                        <span className="font-bold text-slate-800 truncate">
                          {collab.name}
                        </span>
                        {timeStr && (
                          <span className="text-[11px] text-slate-400 shrink-0">
                            · 最後活躍 {timeStr}
                          </span>
                        )}
                      </div>

                      {currentProjectId && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await showAppConfirm(
                              `確定要將「${collab.name}」從此專案的共編人清單移除嗎？\n\n移除後對方將無法透過舊連結重新加入。`,
                              {
                                title: '🚫 移除共編人確認',
                                confirmLabel: '確定移除',
                                danger: true,
                              }
                            );
                            if (ok) {
                              removeCollaboratorByOwner(
                                currentProjectId,
                                collab.userId || collab.name
                              );
                            }
                          }}
                          className="text-[11px] font-bold text-rose-600 hover:text-white hover:bg-rose-600 border border-rose-200 px-2 py-0.5 rounded transition-colors cursor-pointer shrink-0"
                        >
                          ✕ 移除
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-slate-400 py-2 text-center">
                目前尚無旅伴加入（點擊「🔗 複製共編連結」分享給白名單旅伴登入後，名單將自動顯示於此）
              </div>
            )}

            {kickedCollaboratorIds.length > 0 && currentProjectId && (
              <div className="mt-2.5 pt-2 border-t border-slate-200">
                <div className="text-[11px] font-bold text-rose-700 mb-1.5">
                  🚫 已移出封鎖名單（重開舊連結將直接阻擋，無法自動重新加入）：
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {kickedCollaboratorIds.map((kickedKey) => (
                    <span
                      key={kickedKey}
                      className="inline-flex items-center gap-1.5 text-[11px] bg-rose-50 border border-rose-200 text-rose-800 px-2 py-0.5 rounded-full"
                    >
                      <span className="font-mono max-w-[160px] truncate">{kickedKey}</span>
                      <button
                        type="button"
                        onClick={() => unblockCollaboratorByOwner(currentProjectId, kickedKey)}
                        title="解除此封鎖項目，允許重新透過連結加入"
                        className="text-rose-600 hover:text-emerald-700 font-bold cursor-pointer"
                      >
                        ♻️ 解除
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <div className="text-slate-600 font-medium">
              🟢 共編狀態：{syncMessage} {lastSyncedAt && `(${lastSyncedAt})`}
            </div>
            <div className="text-[11px] text-slate-400">
              💡 編輯完成後請點擊右下角「💾 儲存」上傳至雲端並同步給所有共編旅伴（僅限白名單會員進入）
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyPureUrl}
              className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition-colors ${
                copiedUrlOnlyToast
                  ? 'bg-[#c86d51] text-white'
                  : 'bg-[#475569] hover:bg-[#334155] text-white'
              }`}
            >
              {copiedUrlOnlyToast ? '✅ 已複製純網址！' : '📋 僅複製純網址'}
            </button>
          </div>
        </div>
      </div>
    </details>
  );
};
