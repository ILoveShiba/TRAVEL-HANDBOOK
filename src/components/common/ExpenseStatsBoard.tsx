import React, { useEffect, useMemo, useState } from 'react';
import { CurrencyCode, ExchangeRateMode } from '../../types/guide';
import { useGuideStore } from '../../store/useGuideStore';
import {
  BotRatesSnapshot,
  CURRENCY_MAP,
  CURRENCY_OPTIONS,
  EXPENSE_CATEGORY_META,
  ExpenseCategoryKey,
  FALLBACK_BOT_RATES,
  collectGuideExpenses,
  collectUnpurchasedShoppingItems,
  convertCurrencyAmount,
  fetchBotExchangeRates,
  formatCurrencyAmount,
  getRateToTwd,
} from '../../services/exchangeRates';
import { getHandbookThemeConfig } from '../../services/handbookThemes';

export interface ExpenseStatsBoardProps {
  /** 編輯器內會寫回專案設定；唯讀檢視僅切換畫面顯示幣別 */
  persistPreferences?: boolean;
  /** 精簡模式（用於手冊預覽） */
  compact?: boolean;
}

const CATEGORY_ORDER: ExpenseCategoryKey[] = ['transport', 'hotel', 'shopping', 'ticket'];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildPieSlicePath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArcFlag = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArcFlag} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArcFlag} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function formatBotRateNumber(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '-';
  if (rate < 0.01) return rate.toFixed(5);
  if (rate < 1) return rate.toFixed(4);
  if (rate < 100) return rate.toFixed(3);
  return rate.toFixed(2);
}

