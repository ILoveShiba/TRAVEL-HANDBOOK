import {
  TravelGuideData,
  FlightItem,
  CurrencyCode,
  ExchangeRateMode,
  HandbookThemeId,
} from '../types/guide';
import { formatSpotRouteSummaryText } from './googleMaps';

function resolveExportTheme(raw?: string): HandbookThemeId {
  if (
    raw === 'alpine' ||
    raw === 'paris' ||
    raw === 'gundam' ||
    raw === 'champagne' ||
    raw === 'rose' ||
    raw === 'peach'
  )
    return raw;
  return 'classic';
}

const EXPORT_THEME_CHART_COLORS: Record<
  HandbookThemeId,
  { transport: string; hotel: string; shopping: string; ticket: string }
> = {
  classic: { transport: '#3b82f6', hotel: '#c86d51', shopping: '#10b981', ticket: '#8b5cf6' },
  alpine: { transport: '#38516D', hotel: '#BC8565', shopping: '#4C94BC', ticket: '#698FB3' },
  paris: { transport: '#7ea8cc', hotel: '#C7A8B0', shopping: '#91BADA', ticket: '#A8B8C8' },
  gundam: { transport: '#1B4B8A', hotel: '#C83737', shopping: '#2F6FB8', ticket: '#D99B16' },
  champagne: { transport: '#3D332B', hotel: '#B6986A', shopping: '#8F7656', ticket: '#D4BE98' },
  rose: { transport: '#9C626E', hotel: '#CE95A0', shopping: '#E6BDC4', ticket: '#7A545D' },
  peach: { transport: '#C97463', hotel: '#E69E8C', shopping: '#F5C6B5', ticket: '#D8A985' },
};

interface ExportCurrencyOption {
  code: CurrencyCode;
  name: string;
  symbol: string;
  decimals: number;
}

interface ExportBotRate {
  cashBuy: number;
  spotBuy: number;
  cashSell: number;
  spotSell: number;
}

interface ExportBotRatesSnapshot {
  source: string;
  fetchedAt: string;
  rates: Record<string, ExportBotRate>;
}

const EXPORT_CURRENCY_OPTIONS: ExportCurrencyOption[] = [
  { code: 'TWD', name: '新台幣', symbol: 'NT$', decimals: 0 },
  { code: 'JPY', name: '日幣', symbol: '¥', decimals: 0 },
  { code: 'KRW', name: '韓圜', symbol: '₩', decimals: 0 },
  { code: 'CNY', name: '人民幣', symbol: 'CN¥', decimals: 2 },
  { code: 'EUR', name: '歐元', symbol: '€', decimals: 2 },
  { code: 'USD', name: '美金', symbol: 'US$', decimals: 2 },
  { code: 'VND', name: '越盾', symbol: '₫', decimals: 0 },
  { code: 'HKD', name: '港幣', symbol: 'HK$', decimals: 2 },
  { code: 'THB', name: '泰銖', symbol: '฿', decimals: 2 },
  { code: 'SGD', name: '新幣', symbol: 'S$', decimals: 2 },
  { code: 'GBP', name: '英鎊', symbol: '£', decimals: 2 },
  { code: 'AUD', name: '澳幣', symbol: 'A$', decimals: 2 },
];

const EXPORT_FALLBACK_BOT_RATES: Record<string, ExportBotRate> = {
  TWD: { cashBuy: 1, spotBuy: 1, cashSell: 1, spotSell: 1 },
  USD: { cashBuy: 32.15, spotBuy: 32.5, cashSell: 32.82, spotSell: 32.6 },
  JPY: { cashBuy: 0.205, spotBuy: 0.212, cashSell: 0.2178, spotSell: 0.216 },
  KRW: { cashBuy: 0.0209, spotBuy: 0, cashSell: 0.0248, spotSell: 0 },
  CNY: { cashBuy: 4.38, spotBuy: 4.45, cashSell: 4.542, spotSell: 4.502 },
  EUR: { cashBuy: 34.0, spotBuy: 34.62, cashSell: 35.34, spotSell: 35.02 },
  VND: { cashBuy: 0.00105, spotBuy: 0, cashSell: 0.00146, spotSell: 0 },
  HKD: { cashBuy: 4.02, spotBuy: 4.14, cashSell: 4.225, spotSell: 4.202 },
  THB: { cashBuy: 0.82, spotBuy: 0.93, cashSell: 1.01, spotSell: 0.97 },
  SGD: { cashBuy: 23.6, spotBuy: 24.1, cashSell: 24.51, spotSell: 24.28 },
  GBP: { cashBuy: 40.2, spotBuy: 41.15, cashSell: 42.32, spotSell: 41.65 },
  AUD: { cashBuy: 20.6, spotBuy: 20.88, cashSell: 21.38, spotSell: 21.11 },
};

function readCachedBotRatesForExport(): ExportBotRatesSnapshot {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('travel_guide_bot_rates_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.rates && parsed.rates.USD) {
          return {
            source: parsed.source || 'bot-live',
            fetchedAt: parsed.fetchedAt || new Date().toISOString(),
            rates: { ...EXPORT_FALLBACK_BOT_RATES, ...parsed.rates },
          };
        }
      }
    }
  } catch {}
  return {
    source: 'fallback',
    fetchedAt: new Date().toISOString(),
    rates: { ...EXPORT_FALLBACK_BOT_RATES },
  };
}

function exportParseAmount(raw?: string | number | null): number {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : 0;
  const cleaned = String(raw || '').replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function exportNormCurrency(code?: string): CurrencyCode {
  const up = String(code || 'TWD').trim().toUpperCase() as CurrencyCode;
  return EXPORT_CURRENCY_OPTIONS.some((c) => c.code === up) ? up : 'TWD';
}

function exportFormatMoney(amount: number, code: CurrencyCode): string {
  const opt =
    EXPORT_CURRENCY_OPTIONS.find((c) => c.code === code) || EXPORT_CURRENCY_OPTIONS[0];
  const safeVal = Number.isFinite(amount) ? amount : 0;
  const hasFrac = Math.abs(safeVal - Math.round(safeVal)) > 0.004;
  const minD = opt.decimals === 0 ? 0 : hasFrac ? opt.decimals : 0;
  const numStr = safeVal.toLocaleString('zh-TW', {
    minimumFractionDigits: minD,
    maximumFractionDigits: opt.decimals,
  });
  return `${opt.symbol} ${numStr}`;
}

function exportRateToTwd(
  code: CurrencyCode,
  mode: ExchangeRateMode,
  rates: Record<string, ExportBotRate>
): { rate: number; usedMode: ExchangeRateMode; fallbackUsed: boolean } {
  if (code === 'TWD') return { rate: 1, usedMode: mode, fallbackUsed: false };
  const entry = rates[code] || EXPORT_FALLBACK_BOT_RATES[code];
  if (!entry) return { rate: 1, usedMode: mode, fallbackUsed: true };
  if (mode === 'spot') {
    if (entry.spotSell > 0) return { rate: entry.spotSell, usedMode: 'spot', fallbackUsed: false };
    if (entry.cashSell > 0) return { rate: entry.cashSell, usedMode: 'cash', fallbackUsed: true };
  } else {
    if (entry.cashSell > 0) return { rate: entry.cashSell, usedMode: 'cash', fallbackUsed: false };
    if (entry.spotSell > 0) return { rate: entry.spotSell, usedMode: 'spot', fallbackUsed: true };
  }
  const fb = EXPORT_FALLBACK_BOT_RATES[code];
  return { rate: fb ? fb.spotSell || fb.cashSell || 1 : 1, usedMode: mode, fallbackUsed: true };
}

function exportFormatRateNum(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '-';
  if (rate < 0.01) return rate.toFixed(5);
  if (rate < 1) return rate.toFixed(4);
  if (rate < 100) return rate.toFixed(3);
  return rate.toFixed(2);
}

function exportBuildPiePath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number
): string {
  const pt = (r: number, deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };
  const os = pt(outerR, startDeg);
  const oe = pt(outerR, endDeg);
  const ie = pt(innerR, endDeg);
  const is = pt(innerR, startDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${os.x.toFixed(2)} ${os.y.toFixed(2)} A ${outerR} ${outerR} 0 ${large} 1 ${oe.x.toFixed(2)} ${oe.y.toFixed(2)} L ${ie.x.toFixed(2)} ${ie.y.toFixed(2)} A ${innerR} ${innerR} 0 ${large} 0 ${is.x.toFixed(2)} ${is.y.toFixed(2)} Z`;
}

function renderAmountBadgeHtml(amount?: string, currency?: CurrencyCode): string {
  const val = exportParseAmount(amount);
  if (val <= 0) return '';
  const code = exportNormCurrency(currency);
  return `<div style="margin-top:8px;"><span class="expense-pill">💰 ${escapeHtml(
    exportFormatMoney(val, code)
  )} <span style="opacity:0.75;font-size:11px;">(${code})</span></span></div>`;
}

function buildStaticExpenseSectionHtml(
  STATE: TravelGuideData,
  botSnap: ExportBotRatesSnapshot
): string {
  const isDomestic = STATE.tripType === 'domestic';
  const targetCurrency: CurrencyCode = exportNormCurrency(STATE.expenseTargetCurrency || 'TWD');
  const rateMode: ExchangeRateMode = STATE.expenseRateMode === 'cash' ? 'cash' : 'spot';
  const rates = botSnap.rates || EXPORT_FALLBACK_BOT_RATES;

  const themeId = resolveExportTheme(STATE.handbookTheme);
  const themeColors = EXPORT_THEME_CHART_COLORS[themeId];
  type CatKey = 'transport' | 'hotel' | 'shopping' | 'ticket';
  const catMeta: Record<CatKey, { label: string; short: string; icon: string; color: string }> = {
    transport: {
      label: isDomestic ? '往返交通' : '航班 / 交通',
      short: '交通',
      icon: '🚆',
      color: themeColors.transport,
    },
    hotel: { label: '飯店住宿', short: '飯店', icon: '🏨', color: themeColors.hotel },
    shopping: { label: '購物採買', short: '購物', icon: '🛍️', color: themeColors.shopping },
    ticket: { label: '票券文件', short: '票券', icon: '📎', color: themeColors.ticket },
  };

  interface RowItem {
    cat: CatKey;
    title: string;
    subtitle: string;
    amount: number;
    currency: CurrencyCode;
    converted: number;
    directRate: number;
    usedMode: ExchangeRateMode;
    fallbackUsed: boolean;
  }

  const rows: RowItem[] = [];
  const todoRows: RowItem[] = [];
  const pushRow = (
    targetArr: RowItem[],
    cat: CatKey,
    title: string,
    subtitle: string,
    amtRaw?: string,
    currRaw?: string,
    allowZero = false
  ) => {
    const amount = exportParseAmount(amtRaw);
    if (!allowZero && amount <= 0) return;
    const currency = exportNormCurrency(currRaw);
    const fromInfo = exportRateToTwd(currency, rateMode, rates);
    const toInfo = exportRateToTwd(targetCurrency, rateMode, rates);
    const converted =
      amount <= 0
        ? 0
        : currency === targetCurrency
          ? amount
          : toInfo.rate > 0
            ? (amount * fromInfo.rate) / toInfo.rate
            : amount * fromInfo.rate;
    const directRate =
      currency === targetCurrency ? 1 : toInfo.rate > 0 ? fromInfo.rate / toInfo.rate : fromInfo.rate;
    targetArr.push({
      cat,
      title,
      subtitle,
      amount,
      currency,
      converted,
      directRate,
      usedMode: fromInfo.usedMode,
      fallbackUsed: fromInfo.fallbackUsed,
    });
  };

  (STATE.flights || []).forEach((f, idx) => {
    const fallbackType =
      f.direction === 'inbound'
        ? isDomestic
          ? '回程交通'
          : '回程航班'
        : isDomestic
          ? '去程交通'
          : '去程航班';
    const title = [f.type?.trim() || `${fallbackType} #${idx + 1}`, f.flightNo?.trim()]
      .filter(Boolean)
      .join(' · ');
    const sub = [f.dep?.trim(), f.arr?.trim()].filter(Boolean).join(' → ') || f.date || '';
    pushRow(rows, 'transport', title, sub, f.amount, f.currency);
  });
  (STATE.hotels || []).forEach((h, idx) => {
    const title = (h.name || '').trim() || `住宿飯店 #${idx + 1}`;
    const sub = [h.checkIn?.trim(), h.checkOut?.trim()].filter(Boolean).join(' ~ ') || h.address || '';
    pushRow(rows, 'hotel', title, sub, h.amount, h.currency);
  });
  (STATE.shopping || []).forEach((s, idx) => {
    const title = (s.cat || '').trim() || `購物項目 #${idx + 1}`;
    const sub = (s.desc || '').trim();
    const hasName = Boolean((s.cat && s.cat.trim()) || (s.desc && s.desc.trim()));
    if (s.purchased) {
      pushRow(rows, 'shopping', title, sub, s.amount, s.currency);
    } else if (hasName || exportParseAmount(s.amount) > 0) {
      pushRow(todoRows, 'shopping', title, sub, s.amount, s.currency, true);
    }
  });
  (STATE.docs || []).forEach((d, idx) => {
    pushRow(rows, 'ticket', (d.title || '').trim() || `票券 / 文件 #${idx + 1}`, (d.note || '').trim(), d.amount, d.currency);
  });

  const hasAnyTodoAmt = todoRows.some((r) => r.amount > 0);
  if (rows.length === 0 && !hasAnyTodoAmt) return '';

  const order: CatKey[] = ['transport', 'hotel', 'shopping', 'ticket'];
  const totals: Record<CatKey, { amount: number; count: number }> = {
    transport: { amount: 0, count: 0 },
    hotel: { amount: 0, count: 0 },
    shopping: { amount: 0, count: 0 },
    ticket: { amount: 0, count: 0 },
  };
  let grandTotal = 0;
  rows.forEach((r) => {
    totals[r.cat].amount += r.converted;
    totals[r.cat].count += 1;
    grandTotal += r.converted;
  });

  let curAngle = 0;
  const slices = order.map((k) => {
    const amount = totals[k].amount;
    const pct = grandTotal > 0 ? (amount / grandTotal) * 100 : 0;
    const sweep = grandTotal > 0 ? (amount / grandTotal) * 360 : 0;
    const startAngle = curAngle;
    const endAngle = curAngle + sweep;
    curAngle = endAngle;
    return { key: k, meta: catMeta[k], amount, count: totals[k].count, pct, startAngle, endAngle };
  });

  const nonZero = slices.filter((s) => s.amount > 0);
  let svgInner = '';
  if (nonZero.length === 1) {
    svgInner = `<circle cx="110" cy="110" r="74" fill="none" stroke="${nonZero[0].meta.color}" stroke-width="44"></circle>`;
  } else {
    svgInner = nonZero
      .map(
        (s) =>
          `<path d="${exportBuildPiePath(110, 110, 94, 52, s.startAngle, s.endAngle)}" fill="${s.meta.color}" stroke="#ffffff" stroke-width="2.5"></path>`
      )
      .join('');
  }

  const currencySelectOptions = EXPORT_CURRENCY_OPTIONS.map(
    (opt) =>
      `<option value="${opt.code}"${opt.code === targetCurrency ? ' selected' : ''}>${opt.code} ${opt.name} (${opt.symbol})</option>`
  ).join('');

  const legendHtml = slices
    .map(
      (s) => `<div class="exp-cat-row">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;">
          <span style="font-weight:700;color:#1e293b;"><span style="display:inline-block;width:11px;height:11px;border-radius:3px;background:${s.meta.color};margin-right:6px;"></span>${s.meta.label} <span style="color:#94a3b8;font-weight:400;">(${s.count} 筆)</span></span>
          <span><strong>${escapeHtml(exportFormatMoney(s.amount, targetCurrency))}</strong> <span style="color:#64748b;font-size:12px;">${s.pct.toFixed(1)}%</span></span>
        </div>
        <div class="exp-bar-track"><div class="exp-bar-fill" style="width:${Math.min(100, s.pct).toFixed(1)}%;background:${s.meta.color};"></div></div>
      </div>`
    )
    .join('');

  const tableRowsHtml = rows
    .map((r) => {
      const m = catMeta[r.cat];
      const sameCurr = r.currency === targetCurrency;
      return `<tr>
        <td><span class="exp-cat-badge" style="color:color-mix(in srgb, ${m.color} 72%, #1e293b);border-color:color-mix(in srgb, ${m.color} 65%, #fff);background:color-mix(in srgb, ${m.color} 14%, #fff);">${m.short}</span></td>
        <td><div style="font-weight:700;color:#1e293b;">${escapeHtml(r.title)}</div>${r.subtitle ? `<div style="font-size:11.5px;color:#64748b;">${escapeHtml(r.subtitle)}</div>` : ''}</td>
        <td style="text-align:right;white-space:nowrap;"><strong>${escapeHtml(exportFormatMoney(r.amount, r.currency))}</strong><div style="font-size:11px;color:#64748b;">${r.currency}</div></td>
        <td style="text-align:right;white-space:nowrap;font-size:12px;color:#64748b;">${sameCurr ? '同幣別 (1.0)' : `1 : ${exportFormatRateNum(r.directRate)}<div style="font-size:10.5px;">${r.usedMode === 'spot' ? '台銀即期' : '台銀現金'}${r.fallbackUsed && rateMode === 'spot' ? '（無即期）' : ''}</div>`}</td>
        <td style="text-align:right;white-space:nowrap;font-weight:800;color:#1a2a3a;">${escapeHtml(exportFormatMoney(r.converted, targetCurrency))}</td>
      </tr>`;
    })
    .join('');

  const todoTotal = todoRows.reduce((acc, r) => acc + r.converted, 0);
  const todoTableRowsHtml = todoRows
    .map((r) => {
      const m = catMeta[r.cat];
      const hasAmt = r.amount > 0;
      const sameCurr = r.currency === targetCurrency;
      return `<tr>
        <td><span class="exp-cat-badge" style="color:color-mix(in srgb, ${m.color} 72%, #1e293b);border-color:color-mix(in srgb, ${m.color} 65%, #fff);background:color-mix(in srgb, ${m.color} 14%, #fff);">${m.short}</span></td>
        <td><div style="font-weight:700;color:#1e293b;">${escapeHtml(r.title)}</div>${r.subtitle ? `<div style="font-size:11.5px;color:#64748b;">${escapeHtml(r.subtitle)}</div>` : ''}</td>
        <td style="text-align:right;white-space:nowrap;">${hasAmt ? `<strong>${escapeHtml(exportFormatMoney(r.amount, r.currency))}</strong><div style="font-size:11px;color:#64748b;">${r.currency}</div>` : '<span style="color:#94a3b8;">未填金額</span>'}</td>
        <td style="text-align:right;white-space:nowrap;font-size:12px;color:#64748b;">${!hasAmt ? '-' : sameCurr ? '同幣別 (1.0)' : `1 : ${exportFormatRateNum(r.directRate)}<div style="font-size:10.5px;">${r.usedMode === 'spot' ? '台銀即期' : '台銀現金'}${r.fallbackUsed && rateMode === 'spot' ? '（無即期）' : ''}</div>`}</td>
        <td style="text-align:right;white-space:nowrap;font-weight:800;color:#92400e;">${hasAmt ? escapeHtml(exportFormatMoney(r.converted, targetCurrency)) : '-'}</td>
      </tr>`;
    })
    .join('');

  const mainStatsHtml =
    rows.length > 0
      ? `<div class="exp-chart-grid">
        <div class="exp-pie-wrap">
          <svg viewBox="0 0 220 220" width="196" height="196">${svgInner}</svg>
          <div class="exp-pie-center">
            <div style="font-size:11px;color:#64748b;font-weight:700;">總計 (${targetCurrency})</div>
            <div style="font-size:14px;font-weight:800;color:#1a2a3a;">${escapeHtml(exportFormatMoney(grandTotal, targetCurrency))}</div>
            <div style="font-size:10.5px;color:#94a3b8;">共 ${rows.length} 筆</div>
          </div>
        </div>
        <div>
          <div style="margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #e2e8f0;">
            <div style="font-size:12px;color:#64748b;font-weight:700;">預估總費用（${targetCurrency}）</div>
            <div style="font-size:24px;font-weight:800;color:#1a2a3a;">${escapeHtml(exportFormatMoney(grandTotal, targetCurrency))}</div>
          </div>
          ${legendHtml}
        </div>
      </div>
      <div style="overflow-x:auto;margin-top:14px;">
        <table class="shop-table exp-table">
          <thead><tr><th>類別</th><th>項目名稱</th><th style="text-align:right;">原始金額</th><th style="text-align:right;">換算匯率</th><th style="text-align:right;">換算金額 (${targetCurrency})</th></tr></thead>
          <tbody>${tableRowsHtml}</tbody>
          <tfoot><tr style="background:#f1f5f9;font-weight:800;"><td colspan="4" style="text-align:right;">總計（${targetCurrency}）：</td><td style="text-align:right;color:#c86d51;font-size:15px;">${escapeHtml(exportFormatMoney(grandTotal, targetCurrency))}</td></tr></tfoot>
        </table>
      </div>`
      : '';

  const todoHtml =
    todoRows.length > 0
      ? `<div style="margin-top:16px;border:1px solid #fde68a;border-radius:10px;overflow:hidden;">
        <div style="background:#fffbeb;padding:8px 12px;border-bottom:1px solid #fde68a;font-size:13px;font-weight:700;color:#92400e;">🛒 待買物品清單（共 ${todoRows.length} 筆未打勾項目）</div>
        <div style="overflow-x:auto;">
          <table class="shop-table exp-table">
            <thead><tr><th>類別</th><th>項目名稱</th><th style="text-align:right;">原始金額</th><th style="text-align:right;">換算匯率</th><th style="text-align:right;">換算金額 (${targetCurrency})</th></tr></thead>
            <tbody>${todoTableRowsHtml}</tbody>
            <tfoot><tr style="background:#fffbeb;font-weight:800;"><td colspan="4" style="text-align:right;">預估金額（${targetCurrency}）：</td><td style="text-align:right;color:#92400e;font-size:15px;">${escapeHtml(exportFormatMoney(todoTotal, targetCurrency))}</td></tr></tfoot>
          </table>
        </div>
      </div>`
      : '';

  return `<details open class="section-card" id="sec-expenses">
    <summary><span>💰 7. 費用預算統計與圓餅圖</span><span class="chev">▾</span></summary>
    <div class="section-body">
      <div class="exp-toolbar no-print">
        <label style="font-size:13px;font-weight:700;color:#334155;">統一計算幣別：<select class="exp-select" onchange="setExpenseCurrency(this.value)">${currencySelectOptions}</select></label>
        <div class="exp-mode-group">
          <button type="button" class="exp-mode-btn${rateMode === 'spot' ? ' active' : ''}" onclick="setExpenseRateMode('spot')">台銀即期賣出</button>
          <button type="button" class="exp-mode-btn${rateMode === 'cash' ? ' active' : ''}" onclick="setExpenseRateMode('cash')">台銀現金賣出</button>
        </div>
      </div>
      ${mainStatsHtml}
      ${todoHtml}
    </div>
  </details>`;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hasText(val?: string | null): boolean {
  return Boolean(val && String(val).trim() !== '');
}

