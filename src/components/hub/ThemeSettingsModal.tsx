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
        className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span>🎨 版面設定</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              選定後將同步套用至大廳、左側選單、手冊編輯頁與唯讀預覽；分享網址則依分享當下的主題呈現。
            </p>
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

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5 overflow-y-auto">
          {HANDBOOK_THEMES.map((t) => {
            const selected = appTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setAppTheme(t.id)}
                className={`text-left rounded-xl overflow-hidden border-2 transition-all cursor-pointer flex flex-col ${
                  selected
                    ? 'border-slate-900 shadow-md ring-2 ring-slate-900/15 scale-[1.01]'
                    : 'border-slate-200 hover:border-slate-400 shadow-2xs'
                }`}
              >
                {/* 頁首漸層預覽條 */}
                <div
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                  style={{
                    background: t.topbarBg,
                    borderBottom: `2px solid ${t.topbarBorderColor}`,
                  }}
                >
                  <span
                    className="text-xs font-bold truncate"
                    style={{ color: t.topbarTitleColor }}
                  >
                    {t.icon} {t.name}
                  </span>
                </div>

                {/* 主題說明與目前狀態 */}
                <div className="p-3.5 bg-white flex-1 flex flex-col justify-between gap-2.5">
                  <div className="text-xs text-slate-600 leading-relaxed">
                    {t.desc}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        selected
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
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

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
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
