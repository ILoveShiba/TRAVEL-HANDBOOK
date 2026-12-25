export interface CollaboratorEntry {
  userId: string;
  name: string;
  role: 'member' | 'guest';
  joinedAt: string;
  lastActiveAt: string;
}

export type TripType = 'international' | 'domestic';

export type HandbookThemeId =
  | 'classic'
  | 'alpine'
  | 'paris'
  | 'gundam'
  | 'champagne'
  | 'rose'
  | 'peach';

export type CurrencyCode =
  | 'TWD'
  | 'JPY'
  | 'KRW'
  | 'CNY'
  | 'EUR'
  | 'USD'
  | 'VND'
  | 'HKD'
  | 'THB'
  | 'SGD'
  | 'GBP'
  | 'AUD';

export type ExchangeRateMode = 'spot' | 'cash';

export interface ProjectMeta {
  id: string;
  title: string;
  tripType?: TripType;
  handbookTheme?: HandbookThemeId;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  cover: string;
  createdAt?: string;
  updatedAt?: string;
  companions?: string;
  ownerId?: string;
  ownerName?: string;
  isCoEditing?: boolean;
  isSharedWithMe?: boolean;
  roomId?: string;
  publicShareId?: string;
  collaborators?: CollaboratorEntry[];
}

export interface TrashProjectEntry {
  project: ProjectMeta;
  guideData: TravelGuideData;
  deletedAt: string; // ISO String (移入暫存檔時間)
  expiresAt: string; // ISO String (10 天後自動永久刪除時間)
}

export interface FlightItem {
  id: string;
  direction?: 'outbound' | 'inbound'; // 去程 ('outbound') 或 回程 ('inbound')
  type: string;      // 例："去程航班" | "回程航班" | "轉機 / 國內線"
  time: string;      // 例："2026/11/20(五) 08:30 > 12:35"
  date?: string;     // YYYY-MM-DD (點選日曆)
  depTime?: string;  // HH:mm (出發時間)
  arrTime?: string;  // HH:mm (抵達時間)
  flightNo: string;  // 例："JX800 星宇航空"
  dep: string;       // 例："桃園機場 T1"
  arr: string;       // 例："成田機場 T2"
  amount?: string;   // 選填金額（字串保留輸入精度）
  currency?: CurrencyCode; // 幣別，預設 'TWD'
}

export interface HotelInfo {
  id: string;
  checkIn: string;   // YYYY-MM-DD
  checkOut: string;  // YYYY-MM-DD
  name: string;
  engName?: string;
  address: string;
  trans: string;
  amount?: string;
  currency?: CurrencyCode;
}

export interface SpotItem {
  id: string;
  time: string;              // 例："14:00 - 16:00"
  spot: string;              // 景點名稱
  enableMapLink?: boolean;   // 是否啟用自動轉 Google Maps 景點連結
  trans: string;             // 交通形式說明
  routeUrl: string;          // Google Maps Direction URL
  routeOrigin?: string;      // 路線導航起點文字（供預覽頁顯示「從(起點)到(終點)」）
  routeDestination?: string; // 路線導航終點文字
  note: string;              // 備註說明
}

export interface DayPlan {
  id: string;
  dayNumber: number;
  title: string;     // 例："Day 1 (08/15 六)｜抵達東京．銀座探索"
  spots: SpotItem[];
}

export interface ShoppingItem {
  id: string;
  cat: string;       // 採買類別 / 品項
  desc: string;      // 購買地點與退稅提醒
  amount?: string;
  currency?: CurrencyCode;
  purchased?: boolean; // 是否已購買
}

export interface CouponItem {
  id: string;
  title: string;
  url: string;
  desc: string;
}

export interface DocItem {
  id: string;
  title: string;
  note: string;
  linkUrl: string;   // Google Drive 憑證或雲端 PDF 連結
  amount?: string;
  currency?: CurrencyCode;
}

export interface TravelGuideData {
  // 雲端與手冊基礎設定
  firebaseDbUrl: string;
  firebaseRoomId: string;
  tripType?: TripType; // 'international' (國外旅遊，預設) | 'domestic' (國內旅遊)
  guideTitle: string;
  guideSubtitle: string;
  guideSummary: string;
  companions?: string; // 1. 旅行夥伴
  startDate?: string; // YYYY-MM-DD
  endDate?: string;   // YYYY-MM-DD
  coverUrl?: string;

  // 多航段航班清單（支援動態新增/刪除）
  flights: FlightItem[];

  // 向下相容舊版雙程欄位
  flightInTime: string;
  flightInNo: string;
  flightInDep: string;
  flightInArr: string;
  flightOutTime: string;
  flightOutNo: string;
  flightOutDep: string;
  flightOutArr: string;

  // 各大模組集合
  hotels: HotelInfo[];
  days: DayPlan[];
  shopping: ShoppingItem[];
  coupons: CouponItem[];
  docs: DocItem[];

  // 7. 備註（純文字章節）
  generalNote?: string;

  // 8. 費用統計設定（預設新台幣 TWD + 台銀即期/現金賣出）
  expenseTargetCurrency?: CurrencyCode;
  expenseRateMode?: ExchangeRateMode;

  // 9. 每本手冊獨立版面主題（預設 classic 原版）
  handbookTheme?: HandbookThemeId;

  // 共編擁有者、共編開關與共編人清單
  ownerId?: string;
  ownerName?: string;
  isCoEditing?: boolean;
  publicShareId?: string;
  collaborators?: CollaboratorEntry[];
  kickedCollaboratorIds?: string[];

  // 構建與時間識別
  createdAt?: string; // ISO String
  buildTime?: string; // ISO String
}
