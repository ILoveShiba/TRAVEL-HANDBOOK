import React, { useEffect } from 'react';

export interface MobileBottomSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onDelete?: () => void;
  deleteLabel?: string;
  children: React.ReactNode;
}

/**
 * 手機端方案 B 共用底部抽屜編輯面板（Bottom Sheet）：
 * - 開啟時鎖定底層捲動，提供 16px 大字單欄專注填寫環境
 * - 內建底部安全區保護（safe-area-inset-bottom）與右上角「完成」鈕
 */
export const MobileBottomSheet: React.FC<MobileBottomSheetProps> = ({
  open,
  title,
  subtitle,
  onClose,
  onDelete,
  deleteLabel = '🗑️ 刪除此項目',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex flex-col justify-end no-print"
      onClick={onClose}
    >
      <div
        className="mobile-bottom-sheet-panel bg-white rounded-t-[22px] max-h-[88dvh] w-full flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        <div className="px-4 pt-1 pb-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="text-[16px] font-extrabold text-slate-900 truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[12px] text-slate-500 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[14px] font-extrabold cursor-pointer shrink-0 shadow-xs"
          >
            完成
          </button>
        </div>

        <div
          className="flex-1 overflow-y-auto px-4 pt-4 space-y-3.5"
          style={{
            paddingBottom: 'max(28px, calc(env(safe-area-inset-bottom, 0px) + 22px))',
          }}
        >
          {children}

          {onDelete && (
            <div className="pt-3 mt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onDelete}
                className="w-full py-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[14px] font-extrabold cursor-pointer"
              >
                {deleteLabel}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
