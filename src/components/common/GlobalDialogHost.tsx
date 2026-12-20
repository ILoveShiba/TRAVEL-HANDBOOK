import React, { useEffect } from 'react';
import { useDialogStore } from '../../store/useDialogStore';

/**
 * 全域站內彈窗承載元件（統一取代瀏覽器原生 alert / confirm）
 */
export const GlobalDialogHost: React.FC = () => {
  const active = useDialogStore((s) => s.queue[0] || null);
  const resolveTop = useDialogStore((s) => s.resolveTop);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        resolveTop(active.kind === 'alert' ? true : false);
      } else if (e.key === 'Enter' && active.kind === 'alert') {
        e.preventDefault();
        resolveTop(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, resolveTop]);

  if (!active) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      onClick={() => resolveTop(active.kind === 'alert' ? true : false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-extrabold text-slate-900 mb-2.5">
          {active.title}
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line leading-relaxed mb-5">
          {active.message}
        </p>

        <div className="flex items-center justify-end gap-2">
          {active.kind === 'confirm' && (
            <button
              type="button"
              onClick={() => resolveTop(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors"
            >
              {active.cancelLabel}
            </button>
          )}
          <button
            type="button"
            autoFocus
            onClick={() => resolveTop(true)}
            className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer shadow-xs transition-colors ${
              active.danger
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#475569] hover:bg-[#334155]'
            }`}
          >
            {active.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
