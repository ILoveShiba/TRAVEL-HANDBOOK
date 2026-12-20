import { CurrencyCode, ExchangeRateMode, TravelGuideData } from '../types/guide';
import { getFirebaseDbUrl } from './envConfig';

export interface CurrencyOption {
  code: CurrencyCode;
  name: string;
  symbol: string;
  decimals: number;
}

export const CURRENCY_OPTIONS: CurrencyOption[] = [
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

export const CURRENCY_MAP: Record<CurrencyCode, CurrencyOption> = CURRENCY_OPTIONS.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<CurrencyCode, CurrencyOption>
);

export interface BotCurrencyRate {
  cashBuy: number;
  spotBuy: number;
  cashSell: number;
  spotSell: number;
}

export interface BotRatesSnapshot {
  source: 'bot-live' | 'bot-proxy' | 'firebase-cache' | 'fallback';
  fetchedAt: string; // ISO string
  rates: Record<string, BotCurrencyRate>;
}

const BOT_CSV_URL = 'https://rate.bot.com.tw/xrt/flcsv/0/day';
const STORAGE_CACHE_KEY = 'travel_guide_bot_rates_v1';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 分鐘本地快取

/**
 * 內建台灣銀行牌告參考匯率（僅於離線或外部無法連線時保底使用）
 * 數值代表：1 單位外幣 = 多少新台幣 (TWD)
 */
export const FALLBACK_BOT_RATES: Record<string, BotCurrencyRate> = {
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

export function normalizeCurrencyCode(code?: string): CurrencyCode {
  const upper = (code || 'TWD').trim().toUpperCase() as CurrencyCode;
  return CURRENCY_MAP[upper] ? upper : 'TWD';
}

export function parseExpenseAmount(raw?: string | number | null): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }
  const cleaned = String(raw || '')
    .replace(/,/g, '')
    .trim();
  if (!cleaned) return 0;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function formatCurrencyAmount(amount: number, currency: CurrencyCode): string {
  const info = CURRENCY_MAP[currency] || CURRENCY_MAP.TWD;
  const safeVal = Number.isFinite(amount) ? amount : 0;
  const hasFraction = Math.abs(safeVal - Math.round(safeVal)) > 0.004;
  const maxDigits = info.decimals === 0 ? 0 : hasFraction ? info.decimals : 0;
  const formatted = safeVal.toLocaleString('zh-TW', {
    minimumFractionDigits: maxDigits,
    maximumFractionDigits: info.decimals,
  });
  return `${info.symbol} ${formatted}`;
}

export function parseBotCsvText(csvText: string): Record<string, BotCurrencyRate> {
  const rates: Record<string, BotCurrencyRate> = {
    TWD: { cashBuy: 1, spotBuy: 1, cashSell: 1, spotSell: 1 },
  };
  const lines = String(csvText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(',').map((c) => c.trim());
    const code = (cols[0] || '').toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) continue;
    const toNum = (v: string) => {
      const n = parseFloat(v);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    rates[code] = {
      cashBuy: toNum(cols[2]),
      spotBuy: toNum(cols[3]),
      cashSell: toNum(cols[12]),
      spotSell: toNum(cols[13]),
    };
  }
  return rates;
}

/**
 * 取得 1 單位外幣可換算的新台幣匯率（採用台灣銀行「本行賣出」匯率）
 * - spot 模式：優先取即期賣出；若該幣別台銀無即期牌告（如 KRW、VND），自動退回現金賣出並標註
 * - cash 模式：優先取現金賣出；若無現金牌告則退回即期賣出
 */