function renderStaticSpan(
  path: string,
  value: string | undefined,
  placeholder: string,
  extraClass = ''
): string {
  const rawVal = value ? String(value) : '';
  const isDef = !rawVal || rawVal.trim() === '';
  // 靜態檢視模式（初始非編輯狀態）：未填寫時隱藏所有範例提示文字
  if (isDef) return '';
  return `<span class="scheme-c ${extraClass}" contenteditable="false" data-path="${path}" data-placeholder="${escapeHtml(
    placeholder
  )}" onfocus="onSchemeCFocus(this)" onblur="onSchemeCBlur(this)">${escapeHtml(rawVal)}</span>`;
}

function buildStaticBodyHtml(
  STATE: TravelGuideData,
  botSnap: ExportBotRatesSnapshot
): string {
  let html = '';
  const themeId = resolveExportTheme(STATE.handbookTheme);
  const isLiterary = themeId !== 'classic';
  const heroCover =
    (STATE.coverUrl && STATE.coverUrl.trim()) ||
    'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=720&q=80';
  if (isLiterary) {
    const kickerMap: Record<string, string> = {
      alpine: 'ALPINE JOURNAL · TRAVEL EDITION',
      paris: 'PRINTEMPS JOURNAL · TRAVEL EDITION',
      gundam: 'RX-78-2 · MECHA TRAVEL EDITION',
      champagne: 'CHAMPAGNE EDITION · TRAVEL JOURNAL',
      rose: 'ROSE LATTE · TRAVEL JOURNAL',
      peach: 'PEACH CREAM · TRAVEL JOURNAL',
    };
    const dateCap =
      STATE.startDate && STATE.endDate
        ? `${STATE.startDate.replace(/-/g, '.')} — ${STATE.endDate.slice(5).replace(/-/g, '.')}`
        : STATE.startDate || 'TRAVEL JOURNAL';
    html += '<header id="sec-hero" class="hero-literary print-break-inside-avoid">';
    html += '<div class="hero-lit-text">';
    html += `<div class="hero-lit-kicker">${kickerMap[themeId] || 'TRAVEL JOURNAL'}</div>`;
    if (hasText(STATE.guideTitle)) {
      html += '<h1>' + renderStaticSpan('guideTitle', STATE.guideTitle, '大標題') + '</h1>';
    }
    if (hasText(STATE.guideSubtitle)) {
      html += '<div class="hero-lit-sub">' + renderStaticSpan('guideSubtitle', STATE.guideSubtitle, '副標題') + '</div>';
    }
    if (hasText(STATE.companions)) {
      html += '<div class="hero-lit-comp">👥 旅行夥伴：' + renderStaticSpan('companions', STATE.companions, '同行夥伴名單') + '</div>';
    }
    if (hasText(STATE.guideSummary)) {
      html += '<div class="hero-lit-note">' + renderStaticSpan('guideSummary', STATE.guideSummary, '行程摘要') + '</div>';
    }
    html += '</div>';
    html += `<div class="hero-lit-photo"><img src="${escapeHtml(heroCover)}" alt="${escapeHtml(STATE.guideTitle || '封面')}" /><div class="hero-lit-cap">${escapeHtml(dateCap)}</div></div>`;
    html += '</header>';
  } else {
    const heroBgStyle = ` style="background-image: linear-gradient(90deg, rgba(2,6,23,0.86) 0%, rgba(15,23,42,0.68) 55%, rgba(15,23,42,0.38) 100%), url('${escapeHtml(
      heroCover
    )}'); background-size: cover; background-position: center;"`;
    html += `<header id="sec-hero" class="hero print-break-inside-avoid"${heroBgStyle}>`;
    html += '<div class="hero-badge">✈️ TRAVEL HANDBOOK · OFFLINE READY</div>';
    if (hasText(STATE.guideTitle)) {
      html +=
        '<h1>' +
        renderStaticSpan('guideTitle', STATE.guideTitle, '大標題：例 2026 東京深秋之旅') +
        '</h1>';
    }
    if (hasText(STATE.guideSubtitle)) {
      html +=
        '<div class="hero-sub">' +
        renderStaticSpan('guideSubtitle', STATE.guideSubtitle, '副標題：例 5天4夜自由行手冊') +
        '</div>';
    }
    if (hasText(STATE.companions)) {
      html +=
        '<div style="font-size:14px;color:#fef3c7;margin-bottom:12px;">👥 旅行夥伴：' +
        renderStaticSpan('companions', STATE.companions, '同行夥伴名單') +
        '</div>';
    }
    if (hasText(STATE.guideSummary)) {
      html +=
        '<div class="hero-summary">' +
        renderStaticSpan('guideSummary', STATE.guideSummary, '行程重點摘要說明') +
        '</div>';
    }
    html += '</header>';
  }

  // Flights
  const flightsList: FlightItem[] =
    STATE.flights && STATE.flights.length > 0
      ? STATE.flights
      : [
          {
            id: 'f-in',
            type: '去程航班',
            flightNo: STATE.flightInNo,
            time: STATE.flightInTime,
            dep: STATE.flightInDep,
            arr: STATE.flightInArr,
          },
          {
            id: 'f-out',
            type: '回程航班',
            flightNo: STATE.flightOutNo,
            time: STATE.flightOutTime,
            dep: STATE.flightOutDep,
            arr: STATE.flightOutArr,
          },
        ];

  const isDomestic = STATE.tripType === 'domestic';
  const visibleFlights = flightsList
    .map((fl, fIdx) => ({ fl, fIdx }))
    .filter(({ fl }) => hasText(fl.flightNo) || hasText(fl.time) || hasText(fl.dep) || hasText(fl.arr));

  if (visibleFlights.length > 0) {
    const secTitle = isDomestic
      ? `🚆 1. 往返交通資訊 (Transport · ${visibleFlights.length} 段)`
      : `🛫 1. 航班資訊 (Flights · ${visibleFlights.length} 段)`;
    html +=
      `<details open class="section-card" id="sec-flight"><summary><span>${secTitle}</span><span class="chev">▾</span></summary><div class="section-body grid-2">`;
    visibleFlights.forEach(({ fl, fIdx }) => {
      const basePath = `flights.${fIdx}`;
      const isReturn =
        fl.direction === 'inbound' ||
        (!fl.direction && ((fl.type || '').includes('回') || fIdx % 2 === 1));
      const fallbackType = isDomestic
        ? isReturn
          ? '回程交通'
          : '去程交通'
        : isReturn
          ? '回程航班'
          : '去程航班';
      const depOk = hasText(fl.dep);
      const arrOk = hasText(fl.arr);
      if (isLiterary) {
        const amt = exportParseAmount(fl.amount);
        const curr = exportNormCurrency(fl.currency);
        html += `<div class="wq-flight-card${isReturn ? ' is-return' : ''}">`;
        html += '<div class="wq-flight-top"><div class="wq-flight-left">';
        html += `<span class="${isReturn ? 'wq-badge-todo' : 'wq-badge-ok'}">${escapeHtml((fl.type || '').trim() || fallbackType)}</span>`;
        if (hasText(fl.flightNo)) {
          html += '<strong class="wq-flight-no">' + renderStaticSpan(basePath + '.flightNo', fl.flightNo, isDomestic ? '交通方式 / 車次' : '班機代碼') + '</strong>';
        }
        html += '</div>';
        if (amt > 0) {
          html += '<span class="wq-price">' + escapeHtml(exportFormatMoney(amt, curr)) + '</span>';
        }
        html += '</div>';
        if (hasText(fl.time)) {
          html += '<div class="wq-time" style="margin-bottom:8px;">' + renderStaticSpan(basePath + '.time', fl.time, 'YYYY/MM/DD HH:mm') + '</div>';
        }
        if (depOk || arrOk) {
          html += '<div class="wq-route-row">';
          if (depOk) html += '<span class="wq-route-city">' + renderStaticSpan(basePath + '.dep', fl.dep, isDomestic ? '出發地' : '出發機場') + '</span>';
          if (depOk && arrOk) html += '<span class="wq-route-line"><span></span>▸</span>';
          if (arrOk) html += '<span class="wq-route-city">' + renderStaticSpan(basePath + '.arr', fl.arr, isDomestic ? '目的地' : '抵達機場') + '</span>';
          html += '</div>';
        }
        html += '</div>';
      } else {
        html +=
          '<div class="subcard"><div><span class="badge">' +
          escapeHtml((fl.type || '').trim() || fallbackType) +
          '</span>';
        if (hasText(fl.flightNo)) {
          html +=
            '<strong>' +
            renderStaticSpan(basePath + '.flightNo', fl.flightNo, isDomestic ? '交通方式 / 車次' : '班機代碼') +
            '</strong>';
        }
        html += '</div>';
        if (hasText(fl.time)) {
          html +=
            '<div style="margin-top:8px;font-size:15px;font-weight:600;color:#292524;">🕒 時間：' +
            renderStaticSpan(basePath + '.time', fl.time, 'YYYY/MM/DD HH:mm') +
            '</div>';
        }
        if (depOk || arrOk) {
          html += '<div style="font-size:15px;font-weight:600;color:#1c1917;margin-top:6px;">';
          if (depOk) {
            html += (isDomestic ? '📍 ' : '🛫 ') + renderStaticSpan(basePath + '.dep', fl.dep, isDomestic ? '出發地' : '出發機場');
          }
          if (depOk && arrOk) {
            html += ' → ';
          }
          if (arrOk) {
            html += (isDomestic ? '🏁 ' : '🛬 ') + renderStaticSpan(basePath + '.arr', fl.arr, isDomestic ? '目的地' : '抵達機場');
          }
          html += '</div>';
        }
        html += renderAmountBadgeHtml(fl.amount, fl.currency);
        html += '</div>';
      }
    });
    html += '</div></details>';
  }

  // Hotels
  const visibleHotels = (STATE.hotels || [])
    .map((h, idx) => ({ h, idx }))
    .filter(
      ({ h }) =>
        hasText(h.name) ||
        hasText(h.engName) ||
        hasText(h.checkIn) ||
        hasText(h.checkOut) ||
        hasText(h.address) ||
        hasText(h.trans)
    );

  if (visibleHotels.length > 0) {
    html +=
      '<details open class="section-card" id="sec-hotels"><summary><span>🏨 2. 住宿飯店 (Hotels)</span><span class="chev">▾</span></summary><div class="section-body">';
    visibleHotels.forEach(({ h, idx }) => {
      const mapUrl = hasText(h.name)
        ? 'https://www.google.com/maps/search/?api=1&query=' +
          encodeURIComponent(h.name + ' ' + (h.address || ''))
        : '';
      if (isLiterary) {
        const amt = exportParseAmount(h.amount);
        const curr = exportNormCurrency(h.currency);
        const dateStr =
          hasText(h.checkIn) && hasText(h.checkOut)
            ? `${String(h.checkIn).replace(/-/g, '.')} — ${String(h.checkOut).replace(/-/g, '.')}`
            : hasText(h.checkIn)
              ? `入住 ${String(h.checkIn).replace(/-/g, '.')}`
              : hasText(h.checkOut)
                ? `退房 ${String(h.checkOut).replace(/-/g, '.')}`
                : '';
        html += '<div class="wq-hotel-item"><div class="wq-hotel-inner">';
        html += `<div class="wq-hotel-top"><span class="wq-time">STAY ${String(idx + 1).padStart(2, '0')}${dateStr ? ' · ' + escapeHtml(dateStr) : ''}</span>`;
        if (amt > 0) html += '<span class="wq-price">' + escapeHtml(exportFormatMoney(amt, curr)) + '</span>';
        html += '</div>';
        html += '<div class="wq-hotel-name">';
        if (hasText(h.name)) html += renderStaticSpan('hotels.' + idx + '.name', h.name, '飯店名稱');
        if (hasText(h.engName)) html += ' <span class="wq-hotel-eng">' + renderStaticSpan('hotels.' + idx + '.engName', h.engName, '英文名稱') + '</span>';
        html += '</div>';
        if (hasText(h.address)) {
          html += '<div class="wq-spot-meta"><strong style="color:var(--ht-ink);margin-right:6px;">地址</strong>' + renderStaticSpan('hotels.' + idx + '.address', h.address, '飯店地址') + '</div>';
        }
        if (hasText(h.trans)) {
          html += '<div class="wq-spot-meta"><strong style="color:var(--ht-ink);margin-right:6px;">交通</strong>' + renderStaticSpan('hotels.' + idx + '.trans', h.trans, '交通方式說明') + '</div>';
        }
        if (mapUrl) {
          html += '<div class="wq-link-row"><a class="wq-link" href="' + mapUrl + '" target="_blank">查看 Google 地圖 ↗</a></div>';
        }
        html += '</div></div>';
      } else {
        html +=
          '<div class="subcard"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">';
        html += '<div>';
        if (hasText(h.name)) {
          html +=
            '<strong>' +
            renderStaticSpan('hotels.' + idx + '.name', h.name, '飯店名稱') +
            '</strong>';
        }
        if (hasText(h.engName)) {
          html +=
            ' <span style="font-size:12px;color:#78716c;">(' +
            renderStaticSpan('hotels.' + idx + '.engName', h.engName, '英文名稱') +
            ')</span>';
        }
        html += '</div>';
        if (mapUrl)
          html += '<a class="map-link" href="' + mapUrl + '" target="_blank">📍 Google Maps</a>';
        html += '</div>';
        if (hasText(h.checkIn) || hasText(h.checkOut)) {
          html += '<div style="font-size:13px;color:#57534e;margin-top:4px;">📅 ';
          if (hasText(h.checkIn)) {
            html += '入住：' + renderStaticSpan('hotels.' + idx + '.checkIn', h.checkIn, 'YYYY-MM-DD');
          }
          if (hasText(h.checkIn) && hasText(h.checkOut)) {
            html += ' ｜ ';
          }
          if (hasText(h.checkOut)) {
            html += '退房：' + renderStaticSpan('hotels.' + idx + '.checkOut', h.checkOut, 'YYYY-MM-DD');
          }
          html += '</div>';
        }
        if (hasText(h.address)) {
          html +=
            '<div style="font-size:13px;margin-top:4px;">📍 地址：' +
            renderStaticSpan('hotels.' + idx + '.address', h.address, '飯店地址') +
            '</div>';
        }
        if (hasText(h.trans)) {
          html +=
            '<div style="font-size:13px;margin-top:4px;">🚇 交通：' +
            renderStaticSpan('hotels.' + idx + '.trans', h.trans, '交通方式說明') +
            '</div>';
        }
        html += renderAmountBadgeHtml(h.amount, h.currency);
        html += '</div>';
      }
    });
    html += '</div></details>';
  }

  // Days
  html +=
    '<details open class="section-card" id="sec-days"><summary><span>🗓️ 3. 每日行程 (Daily Itinerary)</span><span class="chev">▾</span></summary><div class="section-body">';
  (STATE.days || []).forEach((d, dIdx) => {
    const dayTitleHtml = hasText(d.title)
      ? renderStaticSpan('days.' + dIdx + '.title', d.title, '當日主題')
      : escapeHtml(`Day ${dIdx + 1}`);
    html +=
      '<details open class="day-details" id="sec-day-' +
      dIdx +
      '"><summary><span>' +
      dayTitleHtml +
      '</span><span class="chev">▾</span></summary><div class="section-body" style="padding:14px;">';
    (d.spots || []).forEach((s, sIdx) => {
      if (
        !hasText(s.time) &&
        !hasText(s.spot) &&
        !hasText(s.trans) &&
        !hasText(s.note) &&
        !hasText(s.routeUrl)
      ) {
        return;
      }
      const spotMap =
        s.enableMapLink && hasText(s.spot)
          ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.spot)
          : '';
      const routeSummaryText = hasText(s.routeUrl)
        ? formatSpotRouteSummaryText(s.routeOrigin, s.routeDestination, s.routeUrl)
        : '';
      if (isLiterary) {
        html += '<div class="spot-item wq-stop">';
        if (hasText(s.time)) {
          html +=
            '<div class="wq-time">' +
            renderStaticSpan('days.' + dIdx + '.spots.' + sIdx + '.time', s.time, '09:00 - 11:00') +
            '</div>';
        }
        if (hasText(s.spot) || spotMap) {
          html += '<div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin:2px 0 4px;">';
          if (hasText(s.spot)) {
            html +=
              '<div class="wq-spot-name" style="margin:0;">' +
              renderStaticSpan('days.' + dIdx + '.spots.' + sIdx + '.spot', s.spot, '景點名稱') +
              '</div>';
          }
          if (spotMap) {
            html +=
              '<a class="wq-link" href="' + spotMap + '" target="_blank">查看景點地圖 ↗</a>';
          }
          html += '</div>';
        }
        if (hasText(s.routeUrl)) {
          html += '<div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:0 0 4px;">';
          if (routeSummaryText) {
            html += '<span class="wq-spot-meta" style="margin:0;font-weight:600;">' + escapeHtml(routeSummaryText) + '</span>';
          }
          html +=
            '<a class="wq-link" href="' +
            escapeHtml(s.routeUrl) +
            '" target="_blank">路線導航 ↗</a>';
          html += '</div>';
        }
        if (hasText(s.trans)) {
          html +=
            '<div class="wq-spot-meta">' +
            renderStaticSpan('days.' + dIdx + '.spots.' + sIdx + '.trans', s.trans, '交通與乘車資訊') +
            '</div>';
        }
        if (hasText(s.note)) {
          html +=
            '<div class="wq-spot-meta">' +
            renderStaticSpan('days.' + dIdx + '.spots.' + sIdx + '.note', s.note, '行程備註與提醒') +
            '</div>';
        }
        html += '</div>';
      } else {
        html +=
          '<div class="spot-item"><div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;">';
        if (hasText(s.time)) {
          html +=
            '<span class="badge">' +
            renderStaticSpan('days.' + dIdx + '.spots.' + sIdx + '.time', s.time, '09:00 - 11:00') +
            '</span>';
        }
        if (hasText(s.spot)) {
          html +=
            '<strong>' +
            renderStaticSpan('days.' + dIdx + '.spots.' + sIdx + '.spot', s.spot, '景點名稱') +
            '</strong>';
        }
        if (spotMap)
          html += '<a class="map-link" href="' + spotMap + '" target="_blank">🗺️ 查看景點地圖</a>';
        html += '</div>';
        if (hasText(s.routeUrl)) {
          html += '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:6px;font-size:13px;">';
          if (routeSummaryText) {
            html += '<span style="font-weight:600;color:#44403c;">' + escapeHtml(routeSummaryText) + '</span>';
          }
          html +=
            '<a class="map-link" href="' +
            escapeHtml(s.routeUrl) +
            '" target="_blank">🧭 路線導航</a></div>';
        }
        if (hasText(s.trans)) {
          html +=
            '<div style="font-size:13px;margin-top:6px;">🚇 交通：' +
            renderStaticSpan(
              'days.' + dIdx + '.spots.' + sIdx + '.trans',
              s.trans,
              '交通與乘車資訊'
            ) +
            '</div>';
        }
        if (hasText(s.note)) {
          html +=
            '<div style="font-size:13px;color:#57534e;margin-top:4px;">💡 備註：' +
            renderStaticSpan(
              'days.' + dIdx + '.spots.' + sIdx + '.note',
              s.note,
              '行程備註與提醒'
            ) +
            '</div>';
        }
        html += '</div>';
      }
    });
    html += '</div></details>';
  });
  html += '</div></details>';

  // Shopping
  const visibleShopping = (STATE.shopping || [])
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => hasText(item.cat) || hasText(item.desc));

  if (visibleShopping.length > 0) {
    const hasShopAmt = visibleShopping.some(({ item }) => exportParseAmount(item.amount) > 0);
    html +=
      '<details open class="section-card" id="sec-shop"><summary><span>🛍️ 4. 必買伴手禮與採買清單 (Shopping)</span><span class="chev">▾</span></summary><div class="section-body">';
    if (isLiterary) {
      html +=
        '<table class="wq-table"><thead><tr><th style="width:124px;white-space:nowrap;">已購買請打勾</th><th style="width:32%">品項</th><th>備註</th>' +
        (hasShopAmt ? '<th style="text-align:right;white-space:nowrap;">金額</th>' : '') +
        '</tr></thead><tbody>';
      visibleShopping.forEach(({ item, idx }) => {
        const amt = exportParseAmount(item.amount);
        const curr = exportNormCurrency(item.currency);
        const isOk = Boolean(item.purchased);
        html +=
          `<tr><td><button type="button" class="${isOk ? 'wq-badge-ok' : 'wq-badge-todo'}" onclick="toggleShoppingPurchased(${idx}, ${!isOk})">${isOk ? '☑ 已購買' : '☐ 未購買'}</button></td><td class="wq-td-strong">` +
          renderStaticSpan('shopping.' + idx + '.cat', item.cat, '品項名稱') +
          '</td><td>' +
          renderStaticSpan('shopping.' + idx + '.desc', item.desc, '購買地點與退稅說明') +
          '</td>' +
          (hasShopAmt
            ? '<td style="text-align:right;white-space:nowrap;font-weight:600;">' +
              (amt > 0 ? escapeHtml(exportFormatMoney(amt, curr)) : '-') +
              '</td>'
            : '') +
          '</tr>';
      });
      html += '</tbody></table></div></details>';
    } else {
      html +=
        '<table class="shop-table"><thead><tr><th style="width:110px;text-align:center;white-space:nowrap;">已購買請打勾</th><th style="width:32%">採買品項 / 類別</th><th>建議購買地點與退稅提醒</th>' +
        (hasShopAmt ? '<th style="text-align:right;white-space:nowrap;">金額</th>' : '') +
        '</tr></thead><tbody>';
      visibleShopping.forEach(({ item, idx }) => {
        const amt = exportParseAmount(item.amount);
        const curr = exportNormCurrency(item.currency);
        const checkedAttr = item.purchased ? ' checked' : '';
        html +=
          `<tr${item.purchased ? ' style="background:#ecfdf5;"' : ''}><td style="text-align:center;vertical-align:middle;"><input type="checkbox"${checkedAttr} onchange="toggleShoppingPurchased(${idx}, this.checked)" style="width:16px;height:16px;cursor:pointer;accent-color:#059669;" /></td><td>` +
          renderStaticSpan('shopping.' + idx + '.cat', item.cat, '品項名稱') +
          '</td><td>' +
          renderStaticSpan('shopping.' + idx + '.desc', item.desc, '購買地點與退稅說明') +
          '</td>' +
          (hasShopAmt
            ? '<td style="text-align:right;white-space:nowrap;font-weight:700;color:#065f46;">' +
              (amt > 0 ? escapeHtml(`${exportFormatMoney(amt, curr)} (${curr})`) : '-') +
              '</td>'
            : '') +
          '</tr>';
      });
      html += '</tbody></table></div></details>';
    }
  }

  // Coupons & Docs
  const visibleCoupons = (STATE.coupons || [])
    .map((c, idx) => ({ c, idx }))
    .filter(({ c }) => hasText(c.title) || hasText(c.desc) || hasText(c.url));
  const visibleDocs = (STATE.docs || [])
    .map((doc, idx) => ({ doc, idx }))
    .filter(({ doc }) => hasText(doc.title) || hasText(doc.note) || hasText(doc.linkUrl));

  if (visibleCoupons.length > 0 || visibleDocs.length > 0) {
    html +=
      '<details open class="section-card" id="sec-extras"><summary><span>🎟️ 5. 優惠券與重要憑證檔案 (Coupons & Docs)</span><span class="chev">▾</span></summary><div class="section-body grid-2">';
    visibleCoupons.forEach(({ c, idx }) => {
      html += '<div class="subcard"><span class="badge">優惠券</span>';
      if (hasText(c.title)) {
        html +=
          '<strong>' +
          renderStaticSpan('coupons.' + idx + '.title', c.title, '優惠券名稱') +
          '</strong>';
      }
      if (hasText(c.desc)) {
        html +=
          '<div style="font-size:13px;margin-top:6px;white-space:pre-line;">' +
          renderStaticSpan('coupons.' + idx + '.desc', c.desc, '使用限制說明') +
          '</div>';
      }
      if (hasText(c.url))
        html +=
          '<div style="margin-top:6px;"><a class="map-link" href="' +
          escapeHtml(c.url) +
          '" target="_blank">🔗 開啟優惠券條碼</a></div>';
      html += '</div>';
    });
    visibleDocs.forEach(({ doc, idx }) => {
      html += '<div class="subcard"><span class="badge">憑證文件</span>';
      if (hasText(doc.title)) {
        html +=
          '<strong>' +
          renderStaticSpan('docs.' + idx + '.title', doc.title, '憑證名稱') +
          '</strong>';
      }
      if (hasText(doc.note)) {
        html +=
          '<div style="font-size:13px;margin-top:6px;">' +
          renderStaticSpan('docs.' + idx + '.note', doc.note, '憑證備註') +
          '</div>';
      }
      if (hasText(doc.linkUrl))
        html +=
          '<div style="margin-top:6px;"><a class="map-link" href="' +
          escapeHtml(doc.linkUrl) +
          '" target="_blank">📄 開啟雲端憑證</a></div>';
      html += renderAmountBadgeHtml(doc.amount, doc.currency);
      html += '</div>';
    });
    html += '</div></details>';
  }

  // 7. General Note
  if (hasText(STATE.generalNote)) {
    html +=
      '<details open class="section-card" id="sec-notes"><summary><span>📝 6. 備註 (Notes)</span><span class="chev">▾</span></summary><div class="section-body">';
    html +=
      '<div class="subcard" style="white-space:pre-line;font-size:14px;">' +
      renderStaticSpan('generalNote', STATE.generalNote, '旅程備註與提醒事項') +
      '</div>';
    html += '</div></details>';
  }

  // 8. Expense Statistics Pie Chart & Itemized List
  html += buildStaticExpenseSectionHtml(STATE, botSnap);

  return html;
}

