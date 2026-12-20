import React from 'react';
import { useGuideStore } from '../../store/useGuideStore';

export const NoteManager: React.FC<{
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}> = ({ isActive = false, isOpen = false, onToggleOpen }) => {
  const generalNote = useGuideStore((s) => s.generalNote) || '';
  const updateField = useGuideStore((s) => s.updateField);

  return (
    <details
      id="studio-sec-8"
      open={isOpen}
      data-sync-section
      data-sync-id="sync-notes"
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
            備註
          </div>
          {isActive && (
            <span title="目前編輯中" className="text-xs leading-none shrink-0">
              ✏️
            </span>
          )}
        </div>
        <span className="text-xs text-slate-300 font-semibold group-open:rotate-180 transition-transform shrink-0">
          ▼
        </span>
      </summary>

      <div className="p-2.5">
        <div className="text-[12px] leading-tight text-slate-500 mb-1.5">
          自由記錄旅程注意事項、緊急聯絡電話、當地電壓或打包提醒（僅允許輸入純文字）。
        </div>
        <textarea
          rows={3}
          placeholder="自由記錄注意事項、緊急聯絡電話或打包清單..."
          value={generalNote}
          onChange={(e) => updateField('generalNote', e.target.value)}
          className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white focus:border-blue-600 focus:outline-none"
        />
      </div>
    </details>
  );
};
