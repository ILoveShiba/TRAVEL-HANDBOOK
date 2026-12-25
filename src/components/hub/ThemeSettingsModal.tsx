import React, { useEffect } from 'react';
import { useGuideStore } from '../../store/useGuideStore';
import { HANDBOOK_THEMES } from '../../services/handbookThemes';

/**
 * 全站版面主題設定彈窗（由大廳右邊選單【🎨 版面設定】或左側選單開啟）
 */
export const ThemeSettingsModal: React.FC = () => {
  const isOpen = useGuideStore((s) => s.isThemeModalOpen);
  const setOpen = useGuideStore((s) => s.setThemeModalOpen);
  const appTheme = useGuideStore((s) => s.appTheme);
  const setAppTheme = useGuideStore((s) => s.setAppTheme);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, setOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      onClick={() => setOpen(false)}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[88dvh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50 shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span>🎨 版面設定</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="關閉版面設定"
            className="w-8 h-8 rounded-lg bg-slate-200/80 hover:bg-slate-300 text-slate-700 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {HANDBOOK_THEMES.map((t) => {
              const selected = appTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAppTheme(t.id)}
                  className={`w-full text-left rounded-xl overflow-hidden border-2 transition-all cursor-pointer flex flex-col ${
                    selected
                      ? 'border-slate-900 shadow-md ring-2 ring-slate-900/15'
                      : 'border-slate-200 hover:border-slate-400 shadow-2xs'
                  }`}
                >
                  {/* 頁首漸層預覽條 */}
                  <div
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0"
                    style={{
                      background: t.topbarBg,
                      borderBottom: `2px solid ${t.topbarBorderColor}`,
                    }}
                  >
                    <span
                      className="text-[13px] font-bold truncate"
                      style={{ color: t.topbarTitleColor }}
                    >
                      {t.icon} {t.name}
                    </span>
                  </div>

                  {/* 主題說明與目前狀態 */}
                  <div className="w-full px-3.5 py-3 bg-white flex-1 flex flex-col justify-between gap-3">
                    <div className="text-xs text-slate-600 leading-relaxed">
                      {t.desc}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center text-[11.5px] font-bold px-2.5 py-1 rounded-full leading-none ${
                          selected
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {selected ? '✓ 目前使用中' : '點擊套用'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer transition-colors"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