export function getRateToTwd(
  currency: CurrencyCode,
  mode: ExchangeRateMode,
  ratesMap: Record<string, BotCurrencyRate>
): { rate: number; usedMode: ExchangeRateMode; fallbackUsed: boolean } {
  if (currency === 'TWD') {
    return { rate: 1, usedMode: mode, fallbackUsed: false };
  }
  const entry = ratesMap[currency] || FALLBACK_BOT_RATES[currency];
  if (!entry) {
    return { rate: 1, usedMode: mode, fallbackUsed: true };
  }
  if (mode === 'spot') {
    if (entry.spotSell > 0) {
      return { rate: entry.spotSell, usedMode: 'spot', fallbackUsed: false };
    }
    if (entry.cashSell > 0) {
      return { rate: entry.cashSell, usedMode: 'cash', fallbackUsed: true };
    }
  } else {
    if (entry.cashSell > 0) {
      return { rate: entry.cashSell, usedMode: 'cash', fallbackUsed: false };
    }
    if (entry.spotSell > 0) {
      return { rate: entry.spotSell, usedMode: 'spot', fallbackUsed: true };
    }
  }
  const fb = FALLBACK_BOT_RATES[currency];
  const fallbackRate = fb ? fb.spotSell || fb.cashSell || 1 : 1;
  return { rate: fallbackRate, usedMode: mode, fallbackUsed: true };
}

export function convertCurrencyAmount(
  amount: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  mode: ExchangeRateMode,
  ratesMap: Record<string, BotCurrencyRate>
): {
  converted: number;
  directRate: number;
  fromUsedMode: ExchangeRateMode;
  fromFallbackToOtherMode: boolean;
} {
  if (amount <= 0) {
    return {
      converted: 0,
      directRate: 1,
      fromUsedMode: mode,
      fromFallbackToOtherMode: false,
    };
  }
  if (fromCurrency === toCurrency) {
    return {
      converted: amount,
      directRate: 1,
      fromUsedMode: mode,
      fromFallbackToOtherMode: false,
    };
  }
  const fromInfo = getRateToTwd(fromCurrency, mode, ratesMap);
  const toInfo = getRateToTwd(toCurrency, mode, ratesMap);
  const twdValue = amount * fromInfo.rate;
  const converted = toInfo.rate > 0 ? twdValue / toInfo.rate : twdValue;
  const directRate = toInfo.rate > 0 ? fromInfo.rate / toInfo.rate : fromInfo.rate;
  return {
    converted,
    directRate,
    fromUsedMode: fromInfo.usedMode,
    fromFallbackToOtherMode: fromInfo.fallbackUsed,
  };
}

function readLocalRatesCache(): BotRatesSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BotRatesSnapshot;
    if (!parsed || !parsed.rates || !parsed.fetchedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalRatesCache(snapshot: BotRatesSnapshot): void {
  try {
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(snapshot));
  } catch {}
}

function isSameTaipeiDay(isoA: string, isoB: string): boolean {
  try {
    const fmt = (iso: string) =>
      new Date(iso).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' });
    return fmt(isoA) === fmt(isoB);
  } catch {
    return false;
  }
}

async function persistBotRatesToFirebase(snapshot: BotRatesSnapshot): Promise<void> {
  const base = getFirebaseDbUrl();
  if (!base) return;
  try {
    await fetch(`${base}system/bot_exchange_rates.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot),
    });
  } catch {}
}

async function fetchBotRatesFromFirebase(): Promise<BotRatesSnapshot | null> {
  const base = getFirebaseDbUrl();
  if (!base) return null;
  try {
    const res = await fetch(`${base}system/bot_exchange_rates.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && data.rates && data.rates.USD && data.fetchedAt) {
      return {
        source: 'firebase-cache',
        fetchedAt: data.fetchedAt,
        rates: { ...FALLBACK_BOT_RATES, ...data.rates },
      };
    }
  } catch {}
  return null;
}

/**
 * 取得台灣銀行當日現金／即期匯率（多層容錯）：
 * 1. 本機開發伺服器代理 /api/bot-rates（直連 rate.bot.com.tw/xrt/flcsv/0/day，零 CORS 問題）
 * 2. 靜態網頁部署環境透過 CORS 代理抓取台銀官方當日 CSV
 * 3. 讀取管理者 Firebase 共享的當日台銀匯率快取
 * 4. 離線保底參考匯率
 */