function parseCompanionCount(companions?: string): number {
  const cleaned = (companions || '').trim();
  if (!cleaned) return 0;
  const parts = cleaned
    .split(/[、,，/／&＆+\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length;
}

export const ExpenseStatsBoard: React.FC<ExpenseStatsBoardProps> = ({
  persistPreferences = true,
  compact = false,
}) => {
  const tripType = useGuideStore((s) => s.tripType) || 'international';
  const handbookTheme = useGuideStore((s) => s.appTheme) || 'classic';
  const themeCfg = getHandbookThemeConfig(handbookTheme);
  const themeChartColors = themeCfg.chartColors;
  const isLiterary = themeCfg.isLiterary;
  const flights = useGuideStore((s) => s.flights);
  const hotels = useGuideStore((s) => s.hotels);
  const shopping = useGuideStore((s) => s.shopping);
  const docs = useGuideStore((s) => s.docs);
  const companions = useGuideStore((s) => s.companions) || '';
  const storedCurrency = useGuideStore((s) => s.expenseTargetCurrency) || 'TWD';
  const storedRateMode = useGuideStore((s) => s.expenseRateMode) || 'spot';
  const updateField = useGuideStore((s) => s.updateField);

  const [localCurrency, setLocalCurrency] = useState<CurrencyCode>(storedCurrency);
  const [localRateMode, setLocalRateMode] = useState<ExchangeRateMode>(storedRateMode);
  const [ratesSnapshot, setRatesSnapshot] = useState<BotRatesSnapshot>({
    source: 'fallback',
    fetchedAt: new Date().toISOString(),
    rates: FALLBACK_BOT_RATES,
  });
  const [isLoadingRates, setIsLoadingRates] = useState<boolean>(false);
  const [hoveredCat, setHoveredCat] = useState<ExpenseCategoryKey | null>(null);
  const [filterCat, setFilterCat] = useState<ExpenseCategoryKey | 'all'>('all');
  const [showRateTable, setShowRateTable] = useState<boolean>(false);

  const targetCurrency = persistPreferences ? storedCurrency : localCurrency;
  const rateMode = persistPreferences ? storedRateMode : localRateMode;

  useEffect(() => {
    setLocalCurrency(storedCurrency);
  }, [storedCurrency]);

  useEffect(() => {
    setLocalRateMode(storedRateMode);
  }, [storedRateMode]);

  const loadRates = async (force = false) => {
    setIsLoadingRates(true);
    try {
      const snap = await fetchBotExchangeRates(force);
      setRatesSnapshot(snap);
    } finally {
      setIsLoadingRates(false);
    }
  };

  useEffect(() => {
    loadRates(false);
  }, []);

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setLocalCurrency(nextCurrency);
    if (persistPreferences) {
      updateField('expenseTargetCurrency', nextCurrency);
    }
  };

  const handleRateModeChange = (nextMode: ExchangeRateMode) => {
    setLocalRateMode(nextMode);
    if (persistPreferences) {
      updateField('expenseRateMode', nextMode);
    }
  };

  const rawEntries = useMemo(
    () => collectGuideExpenses({ tripType, flights, hotels, shopping, docs }),
    [tripType, flights, hotels, shopping, docs]
  );

  const rawUnpurchasedEntries = useMemo(
    () => collectUnpurchasedShoppingItems({ shopping }),
    [shopping]
  );

  const computedEntries = useMemo(() => {
    return rawEntries.map((entry) => {
      const conv = convertCurrencyAmount(
        entry.amount,
        entry.currency,
        targetCurrency,
        rateMode,
        ratesSnapshot.rates
      );
      return {
        ...entry,
        convertedAmount: conv.converted,
        directRate: conv.directRate,
        usedMode: conv.fromUsedMode,
        usedCashFallback: conv.fromFallbackToOtherMode,
      };
    });
  }, [rawEntries, targetCurrency, rateMode, ratesSnapshot.rates]);

  const computedUnpurchasedEntries = useMemo(() => {
    return rawUnpurchasedEntries.map((entry) => {
      const conv = convertCurrencyAmount(
        entry.amount,
        entry.currency,
        targetCurrency,
        rateMode,
        ratesSnapshot.rates
      );
      return {
        ...entry,
        convertedAmount: conv.converted,
        directRate: conv.directRate,
        usedMode: conv.fromUsedMode,
        usedCashFallback: conv.fromFallbackToOtherMode,
      };
    });
  }, [rawUnpurchasedEntries, targetCurrency, rateMode, ratesSnapshot.rates]);

  const unpurchasedTotal = useMemo(
    () => computedUnpurchasedEntries.reduce((sum, item) => sum + item.convertedAmount, 0),
    [computedUnpurchasedEntries]
  );

  const categorySummary = useMemo(() => {
    const totals: Record<ExpenseCategoryKey, { amount: number; count: number }> = {
      transport: { amount: 0, count: 0 },
      hotel: { amount: 0, count: 0 },
      shopping: { amount: 0, count: 0 },
      ticket: { amount: 0, count: 0 },
    };
    let grandTotal = 0;
    computedEntries.forEach((item) => {
      totals[item.category].amount += item.convertedAmount;
      totals[item.category].count += 1;
      grandTotal += item.convertedAmount;
    });

    let currentAngle = 0;
    const slices = CATEGORY_ORDER.map((key) => {
      const meta = EXPENSE_CATEGORY_META[key];
      const amount = totals[key].amount;
      const count = totals[key].count;
      const pct = grandTotal > 0 ? (amount / grandTotal) * 100 : 0;
      const sweep = grandTotal > 0 ? (amount / grandTotal) * 360 : 0;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      currentAngle = endAngle;
      return {
        key,
        meta: {
          ...meta,
          color: themeChartColors[key] || meta.color,
          label:
            key === 'transport' && tripType === 'domestic'
              ? '往返交通'
              : key === 'transport'
                ? '航班 / 交通'
                : meta.label,
        },
        amount,
        count,
        pct,
        startAngle,
        endAngle,
      };
    });

    return { grandTotal, slices };
  }, [computedEntries, tripType, themeChartColors]);

  const nonZeroSlices = categorySummary.slices.filter((s) => s.amount > 0);
  const filteredEntries =
    filterCat === 'all'
      ? computedEntries
      : computedEntries.filter((e) => e.category === filterCat);

  // 列出目前有用到的所有外幣，方便使用者展開核對台灣銀行匯率
  const usedCurrencies = useMemo(() => {
    const set = new Set<CurrencyCode>();
    rawEntries.forEach((e) => {
      if (e.currency !== 'TWD') set.add(e.currency);
    });
    rawUnpurchasedEntries.forEach((e) => {
      if (e.amount > 0 && e.currency !== 'TWD') set.add(e.currency);
    });
    if (targetCurrency !== 'TWD') set.add(targetCurrency);
    return Array.from(set);
  }, [rawEntries, rawUnpurchasedEntries, targetCurrency]);

  const companionCount = useMemo(() => parseCompanionCount(companions), [companions]);

  const sourceLabel = useMemo(() => {
    const timeText = (() => {
      try {
        return new Date(ratesSnapshot.fetchedAt).toLocaleString('zh-TW', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        });
      } catch {
        return '';
      }
    })();
    if (ratesSnapshot.source === 'bot-live' || ratesSnapshot.source === 'bot-proxy') {
      return `台灣銀行當日牌告匯率（${timeText} 更新）`;
    }
    if (ratesSnapshot.source === 'firebase-cache') {
      return `台灣銀行雲端快取匯率（${timeText}）`;
    }
    return '離線參考匯率（連線後可點右側重抓台銀即時匯率）';
  }, [ratesSnapshot]);

  const activeHoverSlice = hoveredCat
    ? categorySummary.slices.find((s) => s.key === hoveredCat) || null
    : null;

  const targetCurrencyInfo = CURRENCY_MAP[targetCurrency] || CURRENCY_MAP.TWD;

  return (
    <div className="space-y-3">
      {/* 控制列：統一幣別下拉選單 + 台灣銀行即期／現金賣出切換 + 更新匯率 */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <span>統一計算幣別：</span>
            <select
              value={targetCurrency}
              onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
              className="px-2 py-1 border border-slate-300 rounded-md text-xs font-bold text-slate-800 bg-white cursor-pointer"
            >
              {CURRENCY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.code} {opt.name} ({opt.symbol})
                </option>
              ))}
            </select>
          </label>

          <div
            className="inline-flex items-center rounded-md border border-slate-300 bg-white p-0.5 text-[11.5px] font-bold"
            role="group"
            aria-label="台灣銀行匯率基準"
          >
            <button
              type="button"
              onClick={() => handleRateModeChange('spot')}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                rateMode === 'spot'
                  ? 'bg-[#1a2a3a] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="優先採用台灣銀行即期賣出匯率（韓圜／越盾等無即期幣別自動採現金賣出）"
            >
              台銀即期賣出
            </button>
            <button
              type="button"
              onClick={() => handleRateModeChange('cash')}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                rateMode === 'cash'
                  ? 'bg-[#1a2a3a] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="優先採用台灣銀行現金賣出匯率"
            >
              台銀現金賣出
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
              ratesSnapshot.source === 'fallback'
                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            }`}
          >
            <span>{ratesSnapshot.source === 'fallback' ? '⚠️' : '🏦'}</span>
            <span>{sourceLabel}</span>
          </span>
          <button
            type="button"
            disabled={isLoadingRates}
            onClick={() => loadRates(true)}
            className="px-2 py-0.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold cursor-pointer disabled:opacity-50 no-print"
          >
            {isLoadingRates ? '⏳ 更新中...' : '🔄 更新匯率'}
          </button>
          {usedCurrencies.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRateTable((v) => !v)}
              className="px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-semibold cursor-pointer no-print"
            >
              {showRateTable ? '收合匯率明細 ▲' : '查看匯率明細 ▼'}
            </button>
          )}
        </div>
      </div>

      {/* 可折疊的台銀當日匯率核對條 */}
      {showRateTable && usedCurrencies.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-2.5 text-xs">
          <div className="font-bold text-slate-700 mb-1.5 flex items-center justify-between">
            <span>🏦 台灣銀行牌告匯率對照（1 單位外幣 ＝ 新台幣 TWD）</span>
            <span className="text-[11px] font-normal text-slate-400">
              無即期牌告之幣別（如 KRW、VND）自動以現金賣出換算
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
            {usedCurrencies.map((code) => {
              const entry = ratesSnapshot.rates[code] || FALLBACK_BOT_RATES[code];
              const effective = getRateToTwd(code, rateMode, ratesSnapshot.rates);
              const meta = CURRENCY_MAP[code];
              return (
                <div
                  key={code}
                  className="bg-slate-50 border border-slate-200/80 rounded px-2 py-1.5"
                >
                  <div className="font-bold text-slate-800 flex items-center justify-between">
                    <span>
                      {code} {meta?.name}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                      {effective.usedMode === 'spot' ? '即期' : '現金'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5 space-y-0.5">
                    <div>
                      即期賣出：<strong>{entry?.spotSell ? formatBotRateNumber(entry.spotSell) : '無'}</strong>
                    </div>
                    <div>
                      現金賣出：<strong>{entry?.cashSell ? formatBotRateNumber(entry.cashSell) : '無'}</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {computedEntries.length === 0 && computedUnpurchasedEntries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 py-8 px-4 text-center">
          <div className="text-2xl mb-1.5">📊</div>
          <div className="text-sm font-bold text-slate-700">尚未填入任何費用金額</div>
          <div className="text-xs text-slate-500 mt-1">
            在「交通／航班」、「飯店」、「購物（勾選已購買）」或「票券」任一項目填寫選填金額後，這裡會自動以台灣銀行當日匯率彙整圓餅圖與明細清單。
          </div>
        </div>
      ) : (
        <>
          {computedEntries.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 py-5 px-4 text-center">
              <div className="text-sm font-bold text-slate-700">
                目前尚無已計入的費用明細（購物項目需勾選「已購買請打勾」才會計入統計）
              </div>
              <div className="text-xs text-slate-500 mt-1">
                下方為目前尚未勾選已購買的「待買物品清單」與預估金額。
              </div>
            </div>
          ) : (
            <>
          {/* 上半部：互動圓餅圖 + 類別統計占比卡片 */}
          <div
            className={`grid grid-cols-1 ${
              compact ? 'md:grid-cols-[220px_1fr]' : 'md:grid-cols-[240px_1fr]'
            } gap-3 items-center bg-white border border-slate-200 rounded-xl p-3`}
          >
            {/* SVG 圓餅圖（環形圓餅，支援滑鼠懸停與點擊篩選） */}
            <div className="flex flex-col items-center justify-center">
              <div className="relative w-[200px] h-[200px]">
                <svg
                  viewBox="0 0 220 220"
                  className="w-full h-full overflow-visible"
                  role="img"
                  aria-label="旅遊費用比例圓餅圖"
                >
                  {nonZeroSlices.length === 1 ? (
                    <circle
                      cx="110"
                      cy="110"
                      r="74"
                      fill="none"
                      stroke={nonZeroSlices[0].meta.color}
                      strokeWidth="44"
                      className="cursor-pointer transition-opacity"
                      onMouseEnter={() => setHoveredCat(nonZeroSlices[0].key)}
                      onMouseLeave={() => setHoveredCat(null)}
                      onClick={() =>
                        setFilterCat((prev) =>
                          prev === nonZeroSlices[0].key ? 'all' : nonZeroSlices[0].key
                        )
                      }
                    />
                  ) : (
                    nonZeroSlices.map((slice) => {
                      const isHighlighted =
                        hoveredCat === slice.key || filterCat === slice.key;
                      const outerR = isHighlighted ? 99 : 94;
                      const innerR = 52;
                      const d = buildPieSlicePath(
                        110,
                        110,
                        outerR,
                        innerR,
                        slice.startAngle,
                        slice.endAngle
                      );
                      return (
                        <path
                          key={slice.key}
                          d={d}
                          fill={slice.meta.color}
                          stroke="#ffffff"
                          strokeWidth="2.5"
                          className="cursor-pointer transition-all duration-150"
                          opacity={
                            hoveredCat && hoveredCat !== slice.key
                              ? 0.55
                              : filterCat !== 'all' && filterCat !== slice.key
                                ? 0.55
                                : 1
                          }
                          onMouseEnter={() => setHoveredCat(slice.key)}
                          onMouseLeave={() => setHoveredCat(null)}
                          onClick={() =>
                            setFilterCat((prev) =>
                              prev === slice.key ? 'all' : slice.key
                            )
                          }
                        >
                          <title>
                            {slice.meta.label}：{formatCurrencyAmount(slice.amount, targetCurrency)}（
                            {slice.pct.toFixed(1)}%）
                          </title>
                        </path>
                      );
                    })
                  )}
                </svg>

                {/* 圓餅中心動態摘要 */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-5">
                  {activeHoverSlice ? (
                    <>
                      <span className="text-[11px] font-bold text-slate-500">
                        {activeHoverSlice.meta.shortLabel}
                      </span>
                      <span
                        className="text-sm font-extrabold leading-tight mt-0.5 break-all"
                        style={{ color: activeHoverSlice.meta.color }}
                      >
                        {formatCurrencyAmount(activeHoverSlice.amount, targetCurrency)}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 mt-0.5">
                        {activeHoverSlice.pct.toFixed(1)}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] font-bold text-slate-500">
                        總計 ({targetCurrencyInfo.code})
                      </span>
                      <span className="text-sm font-extrabold text-slate-800 leading-tight mt-0.5 break-all">
                        {formatCurrencyAmount(categorySummary.grandTotal, targetCurrency)}
                      </span>
                      <span className="text-[10.5px] font-semibold text-slate-400 mt-0.5">
                        共 {computedEntries.length} 筆
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-400 mt-1 no-print">
                點擊色塊可篩選下方明細
              </div>
            </div>

            {/* 右側：總計橫幅 + 4 大類別進度條圖例 */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-slate-200">
                <div>
                  <div className="text-[11.5px] font-bold text-slate-500">
                    預估總費用（以 {targetCurrencyInfo.name} {targetCurrencyInfo.code} 計算）
                  </div>
                  <div className="text-2xl font-extrabold text-[#1a2a3a] tracking-tight mt-0.5">
                    {formatCurrencyAmount(categorySummary.grandTotal, targetCurrency)}
                  </div>
                </div>
                {companionCount >= 2 && (
                  <div className="text-right bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                    <div className="text-[10.5px] font-bold text-amber-800">
                      👥 平均每人（{companionCount} 位旅伴）
                    </div>
                    <div className="text-xs font-extrabold text-amber-900">
                      約{' '}
                      {formatCurrencyAmount(
                        categorySummary.grandTotal / companionCount,
                        targetCurrency
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                {categorySummary.slices.map((slice) => {
                  const isSelected = filterCat === slice.key;
                  return (
                    <button
                      key={slice.key}
                      type="button"
                      onMouseEnter={() => setHoveredCat(slice.key)}
                      onMouseLeave={() => setHoveredCat(null)}
                      onClick={() =>
                        setFilterCat((prev) => (prev === slice.key ? 'all' : slice.key))
                      }
                      className={`w-full text-left rounded-lg p-2 border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-slate-50 border-slate-400 ring-1 ring-slate-300'
                          : 'bg-white hover:bg-slate-50 border-slate-200/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 font-bold text-slate-800">
                          <span
                            className="inline-block w-3 h-3 rounded-sm shrink-0"
                            style={{ backgroundColor: slice.meta.color }}
                          />
                          <span>{slice.meta.label}</span>
                          <span className="text-[11px] font-normal text-slate-400">
                            ({slice.count} 筆)
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-extrabold text-slate-800">
                            {formatCurrencyAmount(slice.amount, targetCurrency)}
                          </span>
                          <span className="text-[11px] font-bold text-slate-500 w-11 text-right">
                            {slice.pct.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, slice.pct)}%`,
                            backgroundColor: slice.meta.color,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 下半部：有存在金額項目的明細清單 */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
              <div className="text-xs font-bold text-slate-700">
                🧾 費用項目明細清單（共 {filteredEntries.length} 筆
                <span className="font-normal text-slate-500 ml-1">· 購物僅含已打勾項目</span>）
              </div>
              <div className="flex flex-wrap items-center gap-1 no-print">
                <button
                  type="button"
                  onClick={() => setFilterCat('all')}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                    filterCat === 'all'
                      ? 'bg-[#1a2a3a] text-white border-[#1a2a3a]'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  全部 ({computedEntries.length})
                </button>
                {categorySummary.slices
                  .filter((s) => s.count > 0)
                  .map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() =>
                        setFilterCat((prev) => (prev === s.key ? 'all' : s.key))
                      }
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                        filterCat === s.key
                          ? 'bg-[#c86d51] text-white border-[#c86d51]'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {s.meta.shortLabel} ({s.count})
                    </button>
                  ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                    <th className="py-2 px-3 font-bold whitespace-nowrap">類別</th>
                    <th className="py-2 px-3 font-bold">項目名稱</th>
                    <th className="py-2 px-3 font-bold text-right whitespace-nowrap">原始金額</th>
                    <th className="py-2 px-3 font-bold text-right whitespace-nowrap">
                      換算匯率
                    </th>
                    <th className="py-2 px-3 font-bold text-right whitespace-nowrap">
                      換算金額 ({targetCurrencyInfo.code})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEntries.map((item) => {
                    const catColor = themeChartColors[item.category];
                    const sameCurr = item.currency === targetCurrency;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2 px-3 whitespace-nowrap align-middle">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-bold border ${
                              isLiterary ? 'rounded-[3px]' : 'rounded-full'
                            }`}
                            style={{
                              color: `color-mix(in srgb, ${catColor} 72%, #1e293b)`,
                              backgroundColor: `color-mix(in srgb, ${catColor} 14%, #ffffff)`,
                              borderColor: `color-mix(in srgb, ${catColor} 65%, #ffffff)`,
                            }}
                          >
                            {item.categoryLabel}
                          </span>
                        </td>
                        <td className="py-2 px-3 align-middle">
                          <div className="font-bold text-slate-800">{item.title}</div>
                          {item.subtitle && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[280px]">
                              {item.subtitle}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap font-semibold text-slate-700 align-middle">
                          <div>{formatCurrencyAmount(item.amount, item.currency)}</div>
                          <div className="text-[10.5px] text-slate-400">
                            {item.currency} {CURRENCY_MAP[item.currency]?.name}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap text-[11px] text-slate-500 align-middle">
                          {sameCurr ? (
                            <span className="text-slate-400">同幣別 (1.0)</span>
                          ) : (
                            <div>
                              <div>1 : {formatBotRateNumber(item.directRate)}</div>
                              <div className="text-[10px] text-slate-400">
                                {item.usedMode === 'spot' ? '台銀即期' : '台銀現金'}
                                {item.usedCashFallback && rateMode === 'spot' ? '（無即期）' : ''}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap font-extrabold text-[#1a2a3a] align-middle">
                          {formatCurrencyAmount(item.convertedAmount, targetCurrency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100/90 border-t-2 border-slate-200 font-extrabold text-slate-800">
                    <td colSpan={4} className="py-2.5 px-3 text-right">
                      {filterCat === 'all'
                        ? `總計（${targetCurrencyInfo.name} ${targetCurrencyInfo.code}）：`
                        : `${EXPENSE_CATEGORY_META[filterCat].label}小計（${targetCurrencyInfo.code}）：`}
                    </td>
                    <td className="py-2.5 px-3 text-right text-sm text-[#c86d51] whitespace-nowrap">
                      {formatCurrencyAmount(
                        filteredEntries.reduce((sum, item) => sum + item.convertedAmount, 0),
                        targetCurrency
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
            </>
          )}

          {/* 待買物品清單（列出伴手禮／購物清單中尚未勾選「已購買請打勾」的項目，欄位與費用明細一致） */}
          {computedUnpurchasedEntries.length > 0 && (
            <div className="bg-white border border-amber-200 rounded-xl overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-amber-50/80 border-b border-amber-200">
                <div className="text-xs font-bold text-amber-900">
                  🛒 待買物品清單（共 {computedUnpurchasedEntries.length} 筆未打勾項目）
                </div>
                <div className="text-[11px] font-semibold text-amber-700">
                  於伴手禮／購物清單勾選「已購買請打勾」後將自動移入上方費用明細與圓餅圖
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                      <th className="py-2 px-3 font-bold whitespace-nowrap">類別</th>
                      <th className="py-2 px-3 font-bold">項目名稱</th>
                      <th className="py-2 px-3 font-bold text-right whitespace-nowrap">原始金額</th>
                      <th className="py-2 px-3 font-bold text-right whitespace-nowrap">
                        換算匯率
                      </th>
                      <th className="py-2 px-3 font-bold text-right whitespace-nowrap">
                        換算金額 ({targetCurrencyInfo.code})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {computedUnpurchasedEntries.map((item) => {
                      const catColor = themeChartColors[item.category];
                      const hasAmt = item.amount > 0;
                      const sameCurr = item.currency === targetCurrency;
                      return (
                        <tr key={item.id} className="hover:bg-amber-50/40 transition-colors">
                          <td className="py-2 px-3 whitespace-nowrap align-middle">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-bold border ${
                                isLiterary ? 'rounded-[3px]' : 'rounded-full'
                              }`}
                              style={{
                                color: `color-mix(in srgb, ${catColor} 72%, #1e293b)`,
                                backgroundColor: `color-mix(in srgb, ${catColor} 14%, #ffffff)`,
                                borderColor: `color-mix(in srgb, ${catColor} 65%, #ffffff)`,
                              }}
                            >
                              {item.categoryLabel}
                            </span>
                          </td>
                          <td className="py-2 px-3 align-middle">
                            <div className="font-bold text-slate-800">{item.title}</div>
                            {item.subtitle && (
                              <div className="text-[11px] text-slate-500 truncate max-w-[280px]">
                                {item.subtitle}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap font-semibold text-slate-700 align-middle">
                            {hasAmt ? (
                              <>
                                <div>{formatCurrencyAmount(item.amount, item.currency)}</div>
                                <div className="text-[10.5px] text-slate-400">
                                  {item.currency} {CURRENCY_MAP[item.currency]?.name}
                                </div>
                              </>
                            ) : (
                              <span className="text-slate-400">未填金額</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap text-[11px] text-slate-500 align-middle">
                            {!hasAmt ? (
                              <span className="text-slate-400">-</span>
                            ) : sameCurr ? (
                              <span className="text-slate-400">同幣別 (1.0)</span>
                            ) : (
                              <div>
                                <div>1 : {formatBotRateNumber(item.directRate)}</div>
                                <div className="text-[10px] text-slate-400">
                                  {item.usedMode === 'spot' ? '台銀即期' : '台銀現金'}
                                  {item.usedCashFallback && rateMode === 'spot' ? '（無即期）' : ''}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap font-extrabold text-amber-800 align-middle">
                            {hasAmt
                              ? formatCurrencyAmount(item.convertedAmount, targetCurrency)
                              : '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-amber-50/90 border-t-2 border-amber-200 font-extrabold text-slate-800">
                      <td colSpan={4} className="py-2.5 px-3 text-right">
                        預估金額（{targetCurrencyInfo.name} {targetCurrencyInfo.code}）：
                      </td>
                      <td className="py-2.5 px-3 text-right text-sm text-amber-800 whitespace-nowrap">
                        {formatCurrencyAmount(unpurchasedTotal, targetCurrency)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
