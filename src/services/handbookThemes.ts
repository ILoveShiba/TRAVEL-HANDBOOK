import { HandbookThemeId } from '../types/guide';
import { ExpenseCategoryKey } from './exchangeRates';

export interface HandbookThemeConfig {
  id: HandbookThemeId;
  name: string;
  shortName: string;
  icon: string;
  desc: string;
  isLiterary: boolean;
  swatches: string[];
  /** 圓餅圖與類別色條專用四色（交通 / 飯店 / 購物 / 票券） */
  chartColors: Record<ExpenseCategoryKey, string>;
  /** 預覽頂部列背景與標題文字色 */
  topbarBg: string;
  topbarTitleColor: string;
  topbarBorderColor: string;
  /** 全站左側選單、大廳與編輯頁色系 */
  sidebarBg: string;
  sidebarBorder: string;
  sidebarTitleColor: string;
  sidebarActiveBg: string;
  sidebarActiveText: string;
  sidebarNewBtnBg: string;
  headerTopBg: string;
  headerBannerBg: string;
  headerBannerTitle: string;
  headerAccentBorder: string;
  primaryBtnBg: string;
  primaryBtnText: string;
}

export const HANDBOOK_THEMES: HandbookThemeConfig[] = [
  {
    id: 'classic',
    name: '經典原版',
    shortName: '經典原版',
    icon: '🏛️',
    desc: '石板藍手風琴與滿版深色封面（預設）',
    isLiterary: false,
    swatches: ['#0f172a', '#3e4f63', '#c86d51', '#f7f6f3'],
    chartColors: {
      transport: '#3b82f6',
      hotel: '#c86d51',
      shopping: '#10b981',
      ticket: '#8b5cf6',
    },
    topbarBg: '#0f172a',
    topbarTitleColor: '#f4d068',
    topbarBorderColor: '#1e293b',
    sidebarBg: '#0f172a',
    sidebarBorder: '#1e293b',
    sidebarTitleColor: '#f4d068',
    sidebarActiveBg: '#c86d51',
    sidebarActiveText: '#ffffff',
    sidebarNewBtnBg: '#2563eb',
    headerTopBg: '#0f172a',
    headerBannerBg: 'linear-gradient(90deg, #0d1b2a 0%, #1b263b 50%, #0d1b2a 100%)',
    headerBannerTitle: '#f4d068',
    headerAccentBorder: '#1e293b',
    primaryBtnBg: '#c86d51',
    primaryBtnText: '#ffffff',
  },
  {
    id: 'alpine',
    name: '雪嶺雲海藍棕',
    shortName: '雪嶺藍棕',
    icon: '🏔️',
    desc: '深山脊藍 × 雲海 × 暖木屋',
    isLiterary: true,
    swatches: ['#4C94BC', '#BC8565', '#38516D', '#D9E3E8', '#698FB3'],
    chartColors: {
      transport: '#38516D',
      hotel: '#BC8565',
      shopping: '#4C94BC',
      ticket: '#698FB3',
    },
    topbarBg: 'linear-gradient(90deg, #38516D 0%, #4C94BC 76%, #698FB3 100%)',
    topbarTitleColor: '#ffffff',
    topbarBorderColor: '#BC8565',
    sidebarBg: '#2b4158',
    sidebarBorder: '#3f5a76',
    sidebarTitleColor: '#f5dfc7',
    sidebarActiveBg: '#BC8565',
    sidebarActiveText: '#ffffff',
    sidebarNewBtnBg: '#4C94BC',
    headerTopBg: 'linear-gradient(90deg, #2b4158 0%, #38516D 68%, #4C94BC 100%)',
    headerBannerBg: 'linear-gradient(90deg, #38516D 0%, #4C94BC 76%, #698FB3 100%)',
    headerBannerTitle: '#ffffff',
    headerAccentBorder: '#BC8565',
    primaryBtnBg: '#BC8565',
    primaryBtnText: '#ffffff',
  },
  {
    id: 'frost',
    name: '冬日微光霜青',
    shortName: '冬日霜青',
    icon: '❄️',
    desc: '霧湖水青 × 霜雪白 × 燭光奶杏',
    isLiterary: true,
    swatches: ['#FCFEFC', '#9BB7B7', '#D8DDDF', '#F9E8D6', '#9CABAF'],
    chartColors: {
      transport: '#7c9b9b',
      hotel: '#d9b693',
      shopping: '#9BB7B7',
      ticket: '#9CABAF',
    },
    topbarBg: 'linear-gradient(90deg, #7f9b9d 0%, #9BB7B7 60%, #9CABAF 100%)',
    topbarTitleColor: '#FCFEFC',
    topbarBorderColor: '#F9E8D6',
    sidebarBg: '#557173',
    sidebarBorder: '#6f8d8f',
    sidebarTitleColor: '#F9E8D6',
    sidebarActiveBg: '#F9E8D6',
    sidebarActiveText: '#324447',
    sidebarNewBtnBg: '#7d9e9e',
    headerTopBg: 'linear-gradient(90deg, #627e80 0%, #7f9b9d 55%, #9CABAF 100%)',
    headerBannerBg: 'linear-gradient(90deg, #7f9b9d 0%, #9BB7B7 60%, #9CABAF 100%)',
    headerBannerTitle: '#FCFEFC',
    headerAccentBorder: '#F9E8D6',
    primaryBtnBg: '#7c9b9b',
    primaryBtnText: '#FCFEFC',
  },
  {
    id: 'paris',
    name: '巴黎春櫻晴藍',
    shortName: '春櫻晴藍',
    icon: '🌸',
    desc: '晴空粉藍 × 乾燥玫瑰 × 薰衣草霧',
    isLiterary: true,
    swatches: ['#91BADA', '#C7A8B0', '#A8B8C8', '#D8C0C0', '#D9D8E8'],
    chartColors: {
      transport: '#7ea8cc',
      hotel: '#C7A8B0',
      shopping: '#91BADA',
      ticket: '#A8B8C8',
    },
    topbarBg: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
    topbarTitleColor: '#ffffff',
    topbarBorderColor: '#D9D8E8',
    sidebarBg: '#537394',
    sidebarBorder: '#7290ae',
    sidebarTitleColor: '#f7e4e8',
    sidebarActiveBg: '#C7A8B0',
    sidebarActiveText: '#ffffff',
    sidebarNewBtnBg: '#7ea8cc',
    headerTopBg: 'linear-gradient(90deg, #6b97bd 0%, #91BADA 52%, #C7A8B0 100%)',
    headerBannerBg: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
    headerBannerTitle: '#ffffff',
    headerAccentBorder: '#D9D8E8',
    primaryBtnBg: '#C7A8B0',
    primaryBtnText: '#ffffff',
  },
  {
    id: 'gundam',
    name: '鋼彈聯邦三色',
    shortName: '鋼彈配色',
    icon: '🤖',
    desc: '裝甲冷白 × 聯邦深藍 × 核心赤紅 × 天線金',
    isLiterary: true,
    swatches: ['#1B4B8A', '#C83737', '#E5A91A', '#F5F7FA', '#5B6B7C'],
    chartColors: {
      transport: '#1B4B8A',
      hotel: '#C83737',
      shopping: '#2F6FB8',
      ticket: '#D99B16',
    },
    topbarBg: 'linear-gradient(90deg, #163A6B 0%, #1F559C 62%, #2B6CB0 100%)',
    topbarTitleColor: '#ffffff',
    topbarBorderColor: '#E5A91A',
    sidebarBg: '#17345C',
    sidebarBorder: '#2C5282',
    sidebarTitleColor: '#F7D154',
    sidebarActiveBg: '#C83737',
    sidebarActiveText: '#ffffff',
    sidebarNewBtnBg: '#2563B0',
    headerTopBg: 'linear-gradient(90deg, #14325B 0%, #1B4B8A 65%, #2B6CB0 100%)',
    headerBannerBg: 'linear-gradient(90deg, #163A6B 0%, #1F559C 62%, #2B6CB0 100%)',
    headerBannerTitle: '#ffffff',
    headerAccentBorder: '#E5A91A',
    primaryBtnBg: '#C83737',
    primaryBtnText: '#ffffff',
  },
  {
    id: 'champagne',
    name: '深古銅香檳',
    shortName: '深古銅香檳',
    icon: '🥂',
    desc: '深暖古銅 × 拉絲香檳金 × 絲綢象牙紙',
    isLiterary: true,
    swatches: ['#2E2620', '#7C6751', '#B6986A', '#D5BC91', '#FAF8F4'],
    chartColors: {
      transport: '#3D332B',
      hotel: '#B6986A',
      shopping: '#8F7656',
      ticket: '#D4BE98',
    },
    topbarBg: 'linear-gradient(95deg, #2E2620 0%, #4A3D33 56%, #7C6751 100%)',
    topbarTitleColor: '#F5E7CE',
    topbarBorderColor: '#D5BC91',
    sidebarBg: '#2A231E',
    sidebarBorder: '#463A30',
    sidebarTitleColor: '#F5E7CE',
    sidebarActiveBg: '#B6986A',
    sidebarActiveText: '#ffffff',
    sidebarNewBtnBg: '#8F7656',
    headerTopBg: 'linear-gradient(95deg, #261F1A 0%, #3E332B 58%, #6D5A47 100%)',
    headerBannerBg: 'linear-gradient(95deg, #2E2620 0%, #4A3D33 56%, #7C6751 100%)',
    headerBannerTitle: '#F5E7CE',
    headerAccentBorder: '#D5BC91',
    primaryBtnBg: '#B6986A',
    primaryBtnText: '#ffffff',
  },
];

export function normalizeHandbookTheme(raw?: string | null): HandbookThemeId {
  if (
    raw === 'alpine' ||
    raw === 'frost' ||
    raw === 'paris' ||
    raw === 'gundam' ||
    raw === 'champagne'
  ) {
    return raw;
  }
  return 'classic';
}

export function getHandbookThemeConfig(theme?: string | null): HandbookThemeConfig {
  const id = normalizeHandbookTheme(theme);
  return HANDBOOK_THEMES.find((t) => t.id === id) || HANDBOOK_THEMES[0];
}