export async function fetchBotExchangeRates(forceRefresh = false): Promise<BotRatesSnapshot> {
  const cached = readLocalRatesCache();
  const nowIso = new Date().toISOString();
  if (
    !forceRefresh &&
    cached &&
    cached.source !== 'fallback' &&
    isSameTaipeiDay(cached.fetchedAt, nowIso) &&
    Date.now() - new Date(cached.fetchedAt).getTime() < CACHE_TTL_MS
  ) {
    return cached;
  }

  // Tier 1: 本機 server.cjs 官方台銀 CSV 即時代理
  if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    try {
      const url = forceRefresh ? '/api/bot-rates?force=1' : '/api/bot-rates';
      const res = await fetch(url, { cache: 'no-store' });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = await res.json();
        if (data && data.rates && data.rates.USD) {
          const snapshot: BotRatesSnapshot = {
            source: 'bot-live',
            fetchedAt: data.fetchedAt || nowIso,
            rates: { ...FALLBACK_BOT_RATES, ...data.rates },
          };
          writeLocalRatesCache(snapshot);
          persistBotRatesToFirebase(snapshot).catch(() => {});
          return snapshot;
        }
      }
    } catch {}
  }

  // Tier 2: 公開 CORS 代理直抓台灣銀行官方 CSV（供 GitHub Pages 等靜態部署使用）
  const proxyUrls = [
    `https://api.allorigins.win/raw?url=${encodeURIComponent(BOT_CSV_URL)}`,
    `https://corsproxy.io/?${encodeURIComponent(BOT_CSV_URL)}`,
  ];
  for (const proxyUrl of proxyUrls) {
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 6500);
      const res = await fetch(proxyUrl, {
        cache: 'no-store',
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);
      if (res.ok) {
        const text = await res.text();
        const parsedRates = parseBotCsvText(text);
        if (parsedRates.USD && parsedRates.JPY) {
          const snapshot: BotRatesSnapshot = {
            source: 'bot-proxy',
            fetchedAt: nowIso,
            rates: { ...FALLBACK_BOT_RATES, ...parsedRates },
          };
          writeLocalRatesCache(snapshot);
          persistBotRatesToFirebase(snapshot).catch(() => {});
          return snapshot;
        }
      }
    } catch {}
  }

  // Tier 3: Firebase 雲端共享快取
  const fbCached = await fetchBotRatesFromFirebase();
  if (fbCached) {
    writeLocalRatesCache(fbCached);
    return fbCached;
  }

  // Tier 4: 本地既有快取或保底參考匯率
  if (cached) {
    return cached;
  }
  return {
    source: 'fallback',
    fetchedAt: nowIso,
    rates: { ...FALLBACK_BOT_RATES },
  };
}

export type ExpenseCategoryKey = 'transport' | 'hotel' | 'shopping' | 'ticket';

export interface ExpenseEntry {
  id: string;
  category: ExpenseCategoryKey;
  categoryLabel: string;
  title: string;
  subtitle?: string;
  amount: number;
  currency: CurrencyCode;
}

