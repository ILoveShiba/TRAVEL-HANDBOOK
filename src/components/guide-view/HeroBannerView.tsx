import React from 'react';
import { Plane, Sparkles } from 'lucide-react';
import { useGuideStore } from '../../store/useGuideStore';
import { SchemeCPlaceholder } from '../common/SchemeCPlaceholder';
import {
  getHandbookThemeConfig,
  normalizeHandbookTheme,
} from '../../services/handbookThemes';

export interface HeroBannerViewProps {
  isEditable: boolean;
}

export const HeroBannerView: React.FC<HeroBannerViewProps> = ({ isEditable }) => {
  const handbookTheme = normalizeHandbookTheme(useGuideStore((s) => s.appTheme));
  const themeCfg = getHandbookThemeConfig(handbookTheme);
  const guideTitle = useGuideStore((s) => s.guideTitle);
  const guideSubtitle = useGuideStore((s) => s.guideSubtitle);
  const guideSummary = useGuideStore((s) => s.guideSummary);
  const companions = useGuideStore((s) => s.companions) || '';
  const startDate = useGuideStore((s) => s.startDate) || '';
  const endDate = useGuideStore((s) => s.endDate) || '';
  const coverUrl = useGuideStore((s) => s.coverUrl) || '';
  const updateField = useGuideStore((s) => s.updateField);

  const activeCoverUrl =
    coverUrl.trim() ||
    'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=720&q=80';

  // B / C / D 主題：統一採用文青紙感雜誌雙欄＋右側拍立得相框構圖
  if (themeCfg.isLiterary) {
    const dateCap =
      startDate && endDate
        ? `${startDate.replace(/-/g, '.')} — ${endDate.slice(5).replace(/-/g, '.')}`
        : startDate || 'TRAVEL JOURNAL';
    const kickerMap: Record<string, string> = {
      alpine: 'ALPINE JOURNAL · TRAVEL EDITION',
      paris: 'PRINTEMPS JOURNAL · TRAVEL EDITION',
      gundam: 'RX-78-2 · MECHA TRAVEL EDITION',
      champagne: 'CHAMPAGNE EDITION · TRAVEL JOURNAL',
      rose: 'ROSE LATTE · TRAVEL JOURNAL',
      peach: 'PEACH CREAM · TRAVEL JOURNAL',
    };

    return (
      <div
        id="preview-sync-hero"
        className="handbook-hero-literary rounded-lg p-4 sm:p-5 mb-3 transition-all duration-200 print-break-inside-avoid grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr] print:grid-cols-[1.15fr_0.85fr] gap-4 items-center"
        style={{
          background: 'var(--ht-hero-bg)',
          border: '1px solid var(--ht-border)',
          borderTop: 'var(--ht-hero-top-border)',
          boxShadow: 'var(--ht-shadow)',
        }}
      >
        <div className="min-w-0">
          <div
            className="text-[10.5px] font-bold uppercase tracking-[0.2em] mb-1.5"
            style={{ color: 'var(--ht-ink-subtle)' }}
          >
            {kickerMap[handbookTheme] || 'TRAVEL JOURNAL'}
          </div>

          {(guideTitle.trim().length > 0 || isEditable) && (
            <h1
              className="font-serif text-xl sm:text-2xl font-bold leading-snug tracking-wide mb-1.5"
              style={{ color: 'var(--ht-ink-strong)' }}
            >
              <SchemeCPlaceholder
                value={guideTitle}
                placeholder="大標題"
                isEditable={isEditable}
                onValueChange={(val) => updateField('guideTitle', val)}
                className="!font-bold"
              />
            </h1>
          )}

          {(guideSubtitle.trim().length > 0 || isEditable) && (
            <div
              className="text-xs sm:text-[13px] font-medium mb-2"
              style={{ color: 'var(--ht-ink-muted)' }}
            >
              <SchemeCPlaceholder
                value={guideSubtitle}
                placeholder="副標題：例 5天4夜 自由行手冊"
                isEditable={isEditable}
                onValueChange={(val) => updateField('guideSubtitle', val)}
              />
            </div>
          )}

          {(companions.trim().length > 0 || isEditable) && (
            <div
              id="preview-sync-companions"
              className="inline-flex flex-wrap items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium mb-2.5"
              style={{
                background: 'var(--ht-surface)',
                border: '1px solid var(--ht-border)',
                color: 'var(--ht-ink)',
              }}
            >
              <span className="font-bold" style={{ color: 'var(--ht-ink-subtle)' }}>
                👥 旅行夥伴：
              </span>
              <SchemeCPlaceholder
                value={companions}
                placeholder="例：Anna、Charles"
                isEditable={isEditable}
                onValueChange={(val) => updateField('companions', val)}
              />
            </div>
          )}

          {(guideSummary.trim().length > 0 || isEditable) && (
            <div
              className="text-xs leading-relaxed pl-2.5 py-1.5 pr-2 rounded-r"
              style={{
                borderLeft: '2.5px solid var(--ht-accent)',
                background: 'var(--ht-hero-note-bg)',
                color: 'var(--ht-ink)',
              }}
            >
              <SchemeCPlaceholder
                value={guideSummary}
                placeholder="例：精選市區與近郊景點，點擊各項目即可直接開啟 Google Maps 導航"
                isEditable={isEditable}
                multiline
                onValueChange={(val) => updateField('guideSummary', val)}
              />
            </div>
          )}
        </div>

        {/* 右側文青拍立得照片相框 */}
        <div
          className="bg-white p-1.5 pb-4 rounded"
          style={{
            border: '1px solid var(--ht-border)',
            boxShadow: 'var(--ht-shadow)',
          }}
        >
          <img
            src={activeCoverUrl}
            alt={guideTitle || '封面'}
            className="w-full h-40 sm:h-44 object-cover rounded-[2px] block"
            style={{ filter: 'var(--ht-photo-filter)' }}
          />
          <div
            className="font-serif text-[10.5px] text-right mt-1.5 tracking-widest"
            style={{ color: 'var(--ht-ink-muted)' }}
          >
            {dateCap}
          </div>
        </div>
      </div>
    );
  }

  // classic 原版（100% 維持既有深色滿版封面）
  return (
    <div
      id="preview-sync-hero"
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-stone-900 via-stone-800 to-amber-900 text-white p-4 sm:p-5 mb-2 shadow-lg transition-all duration-200 print-break-inside-avoid"
    >
      {/* 底層：專案封面圖片背景 */}
      <div
        className="absolute inset-0 bg-cover bg-center transition-all duration-500 scale-[1.02]"
        style={{ backgroundImage: `url('${activeCoverUrl}')` }}
      />
      {/* 中層：左深右透漸層遮罩，讓封面圖片風景透出同時確保白字清晰好讀 */}
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-900/65 to-slate-900/35" />

      <div className="relative z-10">
        <div className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-black/35 backdrop-blur-xs border border-white/15 text-amber-200 mb-1.5">
          <Plane className="w-3 h-3" />
          <span>TRAVEL HANDBOOK · 互動式旅行手冊</span>
        </div>

        {(guideTitle.trim().length > 0 || isEditable) && (
          <h1 className="font-serif text-xl sm:text-2xl font-bold leading-snug mb-1 drop-shadow-sm">
            <SchemeCPlaceholder
              value={guideTitle}
              placeholder="大標題"
              isEditable={isEditable}
              onValueChange={(val) => updateField('guideTitle', val)}
              className="text-white !font-bold"
            />
          </h1>
        )}

        {(guideSubtitle.trim().length > 0 || isEditable) && (
          <div className="text-xs sm:text-sm text-amber-200/95 font-medium mb-2 drop-shadow-xs">
            <SchemeCPlaceholder
              value={guideSubtitle}
              placeholder="副標題：例 5天4夜 自由行手冊"
              isEditable={isEditable}
              onValueChange={(val) => updateField('guideSubtitle', val)}
              className="text-amber-200"
            />
          </div>
        )}

        {(companions.trim().length > 0 || isEditable) && (
          <div
            id="preview-sync-companions"
            className="inline-flex flex-wrap items-center gap-1.5 bg-black/35 backdrop-blur-xs border border-white/20 rounded-lg px-2.5 py-1 text-xs text-amber-100 font-medium mb-2 transition-all duration-200"
          >
            <span className="font-bold text-amber-300">👥 旅行夥伴：</span>
            <SchemeCPlaceholder
              value={companions}
              placeholder="例：Anna、Charles"
              isEditable={isEditable}
              onValueChange={(val) => updateField('companions', val)}
              className="text-white"
            />
          </div>
        )}

        {(guideSummary.trim().length > 0 || isEditable) && (
          <div className="bg-black/45 backdrop-blur-xs border-l-4 border-amber-400 rounded-lg p-2.5 text-xs text-stone-100 leading-relaxed">
            <div className="flex items-center gap-1.5 text-amber-300 font-semibold text-[11.5px] mb-0.5">
              <Sparkles className="w-3 h-3" />
              <span>行程摘要與重點提醒</span>
            </div>
            <SchemeCPlaceholder
              value={guideSummary}
              placeholder="例：精選市區與近郊景點，點擊各項目即可直接開啟 Google Maps 導航"
              isEditable={isEditable}
              multiline
              onValueChange={(val) => updateField('guideSummary', val)}
              className="text-stone-100"
            />
          </div>
        )}
      </div>
    </div>
  );
};
