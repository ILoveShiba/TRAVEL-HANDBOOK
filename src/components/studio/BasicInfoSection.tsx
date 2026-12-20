import React, { useRef, useState } from 'react';
import { useGuideStore } from '../../store/useGuideStore';
import { useAuthStore } from '../../store/useAuthStore';
import { showAppAlert } from '../../store/useDialogStore';
import { compressImageFileToDataUrl } from '../../services/imageUtils';

export interface SectionHighlightProps {
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}

export const BasicInfoSection: React.FC<SectionHighlightProps> = ({
  isActive = false,
  isOpen = true,
  onToggleOpen,
}) => {
  const tripType = useGuideStore((s) => s.tripType) || 'international';
  const guideTitle = useGuideStore((s) => s.guideTitle);
  const guideSubtitle = useGuideStore((s) => s.guideSubtitle);
  const guideSummary = useGuideStore((s) => s.guideSummary);
  const startDate = useGuideStore((s) => s.startDate) || '';
  const endDate = useGuideStore((s) => s.endDate) || '';
  const coverUrl = useGuideStore((s) => s.coverUrl) || '';
  const createdAt = useGuideStore((s) => s.createdAt) || '';
  const buildTime = useGuideStore((s) => s.buildTime) || '';
  const ownerId = useGuideStore((s) => s.ownerId);
  const ownerName = useGuideStore((s) => s.ownerName);
  const currentProjectId = useGuideStore((s) => s.currentProjectId);
  const projects = useGuideStore((s) => s.projects);

  const currentUser = useAuthStore((s) => s.currentUser);
  const updateField = useGuideStore((s) => s.updateField);
  const setProjectDates = useGuideStore((s) => s.setProjectDates);
  const isDomestic = tripType === 'domestic';
  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingCover, setIsUploadingCover] = useState(false);

  const currentProjectMeta = projects.find((p) => p.id === currentProjectId);
  const isSharedWithMe = Boolean(currentProjectMeta?.isSharedWithMe);
  // 僅專案擁有者可編輯「旅遊手冊命名與副標題」；其餘共編會員僅能檢視
  const isProjectOwner =
    !isSharedWithMe && (!ownerId || ownerId === currentUser?.userId);
  const isReadOnlyForCoEditor = !isProjectOwner;

  const trimmedCoverUrl = coverUrl.trim();
  const isDataUrl = trimmedCoverUrl.startsWith('data:image/');

  const handleUploadLocalCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isReadOnlyForCoEditor) return;
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingCover(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      updateField('coverUrl', dataUrl);
    } catch (err: any) {
      showAppAlert(err?.message || '處理封面圖片失敗！', {
        title: '圖片上傳失敗',
        danger: true,
      });
    } finally {
      setIsUploadingCover(false);
      e.target.value = '';
    }
  };

  const readOnlyInputCls =
    'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed select-text';
  const editableInputCls = 'bg-white border-slate-300 focus:border-blue-600 focus:outline-none';

  return (
    <details
      id="studio-sec-0"
      open={isOpen}
      data-sync-section
      data-sync-id="sync-hero"
      className={`group rounded-lg overflow-hidden mb-2 transition-all duration-150 ${
        isActive
          ? 'bg-[#fffcf9] border-2 border-[#c86d51] ring-2 ring-[#c86d51]/25 shadow-md'
          : 'bg-white border border-[#dcd7d0] shadow-2xs'
      }`}
    >
      <summary
        onClick={(e) => {
          if (onToggleOpen) {
            e.preventDefault();
            onToggleOpen();
          }
        }}
        className={`list-none cursor-pointer select-none flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
          isActive
            ? 'bg-[#334155] text-[#fde68a]'
            : 'bg-[#475569] hover:bg-[#3b495c] text-[#f8fafc]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="text-[14px] leading-tight font-bold border-l-4 border-[#c86d51] pl-2 truncate">
            旅遊手冊命名與副標題
          </div>
          {isReadOnlyForCoEditor ? (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-slate-100 border border-white/25 whitespace-nowrap shrink-0">
              🔒 唯讀（僅擁有者 {ownerName || currentProjectMeta?.ownerName || '主揪'} 可編輯）
            </span>
          ) : (
            isActive && (
              <span title="目前編輯中" className="text-xs leading-none shrink-0">
                ✏️
              </span>
            )
          )}
        </div>
        <span className="text-xs text-slate-300 font-semibold group-open:rotate-180 transition-transform shrink-0">
          ▼
        </span>
      </summary>

      <div className="p-2.5">
        {/* 旅遊類型切換器（國外旅遊 / 國內旅遊） */}
        <div className="mb-2 p-2 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-bold text-slate-700">旅遊類型：</span>
            <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 gap-0.5">
              <button
                type="button"
                disabled={isReadOnlyForCoEditor}
                onClick={() => {
                  if (isReadOnlyForCoEditor) return;
                  updateField('tripType', 'international');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all ${
                  isReadOnlyForCoEditor ? 'cursor-not-allowed' : 'cursor-pointer'
                } ${
                  !isDomestic
                    ? 'bg-[#334155] text-[#fde68a] shadow-xs'
                    : isReadOnlyForCoEditor
                      ? 'text-slate-400'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ✈️ 國外旅遊
              </button>
              <button
                type="button"
                disabled={isReadOnlyForCoEditor}
                onClick={() => {
                  if (isReadOnlyForCoEditor) return;
                  updateField('tripType', 'domestic');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all ${
                  isReadOnlyForCoEditor ? 'cursor-not-allowed' : 'cursor-pointer'
                } ${
                  isDomestic
                    ? 'bg-[#334155] text-[#fde68a] shadow-xs'
                    : isReadOnlyForCoEditor
                      ? 'text-slate-400'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🚗 國內旅遊
              </button>
            </div>
          </div>
          <span className="text-[11px] text-slate-500">
            {isDomestic
              ? '可直接點選出發／結束日期，航班章節自動轉為「往返交通資訊」（自駕可留白）'
              : '出發／結束日期將自動連動去程與回程航班日期'}
          </span>
        </div>

        <div className="mb-1.5">
          <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
            手冊大標題：
          </label>
          <input
            type="text"
            id="guideTitle"
            readOnly={isReadOnlyForCoEditor}
            placeholder={isDomestic ? '例：台南 3 天 2 夜美食漫遊' : '例：東京 5 日隨身手冊'}
            value={guideTitle}
            onChange={(e) => {
              if (isReadOnlyForCoEditor) return;
              updateField('guideTitle', e.target.value);
            }}
            className={`w-full px-2 py-1 border rounded-md text-[13.5px] leading-snug ${
              isReadOnlyForCoEditor ? readOnlyInputCls : editableInputCls
            }`}
          />
        </div>

        <div className="mb-1.5">
          <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
            手冊副標題：
          </label>
          <input
            type="text"
            id="guideSubtitle"
            readOnly={isReadOnlyForCoEditor}
            placeholder={
              isDomestic
                ? '例：府城老街吃喝散策 ｜ 10/10 (六) － 10/12 (一)'
                : '例：東京夏日漫步 ｜ 08/15 (六) － 08/19 (三)'
            }
            value={guideSubtitle}
            onChange={(e) => {
              if (isReadOnlyForCoEditor) return;
              updateField('guideSubtitle', e.target.value);
            }}
            className={`w-full px-2 py-1 border rounded-md text-[13.5px] leading-snug ${
              isReadOnlyForCoEditor ? readOnlyInputCls : editableInputCls
            }`}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mb-1.5 items-start">
          <div>
            <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
              {isDomestic ? '出發日期：' : '出發日期（連動去程）：'}
            </label>
            {isDomestic && !isReadOnlyForCoEditor ? (
              <input
                type="date"
                value={startDate}
                onChange={(e) => setProjectDates(e.target.value, endDate)}
                className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white focus:border-blue-600 focus:outline-none"
              />
            ) : (
              <input
                type="text"
                readOnly
                value={startDate ? startDate.replace(/-/g, '/') : isDomestic ? '未定' : '自動帶入去程日期'}
                title={
                  isReadOnlyForCoEditor
                    ? '唯讀（僅專案擁有者可修改）'
                    : '唯讀，自動串聯下方去程航班日期'
                }
                className="w-full px-2 py-1 border border-slate-200 rounded-md text-[13.5px] leading-snug bg-slate-100 text-slate-600 font-medium cursor-not-allowed select-none"
              />
            )}
          </div>
          <div>
            <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
              {isDomestic ? '結束日期：' : '結束日期（連動回程）：'}
            </label>
            {isDomestic && !isReadOnlyForCoEditor ? (
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setProjectDates(startDate || e.target.value, e.target.value)}
                className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white focus:border-blue-600 focus:outline-none"
              />
            ) : (
              <input
                type="text"
                readOnly
                value={endDate ? endDate.replace(/-/g, '/') : isDomestic ? '未定' : '自動帶入回程日期'}
                title={
                  isReadOnlyForCoEditor
                    ? '唯讀（僅專案擁有者可修改）'
                    : '唯讀，自動串聯下方回程航班日期'
                }
                className="w-full px-2 py-1 border border-slate-200 rounded-md text-[13.5px] leading-snug bg-slate-100 text-slate-600 font-medium cursor-not-allowed select-none"
              />
            )}
          </div>
        </div>

        <div className="mb-1.5">
          <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
            大廳卡片封面圖片{isReadOnlyForCoEditor ? '：' : '（網址或本機上傳）：'}
            {!isReadOnlyForCoEditor && (
              <span className="text-[11px] text-slate-400 font-normal ml-1">
                （建議橫式 16:9 或 1200×480 px，主體置中避免上下裁切）
              </span>
            )}
          </label>
          {!isReadOnlyForCoEditor && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="貼上圖片網址，或點右側上傳照片..."
                value={isDataUrl ? '（已套用本機上傳照片）' : coverUrl}
                readOnly={isDataUrl}
                onChange={(e) => updateField('coverUrl', e.target.value)}
                className={`flex-1 min-w-0 px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug focus:border-blue-600 focus:outline-none ${
                  isDataUrl ? 'bg-emerald-50 text-emerald-800 font-semibold' : 'bg-white'
                }`}
              />
              <input
                ref={coverFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleUploadLocalCover}
              />
              <button
                type="button"
                disabled={isUploadingCover}
                onClick={() => coverFileInputRef.current?.click()}
                className="bg-[#c86d51] hover:bg-[#b55e43] disabled:opacity-50 text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                {isUploadingCover ? '處理中...' : '📁 上傳照片'}
              </button>
              {trimmedCoverUrl && (
                <button
                  type="button"
                  onClick={() => updateField('coverUrl', '')}
                  title="清除自訂封面"
                  className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-2 py-1 rounded-md text-xs font-bold cursor-pointer shrink-0"
                >
                  ✕
                </button>
              )}
            </div>
          )}
          {trimmedCoverUrl ? (
            <div className="mt-1.5 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500 px-2 py-0.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                <span>🖼️ 封面預覽</span>
                {isDataUrl && (
                  <span className="text-[10px] text-emerald-700 font-bold">
                    ✓ 已壓縮內嵌
                  </span>
                )}
              </div>
              <img
                src={trimmedCoverUrl}
                alt="封面預覽"
                className="w-full h-24 object-cover block"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
                onLoad={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'block';
                }}
              />
            </div>
          ) : (
            isReadOnlyForCoEditor && (
              <div className="text-xs text-slate-400 bg-slate-100 border border-slate-200 rounded-md px-2 py-1.5">
                尚未設定封面圖片
              </div>
            )
          )}
        </div>

        <div>
          <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
            首頁重點摘要：
          </label>
          <textarea
            id="guideSummary"
            rows={2}
            readOnly={isReadOnlyForCoEditor}
            placeholder={
              isReadOnlyForCoEditor
                ? '尚未填寫首頁重點摘要'
                : '自由填寫重點行程或行前須知（每行自動轉為條列）'
            }
            value={guideSummary}
            onChange={(e) => {
              if (isReadOnlyForCoEditor) return;
              updateField('guideSummary', e.target.value);
            }}
            className={`w-full px-2 py-1 border rounded-md text-[13.5px] leading-snug ${
              isReadOnlyForCoEditor ? readOnlyInputCls : editableInputCls
            }`}
          />
        </div>

        {(createdAt || buildTime || currentProjectMeta?.createdAt || currentProjectMeta?.updatedAt) && (
          <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
            <span>
              🕒 建立時間：
              {(() => {
                const iso = createdAt || currentProjectMeta?.createdAt || '';
                const d = iso ? new Date(iso) : null;
                return d && !isNaN(d.getTime())
                  ? `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
                  : '—';
              })()}
            </span>
            <span>
              ✏️ 最後修改：
              {(() => {
                const iso = buildTime || currentProjectMeta?.updatedAt || createdAt || '';
                const d = iso ? new Date(iso) : null;
                return d && !isNaN(d.getTime())
                  ? `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
                  : '—';
              })()}
            </span>
          </div>
        )}
      </div>
    </details>
  );
};