export const compileToSingleHtml = (data: TravelGuideData): string => {
  const currentBuildTime = new Date().toISOString();
  const normalizedData: TravelGuideData = {
    ...data,
    flights:
      data.flights && data.flights.length > 0
        ? data.flights
        : [
            {
              id: 'f-in',
              type: '去程航班',
              flightNo: data.flightInNo || '',
              time: data.flightInTime || '',
              dep: data.flightInDep || '',
              arr: data.flightInArr || '',
            },
            {
              id: 'f-out',
              type: '回程航班',
              flightNo: data.flightOutNo || '',
              time: data.flightOutTime || '',
              dep: data.flightOutDep || '',
              arr: data.flightOutArr || '',
            },
          ],
  };

  const themeId = resolveExportTheme(normalizedData.handbookTheme);
  const botSnap = readCachedBotRatesForExport();
  const safeJson = JSON.stringify(normalizedData).replace(/</g, '\\u003c');
  const safeBotSnapJson = JSON.stringify(botSnap).replace(/</g, '\\u003c');
  const safeCurrencyOptionsJson = JSON.stringify(EXPORT_CURRENCY_OPTIONS).replace(/</g, '\\u003c');
  const safeThemeChartColorsJson = JSON.stringify(EXPORT_THEME_CHART_COLORS).replace(/</g, '\\u003c');
  const preRenderedHtml = buildStaticBodyHtml(normalizedData, botSnap);

  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>${escapeHtml(normalizedData.guideTitle || '旅遊手冊')}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@600;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #fafaf9;
      --card: #ffffff;
      --text: #1c1917;
      --muted: #78716c;
      --placeholder: #9ca3af;
      --accent: #b45309;
      --accent-soft: #fef3c7;
      --border: #e7e5e4;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "PingFang TC", "Microsoft JhengHei", "Noto Sans TC", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
      padding-bottom: 96px;
    }
    .container { max-width: 880px; margin: 0 auto; padding: 24px 16px; }
    .hero {
      background: linear-gradient(135deg, #1c1917 0%, #44403c 60%, #78350f 100%);
      color: #fff;
      border-radius: 20px;
      padding: 32px 28px;
      margin-bottom: 24px;
      box-shadow: 0 12px 30px -10px rgba(28, 25, 23, 0.35);
      position: relative;
      overflow: hidden;
    }
    .hero-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      background: rgba(255,255,255,0.14);
      padding: 4px 12px;
      border-radius: 999px;
      margin-bottom: 12px;
    }
    .hero h1 {
      font-size: 28px;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .hero-sub { font-size: 16px; color: #fde68a; margin-bottom: 14px; }
    .hero-summary {
      font-size: 14px;
      color: #e7e5e4;
      background: rgba(255,255,255,0.08);
      padding: 12px 16px;
      border-radius: 12px;
      border-left: 3px solid #f59e0b;
      white-space: pre-line;
    }
    details.section-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 16px;
      margin-bottom: 16px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.03);
      overflow: hidden;
    }
    details.section-card > summary {
      list-style: none;
      cursor: pointer;
      padding: 16px 20px;
      font-weight: 700;
      font-size: 17px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      user-select: none;
      background: #fff;
    }
    details.section-card[open] > summary {
      border-bottom: 1px solid var(--border);
      background: #fafaf9;
    }
    details.section-card > summary::-webkit-details-marker { display: none; }
    .section-body { padding: 18px 20px; }
    .day-details {
      border: 1px solid var(--border);
      border-radius: 12px;
      margin-bottom: 12px;
      background: #fff;
    }
    .day-details > summary {
      list-style: none;
      cursor: pointer;
      padding: 13px 16px;
      font-weight: 600;
      color: #92400e;
      background: #fffbeb;
      border-radius: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .day-details[open] > summary {
      border-bottom: 1px solid #fde68a;
      border-bottom-left-radius: 0;
      border-bottom-right-radius: 0;
    }
    .day-details > summary::-webkit-details-marker { display: none; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
    .subcard {
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
      background: #fafaf9;
      margin-bottom: 10px;
    }
    .spot-item {
      border-left: 3px solid #d97706;
      padding: 12px 14px;
      background: #fafaf9;
      border-radius: 0 12px 12px 0;
      margin-bottom: 10px;
    }
    .badge {
      display: inline-block;
      font-size: 14px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 6px;
      background: #fef3c7;
      color: #92400e;
      margin-right: 8px;
    }
    a.map-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: #b45309;
      font-weight: 600;
      text-decoration: none;
      font-size: 13px;
    }
    a.map-link:hover { text-decoration: underline; }
    table.shop-table { width: 100%; border-collapse: collapse; font-size: 14px; }
    table.shop-table th, table.shop-table td {
      border: 1px solid var(--border);
      padding: 10px 12px;
      text-align: left;
      vertical-align: top;
    }
    table.shop-table th { background: #f5f5f4; font-weight: 600; }
    .scheme-c {
      transition: all 0.15s;
      border-radius: 4px;
      padding: 1px 4px;
      white-space: pre-line;
    }
    .scheme-c.is-placeholder { color: var(--placeholder) !important; font-style: italic; }
    body.edit-mode .scheme-c {
      outline: 1px dashed rgba(217, 119, 6, 0.65);
      background: rgba(254, 243, 199, 0.25);
      cursor: text;
    }
    .fab-bar {
      position: fixed;
      bottom: 18px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(28, 25, 23, 0.94);
      backdrop-filter: blur(8px);
      color: #fff;
      padding: 8px 14px;
      border-radius: 999px;
      display: flex;
      gap: 8px;
      align-items: center;
      box-shadow: 0 10px 25px rgba(0,0,0,0.25);
      z-index: 999;
    }
    .fab-btn {
      background: rgba(255,255,255,0.12);
      color: #fff;
      border: none;
      padding: 7px 13px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    .fab-btn.active { background: #d97706; }
    .expense-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 999px;
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;
    }
    .exp-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 12px;
      margin-bottom: 14px;
    }
    .exp-select {
      padding: 4px 8px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 700;
      color: #1e293b;
      background: #fff;
      cursor: pointer;
    }
    .exp-mode-group {
      display: inline-flex;
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      background: #fff;
      padding: 2px;
      gap: 2px;
    }
    .exp-mode-btn {
      border: none;
      background: transparent;
      color: #475569;
      font-size: 12px;
      font-weight: 700;
      padding: 4px 9px;
      border-radius: 5px;
      cursor: pointer;
    }
    .exp-mode-btn.active { background: #1a2a3a; color: #fff; }
    .exp-filter-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      justify-content: space-between;
      margin-top: 14px;
      margin-bottom: 8px;
    }
    .exp-filter-btn {
      border: 1px solid #cbd5e1;
      background: #fff;
      color: #475569;
      font-size: 11.5px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 999px;
      cursor: pointer;
    }
    .exp-filter-btn.active { background: #c86d51; color: #fff; border-color: #c86d51; }
    .exp-chart-grid {
      display: grid;
      grid-template-columns: 210px 1fr;
      gap: 18px;
      align-items: center;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px;
      background: #fff;
    }
    @media (max-width: 640px) {
      .exp-chart-grid { grid-template-columns: 1fr; }
    }
    .exp-pie-wrap {
      position: relative;
      width: 196px;
      height: 196px;
      margin: 0 auto;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .exp-pie-center {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      pointer-events: none;
      padding: 0 22px;
    }
    .exp-cat-row {
      margin-bottom: 8px;
      padding: 6px 8px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      cursor: pointer;
    }
    .exp-cat-row:hover { background: #f8fafc; }
    .exp-bar-track {
      height: 6px;
      background: #f1f5f9;
      border-radius: 999px;
      overflow: hidden;
      margin-top: 5px;
    }
    .exp-bar-fill { height: 100%; border-radius: 999px; }
    .exp-cat-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      border: 1px solid transparent;
      white-space: nowrap;
    }
    table.exp-table { font-size: 13px; }
    .guide-nav-sticky {
      position: sticky;
      top: 0;
      z-index: 60;
      background: rgba(250, 250, 249, 0.94);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid #e7e5e4;
      padding: 8px 16px;
    }
    .guide-nav-inner {
      max-width: 880px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 999px;
      padding: 4px;
      display: flex;
      align-items: center;
      gap: 4px;
      overflow-x: auto;
      scrollbar-width: none;
      box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .guide-nav-inner::-webkit-scrollbar { display: none; }
    .guide-nav-pill {
      border: 1px solid #e2e8f0;
      background: #ffffff;
      color: #334155;
      font-size: 12.5px;
      font-weight: 700;
      padding: 5px 13px;
      border-radius: 999px;
      white-space: nowrap;
      flex-shrink: 0;
      cursor: pointer;
      transition: all 0.15s;
    }
    .guide-nav-pill:hover { background: #f1f5f9; border-color: #cbd5e1; }
    .guide-nav-pill.active {
      background: #c86d51;
      color: #ffffff;
      border-color: #c86d51;
      box-shadow: 0 1px 3px rgba(200, 109, 81, 0.35);
    }
    /* 文青紙感主題（alpine / frost / paris） */
    body[data-handbook-theme='alpine'] {
      --ht-bg: linear-gradient(180deg, #D9E3E8 0%, #eaf0f4 16%, #f5f8fa 46%, #edf2f6 100%);
      --ht-surface: #ffffff;
      --ht-hero-bg: linear-gradient(135deg, #ffffff 0%, #f4f8fb 62%, #D9E3E8 100%);
      --ht-hero-top: 3px solid #38516D;
      --ht-hero-note-bg: transparent;
      --ht-head-bg: linear-gradient(90deg, #38516D 0%, #446485 75%, #4C94BC 100%);
      --ht-head-ink: #ffffff;
      --ht-head-border: 2px solid #BC8565;
      --ht-day-bg: #edf3f7;
      --ht-day-ink: #24384f;
      --ht-border: #c9d8e2;
      --ht-border-soft: #e3ecf1;
      --ht-ink: #2c4157;
      --ht-ink-strong: #1e3145;
      --ht-ink-muted: #5a7794;
      --ht-ink-subtle: #4C94BC;
      --ht-pill-active: #BC8565;
      --ht-accent: #BC8565;
      --ht-timeline: #698FB3;
      --ht-th-bg: #edf3f7;
      --ht-th-ink: #38516D;
      --ht-badge-ok-bg: #e5f1f8;
      --ht-badge-ok-text: #27668a;
      --ht-badge-ok-border: #4C94BC;
      --ht-badge-todo-bg: #faf0e9;
      --ht-badge-todo-text: #945d3f;
      --ht-badge-todo-border: #BC8565;
      --ht-shadow: 0 6px 20px rgba(56, 81, 109, 0.08);
      --ht-photo-filter: contrast(104%) saturate(105%);
    }
    body[data-handbook-theme='paris'] {
      --ht-bg: linear-gradient(180deg, #ecebf5 0%, #f8f7fb 36%, #fcf9fa 72%, #f4eaec 100%);
      --ht-surface: #ffffff;
      --ht-hero-bg: linear-gradient(135deg, #ffffff 0%, #f4f7fb 54%, #f4e6e8 100%);
      --ht-hero-top: 3px solid #91BADA;
      --ht-hero-note-bg: rgba(216, 192, 192, 0.22);
      --ht-head-bg: linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%);
      --ht-head-ink: #ffffff;
      --ht-head-border: 2px solid #D9D8E8;
      --ht-day-bg: #f3f2f9;
      --ht-day-ink: #2d3748;
      --ht-border: #D9D8E8;
      --ht-border-soft: #ece8ef;
      --ht-ink: #414c5e;
      --ht-ink-strong: #2d3748;
      --ht-ink-muted: #707d91;
      --ht-ink-subtle: #6994b8;
      --ht-pill-active: #C7A8B0;
      --ht-accent: #C7A8B0;
      --ht-timeline: #A8B8C8;
      --ht-th-bg: #f1f0f7;
      --ht-th-ink: #4a5568;
      --ht-badge-ok-bg: #ebf3fa;
      --ht-badge-ok-text: #467499;
      --ht-badge-ok-border: #91BADA;
      --ht-badge-todo-bg: #f6eaec;
      --ht-badge-todo-text: #855764;
      --ht-badge-todo-border: #C7A8B0;
      --ht-shadow: 0 8px 24px rgba(168, 184, 200, 0.18);
      --ht-photo-filter: brightness(102%) saturate(96%);
    }
    body[data-handbook-theme='gundam'] {
      --ht-bg: linear-gradient(180deg, #e5ecf4 0%, #f5f7fa 26%, #ffffff 68%, #eef2f7 100%);
      --ht-surface: #ffffff;
      --ht-hero-bg: linear-gradient(135deg, #ffffff 0%, #f4f7fb 62%, #e9f0f8 100%);
      --ht-hero-top: 3px solid #1B4B8A;
      --ht-hero-note-bg: rgba(229, 169, 26, 0.1);
      --ht-head-bg: linear-gradient(90deg, #163A6B 0%, #1F559C 62%, #2B6CB0 100%);
      --ht-head-ink: #ffffff;
      --ht-head-border: 2px solid #E5A91A;
      --ht-day-bg: #eef3f9;
      --ht-day-ink: #163254;
      --ht-border: #c5d3e3;
      --ht-border-soft: #e2e8f0;
      --ht-ink: #2a394b;
      --ht-ink-strong: #14263d;
      --ht-ink-muted: #5b6b7c;
      --ht-ink-subtle: #1B4B8A;
      --ht-pill-active: #C83737;
      --ht-accent: #C83737;
      --ht-timeline: #6b85a4;
      --ht-th-bg: #edf2f8;
      --ht-th-ink: #163A6B;
      --ht-badge-ok-bg: #e7f0fb;
      --ht-badge-ok-text: #163A6B;
      --ht-badge-ok-border: #2B6CB0;
      --ht-badge-todo-bg: #fdf1f1;
      --ht-badge-todo-text: #a52424;
      --ht-badge-todo-border: #C83737;
      --ht-shadow: 0 6px 20px rgba(27, 75, 138, 0.09);
      --ht-photo-filter: contrast(105%) saturate(104%);
    }
    body[data-handbook-theme='champagne'] {
      --ht-bg: linear-gradient(180deg, #efe9df 0%, #faf8f4 26%, #f5f0e7 72%, #ede5d7 100%);
      --ht-surface: #fffdf9;
      --ht-hero-bg: linear-gradient(135deg, #fffdf9 0%, #f8f3ea 58%, #efe5d3 100%);
      --ht-hero-top: 3px solid #B6986A;
      --ht-hero-note-bg: rgba(243, 234, 216, 0.42);
      --ht-head-bg: linear-gradient(95deg, #2E2620 0%, #4A3D33 56%, #7C6751 100%);
      --ht-head-ink: #F5E7CE;
      --ht-head-border: 2px solid #D5BC91;
      --ht-day-bg: #f4ede1;
      --ht-day-ink: #362d25;
      --ht-border: #dfd4c2;
      --ht-border-soft: #ede5d8;
      --ht-ink: #3f362e;
      --ht-ink-strong: #261f1a;
      --ht-ink-muted: #786b5d;
      --ht-ink-subtle: #A9895B;
      --ht-pill-active: #B6986A;
      --ht-accent: #A9895B;
      --ht-timeline: #C8AE82;
      --ht-th-bg: #f4ede1;
      --ht-th-ink: #362d25;
      --ht-badge-ok-bg: #f2ebd9;
      --ht-badge-ok-text: #6d5634;
      --ht-badge-ok-border: #C8AE82;
      --ht-badge-todo-bg: #faf5eb;
      --ht-badge-todo-text: #8c7352;
      --ht-badge-todo-border: #e2d5be;
      --ht-shadow: 0 8px 24px rgba(61, 51, 43, 0.08);
      --ht-photo-filter: contrast(103%) saturate(95%) sepia(6%);
    }
    body[data-handbook-theme='rose'] {
      --ht-bg: linear-gradient(180deg, #f6e9eb 0%, #fdf9fa 26%, #faf2f3 72%, #f3e4e7 100%);
      --ht-surface: #ffffff;
      --ht-hero-bg: linear-gradient(135deg, #ffffff 0%, #fdf5f6 58%, #f4e1e4 100%);
      --ht-hero-top: 3px solid #C2828D;
      --ht-hero-note-bg: rgba(247, 232, 235, 0.55);
      --ht-head-bg: linear-gradient(95deg, #9C626E 0%, #BD828D 55%, #D7A4AD 100%);
      --ht-head-ink: #ffffff;
      --ht-head-border: 2px solid #F2DADF;
      --ht-day-bg: #f9eff1;
      --ht-day-ink: #4a3237;
      --ht-border: #e8d2d6;
      --ht-border-soft: #f3e4e7;
      --ht-ink: #513b40;
      --ht-ink-strong: #362226;
      --ht-ink-muted: #8a6f75;
      --ht-ink-subtle: #B56E7C;
      --ht-pill-active: #B56E7C;
      --ht-accent: #B56E7C;
      --ht-timeline: #D5A3AC;
      --ht-th-bg: #f9eff1;
      --ht-th-ink: #4a3237;
      --ht-badge-ok-bg: #f6e6e9;
      --ht-badge-ok-text: #8c4e5b;
      --ht-badge-ok-border: #D49FA9;
      --ht-badge-todo-bg: #fdf4f5;
      --ht-badge-todo-text: #9e6e78;
      --ht-badge-todo-border: #ead1d6;
      --ht-shadow: 0 8px 24px rgba(156, 98, 110, 0.09);
      --ht-photo-filter: brightness(102%) saturate(96%);
    }
    body[data-handbook-theme='peach'] {
      --ht-bg: linear-gradient(180deg, #fbece6 0%, #fffbf9 26%, #fdf3ee 72%, #f9e6dd 100%);
      --ht-surface: #ffffff;
      --ht-hero-bg: linear-gradient(135deg, #ffffff 0%, #fff6f1 58%, #fce3d7 100%);
      --ht-hero-top: 3px solid #E08E79;
      --ht-hero-note-bg: rgba(252, 236, 229, 0.6);
      --ht-head-bg: linear-gradient(95deg, #C97463 0%, #E0917E 54%, #F2B5A2 100%);
      --ht-head-ink: #ffffff;
      --ht-head-border: 2px solid #FCE1D6;
      --ht-day-bg: #fdf2ec;
      --ht-day-ink: #4f342d;
      --ht-border: #f0d6ca;
      --ht-border-soft: #f8e8e0;
      --ht-ink: #573e37;
      --ht-ink-strong: #3b2721;
      --ht-ink-muted: #92746b;
      --ht-ink-subtle: #D17A66;
      --ht-pill-active: #D9816D;
      --ht-accent: #D17A66;
      --ht-timeline: #E6A998;
      --ht-th-bg: #fdf2ec;
      --ht-th-ink: #4f342d;
      --ht-badge-ok-bg: #fbe9e2;
      --ht-badge-ok-text: #a45342;
      --ht-badge-ok-border: #E5A291;
      --ht-badge-todo-bg: #fff6f2;
      --ht-badge-todo-text: #a87668;
      --ht-badge-todo-border: #f2d7cb;
      --ht-shadow: 0 8px 24px rgba(201, 116, 99, 0.09);
      --ht-photo-filter: brightness(103%) saturate(102%);
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) {
      background: var(--ht-bg);
      color: var(--ht-ink);
    }
    .hero-literary {
      display: grid;
      grid-template-columns: 1.15fr 0.85fr;
      gap: 20px;
      align-items: center;
      background: var(--ht-hero-bg);
      border: 1px solid var(--ht-border);
      border-top: var(--ht-hero-top);
      border-radius: 8px;
      padding: 22px;
      margin-bottom: 18px;
      box-shadow: var(--ht-shadow);
    }
    @media (max-width: 640px) { .hero-literary { grid-template-columns: 1fr; } }
    .hero-lit-kicker { font-size: 11px; letter-spacing: 0.2em; font-weight: 700; color: var(--ht-ink-subtle); margin-bottom: 6px; }
    .hero-literary h1 { font-family: "Noto Serif TC", Georgia, serif; font-size: 25px; letter-spacing: 0.05em; color: var(--ht-ink-strong); margin-bottom: 6px; line-height: 1.35; }
    .hero-lit-sub { font-size: 13.5px; color: var(--ht-ink-muted); margin-bottom: 10px; }
    .hero-lit-comp { display: inline-block; font-size: 12.5px; color: var(--ht-ink); background: var(--ht-surface); border: 1px solid var(--ht-border); border-radius: 4px; padding: 3px 10px; margin-bottom: 10px; }
    .hero-lit-note { font-size: 13px; line-height: 1.75; color: var(--ht-ink); border-left: 2.5px solid var(--ht-accent); background: var(--ht-hero-note-bg); padding: 6px 10px; border-radius: 0 4px 4px 0; white-space: pre-line; }
    .hero-lit-photo { background: #ffffff; padding: 7px 7px 18px; border: 1px solid var(--ht-border); border-radius: 4px; box-shadow: var(--ht-shadow); }
    .hero-lit-photo img { width: 100%; height: 170px; object-fit: cover; border-radius: 2px; filter: var(--ht-photo-filter); display: block; }
    .hero-lit-cap { font-family: "Noto Serif TC", Georgia, serif; font-size: 11px; color: var(--ht-ink-muted); text-align: right; margin-top: 6px; letter-spacing: 0.08em; }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) details.section-card {
      background: var(--ht-surface);
      border: 1px solid var(--ht-border);
      border-radius: 8px;
      box-shadow: var(--ht-shadow);
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) details.section-card > summary {
      background: var(--ht-head-bg);
      color: var(--ht-head-ink);
      font-family: "Noto Serif TC", Georgia, serif;
      letter-spacing: 0.06em;
      border-bottom: var(--ht-head-border);
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .day-details {
      border-color: var(--ht-border);
      border-radius: 6px;
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .day-details > summary {
      background: var(--ht-day-bg);
      color: var(--ht-day-ink);
      font-family: "Noto Serif TC", Georgia, serif;
      border-left: 3px solid var(--ht-accent);
      border-bottom-color: var(--ht-border-soft);
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .day-details .section-body {
      border-left: 1.5px dashed var(--ht-timeline);
      margin: 12px 14px 12px 20px;
      padding: 2px 0 2px 18px !important;
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .spot-item {
      position: relative;
      background: transparent;
      border: none;
      border-bottom: 1px solid var(--ht-border-soft);
      border-radius: 0;
      padding: 2px 0 12px 0;
      margin-bottom: 10px;
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .spot-item:last-child {
      border-bottom: none;
      margin-bottom: 0;
      padding-bottom: 2px;
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .spot-item::before {
      content: '';
      position: absolute;
      left: -24px;
      top: 5px;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: var(--ht-accent);
      border: 2px solid var(--ht-surface);
      box-shadow: 0 0 0 1.2px var(--ht-accent);
    }
    .wq-time {
      font-size: 12px;
      color: var(--ht-ink-subtle);
      letter-spacing: 0.08em;
      font-weight: 700;
    }
    .wq-spot-name {
      font-family: "Noto Serif TC", Georgia, serif;
      font-size: 15px;
      font-weight: 700;
      color: var(--ht-ink-strong);
      margin: 2px 0 4px;
    }
    .wq-spot-meta {
      font-size: 12.5px;
      color: var(--ht-ink-muted);
      line-height: 1.65;
    }
    .wq-link-row {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      margin-top: 6px;
    }
    .wq-link {
      display: inline-block;
      font-size: 12px;
      color: var(--ht-ink-subtle);
      font-weight: 700;
      text-decoration: none;
      border-bottom: 1px solid var(--ht-ink-subtle);
      padding-bottom: 1px;
    }
    table.wq-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    table.wq-table th {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1.5px solid var(--ht-border);
      background: var(--ht-th-bg);
      color: var(--ht-th-ink);
      font-weight: 700;
    }
    table.wq-table td {
      padding: 9px 10px;
      border-bottom: 1px solid var(--ht-border-soft);
      color: var(--ht-ink);
      vertical-align: middle;
    }
    table.wq-table td.wq-td-strong {
      font-weight: 700;
      color: var(--ht-ink-strong);
    }
    .wq-badge-ok {
      font-size: 12px;
      color: var(--ht-badge-ok-text);
      background: var(--ht-badge-ok-bg);
      border: 1px solid var(--ht-badge-ok-border);
      padding: 2.5px 9px;
      border-radius: 3px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .wq-badge-todo {
      font-size: 12px;
      color: var(--ht-badge-todo-text);
      background: var(--ht-badge-todo-bg);
      border: 1px solid var(--ht-badge-todo-border);
      padding: 2.5px 9px;
      border-radius: 3px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .wq-flight-card {
      background: var(--ht-surface);
      border: 1px solid var(--ht-border);
      border-left: 3px solid var(--ht-accent);
      border-radius: 6px;
      padding: 13px 15px;
    }
    .wq-flight-card.is-return { border-left-color: var(--ht-ink-subtle); }
    .wq-flight-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 7px;
    }
    .wq-flight-left { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .wq-flight-no { font-size: 13.5px; font-weight: 700; color: var(--ht-ink-strong); }
    .wq-price { font-size: 12.5px; font-weight: 700; color: var(--ht-ink-strong); white-space: nowrap; }
    .wq-route-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      padding-top: 8px;
      border-top: 1px solid var(--ht-border-soft);
    }
    .wq-route-city {
      font-family: "Noto Serif TC", Georgia, serif;
      font-size: 15px;
      font-weight: 700;
      color: var(--ht-ink-strong);
    }
    .wq-route-line {
      flex: 1;
      min-width: 24px;
      display: flex;
      align-items: center;
      gap: 4px;
      color: var(--ht-accent);
      font-size: 11px;
      font-weight: 700;
    }
    .wq-route-line > span {
      flex: 1;
      border-top: 1.5px dashed var(--ht-timeline);
    }
    .wq-hotel-item {
      padding: 13px 0;
      border-bottom: 1px solid var(--ht-border-soft);
    }
    .wq-hotel-item:first-child { padding-top: 2px; }
    .wq-hotel-item:last-child { border-bottom: none; padding-bottom: 2px; }
    .wq-hotel-inner {
      border-left: 2.5px solid var(--ht-accent);
      padding-left: 14px;
    }
    .wq-hotel-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 4px;
    }
    .wq-hotel-name {
      font-family: "Noto Serif TC", Georgia, serif;
      font-size: 16px;
      font-weight: 700;
      color: var(--ht-ink-strong);
      margin-bottom: 5px;
    }
    .wq-hotel-eng {
      font-family: "Noto Sans TC", sans-serif;
      font-size: 12px;
      font-weight: 400;
      color: var(--ht-ink-muted);
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .exp-cat-badge {
      border-radius: 3px;
      padding: 2px 9px;
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) table.shop-table th {
      background: var(--ht-th-bg);
      color: var(--ht-ink-strong);
      border-color: var(--ht-border);
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .guide-nav-sticky {
      background: transparent;
      backdrop-filter: none;
      border-bottom: none;
      padding: 12px 16px 4px;
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .guide-nav-inner {
      background: transparent;
      border: none;
      border-bottom: 1px solid var(--ht-border);
      box-shadow: none;
      border-radius: 0;
      padding: 0 0 10px;
      gap: 7px;
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .guide-nav-pill {
      border-radius: 5px;
      border-color: var(--ht-border);
      color: var(--ht-ink-muted);
      background: var(--ht-surface);
      padding: 6px 14px;
      font-weight: 600;
    }
    body[data-handbook-theme]:not([data-handbook-theme='classic']) .guide-nav-pill.active {
      background: var(--ht-pill-active);
      border-color: var(--ht-pill-active);
      color: #ffffff;
      box-shadow: none;
    }
    @media print {
      @page { size: A4 portrait; margin: 12mm; }
      body { background: #fff !important; padding-bottom: 0 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      .no-print, .fab-bar { display: none !important; }
      .hero-literary {
        display: grid !important;
        grid-template-columns: 1.15fr 0.85fr !important;
        gap: 18px !important;
        align-items: center !important;
      }
      .section-card, .day-details {
        overflow: visible !important;
        break-inside: auto !important;
        page-break-inside: auto !important;
      }
      .subcard, .spot-item, tr {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      .scheme-c { outline: none !important; background: transparent !important; }
    }
  </style>
</head>
<body data-handbook-theme="${themeId}">
  <nav class="guide-nav-sticky no-print" id="guide-nav-root" aria-label="章節快速導覽"></nav>
  <div class="container" id="guide-app-root">${preRenderedHtml}</div>

  <div class="fab-bar no-print">
    <button class="fab-btn" id="btn-toggle-edit" onclick="toggleEditMode()">✏️ 行內編輯: 關閉</button>
    <button class="fab-btn" onclick="toggleAllDetails(true)">📂 全部展開</button>
    <button class="fab-btn" onclick="toggleAllDetails(false)">📁 全部收合</button>
    <button class="fab-btn" onclick="handlePrint()">🖨️ 列印 / 匯出 PDF</button>
  </div>

  <script>
    let STATE = ${safeJson};
    let BOT_RATES_SNAP = ${safeBotSnapJson};
    const CURRENCY_OPTS = ${safeCurrencyOptionsJson};
    const THEME_CHART_COLORS = ${safeThemeChartColorsJson};
    const LOCAL_BUILD_TIME = "${currentBuildTime}";
    let isEditMode = false;
    let expenseTargetCurrency = (STATE.expenseTargetCurrency || 'TWD').toUpperCase();
    let expenseRateMode = STATE.expenseRateMode === 'cash' ? 'cash' : 'spot';
    let expenseFilterCat = 'all';
    let activeNavSecId = 'sec-hero';

    function jumpToGuideSection(secId) {
      activeNavSecId = secId;
      document.querySelectorAll('.guide-nav-pill').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-sec-id') === secId);
      });
      if (secId === 'sec-hero') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const el = document.getElementById(secId);
      if (!el) return;
      if (el.tagName === 'DETAILS') {
        el.open = true;
        el.setAttribute('open', '');
      }
      const navEl = document.getElementById('guide-nav-root');
      const navH = navEl ? navEl.getBoundingClientRect().height : 52;
      const top = el.getBoundingClientRect().top + window.scrollY - navH - 10;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }

    function renderGuideNavBar(items) {
      const navRoot = document.getElementById('guide-nav-root');
      if (!navRoot) return;
      if (!items || items.length <= 1) {
        navRoot.style.display = 'none';
        navRoot.innerHTML = '';
        return;
      }
      navRoot.style.display = '';
      navRoot.innerHTML = '<div class="guide-nav-inner">' +
        items.map(it =>
          '<button type="button" class="guide-nav-pill' + (activeNavSecId === it.secId ? ' active' : '') +
          '" data-sec-id="' + it.secId + '" onclick="jumpToGuideSection(\\'' + it.secId + '\\')">' +
          esc(it.label) + '</button>'
        ).join('') +
        '</div>';
    }

    function parseAmt(raw) {
      if (typeof raw === 'number') return isFinite(raw) && raw > 0 ? raw : 0;
      const cleaned = String(raw || '').replace(/,/g, '').trim();
      if (!cleaned) return 0;
      const n = parseFloat(cleaned);
      return isFinite(n) && n > 0 ? n : 0;
    }

    function normCurr(code) {
      const up = String(code || 'TWD').trim().toUpperCase();
      return CURRENCY_OPTS.some(c => c.code === up) ? up : 'TWD';
    }

    function fmtMoney(amount, code) {
      const opt = CURRENCY_OPTS.find(c => c.code === code) || CURRENCY_OPTS[0];
      const safe = isFinite(amount) ? amount : 0;
      const hasFrac = Math.abs(safe - Math.round(safe)) > 0.004;
      const minD = opt.decimals === 0 ? 0 : (hasFrac ? opt.decimals : 0);
      return opt.symbol + ' ' + safe.toLocaleString('zh-TW', { minimumFractionDigits: minD, maximumFractionDigits: opt.decimals });
    }

    function rateToTwd(code, mode) {
      if (code === 'TWD') return { rate: 1, usedMode: mode, fallbackUsed: false };
      const rates = (BOT_RATES_SNAP && BOT_RATES_SNAP.rates) || {};
      const entry = rates[code];
      if (!entry) return { rate: 1, usedMode: mode, fallbackUsed: true };
      if (mode === 'spot') {
        if (entry.spotSell > 0) return { rate: entry.spotSell, usedMode: 'spot', fallbackUsed: false };
        if (entry.cashSell > 0) return { rate: entry.cashSell, usedMode: 'cash', fallbackUsed: true };
      } else {
        if (entry.cashSell > 0) return { rate: entry.cashSell, usedMode: 'cash', fallbackUsed: false };
        if (entry.spotSell > 0) return { rate: entry.spotSell, usedMode: 'spot', fallbackUsed: true };
      }
      return { rate: 1, usedMode: mode, fallbackUsed: true };
    }

    function fmtRateNum(r) {
      if (!isFinite(r) || r <= 0) return '-';
      if (r < 0.01) return r.toFixed(5);
      if (r < 1) return r.toFixed(4);
      if (r < 100) return r.toFixed(3);
      return r.toFixed(2);
    }

    function buildPieArc(cx, cy, outerR, innerR, startDeg, endDeg) {
      function pt(r, deg) {
        const rad = ((deg - 90) * Math.PI) / 180;
        return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
      }
      const os = pt(outerR, startDeg);
      const oe = pt(outerR, endDeg);
      const ie = pt(innerR, endDeg);
      const is = pt(innerR, startDeg);
      const large = endDeg - startDeg > 180 ? 1 : 0;
      return 'M ' + os.x.toFixed(2) + ' ' + os.y.toFixed(2) +
        ' A ' + outerR + ' ' + outerR + ' 0 ' + large + ' 1 ' + oe.x.toFixed(2) + ' ' + oe.y.toFixed(2) +
        ' L ' + ie.x.toFixed(2) + ' ' + ie.y.toFixed(2) +
        ' A ' + innerR + ' ' + innerR + ' 0 ' + large + ' 0 ' + is.x.toFixed(2) + ' ' + is.y.toFixed(2) + ' Z';
    }

    function renderAmountPill(amount, currency) {
      const val = parseAmt(amount);
      if (val <= 0) return '';
      const code = normCurr(currency);
      return '<div style="margin-top:8px;"><span class="expense-pill">💰 ' + esc(fmtMoney(val, code)) + ' <span style="opacity:0.75;font-size:11px;">(' + code + ')</span></span></div>';
    }

    function setExpenseCurrency(code) {
      expenseTargetCurrency = normCurr(code);
      renderApp();
    }

    function setExpenseRateMode(mode) {
      expenseRateMode = mode === 'cash' ? 'cash' : 'spot';
      renderApp();
    }

    function setExpenseFilterCat(cat) {
      expenseFilterCat = expenseFilterCat === cat ? 'all' : cat;
      renderApp();
    }

    function toggleShoppingPurchased(idx, checked) {
      if (!STATE.shopping || !STATE.shopping[idx]) return;
      STATE.shopping[idx].purchased = Boolean(checked);
      persistAndSync();
      renderApp();
    }

    async function refreshBotRatesInExport() {
      const btn = document.getElementById('btn-refresh-bot');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ 更新中...'; }
      const botCsv = 'https://rate.bot.com.tw/xrt/flcsv/0/day';
      const urls = [
        'https://api.allorigins.win/raw?url=' + encodeURIComponent(botCsv),
        'https://corsproxy.io/?' + encodeURIComponent(botCsv)
      ];
      for (let u = 0; u < urls.length; u++) {
        try {
          const res = await fetch(urls[u], { cache: 'no-store' });
          if (!res.ok) continue;
          const text = (await res.text()).replace(/^\\uFEFF/, '');
          const lines = text.split(/\\r?\\n/);
          const parsed = { TWD: { cashBuy: 1, spotBuy: 1, cashSell: 1, spotSell: 1 } };
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].trim().split(',').map(c => c.trim());
            const code = (cols[0] || '').toUpperCase();
            if (!/^[A-Z]{3}$/.test(code)) continue;
            const n = v => { const x = parseFloat(v); return isFinite(x) && x > 0 ? x : 0; };
            parsed[code] = { cashBuy: n(cols[2]), spotBuy: n(cols[3]), cashSell: n(cols[12]), spotSell: n(cols[13]) };
          }
          if (parsed.USD && parsed.JPY) {
            BOT_RATES_SNAP = {
              source: 'bot-live',
              fetchedAt: new Date().toISOString(),
              rates: Object.assign({}, BOT_RATES_SNAP.rates || {}, parsed)
            };
            renderApp();
            return;
          }
        } catch (e) {}
      }
      if (btn) { btn.disabled = false; btn.textContent = '🔄 更新台銀匯率'; }
    }

    function renderExpenseSection(isDom) {
      const target = normCurr(expenseTargetCurrency);
      const mode = expenseRateMode;
      const curTheme = (STATE.handbookTheme === 'alpine' || STATE.handbookTheme === 'paris' || STATE.handbookTheme === 'gundam' || STATE.handbookTheme === 'champagne' || STATE.handbookTheme === 'rose' || STATE.handbookTheme === 'peach') ? STATE.handbookTheme : 'classic';
      const tc = THEME_CHART_COLORS[curTheme] || THEME_CHART_COLORS.classic;
      const catMeta = {
        transport: { label: isDom ? '往返交通' : '航班 / 交通', short: '交通', icon: '🚆', color: tc.transport },
        hotel: { label: '飯店住宿', short: '飯店', icon: '🏨', color: tc.hotel },
        shopping: { label: '購物採買', short: '購物', icon: '🛍️', color: tc.shopping },
        ticket: { label: '票券文件', short: '票券', icon: '📎', color: tc.ticket }
      };
      const rows = [];
      const todoRows = [];
      function addRow(targetArr, cat, title, subtitle, amtRaw, currRaw, allowZero) {
        const amount = parseAmt(amtRaw);
        if (!allowZero && amount <= 0) return;
        const currency = normCurr(currRaw);
        const fromInfo = rateToTwd(currency, mode);
        const toInfo = rateToTwd(target, mode);
        const converted = amount <= 0 ? 0 : (currency === target ? amount : (toInfo.rate > 0 ? (amount * fromInfo.rate) / toInfo.rate : amount * fromInfo.rate));
        const directRate = currency === target ? 1 : (toInfo.rate > 0 ? fromInfo.rate / toInfo.rate : fromInfo.rate);
        targetArr.push({ cat, title, subtitle, amount, currency, converted, directRate, usedMode: fromInfo.usedMode, fallbackUsed: fromInfo.fallbackUsed });
      }
      (STATE.flights || []).forEach((f, idx) => {
        const fb = f.direction === 'inbound' ? (isDom ? '回程交通' : '回程航班') : (isDom ? '去程交通' : '去程航班');
        const title = [(f.type || '').trim() || (fb + ' #' + (idx + 1)), (f.flightNo || '').trim()].filter(Boolean).join(' · ');
        const sub = [(f.dep || '').trim(), (f.arr || '').trim()].filter(Boolean).join(' → ') || f.date || '';
        addRow(rows, 'transport', title, sub, f.amount, f.currency, false);
      });
      (STATE.hotels || []).forEach((h, idx) => {
        const title = (h.name || '').trim() || ('住宿飯店 #' + (idx + 1));
        const sub = [(h.checkIn || '').trim(), (h.checkOut || '').trim()].filter(Boolean).join(' ~ ') || h.address || '';
        addRow(rows, 'hotel', title, sub, h.amount, h.currency, false);
      });
      (STATE.shopping || []).forEach((s, idx) => {
        const title = (s.cat || '').trim() || ('購物項目 #' + (idx + 1));
        const sub = (s.desc || '').trim();
        const hasName = Boolean((s.cat && s.cat.trim()) || (s.desc && s.desc.trim()));
        if (s.purchased) {
          addRow(rows, 'shopping', title, sub, s.amount, s.currency, false);
        } else if (hasName || parseAmt(s.amount) > 0) {
          addRow(todoRows, 'shopping', title, sub, s.amount, s.currency, true);
        }
      });
      (STATE.docs || []).forEach((d, idx) => {
        addRow(rows, 'ticket', (d.title || '').trim() || ('票券 / 文件 #' + (idx + 1)), (d.note || '').trim(), d.amount, d.currency, false);
      });
      const hasTodoAmt = todoRows.some(r => r.amount > 0);
      if (rows.length === 0 && !hasTodoAmt) return '';

      const order = ['transport', 'hotel', 'shopping', 'ticket'];
      const totals = { transport: { amount: 0, count: 0 }, hotel: { amount: 0, count: 0 }, shopping: { amount: 0, count: 0 }, ticket: { amount: 0, count: 0 } };
      let grandTotal = 0;
      rows.forEach(r => {
        totals[r.cat].amount += r.converted;
        totals[r.cat].count += 1;
        grandTotal += r.converted;
      });
      let angle = 0;
      const slices = order.map(k => {
        const amount = totals[k].amount;
        const pct = grandTotal > 0 ? (amount / grandTotal) * 100 : 0;
        const sweep = grandTotal > 0 ? (amount / grandTotal) * 360 : 0;
        const start = angle;
        const end = angle + sweep;
        angle = end;
        return { key: k, meta: catMeta[k], amount, count: totals[k].count, pct, start, end };
      });
      const nonZero = slices.filter(s => s.amount > 0);
      let svgInner = '';
      if (nonZero.length === 1) {
        svgInner = '<circle cx="110" cy="110" r="74" fill="none" stroke="' + nonZero[0].meta.color + '" stroke-width="44" style="cursor:pointer;" onclick="setExpenseFilterCat(\\'' + nonZero[0].key + '\\')"></circle>';
      } else {
        svgInner = nonZero.map(s => {
          const dimmed = expenseFilterCat !== 'all' && expenseFilterCat !== s.key;
          const rOut = expenseFilterCat === s.key ? 99 : 94;
          return '<path d="' + buildPieArc(110, 110, rOut, 52, s.start, s.end) + '" fill="' + s.meta.color + '" stroke="#ffffff" stroke-width="2.5" opacity="' + (dimmed ? '0.5' : '1') + '" style="cursor:pointer;" onclick="setExpenseFilterCat(\\'' + s.key + '\\')"><title>' + esc(s.meta.label + '：' + fmtMoney(s.amount, target) + ' (' + s.pct.toFixed(1) + '%)') + '</title></path>';
        }).join('');
      }

      const optsHtml = CURRENCY_OPTS.map(o => '<option value="' + o.code + '"' + (o.code === target ? ' selected' : '') + '>' + o.code + ' ' + o.name + ' (' + o.symbol + ')</option>').join('');
      let rateTimeStr = '';
      try {
        rateTimeStr = new Date(BOT_RATES_SNAP.fetchedAt).toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
      } catch (e) {}
      const rateBadgeText = BOT_RATES_SNAP.source === 'fallback'
        ? '⚠️ 離線參考匯率'
        : ('🏦 台灣銀行牌告匯率 (' + rateTimeStr + ')');

      const companionsCount = (STATE.companions || '').trim()
        ? (STATE.companions || '').trim().split(/[、,，/／&＆+\\s]+/).filter(Boolean).length
        : 0;
      const perPersonHtml = companionsCount >= 2
        ? '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:4px 10px;text-align:right;"><div style="font-size:11px;color:#92400e;font-weight:700;">👥 平均每人（' + companionsCount + ' 位）</div><div style="font-size:13px;font-weight:800;color:#78350f;">約 ' + esc(fmtMoney(grandTotal / companionsCount, target)) + '</div></div>'
        : '';

      const legendHtml = slices.map(s => {
        const selected = expenseFilterCat === s.key;
        return '<div class="exp-cat-row" style="' + (selected ? 'border-color:#64748b;background:#f8fafc;' : '') + '" onclick="setExpenseFilterCat(\\'' + s.key + '\\')">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;">' +
          '<span style="font-weight:700;color:#1e293b;"><span style="display:inline-block;width:11px;height:11px;border-radius:3px;background:' + s.meta.color + ';margin-right:6px;"></span>' + s.meta.label + ' <span style="color:#94a3b8;font-weight:400;">(' + s.count + ' 筆)</span></span>' +
          '<span><strong>' + esc(fmtMoney(s.amount, target)) + '</strong> <span style="color:#64748b;font-size:12px;">' + s.pct.toFixed(1) + '%</span></span>' +
          '</div>' +
          '<div class="exp-bar-track"><div class="exp-bar-fill" style="width:' + Math.min(100, s.pct).toFixed(1) + '%;background:' + s.meta.color + ';"></div></div>' +
          '</div>';
      }).join('');

      const filtered = expenseFilterCat === 'all' ? rows : rows.filter(r => r.cat === expenseFilterCat);
      const filteredTotal = filtered.reduce((acc, r) => acc + r.converted, 0);
      const filterBtns = '<button type="button" class="exp-filter-btn' + (expenseFilterCat === 'all' ? ' active' : '') + '" onclick="expenseFilterCat=\\'all\\';renderApp();">全部 (' + rows.length + ')</button>' +
        slices.filter(s => s.count > 0).map(s => '<button type="button" class="exp-filter-btn' + (expenseFilterCat === s.key ? ' active' : '') + '" onclick="setExpenseFilterCat(\\'' + s.key + '\\')">' + s.meta.short + ' (' + s.count + ')</button>').join('');

      const rowsHtml = filtered.map(r => {
        const m = catMeta[r.cat];
        const same = r.currency === target;
        const rateCell = same
          ? '<span style="color:#94a3b8;">同幣別 (1.0)</span>'
          : ('1 : ' + fmtRateNum(r.directRate) + '<div style="font-size:10.5px;color:#94a3b8;">' + (r.usedMode === 'spot' ? '台銀即期' : '台銀現金') + (r.fallbackUsed && mode === 'spot' ? '（無即期）' : '') + '</div>');
        return '<tr>' +
          '<td><span class="exp-cat-badge" style="color:color-mix(in srgb, ' + m.color + ' 72%, #1e293b);border-color:color-mix(in srgb, ' + m.color + ' 65%, #fff);background:color-mix(in srgb, ' + m.color + ' 14%, #fff);">' + m.short + '</span></td>' +
          '<td><div style="font-weight:700;color:#1e293b;">' + esc(r.title) + '</div>' + (r.subtitle ? '<div style="font-size:11.5px;color:#64748b;">' + esc(r.subtitle) + '</div>' : '') + '</td>' +
          '<td style="text-align:right;white-space:nowrap;"><strong>' + esc(fmtMoney(r.amount, r.currency)) + '</strong><div style="font-size:11px;color:#64748b;">' + r.currency + '</div></td>' +
          '<td style="text-align:right;white-space:nowrap;font-size:12px;color:#64748b;">' + rateCell + '</td>' +
          '<td style="text-align:right;white-space:nowrap;font-weight:800;color:#1a2a3a;">' + esc(fmtMoney(r.converted, target)) + '</td>' +
          '</tr>';
      }).join('');

      const todoTotal = todoRows.reduce((acc, r) => acc + r.converted, 0);
      const todoRowsHtml = todoRows.map(r => {
        const m = catMeta[r.cat];
        const hasAmt = r.amount > 0;
        const same = r.currency === target;
        const rateCell = !hasAmt
          ? '<span style="color:#94a3b8;">-</span>'
          : same
            ? '<span style="color:#94a3b8;">同幣別 (1.0)</span>'
            : ('1 : ' + fmtRateNum(r.directRate) + '<div style="font-size:10.5px;color:#94a3b8;">' + (r.usedMode === 'spot' ? '台銀即期' : '台銀現金') + (r.fallbackUsed && mode === 'spot' ? '（無即期）' : '') + '</div>');
        return '<tr>' +
          '<td><span class="exp-cat-badge" style="color:color-mix(in srgb, ' + m.color + ' 72%, #1e293b);border-color:color-mix(in srgb, ' + m.color + ' 65%, #fff);background:color-mix(in srgb, ' + m.color + ' 14%, #fff);">' + m.short + '</span></td>' +
          '<td><div style="font-weight:700;color:#1e293b;">' + esc(r.title) + '</div>' + (r.subtitle ? '<div style="font-size:11.5px;color:#64748b;">' + esc(r.subtitle) + '</div>' : '') + '</td>' +
          '<td style="text-align:right;white-space:nowrap;">' + (hasAmt ? ('<strong>' + esc(fmtMoney(r.amount, r.currency)) + '</strong><div style="font-size:11px;color:#64748b;">' + r.currency + '</div>') : '<span style="color:#94a3b8;">未填金額</span>') + '</td>' +
          '<td style="text-align:right;white-space:nowrap;font-size:12px;color:#64748b;">' + rateCell + '</td>' +
          '<td style="text-align:right;white-space:nowrap;font-weight:800;color:#92400e;">' + (hasAmt ? esc(fmtMoney(r.converted, target)) : '-') + '</td>' +
          '</tr>';
      }).join('');

      const mainBlockHtml = rows.length > 0
        ? ('<div class="exp-chart-grid">' +
            '<div class="exp-pie-wrap">' +
              '<svg viewBox="0 0 220 220" width="196" height="196">' + svgInner + '</svg>' +
              '<div class="exp-pie-center">' +
                '<div style="font-size:11px;color:#64748b;font-weight:700;">總計 (' + target + ')</div>' +
                '<div style="font-size:14px;font-weight:800;color:#1a2a3a;">' + esc(fmtMoney(grandTotal, target)) + '</div>' +
                '<div style="font-size:10.5px;color:#94a3b8;">共 ' + rows.length + ' 筆</div>' +
              '</div>' +
            '</div>' +
            '<div>' +
              '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:8px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #e2e8f0;">' +
                '<div><div style="font-size:12px;color:#64748b;font-weight:700;">預估總費用（' + target + '）</div><div style="font-size:24px;font-weight:800;color:#1a2a3a;">' + esc(fmtMoney(grandTotal, target)) + '</div></div>' +
                perPersonHtml +
              '</div>' +
              legendHtml +
            '</div>' +
          '</div>' +
          '<div class="exp-filter-bar">' +
            '<div style="font-size:13px;font-weight:700;color:#334155;">🧾 費用項目明細清單（共 ' + filtered.length + ' 筆 · 購物僅含已打勾項目）</div>' +
            '<div class="no-print" style="display:flex;flex-wrap:wrap;gap:5px;">' + filterBtns + '</div>' +
          '</div>' +
          '<div style="overflow-x:auto;">' +
            '<table class="shop-table exp-table">' +
              '<thead><tr><th>類別</th><th>項目名稱</th><th style="text-align:right;">原始金額</th><th style="text-align:right;">換算匯率</th><th style="text-align:right;">換算金額 (' + target + ')</th></tr></thead>' +
              '<tbody>' + rowsHtml + '</tbody>' +
              '<tfoot><tr style="background:#f1f5f9;font-weight:800;"><td colspan="4" style="text-align:right;">' + (expenseFilterCat === 'all' ? ('總計（' + target + '）：') : (catMeta[expenseFilterCat].label + '小計（' + target + '）：')) + '</td><td style="text-align:right;color:#c86d51;font-size:15px;">' + esc(fmtMoney(filteredTotal, target)) + '</td></tr></tfoot>' +
            '</table>' +
          '</div>')
        : '<div style="border:1px dashed #cbd5e1;border-radius:10px;padding:16px;text-align:center;font-size:13px;color:#64748b;background:#f8fafc;">目前尚無已計入的費用明細（購物項目需勾選「已購買請打勾」才會計入統計）</div>';

      const todoBlockHtml = todoRows.length > 0
        ? ('<div style="margin-top:16px;border:1px solid #fde68a;border-radius:10px;overflow:hidden;">' +
            '<div style="background:#fffbeb;padding:8px 12px;border-bottom:1px solid #fde68a;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;">' +
              '<div style="font-size:13px;font-weight:700;color:#92400e;">🛒 待買物品清單（共 ' + todoRows.length + ' 筆未打勾項目）</div>' +
              '<div style="font-size:11px;color:#b45309;">於上方購物清單勾選「已購買請打勾」將即時移入費用明細</div>' +
            '</div>' +
            '<div style="overflow-x:auto;">' +
              '<table class="shop-table exp-table">' +
                '<thead><tr><th>類別</th><th>項目名稱</th><th style="text-align:right;">原始金額</th><th style="text-align:right;">換算匯率</th><th style="text-align:right;">換算金額 (' + target + ')</th></tr></thead>' +
                '<tbody>' + todoRowsHtml + '</tbody>' +
                '<tfoot><tr style="background:#fffbeb;font-weight:800;"><td colspan="4" style="text-align:right;">預估金額（' + target + '）：</td><td style="text-align:right;color:#92400e;font-size:15px;">' + esc(fmtMoney(todoTotal, target)) + '</td></tr></tfoot>' +
              '</table>' +
            '</div>' +
          '</div>')
        : '';

      return '<details open class="section-card" id="sec-expenses">' +
        '<summary><span>💰 7. 費用預算統計與圓餅圖</span><span class="chev">▾</span></summary>' +
        '<div class="section-body">' +
        '<div class="exp-toolbar no-print">' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
            '<label style="font-size:13px;font-weight:700;color:#334155;">統一計算幣別：<select class="exp-select" onchange="setExpenseCurrency(this.value)">' + optsHtml + '</select></label>' +
            '<div class="exp-mode-group">' +
              '<button type="button" class="exp-mode-btn' + (mode === 'spot' ? ' active' : '') + '" onclick="setExpenseRateMode(\\'spot\\')">台銀即期賣出</button>' +
              '<button type="button" class="exp-mode-btn' + (mode === 'cash' ? ' active' : '') + '" onclick="setExpenseRateMode(\\'cash\\')">台銀現金賣出</button>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:11.5px;">' +
            '<span style="padding:3px 9px;border-radius:999px;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;font-weight:600;">' + esc(rateBadgeText) + '</span>' +
            '<button type="button" id="btn-refresh-bot" class="exp-filter-btn" onclick="refreshBotRatesInExport()">🔄 更新台銀匯率</button>' +
          '</div>' +
        '</div>' +
        mainBlockHtml +
        todoBlockHtml +
        '</div></details>';
    }

    function esc(str) {
      return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function hasVal(v) {
      return Boolean(v && String(v).trim() !== '');
    }

    function renderSpan(path, value, placeholder, extraClass) {
      extraClass = extraClass || '';
      const isDef = !value || String(value).trim() === '';
      // 檢視模式下未填寫時完全隱藏範例提示；開啟「行內編輯」時才顯示可點擊提示
      if (!isEditMode && isDef) return '';
      const disp = isDef ? '(' + placeholder + ')' : value;
      return '<span class="scheme-c ' + (isDef ? 'is-placeholder ' : '') + extraClass + '" ' +
        'contenteditable="' + (isEditMode ? 'true' : 'false') + '" ' +
        'data-path="' + path + '" data-placeholder="' + esc(placeholder) + '" ' +
        'onfocus="onSchemeCFocus(this)" onblur="onSchemeCBlur(this)">' + esc(disp) + '</span>';
    }

    function onSchemeCFocus(el) {
      if (!isEditMode) return;
      const ph = '(' + el.getAttribute('data-placeholder') + ')';
      if ((el.innerText || el.textContent || '').trim() === ph) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }

    function onSchemeCBlur(el) {
      const ph = el.getAttribute('data-placeholder');
      const raw = (el.innerText || el.textContent || '').replace(/\\r\\n/g, '\\n').trim();
      const val = (!raw || raw === '(' + ph + ')') ? '' : raw;
      const path = el.getAttribute('data-path');
      setByPath(STATE, path, val);
      persistAndSync();
      renderApp();
    }

    function setByPath(obj, path, value) {
      const parts = path.split('.');
      let cur = obj;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!cur[parts[i]]) cur[parts[i]] = {};
        cur = cur[parts[i]];
      }
      cur[parts[parts.length - 1]] = value;
    }

    function renderApp() {
      const root = document.getElementById('guide-app-root');
      const existingDetails = Array.from(document.querySelectorAll('details[id]'));
      const openIds = existingDetails.length > 0
        ? existingDetails.filter(d => d.open).map(d => d.id)
        : null;

      let html = '';
      const curTheme = (STATE.handbookTheme === 'alpine' || STATE.handbookTheme === 'paris' || STATE.handbookTheme === 'gundam' || STATE.handbookTheme === 'champagne' || STATE.handbookTheme === 'rose' || STATE.handbookTheme === 'peach') ? STATE.handbookTheme : 'classic';
      if (document.body && document.body.setAttribute) {
        document.body.setAttribute('data-handbook-theme', curTheme);
      }
      const heroCover = (STATE.coverUrl && STATE.coverUrl.trim()) || 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=720&q=80';
      if (curTheme !== 'classic') {
        const kickerMap = { alpine: 'ALPINE JOURNAL · TRAVEL EDITION', paris: 'PRINTEMPS JOURNAL · TRAVEL EDITION', gundam: 'RX-78-2 · MECHA TRAVEL EDITION', champagne: 'CHAMPAGNE EDITION · TRAVEL JOURNAL', rose: 'ROSE LATTE · TRAVEL JOURNAL', peach: 'PEACH CREAM · TRAVEL JOURNAL' };
        const dateCap = (STATE.startDate && STATE.endDate)
          ? (STATE.startDate.replace(/-/g, '.') + ' — ' + STATE.endDate.slice(5).replace(/-/g, '.'))
          : (STATE.startDate || 'TRAVEL JOURNAL');
        html += '<header id="sec-hero" class="hero-literary print-break-inside-avoid"><div class="hero-lit-text">';
        html += '<div class="hero-lit-kicker">' + (kickerMap[curTheme] || 'TRAVEL JOURNAL') + '</div>';
        if (hasVal(STATE.guideTitle) || isEditMode) {
          html += '<h1>' + renderSpan('guideTitle', STATE.guideTitle, '大標題：例 2026 東京深秋之旅') + '</h1>';
        }
        if (hasVal(STATE.guideSubtitle) || isEditMode) {
          html += '<div class="hero-lit-sub">' + renderSpan('guideSubtitle', STATE.guideSubtitle, '副標題：例 5天4夜自由行手冊') + '</div>';
        }
        if (hasVal(STATE.companions) || isEditMode) {
          html += '<div class="hero-lit-comp">👥 旅行夥伴：' + renderSpan('companions', STATE.companions || '', '同行夥伴名單') + '</div>';
        }
        if (hasVal(STATE.guideSummary) || isEditMode) {
          html += '<div class="hero-lit-note">' + renderSpan('guideSummary', STATE.guideSummary, '行程重點摘要說明') + '</div>';
        }
        html += '</div><div class="hero-lit-photo"><img src="' + esc(heroCover) + '" alt="' + esc(STATE.guideTitle || '封面') + '" /><div class="hero-lit-cap">' + esc(dateCap) + '</div></div></header>';
      } else {
        const heroBgStyle = ' style="background-image: linear-gradient(90deg, rgba(2,6,23,0.86) 0%, rgba(15,23,42,0.68) 55%, rgba(15,23,42,0.38) 100%), url(\\'' + esc(heroCover) + '\\'); background-size: cover; background-position: center;"';
        html += '<header id="sec-hero" class="hero print-break-inside-avoid"' + heroBgStyle + '>';
        html += '<div class="hero-badge">✈️ TRAVEL HANDBOOK · OFFLINE READY</div>';
        if (hasVal(STATE.guideTitle) || isEditMode) {
          html += '<h1>' + renderSpan('guideTitle', STATE.guideTitle, '大標題：例 2026 東京深秋之旅') + '</h1>';
        }
        if (hasVal(STATE.guideSubtitle) || isEditMode) {
          html += '<div class="hero-sub">' + renderSpan('guideSubtitle', STATE.guideSubtitle, '副標題：例 5天4夜自由行手冊') + '</div>';
        }
        if (hasVal(STATE.companions) || isEditMode) {
          html += '<div style="font-size:14px;color:#fef3c7;margin-bottom:12px;">👥 旅行夥伴：' + renderSpan('companions', STATE.companions || '', '同行夥伴名單') + '</div>';
        }
        if (hasVal(STATE.guideSummary) || isEditMode) {
          html += '<div class="hero-summary">' + renderSpan('guideSummary', STATE.guideSummary, '行程重點摘要說明') + '</div>';
        }
        html += '</header>';
      }

      // Flights / Domestic Transport
      const isDom = STATE.tripType === 'domestic';
      const flightsList = (STATE.flights && STATE.flights.length) ? STATE.flights : [
        { type: isDom ? '去程交通' : '去程航班', flightNo: STATE.flightInNo, time: STATE.flightInTime, dep: STATE.flightInDep, arr: STATE.flightInArr },
        { type: isDom ? '回程交通' : '回程航班', flightNo: STATE.flightOutNo, time: STATE.flightOutTime, dep: STATE.flightOutDep, arr: STATE.flightOutArr }
      ];
      const visibleFlights = flightsList
        .map((fl, fIdx) => ({ fl, fIdx }))
        .filter(({ fl }) => isEditMode || hasVal(fl.flightNo) || hasVal(fl.time) || hasVal(fl.dep) || hasVal(fl.arr));

      if (visibleFlights.length > 0 || isEditMode) {
        const flightSecLabel = isDom
          ? '🚆 1. 往返交通資訊 (Transport · ' + visibleFlights.length + ' 段)'
          : '🛫 1. 航班資訊 (Flights · ' + visibleFlights.length + ' 段)';
        html += '<details open class="section-card" id="sec-flight"><summary><span>' + flightSecLabel + '</span><span class="chev">▾</span></summary><div class="section-body grid-2">';
        visibleFlights.forEach(({ fl, fIdx }) => {
          const basePath = 'flights.' + fIdx;
          const isRet = fl.direction === 'inbound' || (!fl.direction && ((fl.type || '').indexOf('回') !== -1 || fIdx % 2 === 1));
          const fallbackType = isDom ? (isRet ? '回程交通' : '去程交通') : (isRet ? '回程航班' : '去程航班');
          const depOk = hasVal(fl.dep);
          const arrOk = hasVal(fl.arr);
          if (curTheme !== 'classic') {
            const amt = parseAmt(fl.amount);
            const curr = normCurr(fl.currency);
            html += '<div class="wq-flight-card' + (isRet ? ' is-return' : '') + '">';
            html += '<div class="wq-flight-top"><div class="wq-flight-left">';
            html += '<span class="' + (isRet ? 'wq-badge-todo' : 'wq-badge-ok') + '">' + (isEditMode ? renderSpan(basePath + '.type', fl.type, fallbackType) : esc((fl.type || '').trim() || fallbackType)) + '</span>';
            if (hasVal(fl.flightNo) || isEditMode) {
              html += '<strong class="wq-flight-no">' + renderSpan(basePath + '.flightNo', fl.flightNo, isDom ? '交通方式 / 車次' : '班機代碼') + '</strong>';
            }
            html += '</div>';
            if (amt > 0) html += '<span class="wq-price">' + esc(fmtMoney(amt, curr)) + '</span>';
            html += '</div>';
            if (hasVal(fl.time) || isEditMode) {
              html += '<div class="wq-time" style="margin-bottom:8px;">' + renderSpan(basePath + '.time', fl.time, 'YYYY/MM/DD HH:mm') + '</div>';
            }
            if (isEditMode || depOk || arrOk) {
              html += '<div class="wq-route-row">';
              if (isEditMode || depOk) html += '<span class="wq-route-city">' + renderSpan(basePath + '.dep', fl.dep, isDom ? '出發地' : '出發機場') + '</span>';
              if (isEditMode || (depOk && arrOk)) html += '<span class="wq-route-line"><span></span>▸</span>';
              if (isEditMode || arrOk) html += '<span class="wq-route-city">' + renderSpan(basePath + '.arr', fl.arr, isDom ? '目的地' : '抵達機場') + '</span>';
              html += '</div>';
            }
            html += '</div>';
          } else {
            html += '<div class="subcard"><div><span class="badge">' + (isEditMode ? renderSpan(basePath + '.type', fl.type, fallbackType) : esc((fl.type || '').trim() || fallbackType)) + '</span>';
            if (hasVal(fl.flightNo) || isEditMode) {
              html += '<strong>' + renderSpan(basePath + '.flightNo', fl.flightNo, isDom ? '交通方式 / 車次' : '班機代碼') + '</strong>';
            }
            html += '</div>';
            if (hasVal(fl.time) || isEditMode) {
              html += '<div style="margin-top:8px;font-size:15px;font-weight:600;color:#292524;">🕒 時間：' + renderSpan(basePath + '.time', fl.time, 'YYYY/MM/DD HH:mm') + '</div>';
            }
            if (isEditMode || depOk || arrOk) {
              html += '<div style="font-size:15px;font-weight:600;color:#1c1917;margin-top:6px;">';
              if (isEditMode || depOk) {
                html += (isDom ? '📍 ' : '🛫 ') + renderSpan(basePath + '.dep', fl.dep, isDom ? '出發地' : '出發機場');
              }
              if (isEditMode || (depOk && arrOk)) {
                html += ' → ';
              }
              if (isEditMode || arrOk) {
                html += (isDom ? '🏁 ' : '🛬 ') + renderSpan(basePath + '.arr', fl.arr, isDom ? '目的地' : '抵達機場');
              }
              html += '</div>';
            }
            html += renderAmountPill(fl.amount, fl.currency);
            html += '</div>';
          }
        });
        html += '</div></details>';
      }

      // Hotels
      const visibleHotels = (STATE.hotels || [])
        .map((h, idx) => ({ h, idx }))
        .filter(({ h }) => isEditMode || hasVal(h.name) || hasVal(h.engName) || hasVal(h.checkIn) || hasVal(h.checkOut) || hasVal(h.address) || hasVal(h.trans));

      if (visibleHotels.length > 0 || isEditMode) {
        html += '<details open class="section-card" id="sec-hotels"><summary><span>🏨 2. 住宿飯店 (Hotels)</span><span class="chev">▾</span></summary><div class="section-body">';
        visibleHotels.forEach(({ h, idx }) => {
          const mapUrl = hasVal(h.name) ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(h.name + ' ' + (h.address || '')) : '';
          if (curTheme !== 'classic') {
            const amt = parseAmt(h.amount);
            const curr = normCurr(h.currency);
            const dateStr = (hasVal(h.checkIn) && hasVal(h.checkOut))
              ? (String(h.checkIn).replace(/-/g, '.') + ' — ' + String(h.checkOut).replace(/-/g, '.'))
              : hasVal(h.checkIn)
                ? ('入住 ' + String(h.checkIn).replace(/-/g, '.'))
                : hasVal(h.checkOut)
                  ? ('退房 ' + String(h.checkOut).replace(/-/g, '.'))
                  : '';
            html += '<div class="wq-hotel-item"><div class="wq-hotel-inner">';
            html += '<div class="wq-hotel-top"><span class="wq-time">STAY ' + String(idx + 1).padStart(2, '0') + (dateStr ? ' · ' + esc(dateStr) : '') + '</span>';
            if (amt > 0) html += '<span class="wq-price">' + esc(fmtMoney(amt, curr)) + '</span>';
            html += '</div>';
            html += '<div class="wq-hotel-name">';
            if (hasVal(h.name) || isEditMode) html += renderSpan('hotels.' + idx + '.name', h.name, '飯店名稱');
            if (hasVal(h.engName) || isEditMode) html += ' <span class="wq-hotel-eng">' + renderSpan('hotels.' + idx + '.engName', h.engName || '', '英文名稱') + '</span>';
            html += '</div>';
            if (isEditMode || hasVal(h.address)) {
              html += '<div class="wq-spot-meta"><strong style="color:var(--ht-ink);margin-right:6px;">地址</strong>' + renderSpan('hotels.' + idx + '.address', h.address, '飯店地址') + '</div>';
            }
            if (isEditMode || hasVal(h.trans)) {
              html += '<div class="wq-spot-meta"><strong style="color:var(--ht-ink);margin-right:6px;">交通</strong>' + renderSpan('hotels.' + idx + '.trans', h.trans, '交通方式說明') + '</div>';
            }
            if (mapUrl) html += '<div class="wq-link-row"><a class="wq-link" href="' + mapUrl + '" target="_blank">查看 Google 地圖 ↗</a></div>';
            html += '</div></div>';
          } else {
            html += '<div class="subcard"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">';
            html += '<div>';
            if (hasVal(h.name) || isEditMode) {
              html += '<strong>' + renderSpan('hotels.' + idx + '.name', h.name, '飯店名稱') + '</strong>';
            }
            if (hasVal(h.engName) || isEditMode) {
              html += ' <span style="font-size:12px;color:#78716c;">(' + renderSpan('hotels.' + idx + '.engName', h.engName || '', '英文名稱') + ')</span>';
            }
            html += '</div>';
            if (mapUrl) html += '<a class="map-link" href="' + mapUrl + '" target="_blank">📍 Google Maps</a>';
            html += '</div>';
            if (isEditMode || hasVal(h.checkIn) || hasVal(h.checkOut)) {
              html += '<div style="font-size:13px;color:#57534e;margin-top:4px;">📅 ';
              if (isEditMode || hasVal(h.checkIn)) {
                html += '入住：' + renderSpan('hotels.' + idx + '.checkIn', h.checkIn, 'YYYY-MM-DD');
              }
              if (isEditMode || (hasVal(h.checkIn) && hasVal(h.checkOut))) {
                html += ' ｜ ';
              }
              if (isEditMode || hasVal(h.checkOut)) {
                html += '退房：' + renderSpan('hotels.' + idx + '.checkOut', h.checkOut, 'YYYY-MM-DD');
              }
              html += '</div>';
            }
            if (isEditMode || hasVal(h.address)) {
              html += '<div style="font-size:13px;margin-top:4px;">📍 地址：' + renderSpan('hotels.' + idx + '.address', h.address, '飯店地址') + '</div>';
            }
            if (isEditMode || hasVal(h.trans)) {
              html += '<div style="font-size:13px;margin-top:4px;">🚇 交通：' + renderSpan('hotels.' + idx + '.trans', h.trans, '交通方式說明') + '</div>';
            }
            html += renderAmountPill(h.amount, h.currency);
            html += '</div>';
          }
        });
        html += '</div></details>';
      }

      // Days
      html += '<details open class="section-card" id="sec-days"><summary><span>🗓️ 3. 每日行程 (Daily Itinerary)</span><span class="chev">▾</span></summary><div class="section-body">';
      (STATE.days || []).forEach((d, dIdx) => {
        const dayHeading = isEditMode
          ? renderSpan('days.' + dIdx + '.title', d.title, '當日主題')
          : (hasVal(d.title) ? renderSpan('days.' + dIdx + '.title', d.title, '當日主題') : esc('Day ' + (dIdx + 1)));
        html += '<details open class="day-details" id="sec-day-' + dIdx + '"><summary><span>' + dayHeading + '</span><span class="chev">▾</span></summary><div class="section-body" style="padding:14px;">';
        (d.spots || []).forEach((s, sIdx) => {
          if (!isEditMode && !hasVal(s.time) && !hasVal(s.spot) && !hasVal(s.trans) && !hasVal(s.note) && !hasVal(s.routeUrl)) {
            return;
          }
          const spotMap = (s.enableMapLink && hasVal(s.spot)) ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.spot) : '';
          let routeSummaryText = '';
          if (hasVal(s.routeUrl)) {
            let rO = (s.routeOrigin || '').trim();
            let rD = (s.routeDestination || '').trim();
            if (!rO && !rD) {
              try {
                const u = new URL(s.routeUrl);
                rO = (u.searchParams.get('origin') || '').trim();
                rD = (u.searchParams.get('destination') || '').trim();
                if (!rO && !rD) {
                  const m = u.pathname.match(/\\/maps\\/dir\\/([^/]+)\\/([^/]+)/i);
                  if (m) {
                    rO = decodeURIComponent(m[1].replace(/\\+/g, ' ')).trim();
                    rD = decodeURIComponent(m[2].replace(/\\+/g, ' ')).trim();
                  }
                }
              } catch (e) {}
            }
            if (rO && rD) routeSummaryText = '從' + rO + '到' + rD;
            else if (rD) routeSummaryText = '前往' + rD;
          }
          if (curTheme !== 'classic') {
            html += '<div class="spot-item wq-stop">';
            if (isEditMode || hasVal(s.time)) {
              html += '<div class="wq-time">' + renderSpan('days.' + dIdx + '.spots.' + sIdx + '.time', s.time, '09:00 - 11:00') + '</div>';
            }
            if (isEditMode || hasVal(s.spot) || spotMap) {
              html += '<div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin:2px 0 4px;">';
              if (isEditMode || hasVal(s.spot)) {
                html += '<div class="wq-spot-name" style="margin:0;">' + renderSpan('days.' + dIdx + '.spots.' + sIdx + '.spot', s.spot, '景點名稱') + '</div>';
              }
              if (spotMap) html += '<a class="wq-link" href="' + spotMap + '" target="_blank">查看景點地圖 ↗</a>';
              html += '</div>';
            }
            if (hasVal(s.routeUrl)) {
              html += '<div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:0 0 4px;">';
              if (routeSummaryText) html += '<span class="wq-spot-meta" style="margin:0;font-weight:600;">' + esc(routeSummaryText) + '</span>';
              html += '<a class="wq-link" href="' + esc(s.routeUrl) + '" target="_blank">路線導航 ↗</a>';
              html += '</div>';
            }
            if (isEditMode || hasVal(s.trans)) {
              html += '<div class="wq-spot-meta">' + renderSpan('days.' + dIdx + '.spots.' + sIdx + '.trans', s.trans, '交通與乘車資訊') + '</div>';
            }
            if (isEditMode || hasVal(s.note)) {
              html += '<div class="wq-spot-meta">' + renderSpan('days.' + dIdx + '.spots.' + sIdx + '.note', s.note, '行程備註與提醒') + '</div>';
            }
            html += '</div>';
          } else {
            html += '<div class="spot-item"><div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;">';
            if (isEditMode || hasVal(s.time)) {
              html += '<span class="badge">' + renderSpan('days.' + dIdx + '.spots.' + sIdx + '.time', s.time, '09:00 - 11:00') + '</span>';
            }
            if (isEditMode || hasVal(s.spot)) {
              html += '<strong>' + renderSpan('days.' + dIdx + '.spots.' + sIdx + '.spot', s.spot, '景點名稱') + '</strong>';
            }
            if (spotMap) html += '<a class="map-link" href="' + spotMap + '" target="_blank">🗺️ 查看景點地圖</a>';
            html += '</div>';
            if (hasVal(s.routeUrl)) {
              html += '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:6px;font-size:13px;">';
              if (routeSummaryText) html += '<span style="font-weight:600;color:#44403c;">' + esc(routeSummaryText) + '</span>';
              html += '<a class="map-link" href="' + esc(s.routeUrl) + '" target="_blank">🧭 路線導航</a></div>';
            }
            if (isEditMode || hasVal(s.trans)) {
              html += '<div style="font-size:13px;margin-top:6px;">🚇 交通：' + renderSpan('days.' + dIdx + '.spots.' + sIdx + '.trans', s.trans, '交通與乘車資訊') + '</div>';
            }
            if (isEditMode || hasVal(s.note)) {
              html += '<div style="font-size:13px;color:#57534e;margin-top:4px;">💡 備註：' + renderSpan('days.' + dIdx + '.spots.' + sIdx + '.note', s.note, '行程備註與提醒') + '</div>';
            }
            html += '</div>';
          }
        });
        html += '</div></details>';
      });
      html += '</div></details>';

      // Shopping
      const visibleShopping = (STATE.shopping || [])
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => isEditMode || hasVal(item.cat) || hasVal(item.desc));

      if (visibleShopping.length > 0 || isEditMode) {
        const hasShopAmt = visibleShopping.some(({ item }) => parseAmt(item.amount) > 0);
        html += '<details open class="section-card" id="sec-shop"><summary><span>🛍️ 4. 必買伴手禮與採買清單 (Shopping)</span><span class="chev">▾</span></summary><div class="section-body">';
        if (curTheme !== 'classic') {
          html += '<table class="wq-table"><thead><tr><th style="width:124px;white-space:nowrap;">已購買請打勾</th><th style="width:32%">品項</th><th>備註</th>' + (hasShopAmt ? '<th style="text-align:right;white-space:nowrap;">金額</th>' : '') + '</tr></thead><tbody>';
          visibleShopping.forEach(({ item, idx }) => {
            const amt = parseAmt(item.amount);
            const curr = normCurr(item.currency);
            const isOk = Boolean(item.purchased);
            html += '<tr><td><button type="button" class="' + (isOk ? 'wq-badge-ok' : 'wq-badge-todo') + '" onclick="toggleShoppingPurchased(' + idx + ', ' + (!isOk) + ')">' + (isOk ? '☑ 已購買' : '☐ 未購買') + '</button></td><td class="wq-td-strong">' + renderSpan('shopping.' + idx + '.cat', item.cat, '品項名稱') + '</td><td>' + renderSpan('shopping.' + idx + '.desc', item.desc, '購買地點與退稅說明') + '</td>' + (hasShopAmt ? '<td style="text-align:right;white-space:nowrap;font-weight:600;">' + (amt > 0 ? esc(fmtMoney(amt, curr)) : '-') + '</td>' : '') + '</tr>';
          });
          html += '</tbody></table></div></details>';
        } else {
          html += '<table class="shop-table"><thead><tr><th style="width:110px;text-align:center;white-space:nowrap;">已購買請打勾</th><th style="width:32%">採買品項 / 類別</th><th>建議購買地點與退稅提醒</th>' + (hasShopAmt ? '<th style="text-align:right;white-space:nowrap;">金額</th>' : '') + '</tr></thead><tbody>';
          visibleShopping.forEach(({ item, idx }) => {
            const amt = parseAmt(item.amount);
            const curr = normCurr(item.currency);
            const checkedAttr = item.purchased ? ' checked' : '';
            html += '<tr' + (item.purchased ? ' style="background:#ecfdf5;"' : '') + '><td style="text-align:center;vertical-align:middle;"><input type="checkbox"' + checkedAttr + ' onchange="toggleShoppingPurchased(' + idx + ', this.checked)" style="width:16px;height:16px;cursor:pointer;accent-color:#059669;" /></td><td>' + renderSpan('shopping.' + idx + '.cat', item.cat, '品項名稱') + '</td><td>' + renderSpan('shopping.' + idx + '.desc', item.desc, '購買地點與退稅說明') + '</td>' + (hasShopAmt ? '<td style="text-align:right;white-space:nowrap;font-weight:700;color:#065f46;">' + (amt > 0 ? esc(fmtMoney(amt, curr) + ' (' + curr + ')') : '-') + '</td>' : '') + '</tr>';
          });
          html += '</tbody></table></div></details>';
        }
      }

      // Coupons & Docs
      const visibleCoupons = (STATE.coupons || [])
        .map((c, idx) => ({ c, idx }))
        .filter(({ c }) => isEditMode || hasVal(c.title) || hasVal(c.desc) || hasVal(c.url));
      const visibleDocs = (STATE.docs || [])
        .map((doc, idx) => ({ doc, idx }))
        .filter(({ doc }) => isEditMode || hasVal(doc.title) || hasVal(doc.note) || hasVal(doc.linkUrl));

      if (visibleCoupons.length > 0 || visibleDocs.length > 0 || isEditMode) {
        html += '<details open class="section-card" id="sec-extras"><summary><span>🎟️ 5. 優惠券與重要憑證檔案 (Coupons & Docs)</span><span class="chev">▾</span></summary><div class="section-body grid-2">';
        visibleCoupons.forEach(({ c, idx }) => {
          html += '<div class="subcard"><span class="badge">優惠券</span>';
          if (isEditMode || hasVal(c.title)) {
            html += '<strong>' + renderSpan('coupons.' + idx + '.title', c.title, '優惠券名稱') + '</strong>';
          }
          if (isEditMode || hasVal(c.desc)) {
            html += '<div style="font-size:13px;margin-top:6px;">' + renderSpan('coupons.' + idx + '.desc', c.desc, '使用限制說明') + '</div>';
          }
          if (hasVal(c.url)) html += '<div style="margin-top:6px;"><a class="map-link" href="' + esc(c.url) + '" target="_blank">🔗 開啟優惠券條碼</a></div>';
          html += '</div>';
        });
        visibleDocs.forEach(({ doc, idx }) => {
          html += '<div class="subcard"><span class="badge">憑證文件</span>';
          if (isEditMode || hasVal(doc.title)) {
            html += '<strong>' + renderSpan('docs.' + idx + '.title', doc.title, '憑證名稱') + '</strong>';
          }
          if (isEditMode || hasVal(doc.note)) {
            html += '<div style="font-size:13px;margin-top:6px;">' + renderSpan('docs.' + idx + '.note', doc.note, '憑證備註') + '</div>';
          }
          if (hasVal(doc.linkUrl)) html += '<div style="margin-top:6px;"><a class="map-link" href="' + esc(doc.linkUrl) + '" target="_blank">📄 開啟雲端憑證</a></div>';
          html += renderAmountPill(doc.amount, doc.currency);
          html += '</div>';
        });
        html += '</div></details>';
      }

      // General Note
      if (hasVal(STATE.generalNote) || isEditMode) {
        html += '<details open class="section-card" id="sec-notes"><summary><span>📝 6. 備註 (Notes)</span><span class="chev">▾</span></summary><div class="section-body">';
        html += '<div class="subcard" style="white-space:pre-line;font-size:14px;">' + renderSpan('generalNote', STATE.generalNote || '', '旅程備註與提醒事項') + '</div>';
        html += '</div></details>';
      }

      // Expense Stats & Pie Chart
      const expenseHtml = renderExpenseSection(isDom);
      html += expenseHtml;

      const isLit = curTheme !== 'classic';
      const navItems = [{ secId: 'sec-hero', label: isLit ? '基本' : '🌟 基本' }];
      if (visibleFlights.length > 0 || isEditMode) {
        navItems.push({ secId: 'sec-flight', label: isLit ? (isDom ? '交通' : '航班') : (isDom ? '🚆 交通' : '✈️ 航班') });
      }
      if (visibleHotels.length > 0 || isEditMode) {
        navItems.push({ secId: 'sec-hotels', label: isLit ? '飯店' : '🏨 飯店' });
      }
      if ((STATE.days || []).length > 0) {
        navItems.push({ secId: 'sec-days', label: isLit ? '行程' : '🗓️ 行程' });
      }
      if (visibleShopping.length > 0 || isEditMode) {
        navItems.push({ secId: 'sec-shop', label: isLit ? '購物' : '🛍️ 購物' });
      }
      if (visibleCoupons.length > 0 && visibleDocs.length > 0) {
        navItems.push({ secId: 'sec-extras', label: isLit ? '票券' : '🎟️ 優惠/票券' });
      } else if (visibleCoupons.length > 0) {
        navItems.push({ secId: 'sec-extras', label: isLit ? '優惠券' : '🎁 優惠券' });
      } else if (visibleDocs.length > 0 || isEditMode) {
        navItems.push({ secId: 'sec-extras', label: isLit ? '票券' : '📎 票券' });
      }
      if (hasVal(STATE.generalNote) || isEditMode) {
        navItems.push({ secId: 'sec-notes', label: isLit ? '備註' : '📝 備註' });
      }
      if (expenseHtml) {
        navItems.push({ secId: 'sec-expenses', label: isLit ? '費用統計' : '💰 費用統計' });
      }

      root.innerHTML = html;
      renderGuideNavBar(navItems);
      if (openIds !== null) {
        document.querySelectorAll('details[id]').forEach(d => {
          d.open = openIds.includes(d.id);
        });
      }
    }

    function toggleEditMode() {
      isEditMode = !isEditMode;
      document.body.classList.toggle('edit-mode', isEditMode);
      const btn = document.getElementById('btn-toggle-edit');
      btn.textContent = isEditMode ? '✏️ 行內編輯: 開啟' : '✏️ 行內編輯: 關閉';
      btn.classList.toggle('active', isEditMode);
      renderApp();
    }

    function toggleAllDetails(open) {
      document.querySelectorAll('details').forEach(d => {
        d.open = open;
      });
    }

    function handlePrint() {
      const list = Array.from(document.querySelectorAll('details'));
      const prev = list.map(d => d.open);
      list.forEach(d => { d.open = true; d.setAttribute('open', ''); });
      window.addEventListener('afterprint', function restore() {
        list.forEach((d, i) => { d.open = prev[i]; });
        window.removeEventListener('afterprint', restore);
      }, { once: true });
      setTimeout(() => window.print(), 100);
    }

    window.addEventListener('beforeprint', () => {
      document.querySelectorAll('details').forEach(d => {
        d.open = true;
        d.setAttribute('open', '');
      });
    });

    async function persistAndSync() {
      try {
        localStorage.setItem('standalone_guide_state', JSON.stringify(STATE));
        if (!STATE.firebaseDbUrl || !STATE.firebaseRoomId) return;
        let base = STATE.firebaseDbUrl.trim();
        if (!base.endsWith('/')) base += '/';
        const endpoint = base + 'guides/' + encodeURIComponent(STATE.firebaseRoomId) + '.json';
        await fetch(endpoint, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: STATE, updatedAt: new Date().toISOString() })
        });
      } catch (e) {
        console.warn('Cloud sync skipped:', e);
      }
    }

    async function initCloudSync() {
      if (!STATE.firebaseDbUrl || !STATE.firebaseRoomId) return;
      try {
        let base = STATE.firebaseDbUrl.trim();
        if (!base.endsWith('/')) base += '/';
        const endpoint = base + 'guides/' + encodeURIComponent(STATE.firebaseRoomId) + '.json';
        const res = await fetch(endpoint);
        const data = await res.json();
        const cloudTs = data && data.updatedAt ? new Date(data.updatedAt).getTime() : 0;
        const localTs = new Date(LOCAL_BUILD_TIME).getTime();
        if (data && data.state && cloudTs > localTs) {
          STATE = data.state;
          renderApp();
        } else {
          await persistAndSync();
        }
      } catch (e) {
        console.warn('Offline standalone mode:', e);
      }
    }

    renderApp();
    initCloudSync();
  <\/script>
</body>
</html>`;
};

export const downloadSingleHtml = (data: TravelGuideData): void => {
  const htmlContent = compileToSingleHtml(data);
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (data.guideTitle || 'travel-guide').replace(/[\\/:*?"<>|]/g, '_');
  a.href = url;
  a.download = `${safeName}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 延遲 60 秒才釋放 Blob URL，避免瀏覽器非同步下載或直接開啟時出現空白頁
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60000);
};