export interface ExpenseCategoryMeta {
  key: ExpenseCategoryKey;
  label: string;
  shortLabel: string;
  icon: string;
  color: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export const EXPENSE_CATEGORY_META: Record<ExpenseCategoryKey, ExpenseCategoryMeta> = {
  transport: {
    key: 'transport',
    label: '交通 / 航班',
    shortLabel: '交通',
    icon: '🚆',
    color: '#3b82f6',
    bgClass: 'bg-blue-50',
    textClass: 'text-blue-700',
    borderClass: 'border-blue-200',
  },
  hotel: {
    key: 'hotel',
    label: '飯店住宿',
    shortLabel: '飯店',
    icon: '🏨',
    color: '#c86d51',
    bgClass: 'bg-orange-50',
    textClass: 'text-[#b55e43]',
    borderClass: 'border-orange-200',
  },
  shopping: {
    key: 'shopping',
    label: '購物採買',
    shortLabel: '購物',
    icon: '🛍️',
    color: '#10b981',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-700',
    borderClass: 'border-emerald-200',
  },
  ticket: {
    key: 'ticket',
    label: '票券文件',
    shortLabel: '票券',
    icon: '📎',
    color: '#8b5cf6',
    bgClass: 'bg-violet-50',
    textClass: 'text-violet-700',
    borderClass: 'border-violet-200',
  },
};

export function collectGuideExpenses(data: Pick<
  TravelGuideData,
  'tripType' | 'flights' | 'hotels' | 'shopping' | 'docs'
>): ExpenseEntry[] {
  const isDomestic = data.tripType === 'domestic';
  const entries: ExpenseEntry[] = [];

  (data.flights || []).forEach((f, idx) => {
    const amount = parseExpenseAmount(f.amount);
    if (amount <= 0) return;
    const fallbackType =
      f.direction === 'inbound'
        ? isDomestic
          ? '回程交通'
          : '回程航班'
        : isDomestic
          ? '去程交通'
          : '去程航班';
    const titleParts = [
      (f.type || '').trim() || `${fallbackType} #${idx + 1}`,
      (f.flightNo || '').trim(),
    ].filter(Boolean);
    const route = [f.dep?.trim(), f.arr?.trim()].filter(Boolean).join(' → ');
    entries.push({
      id: `transport-${f.id}`,
      category: 'transport',
      categoryLabel: isDomestic ? '交通' : '航班/交通',
      title: titleParts.join(' · '),
      subtitle: route || f.date || '',
      amount,
      currency: normalizeCurrencyCode(f.currency),
    });
  });

  (data.hotels || []).forEach((h, idx) => {
    const amount = parseExpenseAmount(h.amount);
    if (amount <= 0) return;
    const dates = [h.checkIn?.trim(), h.checkOut?.trim()].filter(Boolean).join(' ~ ');
    entries.push({
      id: `hotel-${h.id}`,
      category: 'hotel',
      categoryLabel: '飯店',
      title: (h.name || '').trim() || `住宿飯店 #${idx + 1}`,
      subtitle: dates || h.address || '',
      amount,
      currency: normalizeCurrencyCode(h.currency),
    });
  });

  (data.shopping || []).forEach((s, idx) => {
    // 購物類別僅將「已購買（已打勾）」且有金額的項目計入費用統計與圓餅圖
    if (!s.purchased) return;
    const amount = parseExpenseAmount(s.amount);
    if (amount <= 0) return;
    entries.push({
      id: `shopping-${s.id}`,
      category: 'shopping',
      categoryLabel: '購物',
      title: (s.cat || '').trim() || `購物項目 #${idx + 1}`,
      subtitle: (s.desc || '').trim(),
      amount,
      currency: normalizeCurrencyCode(s.currency),
    });
  });

  (data.docs || []).forEach((d, idx) => {
    const amount = parseExpenseAmount(d.amount);
    if (amount <= 0) return;
    entries.push({
      id: `ticket-${d.id}`,
      category: 'ticket',
      categoryLabel: '票券',
      title: (d.title || '').trim() || `票券 / 文件 #${idx + 1}`,
      subtitle: (d.note || '').trim(),
      amount,
      currency: normalizeCurrencyCode(d.currency),
    });
  });

  return entries;
}

/**
 * 彙整伴手禮／購物清單中「尚未勾選已購買」的待買物品（供待買物品清單顯示與計算預估金額）
 */
export function collectUnpurchasedShoppingItems(
  data: Pick<TravelGuideData, 'shopping'>
): ExpenseEntry[] {
  const entries: ExpenseEntry[] = [];
  (data.shopping || []).forEach((s, idx) => {
    if (s.purchased) return;
    const amount = parseExpenseAmount(s.amount);
    const hasName = Boolean((s.cat && s.cat.trim()) || (s.desc && s.desc.trim()));
    if (!hasName && amount <= 0) return;
    entries.push({
      id: `todo-shopping-${s.id}`,
      category: 'shopping',
      categoryLabel: '購物',
      title: (s.cat || '').trim() || `購物項目 #${idx + 1}`,
      subtitle: (s.desc || '').trim(),
      amount,
      currency: normalizeCurrencyCode(s.currency),
    });
  });
  return entries;
}

/**
 * 判斷整份旅遊手冊是否至少有一筆填寫了金額的項目（含待買購物預估金額），決定唯讀預覽是否顯示費用統計章節
 */
export function hasAnyExpenseData(
  data: Pick<TravelGuideData, 'tripType' | 'flights' | 'hotels' | 'shopping' | 'docs'>
): boolean {
  if (collectGuideExpenses(data).length > 0) return true;
  return (data.shopping || []).some((s) => parseExpenseAmount(s.amount) > 0);
}
