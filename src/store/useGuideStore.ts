import { create } from 'zustand';
import {
  ProjectMeta,
  CollaboratorEntry,
  TrashProjectEntry,
  TravelGuideData,
  FlightItem,
  SpotItem,
  HotelInfo,
  DayPlan,
  ShoppingItem,
  CouponItem,
  DocItem,
  HandbookThemeId,
} from '../types/guide';
import {
  useAuthStore,
  resolveEffectiveHubFirebaseConfig,
} from './useAuthStore';
import { getFirebaseDbUrl } from '../services/envConfig';
import {
  syncProjectToLocalFolder,
  moveProjectFileToLocalTrash,
  removeProjectFileFromLocalTrash,
} from '../services/localFolderSync';
import {
  pushEntireHubToFirebase,
  pullEntireHubFromFirebase,
} from '../services/hubCloudSync';
import { publishPublicReadOnlyGuide } from '../services/publicShare';
import { checkGoogleAccountAccess } from '../services/whitelistService';
import {
  fetchCloudUserPreferences,
  saveCloudUserAppTheme,
  sanitizeHandbookThemeId,
} from '../services/userPreferences';
import { showAppAlert } from './useDialogStore';

export const HUB_STORAGE_KEY = 'travel_projects_list';
export const GUIDE_PREFIX = 'guide_data_';
export const TRASH_STORAGE_PREFIX = 'travel_projects_trash_';
export const SAMPLE_AUTO_ARCHIVED_PREFIX = 'sample_auto_archived_';
export const APP_THEME_STORAGE_KEY = 'app_global_handbook_theme_v1';
export const APP_THEME_USER_PREFIX = 'app_handbook_theme_';
export const APP_THEME_UPDATED_AT_PREFIX = 'app_handbook_theme_updated_at_';

function readUserLocalTheme(userId?: string | null): HandbookThemeId | null {
  if (!userId) return null;
  try {
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(APP_THEME_USER_PREFIX + userId)
        : null;
    return sanitizeHandbookThemeId(raw);
  } catch {
    return null;
  }
}

function readUserLocalThemeUpdatedAt(userId?: string | null): string {
  if (!userId) return '';
  try {
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(APP_THEME_UPDATED_AT_PREFIX + userId)
        : null;
    return raw ? raw.trim() : '';
  } catch {
    return '';
  }
}

function readLegacyGlobalTheme(): HandbookThemeId | null {
  try {
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(APP_THEME_STORAGE_KEY)
        : null;
    return sanitizeHandbookThemeId(raw);
  } catch {
    return null;
  }
}

function loadSavedAppThemeForUser(userId?: string | null): HandbookThemeId {
  const userTheme = readUserLocalTheme(userId);
  if (userTheme) return userTheme;
  const legacyTheme = readLegacyGlobalTheme();
  if (legacyTheme) return legacyTheme;
  return 'classic';
}
export const TRASH_RETENTION_DAYS = 10;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'id_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function formatLocalTimestamp14(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}${hh}${min}${ss}`;
}

/**
 * 產生 `YYYYMMDDHHMMSS` ＋ 6 碼高辨識度大寫英數亂數（例：20261213120615A7K9M2）
 */
export function generateShortTripCode(existingIds: string[] = []): string {
  const existingSet = new Set(existingIds.map((id) => id.toLowerCase()));
  const ts = formatLocalTimestamp14();
  for (let attempt = 0; attempt < 50; attempt++) {
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      const idx = Math.floor(Math.random() * ROOM_CODE_CHARS.length);
      suffix += ROOM_CODE_CHARS[idx];
    }
    const candidate = `${ts}${suffix}`;
    if (!existingSet.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  const fallbackRand = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X');
  return `${ts}${fallbackRand}`;
}

/**
 * 嘗試從專案 ID 推回建立時間（支援新版 YYYYMMDDHHMMSS+6碼 與舊版 trip_<ms>）
 */
export function inferCreatedAtFromProjectId(projectId?: string): string {
  const clean = (projectId || '').trim();
  if (!clean) return '';
  const m14 = clean.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})[A-Za-z0-9]{6}$/);
  if (m14) {
    const d = new Date(
      Number(m14[1]),
      Number(m14[2]) - 1,
      Number(m14[3]),
      Number(m14[4]),
      Number(m14[5]),
      Number(m14[6])
    );
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  const mLegacy = clean.match(/^trip_(\d{13})/i);
  if (mLegacy) {
    const d = new Date(Number(mLegacy[1]));
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  return '';
}

/**
 * 匯入 JSON 時過濾掉所有連線、擁有者權限、共編與公開分享中繼資料，僅保留純旅程內容欄位
 */
export function extractTripContentOnlyFromJSON(
  raw: Partial<TravelGuideData>
): Partial<TravelGuideData> {
  if (!raw || typeof raw !== 'object') return {};
  const {
    firebaseDbUrl: _fbUrl,
    firebaseRoomId: _roomId,
    ownerId: _ownerId,
    ownerName: _ownerName,
    isCoEditing: _isCoEditing,
    publicShareId: _publicShareId,
    collaborators: _collaborators,
    kickedCollaboratorIds: _kicked,
    createdAt: _createdAt,
    buildTime: _buildTime,
    ...tripContentOnly
  } = raw;
  return tripContentOnly;
}

export function isLegacyLongTripId(roomId?: string): boolean {
  if (!roomId) return true;
  return /^trip_\d{10,}/i.test(roomId.trim());
}

export function upsertCollaboratorEntry(
  list: CollaboratorEntry[] | undefined,
  entry: { userId: string; name: string; role: 'member' | 'guest' },
  ownerId?: string,
  ownerName?: string
): CollaboratorEntry[] {
  const current = Array.isArray(list) ? [...list] : [];
  // 不將房間主人自己列入「共編人清單」
  if (
    (ownerId && entry.userId === ownerId) ||
    (ownerName && entry.name.trim().toLowerCase() === ownerName.trim().toLowerCase() && entry.role !== 'guest')
  ) {
    return current;
  }
  const nowIso = new Date().toISOString();
  const cleanName = entry.name.trim() || '旅伴';
  const matchKey = `${entry.role}:${cleanName.toLowerCase()}`;
  const idx = current.findIndex(
    (c) =>
      c.userId === entry.userId ||
      `${c.role}:${(c.name || '').trim().toLowerCase()}` === matchKey
  );
  if (idx !== -1) {
    current[idx] = {
      ...current[idx],
      userId: entry.userId,
      name: cleanName,
      role: entry.role,
      lastActiveAt: nowIso,
    };
  } else {
    current.push({
      userId: entry.userId,
      name: cleanName,
      role: entry.role,
      joinedAt: nowIso,
      lastActiveAt: nowIso,
    });
  }
  return current;
}

function getActiveUserId(): string {
  return useAuthStore.getState().currentUser?.userId || 'guest';
}

function getHubKeyForUser(userId: string): string {
  return `${HUB_STORAGE_KEY}_${userId}`;
}

function getGuideKeyForUser(userId: string, projectId: string): string {
  return `${GUIDE_PREFIX}${userId}_${projectId}`;
}

function getTrashKeyForUser(userId: string): string {
  return `${TRASH_STORAGE_PREFIX}${userId}`;
}

/**
 * 載入該使用者的「刪除暫存區」專案清單，並自動清除已放滿 10 天的過期專案
 */
function loadAndPurgeUserTrash(userId: string): TrashProjectEntry[] {
  const trashKey = getTrashKeyForUser(userId);
  const raw = safeGetStorage(trashKey);
  if (!raw) return [];
  try {
    const parsed: TrashProjectEntry[] = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    const valid = parsed.filter((item) => {
      if (!item || !item.project) return false;
      const exp = item.expiresAt ? new Date(item.expiresAt).getTime() : 0;
      const del = item.deletedAt ? new Date(item.deletedAt).getTime() : 0;
      const isExpired = (exp && now >= exp) || (del && now - del >= TRASH_RETENTION_MS);
      if (isExpired) {
        if (!item.project.isSharedWithMe && (item.project.isCoEditing || item.guideData?.isCoEditing)) {
          const roomId = item.project.roomId || item.guideData?.firebaseRoomId || item.project.id;
          permanentlyRemoveSharedRoomByOwner(roomId, getGlobalFirebaseUrlForUser(userId));
        }
        return false;
      }
      return true;
    });
    if (valid.length !== parsed.length) {
      safeSetStorage(trashKey, JSON.stringify(valid));
    }
    return valid;
  } catch {
    return [];
  }
}

function getGlobalFirebaseUrlForUser(_userId: string): string {
  // 全站統一連線管理者單一 Firebase，不在專案快照中寫入或暴露資料庫網址
  return '';
}

function getSharedRoomEndpointUrl(roomId: string, _customBaseUrl?: string): string {
  const base = getFirebaseDbUrl();
  if (!base) return '';
  return `${base}shared_rooms/${encodeURIComponent(roomId.trim())}.json`;
}

export function isUserInKickedList(
  kickedList: unknown,
  userId?: string | null,
  username?: string | null,
  email?: string | null
): boolean {
  if (!Array.isArray(kickedList) || kickedList.length === 0) return false;
  const normalizedSet = new Set(
    kickedList
      .map((item) => String(item || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const candidates = [userId, username, email]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
  return candidates.some((c) => normalizedSet.has(c));
}

function clearPendingPublicGuidePushTimer(): void {
  try {
    if ((window as any).__publicGuidePushTimer) {
      clearTimeout((window as any).__publicGuidePushTimer);
      (window as any).__publicGuidePushTimer = null;
    }
  } catch {}
}

function stripRoomParamFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
  } catch {}
}

/**
 * 情境 A2：當專案主人主動點擊關閉共同編輯開關時，
 * 立即向 Firebase /shared_rooms/<roomId>.json 寫入 closedByOwner: true（同時標記 deletedByOwner: true），
 * 讓所有線上共編旅伴與訪客自動結束共編並從大廳移除卡片，且不影響已發佈的 /public_guides/ 唯讀連結
 */
async function markSharedRoomClosedByOwner(
  roomId: string,
  ownerId: string,
  ownerName: string,
  customBaseUrl?: string
): Promise<void> {
  if (!roomId || !roomId.trim()) return;
  try {
    const endpoint = getSharedRoomEndpointUrl(roomId, customBaseUrl);
    if (!endpoint) return;
    await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        closedByOwner: true,
        deletedByOwner: true,
        closedAt: new Date().toISOString(),
        ownerId,
        ownerName,
      }),
    });
  } catch {}
}

/**
 * 情境 A：當專案主人將已開啟共編的專案移至刪除暫存區時，
 * 立即向 Firebase /shared_rooms/<roomId>.json 寫入 deletedByOwner: true
 */
async function markSharedRoomDeletedByOwner(
  roomId: string,
  ownerId: string,
  ownerName: string,
  customBaseUrl?: string
): Promise<void> {
  if (!roomId || !roomId.trim()) return;
  try {
    const endpoint = getSharedRoomEndpointUrl(roomId, customBaseUrl);
    await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deletedByOwner: true,
        deletedAt: new Date().toISOString(),
        ownerId,
        ownerName,
      }),
    });
  } catch {}
}

/**
 * 情境 B：當專案主人從刪除暫存區還原共編專案時，重新將完整行程推播回 /shared_rooms/<roomId>.json
 */
async function restoreSharedRoomByOwner(
  roomId: string,
  guideData: TravelGuideData,
  ownerId: string,
  ownerName: string,
  customBaseUrl?: string
): Promise<void> {
  if (!roomId || !roomId.trim()) return;
  try {
    const endpoint = getSharedRoomEndpointUrl(roomId, customBaseUrl);
    const nowIso = new Date().toISOString();
    const sanitizedState = {
      ...guideData,
      firebaseDbUrl: '',
      isCoEditing: true,
      ownerId: guideData.ownerId || ownerId,
      ownerName: guideData.ownerName || ownerName,
    };
    await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        state: sanitizedState,
        updatedAt: nowIso,
        updatedBy: ownerName,
      }),
    });
  } catch {}
}

/**
 * 情境 C：當專案主人執行「永久刪除」、「清空暫存區」或「10 天到期自動清理」時，
 * 徹底從 Firebase /shared_rooms/<roomId>.json 抹除該共編房間節點
 */
async function permanentlyRemoveSharedRoomByOwner(
  roomId: string,
  customBaseUrl?: string
): Promise<void> {
  if (!roomId || !roomId.trim()) return;
  try {
    const endpoint = getSharedRoomEndpointUrl(roomId, customBaseUrl);
    await fetch(endpoint, { method: 'DELETE' });
  } catch {}
}

export const SAMPLE_PROJECT_IDS = new Set([
  'tokyo-2026',
  'sapporo-2026',
  'hcmc-2026',
  'seoul-2026',
]);

export function isSampleProjectId(projectId: string): boolean {
  return SAMPLE_PROJECT_IDS.has(projectId);
}

/**
 * 取消「有自建專案時自動清除 3 個範例專案」機制，
 * 並確保清單內若包含 3 個範例專案時，其標題前方皆帶有「(範例)」前綴字樣。
 */
function purgeSampleProjectsIfHasCustomProjects(
  userId: string,
  projects: ProjectMeta[]
): ProjectMeta[] {
  let updated = false;
  // 清除任何早期殘留、從未按儲存編碼的未建立草稿（draft_* 且無 roomId）
  const withoutGhostDrafts = projects.filter((p) => {
    const isGhost = Boolean(p && p.id && p.id.startsWith('draft_') && !(p.roomId || '').trim());
    if (isGhost) updated = true;
    return !isGhost;
  });
  const normalized = withoutGhostDrafts.map((p) => {
    let nextP = p;
    const gKey = getGuideKeyForUser(userId, p.id);
    const gRaw = safeGetStorage(gKey);
    let parsedGuideCache: Partial<TravelGuideData> | null = null;
    if (gRaw) {
      try {
        parsedGuideCache = JSON.parse(gRaw);
      } catch {}
    }

    if (parsedGuideCache && p.companions === undefined && typeof parsedGuideCache.companions === 'string') {
      nextP = { ...nextP, companions: parsedGuideCache.companions.trim() };
      updated = true;
    }

    // 自動補齊舊專案缺少的建立時間與修改時間
    if (!nextP.createdAt) {
      const inferredCreated =
        parsedGuideCache?.createdAt ||
        inferCreatedAtFromProjectId(nextP.id) ||
        nextP.updatedAt ||
        parsedGuideCache?.buildTime ||
        '';
      if (inferredCreated) {
        nextP = { ...nextP, createdAt: inferredCreated };
        updated = true;
      }
    }
    if (!nextP.updatedAt) {
      const inferredUpdated =
        parsedGuideCache?.buildTime ||
        nextP.createdAt ||
        inferCreatedAtFromProjectId(nextP.id) ||
        '';
      if (inferredUpdated) {
        nextP = { ...nextP, updatedAt: inferredUpdated };
        updated = true;
      }
    }

    if (isSampleProjectId(nextP.id) && nextP.title && !nextP.title.startsWith('(範例)')) {
      updated = true;
      const newTitle = `(範例) ${nextP.title}`;
      if (gRaw) {
        try {
          const parsedGuide = JSON.parse(gRaw);
          if (parsedGuide.guideTitle && !String(parsedGuide.guideTitle).startsWith('(範例)')) {
            parsedGuide.guideTitle = `(範例) ${parsedGuide.guideTitle}`;
            safeSetStorage(gKey, JSON.stringify(parsedGuide));
          }
        } catch {}
      }
      return { ...nextP, title: newTitle };
    }
    return nextP;
  });

  if (updated) {
    safeSetStorage(getHubKeyForUser(userId), JSON.stringify(normalized));
  }
  return normalized;
}

export const DEFAULT_PROJECTS: ProjectMeta[] = [
  {
    id: 'tokyo-2026',
    title: '(範例) 東京 5 日風格隨身手冊',
    tripType: 'international',
    startDate: '2026-11-20',
    endDate: '2026-11-24',
    companions: 'Anna、Charles',
    createdAt: '2026-10-01T09:00:00.000Z',
    updatedAt: '2026-10-15T14:30:00.000Z',
    cover:
      'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=600&q=80',
  },
  {
    id: 'sapporo-2026',
    title: '(範例) 北海道秋日散策',
    tripType: 'international',
    startDate: '2026-12-08',
    endDate: '2026-12-12',
    companions: 'Anna、Charles',
    createdAt: '2026-10-05T10:20:00.000Z',
    updatedAt: '2026-10-18T16:15:00.000Z',
    cover:
      'https://images.unsplash.com/photo-1542051841857-5f90071e7989?auto=format&fit=crop&w=600&q=80',
  },
  {
    id: 'hcmc-2026',
    title: '(範例) 胡志明市城市漫遊',
    tripType: 'international',
    startDate: '2026-04-30',
    endDate: '2026-05-03',
    companions: 'Anna、Charles',
    createdAt: '2026-03-10T08:40:00.000Z',
    updatedAt: '2026-03-22T11:50:00.000Z',
    cover:
      'https://images.unsplash.com/photo-1583417319070-4a69db38a482?auto=format&fit=crop&w=600&q=80',
  },
  {
    id: 'seoul-2026',
    title: '(範例) 首爾聖水洞咖啡與花漾散策 4 日手冊',
    tripType: 'international',
    startDate: '2027-04-08',
    endDate: '2027-04-11',
    companions: '小安',
    createdAt: '2026-12-25T15:50:00.000Z',
    updatedAt: '2026-12-25T15:50:00.000Z',
    cover:
      'https://images.unsplash.com/photo-1522383225653-ed111181a951?auto=format&fit=crop&w=900&q=80',
  },
];

export const DEFAULT_SAMPLE_DATA: TravelGuideData = {
  firebaseDbUrl: '',
  firebaseRoomId: 'tokyo-2026',
  tripType: 'international',
  guideTitle: '(範例) 東京 5 日風格隨身手冊',
  guideSubtitle: '東京深秋漫步 ｜ 11/20 (五) － 11/24 (二)',
  guideSummary:
    '• 精選東京市區與近郊楓葉名所，結合米其林星級拉麵、百年壽喜燒與銀座精品逛街路線。\n• 所有景點皆已綁定 Google Maps 導航與乘換案內路線。\n• 入境前請確認已完成 Visit Japan Web 登錄並截圖 QR Code。',
  companions: 'Anna、Charles',
  startDate: '2026-11-20',
  endDate: '2026-11-24',
  coverUrl:
    'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=600&q=80',
  flights: [
    {
      id: 'flight-in-1',
      direction: 'outbound',
      type: '去程航班',
      date: '2026-11-20',
      depTime: '08:30',
      arrTime: '12:35',
      time: '2026/11/20(五) 08:30 > 12:35',
      flightNo: 'JX800 星宇航空',
      dep: '桃園機場 T1',
      arr: '成田機場 T2',
      amount: '8200',
      currency: 'TWD',
    },
    {
      id: 'flight-out-1',
      direction: 'inbound',
      type: '回程航班',
      date: '2026-11-24',
      depTime: '14:10',
      arrTime: '17:15',
      time: '2026/11/24(二) 14:10 > 17:15',
      flightNo: 'JX801 星宇航空',
      dep: '成田機場 T2',
      arr: '桃園機場 T1',
      amount: '7600',
      currency: 'TWD',
    },
  ],
  flightInTime: '2026/11/20(五) 08:30 > 12:35',
  flightInNo: 'JX800 星宇航空',
  flightInDep: '桃園機場 T1',
  flightInArr: '成田機場 T2',
  flightOutTime: '2026/11/24(二) 14:10 > 17:15',
  flightOutNo: 'JX801 星宇航空',
  flightOutDep: '成田機場 T2',
  flightOutArr: '桃園機場 T1',
  hotels: [
    {
      id: 'hotel-1',
      checkIn: '2026-11-20',
      checkOut: '2026-11-22',
      name: '銀座三井花園飯店',
      engName: 'Mitsui Garden Hotel Ginza Premier',
      address: '東京都中央區銀座 8-13-1',
      trans: '成田機場搭乘 Skyliner 至上野站，轉乘銀座線至「新橋站」1號出口步行 4 分鐘',
      amount: '64000',
      currency: 'JPY',
    },
    {
      id: 'hotel-2',
      checkIn: '2026-11-22',
      checkOut: '2026-11-24',
      name: '澀谷東急卓越大飯店',
      engName: 'Shibuya Excel Hotel Tokyu',
      address: '東京都澀谷區道玄坂 1-12-2',
      trans: 'JR / 東京Metro「澀谷站」直結，步行 2 分鐘即達飯店大廳',
      amount: '72000',
      currency: 'JPY',
    },
  ],
  days: [
    {
      id: 'day-1',
      dayNumber: 1,
      title: 'Day 1 (11/20 五)｜抵達東京．銀座建築與百年洋食探索',
      spots: [
        {
          id: 'spot-101',
          time: '12:35 - 14:30',
          spot: '成田國際機場 第二航廈',
          enableMapLink: true,
          trans: '搭乘京成電鐵 Skyliner 特急 (約 41 分鐘直達上野)',
          routeUrl:
            'https://www.google.com/maps/dir/%E6%88%90%E7%94%B0%E5%9C%8B%E9%9A%9B%E6%A9%9F%E5%A0%B4/%E9%8A%80%E5%BA%A7%E4%B8%89%E4%BA%95%E8%8A%B1%E5%9C%92%E9%A3%AF%E5%BA%97',
          note: '領取 Suica 與兌換 JR 東京廣域周遊券，先至飯店寄放行李。',
        },
        {
          id: 'spot-102',
          time: '15:30 - 18:00',
          spot: 'GINZA SIX 銀座六丁目',
          enableMapLink: true,
          trans: '自飯店步行約 6 分鐘',
          routeUrl:
            'https://www.google.com/maps/dir/%E9%8A%80%E5%BA%A7%E4%B8%89%E4%BA%95%E8%8A%B1%E5%9C%92%E9%A3%AF%E5%BA%97/GINZA+SIX',
          note: '逛蔦屋書店、頂樓空中花園俯瞰銀座街景，B2 品嚐中村藤吉抹茶甜點。',
        },
      ],
    },
    {
      id: 'day-2',
      dayNumber: 2,
      title: 'Day 2 (11/21 六)｜淺草雷門下町風情・晴空塔夕陽夜景',
      spots: [
        {
          id: 'spot-201',
          time: '09:30 - 12:00',
          spot: '淺草寺 雷門',
          enableMapLink: true,
          trans: '東京Metro銀座線「銀座站」直達「淺草站」1號出口',
          routeUrl: 'https://www.google.com/maps/dir/%E9%8A%80%E5%BA%A7%E7%AB%99/%E6%B7%BA%E8%8D%89%E5%AF%BA',
          note: '仲見世通品嚐人形燒、淺草炸肉餅，參拜觀音本堂並抽籤。',
        },
        {
          id: 'spot-202',
          time: '14:30 - 18:30',
          spot: '東京晴空塔 Tokyo Skytree',
          enableMapLink: true,
          trans: '經隅田川步道散步前往約 15 分鐘',
          routeUrl:
            'https://www.google.com/maps/dir/%E6%B7%BA%E8%8D%89%E5%AF%BA/%E6%9D%B1%E4%BA%AC%E6%99%B4%E7%A9%BA%E5%A1%94',
          note: '預約 16:00 登上 350m 天望甲板欣賞日落與富士山剪影。',
        },
      ],
    },
  ],
  shopping: [
    {
      id: 'shop-1',
      cat: '合利他命 EX Plus / 第一三共胃腸藥',
      desc: '松本清或大國藥妝（澀谷店 / 銀座店），滿 5,500 日圓出示護照直接免稅 10%。',
      amount: '500',
      currency: 'TWD',
      purchased: true,
    },
    {
      id: 'shop-2',
      cat: 'NY Perfect Cheese 起司奶油脆餅',
      desc: '東京車站一番街或京王百貨新宿店，建議早上 10:30 前購買避免完售。',
      amount: '500',
      currency: 'TWD',
      purchased: false,
    },
    {
      id: 'shop-3',
      cat: '砂糖奶油樹季節限定禮盒',
      desc: '東京車站 JR 改札內伴手禮店，適合返程前補買。',
      amount: '500',
      currency: 'TWD',
      purchased: false,
    },
  ],
  coupons: [
    {
      id: 'coupon-1',
      title: '🐧 唐吉訶德 Don Quijote 免稅 10% + 最高 7% 折價券',
      url: 'https://www.djapanpass.com/coupon/0025120103',
      desc: '• 消費滿 10,000 日圓（未稅）享 10% 免稅 + 5% OFF\n• 結帳時請開啟手機畫面讓店員掃描條碼',
    },
  ],
  docs: [
    {
      id: 'doc-1',
      title: 'Visit Japan Web 入境檢疫與海關申報 QR Code',
      note: '下機後連上機場 Wi-Fi 開啟，或提前截圖備用。',
      linkUrl: 'https://vjw-lp.digital.go.jp/zh-hant/',
    },
    {
      id: 'doc-2',
      title: '東京晴空塔 350m 天望甲板預售電子門票（2 張）',
      note: '預約場次 11/21 16:00，現場掃描 QR Code 直接入場。',
      linkUrl: 'https://www.tokyo-skytree.jp/cn_t/',
      amount: '4200',
      currency: 'JPY',
    },
    {
      id: 'doc-3',
      title: '京成電鐵 Skyliner 單程電子票（2 張）',
      note: '於成田機場 T2 售票機掃描兌換劃位車票。',
      linkUrl: '',
      amount: '4620',
      currency: 'JPY',
    },
  ],
  generalNote: '• 日本電壓為 100V（雙平腳插座），台灣兩孔插頭可直接使用。\n• 緊急聯絡電話：旅外國人急難救助 +81-3-3280-7811。',
  expenseTargetCurrency: 'TWD',
  expenseRateMode: 'spot',
  createdAt: '2026-10-01T09:00:00.000Z',
  buildTime: '2026-10-15T14:30:00.000Z',
};

const SAPPORO_SAMPLE_DATA: TravelGuideData = {
  ...DEFAULT_SAMPLE_DATA,
  firebaseRoomId: 'sapporo-2026',
  tripType: 'international',
  guideTitle: '(範例) 北海道秋日散策',
  guideSubtitle: '札幌・小樽・定山溪 5 日 ｜ 12/08 (二) － 12/12 (六)',
  guideSummary: '• 北海道冬初雪景與湯咖哩、小樽運河硝子工房巡禮。\n• 建議攜帶防滑防水雪靴與保暖發熱衣。',
  startDate: '2026-12-08',
  endDate: '2026-12-12',
  coverUrl:
    'https://images.unsplash.com/photo-1542051841857-5f90071e7989?auto=format&fit=crop&w=600&q=80',
  flights: [
    {
      id: 'flight-sap-1',
      direction: 'outbound',
      type: '去程航班',
      date: '2026-12-08',
      depTime: '08:35',
      arrTime: '13:15',
      time: '2026/12/08(二) 08:35 > 13:15',
      flightNo: 'BR116 長榮航空',
      dep: '桃園機場 T2',
      arr: '新千歲機場',
      amount: '9600',
      currency: 'TWD',
    },
    {
      id: 'flight-sap-2',
      direction: 'inbound',
      type: '回程航班',
      date: '2026-12-12',
      depTime: '15:20',
      arrTime: '19:05',
      time: '2026/12/12(六) 15:20 > 19:05',
      flightNo: 'BR115 長榮航空',
      dep: '新千歲機場',
      arr: '桃園機場 T2',
      amount: '9200',
      currency: 'TWD',
    },
  ],
  flightInTime: '2026/12/08(二) 08:35 > 13:15',
  flightInNo: 'BR116 長榮航空',
  flightInDep: '桃園機場 T2',
  flightInArr: '新千歲機場',
  flightOutTime: '2026/12/12(六) 15:20 > 19:05',
  flightOutNo: 'BR115 長榮航空',
  flightOutDep: '新千歲機場',
  flightOutArr: '桃園機場 T2',
  hotels: [
    {
      id: 'hotel-sap-1',
      checkIn: '2026-12-08',
      checkOut: '2026-12-12',
      name: 'JR Tower 日航札幌飯店',
      engName: 'JR Tower Hotel Nikko Sapporo',
      address: '北海道札幌市中央區北5條西2丁目5番地',
      trans: '新千歲機場搭乘快速 Airport 號 37 分鐘直達「JR 札幌站」東改札口直結',
      amount: '112000',
      currency: 'JPY',
    },
  ],
  days: [
    {
      id: 'day-sap-1',
      dayNumber: 1,
      title: 'Day 1 (12/08 二)｜抵達新千歲．札幌車站與大通公園白色燈樹節',
      spots: [
        {
          id: 'spot-sap-101',
          time: '14:30 - 17:00',
          spot: 'JR 札幌車站 & 白色戀人公園',
          enableMapLink: true,
          trans: '搭乘 JR 快速 Airport 至札幌站轉東西線至宮之澤站',
          routeUrl: 'https://www.google.com/maps/dir/札幌駅/白い恋人パーク',
          note: '參觀巧克力工廠與歐風庭園點燈。',
        },
      ],
    },
  ],
  shopping: [
    {
      id: 'shop-sap-1',
      cat: '六花亭 蘭姆葡萄奶油夾心餅乾',
      desc: '札幌本店或大丸札幌百貨 B1，賞期較短建議返國前 1-2 天採買。',
      amount: '500',
      currency: 'TWD',
      purchased: true,
    },
    {
      id: 'shop-sap-2',
      cat: 'LeTAO 雙層起司蛋糕（小樽本店）',
      desc: '小樽堺町通本店內用或新千歲機場國內線航廈購買冷凍保冷袋裝。',
      amount: '500',
      currency: 'TWD',
      purchased: false,
    },
    {
      id: 'shop-sap-3',
      cat: "ROYCE' 生巧克力（新千歲機場免稅店）",
      desc: '出境安檢後免稅店購買並加購保冷袋，原味與香檳口味最推。',
      amount: '500',
      currency: 'TWD',
      purchased: false,
    },
  ],
  coupons: [
    {
      id: 'coupon-sap-1',
      title: '💊 札幌藥妝 SATUDORA 免稅 10% + 5% OFF 折價券',
      url: 'https://satudora.jp/',
      desc: '• 貍小路商店街門市皆適用，結帳前出示手機條碼即可折抵。',
    },
  ],
  docs: [
    {
      id: 'doc-sap-1',
      title: 'Visit Japan Web 入境檢疫與海關申報 QR Code',
      note: '抵達新千歲機場前先截圖備用。',
      linkUrl: 'https://vjw-lp.digital.go.jp/zh-hant/',
    },
    {
      id: 'doc-sap-2',
      title: '白色戀人公園參觀門票 & 札幌電視塔套票（2 人）',
      note: '電子憑證已存於手機相簿，現場掃碼兌換入場。',
      linkUrl: '',
      amount: '3400',
      currency: 'JPY',
    },
  ],
  generalNote:
    '• 北海道 12 月氣溫約 -5°C ~ 3°C，室內暖氣強建議採「洋蔥式穿搭」並備防滑雪靴。\n• 日本電壓 100V；緊急聯絡電話：台北駐日經濟文化代表處札幌分處 +81-80-1460-2568。',
  expenseTargetCurrency: 'TWD',
  expenseRateMode: 'spot',
  createdAt: '2026-10-05T10:20:00.000Z',
  buildTime: '2026-10-18T16:15:00.000Z',
};

const HCMC_SAMPLE_DATA: TravelGuideData = {
  ...DEFAULT_SAMPLE_DATA,
  firebaseRoomId: 'hcmc-2026',
  tripType: 'international',
  guideTitle: '(範例) 胡志明市城市漫遊',
  guideSubtitle: '法式殖民建築與精品咖啡 4 日 ｜ 04/30 (四) － 05/03 (日)',
  guideSummary: '• 第一郡粉紅教堂、中央郵局、濱城市場與越式河粉美食探索。\n• 當地交通建議全程使用 Grab App 叫車。',
  startDate: '2026-04-30',
  endDate: '2026-05-03',
  coverUrl:
    'https://images.unsplash.com/photo-1583417319070-4a69db38a482?auto=format&fit=crop&w=600&q=80',
  flights: [
    {
      id: 'flight-hcmc-1',
      direction: 'outbound',
      type: '去程航班',
      date: '2026-04-30',
      depTime: '07:30',
      arrTime: '10:00',
      time: '2026/04/30(四) 07:30 > 10:00',
      flightNo: 'VN571 越南航空',
      dep: '桃園機場 T1',
      arr: '新山一國際機場 T2',
      amount: '4850',
      currency: 'TWD',
    },
    {
      id: 'flight-hcmc-2',
      direction: 'inbound',
      type: '回程航班',
      date: '2026-05-03',
      depTime: '16:35',
      arrTime: '21:05',
      time: '2026/05/03(日) 16:35 > 21:05',
      flightNo: 'VN570 越南航空',
      dep: '新山一國際機場 T2',
      arr: '桃園機場 T1',
      amount: '4650',
      currency: 'TWD',
    },
  ],
  flightInTime: '2026/04/30(四) 07:30 > 10:00',
  flightInNo: 'VN571 越南航空',
  flightInDep: '桃園機場 T1',
  flightInArr: '新山一國際機場 T2',
  flightOutTime: '2026/05/03(日) 16:35 > 21:05',
  flightOutNo: 'VN570 越南航空',
  flightOutDep: '新山一國際機場 T2',
  flightOutArr: '桃園機場 T1',
  hotels: [
    {
      id: 'hotel-hcmc-1',
      checkIn: '2026-04-30',
      checkOut: '2026-05-03',
      name: '胡志明市西貢融合套房飯店',
      engName: 'Fusion Suites Saigon',
      address: '3-5 Suong Nguyet Anh, District 1, Ho Chi Minh City',
      trans: '新山一機場搭乘 Grab 約 25 分鐘直達第一郡飯店',
      amount: '340',
      currency: 'USD',
    },
  ],
  days: [
    {
      id: 'day-hcmc-1',
      dayNumber: 1,
      title: 'Day 1 (04/30 四)｜新定粉紅教堂・西貢中央郵局・歌劇院',
      spots: [
        {
          id: 'spot-hcmc-101',
          time: '11:30 - 13:30',
          spot: '錦麗河粉 Phở Lệ & 新定教堂',
          enableMapLink: true,
          trans: '全程使用 Grab 叫車移動（冷氣舒適且計價透明）',
          routeUrl: 'https://www.google.com/maps/dir/Fusion+Suites+Saigon/Tan+Dinh+Church',
          note: '品嚐正宗南越風味牛肉河粉，拍攝夢幻粉紅教堂外觀。',
        },
      ],
    },
  ],
  shopping: [
    {
      id: 'shop-hcmc-1',
      cat: 'Marou 越南單一產區手工巧克力',
      desc: 'Maison Marou 第一郡旗艦店，推薦 70% Tien Giang 與限定咖啡口味。',
      amount: '500',
      currency: 'TWD',
      purchased: true,
    },
    {
      id: 'shop-hcmc-2',
      cat: 'Trung Nguyên G7 越式濾掛咖啡禮盒',
      desc: 'Co.opmart 超市或高島屋 B2 購買價格最透明，附滴漏壺禮盒好送禮。',
      amount: '500',
      currency: 'TWD',
      purchased: false,
    },
    {
      id: 'shop-hcmc-3',
      cat: '帶皮鹽烤腰果（濱城市場伴手禮）',
      desc: '濱城市場或安東市場採買，建議挑真空密封包裝方便托運。',
      amount: '500',
      currency: 'TWD',
      purchased: false,
    },
  ],
  coupons: [
    {
      id: 'coupon-hcmc-1',
      title: '🚗 Grab 機場接送 & 行程叫車優惠碼',
      url: 'https://www.grab.com/vn/',
      desc: '• 抵達前先於台灣綁定信用卡，可免找零直接扣款。',
    },
  ],
  docs: [
    {
      id: 'doc-hcmc-1',
      title: '越南電子簽證 (e-Visa) 核准函 PDF',
      note: '務必列印紙本隨身攜帶，海關查驗需出示紙本。',
      linkUrl: 'https://evisa.gov.vn/',
      amount: '25',
      currency: 'USD',
    },
    {
      id: 'doc-hcmc-2',
      title: '西貢河日落遊船晚餐電子票券（2 人）',
      note: '18:30 於西貢港碼頭報到登船，出示手機憑證即可。',
      linkUrl: '',
      amount: '1500000',
      currency: 'VND',
    },
  ],
  generalNote:
    '• 越南電壓為 220V（雙圓孔／雙平腳多數相容），手機與筆電變壓器可直接插用。\n• 越盾快速換算口訣：去掉末三位數再乘以 1.3 約略為新台幣金額。\n• 緊急聯絡電話：駐胡志明市台北經濟文化辦事處 +84-903-927-019。',
  expenseTargetCurrency: 'TWD',
  expenseRateMode: 'cash',
  createdAt: '2026-03-10T08:40:00.000Z',
  buildTime: '2026-03-22T11:50:00.000Z',
};

const SEOUL_SAMPLE_DATA: TravelGuideData = {
  ...DEFAULT_SAMPLE_DATA,
  firebaseRoomId: 'seoul-2026',
  tripType: 'international',
  guideTitle: '(範例) 首爾聖水洞咖啡與花漾散策 4 日手冊',
  guideSubtitle: '聖水洞選物咖啡與花漾散策 ｜ 04/08 (四) － 04/11 (日)',
  guideSummary:
    '• 早起逛聖水洞選物店、吃現烤鹽可頌，下午去漢南洞挑香氛與喝玫瑰拿鐵，傍晚到石村湖散步賞花拍照。\n• 採買退稅與熱門咖啡廳皆已標註路線導航與小提醒，記得隨身攜帶護照正本。',
  companions: '小安',
  startDate: '2027-04-08',
  endDate: '2027-04-11',
  coverUrl:
    'https://images.unsplash.com/photo-1522383225653-ed111181a951?auto=format&fit=crop&w=900&q=80',
  flights: [
    {
      id: 'flight-seoul-in',
      direction: 'outbound',
      type: '去程航班',
      date: '2027-04-08',
      depTime: '07:45',
      arrTime: '11:15',
      time: '2027/04/08(四) 07:45 > 11:15',
      flightNo: 'KE186 大韓航空',
      dep: '桃園機場 T2',
      arr: '仁川機場 T2',
      amount: '11800',
      currency: 'TWD',
    },
    {
      id: 'flight-seoul-out',
      direction: 'inbound',
      type: '回程航班',
      date: '2027-04-11',
      depTime: '19:30',
      arrTime: '21:10',
      time: '2027/04/11(日) 19:30 > 21:10',
      flightNo: 'KE187 大韓航空',
      dep: '仁川機場 T2',
      arr: '桃園機場 T2',
      amount: '11400',
      currency: 'TWD',
    },
  ],
  flightInTime: '2027/04/08(四) 07:45 > 11:15',
  flightInNo: 'KE186 大韓航空',
  flightInDep: '桃園機場 T2',
  flightInArr: '仁川機場 T2',
  flightOutTime: '2027/04/11(日) 19:30 > 21:10',
  flightOutNo: 'KE187 大韓航空',
  flightOutDep: '仁川機場 T2',
  flightOutArr: '桃園機場 T2',
  hotels: [
    {
      id: 'hotel-seoul-1',
      checkIn: '2027-04-08',
      checkOut: '2027-04-11',
      name: '聖水洞 L7 樂天設計飯店',
      engName: 'L7 Seongsu by LOTTE',
      address: '首爾特別市城東區聖水洞二街',
      trans: '地鐵 2 號線聖水站 2 號出口步行 5 分鐘',
      amount: '420000',
      currency: 'KRW',
    },
  ],
  days: [
    {
      id: 'day-seoul-1',
      dayNumber: 1,
      title: 'Day 1 (04/08 四)｜聖水洞選物甜點＆漢南洞香氛巡禮',
      spots: [
        {
          id: 'spot-seoul-101',
          time: '13:30 - 15:00',
          spot: 'Cafe Onion 聖水店',
          enableMapLink: true,
          trans: '搭乘地鐵 2 號線至聖水站 2 號出口步行約 3 分鐘',
          routeUrl:
            'https://www.google.com/maps/dir/%E8%81%96%E6%B0%B4%E7%AB%992%E8%99%9F%E5%87%BA%E5%8F%A3/Cafe+Onion+%E8%81%96%E6%B0%B4%E5%BA%97',
          routeOrigin: '聖水站 2 號出口',
          routeDestination: 'Cafe Onion 聖水店',
          note: '必點雪山麵包與冰拿鐵，建議先到二樓露台找採光好的位子拍照。',
        },
        {
          id: 'spot-seoul-102',
          time: '15:30 - 17:30',
          spot: 'Tamburins 旗艦店 & 聖水選物街',
          enableMapLink: true,
          trans: '沿聖水洞主街散步約 8 分鐘',
          routeUrl:
            'https://www.google.com/maps/dir/Cafe+Onion+%E8%81%96%E6%B0%B4%E5%BA%97/Tamburins+%E8%81%96%E6%B0%B4',
          routeOrigin: 'Cafe Onion 聖水店',
          routeDestination: 'Tamburins 聖水',
          note: '蛋形護手霜可現場退稅，記得帶護照正本。',
        },
      ],
    },
    {
      id: 'day-seoul-2',
      dayNumber: 2,
      title: 'Day 2 (04/09 五)｜漢南洞咖啡與石村湖花漾散策',
      spots: [
        {
          id: 'spot-seoul-201',
          time: '11:00 - 13:30',
          spot: '漢南洞選物街 & 玫瑰拿鐵午茶',
          enableMapLink: true,
          trans: '搭乘地鐵至漢江鎮站 3 號出口步行約 6 分鐘',
          routeUrl:
            'https://www.google.com/maps/dir/L7+Seongsu+by+LOTTE/%E6%BC%A2%E5%8D%97%E6%B4%9E',
          routeOrigin: '聖水洞 L7 樂天設計飯店',
          routeDestination: '漢南洞',
          note: '探訪人氣設計師品牌與巷弄咖啡館，午後光線最適合拍街景。',
        },
        {
          id: 'spot-seoul-202',
          time: '15:30 - 18:00',
          spot: '石村湖櫻花步道 & 樂天世界塔',
          enableMapLink: true,
          trans: '搭地鐵 2 號線至蠶室站 2 號出口步行 5 分鐘',
          routeUrl:
            'https://www.google.com/maps/dir/%E6%BC%A2%E5%8D%97%E6%B4%9E/%E7%9F%B3%E6%9D%91%E6%B9%96',
          routeOrigin: '漢南洞',
          routeDestination: '石村湖',
          note: '環湖散步欣賞花海與湖畔夕陽，傍晚可順遊樂天世界購物城晚餐。',
        },
      ],
    },
  ],
  shopping: [
    {
      id: 'shop-seoul-1',
      cat: 'Tamburins 蛋形護手霜',
      desc: '聖水洞旗艦店購買，出示護照滿額可現場退稅。',
      amount: '32000',
      currency: 'KRW',
      purchased: true,
    },
    {
      id: 'shop-seoul-2',
      cat: 'Olive Young 面膜與唇釉',
      desc: '明洞旗艦店 2F 品項最齊全，可一次湊足退稅門檻。',
      amount: '68000',
      currency: 'KRW',
      purchased: false,
    },
    {
      id: 'shop-seoul-3',
      cat: '聖水洞現烤鹽可頌禮盒',
      desc: '每日限量出爐，建議下午 3 點前排隊購買。',
      amount: '500',
      currency: 'TWD',
      purchased: false,
    },
  ],
  coupons: [
    {
      id: 'coupon-seoul-1',
      title: '💄 Olive Young 外國旅客滿額退稅與折扣券',
      url: 'https://global.oliveyoung.com/',
      desc: '• 結帳出示護照滿 15,000 韓元即可辦理現場免稅／退稅。',
    },
  ],
  docs: [
    {
      id: 'doc-seoul-1',
      title: 'AREX 仁川機場快線直達車電子車票',
      note: '抵達仁川 T2 後依指標至 B1 交通中心掃碼進站，直達首爾站約 51 分鐘。',
      linkUrl: '',
      amount: '11000',
      currency: 'KRW',
    },
    {
      id: 'doc-seoul-2',
      title: 'WOWPASS 韓國交通消費卡預約憑證',
      note: '機場或飯店大廳機台掃描領卡，可直接使用台幣／韓元儲值。',
      linkUrl: 'https://www.wowpass.io/',
      amount: '5000',
      currency: 'KRW',
    },
  ],
  generalNote:
    '• 韓國插座為 220V 雙圓孔（豬鼻子接頭），需攜帶歐規／韓規轉接頭。\n• 在韓國查步道路線建議搭配 Naver Map 或 KakaoMap，定位比 Google 地圖更精準。\n• 購物退稅與飯店入住皆需出示護照正本。',
  expenseTargetCurrency: 'TWD',
  expenseRateMode: 'cash',
  createdAt: '2026-12-25T15:50:00.000Z',
  buildTime: '2026-12-25T15:50:00.000Z',
};

export const createBlankGuideData = (projectId = '', userId = getActiveUserId()): TravelGuideData => ({
  firebaseDbUrl: getGlobalFirebaseUrlForUser(userId),
  firebaseRoomId: projectId,
  tripType: 'international',
  ownerId: userId,
  ownerName: useAuthStore.getState().currentUser?.username || 'admin',
  isCoEditing: false,
  publicShareId: '',
  collaborators: [],
  kickedCollaboratorIds: [],
  guideTitle: '',
  guideSubtitle: '',
  guideSummary: '',
  companions: '',
  startDate: '',
  endDate: '',
  coverUrl:
    'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=600&q=80',
  flights: [
    {
      id: uid(),
      direction: 'outbound',
      type: '去程航班',
      date: '',
      depTime: '',
      arrTime: '',
      time: '',
      flightNo: '',
      dep: '',
      arr: '',
    },
    {
      id: uid(),
      direction: 'inbound',
      type: '回程航班',
      date: '',
      depTime: '',
      arrTime: '',
      time: '',
      flightNo: '',
      dep: '',
      arr: '',
    },
  ],
  flightInTime: '',
  flightInNo: '',
  flightInDep: '',
  flightInArr: '',
  flightOutTime: '',
  flightOutNo: '',
  flightOutDep: '',
  flightOutArr: '',
  hotels: [
    {
      id: uid(),
      checkIn: '',
      checkOut: '',
      name: '',
      engName: '',
      address: '',
      trans: '',
    },
  ],
  days: [
    {
      id: uid(),
      dayNumber: 1,
      title: 'Day 1｜',
      spots: [
        {
          id: uid(),
          time: '',
          spot: '',
          enableMapLink: false,
          trans: '',
          routeUrl: '',
          note: '',
        },
      ],
    },
  ],
  shopping: [
    {
      id: uid(),
      cat: '',
      desc: '',
    },
  ],
  coupons: [],
  docs: [
    {
      id: uid(),
      title: '',
      note: '',
      linkUrl: '',
    },
  ],
  generalNote: '',
  createdAt: new Date().toISOString(),
  buildTime: new Date().toISOString(),
});

function safeGetStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, val: string): boolean {
  try {
    localStorage.setItem(key, val);
    return true;
  } catch {
    return false;
  }
}

function safeRemoveStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {}
}

export function extractDateFromStr(str?: string): string {
  if (!str) return '';
  const m = str.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (!m) return '';
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

export function parseFlightDateAndTimes(timeStr?: string): {
  date: string;
  depTime: string;
  arrTime: string;
} {
  if (!timeStr) return { date: '', depTime: '', arrTime: '' };
  const date = extractDateFromStr(timeStr);
  const times = timeStr.match(/(\d{1,2}:\d{2})/g) || [];
  const padTime = (t?: string) => {
    if (!t) return '';
    const [h, m] = t.split(':');
    return `${h.padStart(2, '0')}:${m}`;
  };
  return {
    date,
    depTime: padTime(times[0]),
    arrTime: padTime(times[1]),
  };
}

export function formatFlightTimeDisplay(date?: string, depTime?: string, arrTime?: string): string {
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  let datePart = '';
  if (date) {
    const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      const d = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
      const w = !isNaN(d.getTime()) ? `(${weekdays[d.getDay()]})` : '';
      datePart = `${m[1]}/${m[2]}/${m[3]}${w}`;
    } else {
      datePart = date.replace(/-/g, '/');
    }
  }
  const timePart =
    depTime && arrTime
      ? `${depTime} > ${arrTime}`
      : depTime
        ? depTime
        : arrTime
          ? `> ${arrTime}`
          : '';
  return [datePart, timePart].filter(Boolean).join(' ');
}

export function computeDayTitlesWithStartDate(
  days: DayPlan[],
  flightInTime: string,
  fallbackStartDate?: string
): DayPlan[] {
  const iso = extractDateFromStr(flightInTime) || fallbackStartDate || '';
  const dateMatch = iso.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];

  return days.map((day, idx) => {
    const dayNum = idx + 1;
    let prefix = `Day ${dayNum}｜`;
    if (dateMatch) {
      const startDate = new Date(
        parseInt(dateMatch[1], 10),
        parseInt(dateMatch[2], 10) - 1,
        parseInt(dateMatch[3], 10)
      );
      if (!isNaN(startDate.getTime())) {
        const current = new Date(startDate);
        current.setDate(startDate.getDate() + idx);
        const mm = String(current.getMonth() + 1).padStart(2, '0');
        const dd = String(current.getDate()).padStart(2, '0');
        const w = weekdays[current.getDay()];
        prefix = `Day ${dayNum} (${mm}/${dd} ${w})｜`;
      }
    }

    const existingTitle = (day.title || '').trim();
    let customText = '';
    if (existingTitle.includes('｜')) {
      customText = existingTitle.split('｜').slice(1).join('｜');
    } else if (!existingTitle.startsWith('Day ')) {
      customText = existingTitle;
    }

    return {
      ...day,
      id: day.id || uid(),
      dayNumber: dayNum,
      title: prefix + customText,
      spots: (day.spots || []).map((s) => ({ ...s, id: s.id || uid() })),
    };
  });
}

function deriveFlightDates(flights: FlightItem[]): {
  outboundDate: string;
  inboundDate: string;
  firstOutbound?: FlightItem;
  lastInbound?: FlightItem;
} {
  const outbounds = flights.filter((f) => f.direction === 'outbound');
  const inbounds = flights.filter((f) => f.direction === 'inbound');

  const firstOutbound = outbounds[0] || flights[0];
  const lastInbound =
    inbounds.length > 0
      ? inbounds[inbounds.length - 1]
      : flights.length > 1
        ? flights[flights.length - 1]
        : undefined;

  const outboundDate =
    firstOutbound?.date || extractDateFromStr(firstOutbound?.time) || '';
  const inboundDate =
    lastInbound?.date || extractDateFromStr(lastInbound?.time) || '';

  return { outboundDate, inboundDate, firstOutbound, lastInbound };
}

function syncLegacyFlightFields(flights: FlightItem[]) {
  const { firstOutbound, lastInbound } = deriveFlightDates(flights);
  return {
    flightInTime: firstOutbound?.time || '',
    flightInNo: firstOutbound?.flightNo || '',
    flightInDep: firstOutbound?.dep || '',
    flightInArr: firstOutbound?.arr || '',
    flightOutTime: lastInbound?.time || '',
    flightOutNo: lastInbound?.flightNo || '',
    flightOutDep: lastInbound?.dep || '',
    flightOutArr: lastInbound?.arr || '',
  };
}

function normalizeGuideData(
  raw: Partial<TravelGuideData>,
  projectId: string,
  userId = getActiveUserId()
): TravelGuideData {
  const base = createBlankGuideData(projectId, userId);

  let normalizedFlights: FlightItem[] = [];
  if (raw.flights && Array.isArray(raw.flights) && raw.flights.length > 0) {
    normalizedFlights = raw.flights.map((f, idx) => {
      const parsed = parseFlightDateAndTimes(f.time);
      const date = f.date !== undefined ? f.date : parsed.date;
      const depTime = f.depTime !== undefined ? f.depTime : parsed.depTime;
      const arrTime = f.arrTime !== undefined ? f.arrTime : parsed.arrTime;
      const inferredDir: 'outbound' | 'inbound' =
        f.direction ||
        (f.type && f.type.includes('回')
          ? 'inbound'
          : f.type && f.type.includes('去')
            ? 'outbound'
            : idx === 0
              ? 'outbound'
              : 'inbound');
      const time =
        date || depTime || arrTime
          ? formatFlightTimeDisplay(date, depTime, arrTime)
          : f.time || '';
      return {
        id: f.id || uid(),
        direction: inferredDir,
        type: f.type || (inferredDir === 'outbound' ? '去程航班' : '回程航班'),
        date,
        depTime,
        arrTime,
        time,
        flightNo: f.flightNo || '',
        dep: f.dep || '',
        arr: f.arr || '',
        amount: f.amount !== undefined && f.amount !== null ? String(f.amount) : '',
        currency: f.currency || 'TWD',
      };
    });
  } else {
    const inParsed = parseFlightDateAndTimes(raw.flightInTime);
    const outParsed = parseFlightDateAndTimes(raw.flightOutTime);
    normalizedFlights = [
      {
        id: uid(),
        direction: 'outbound',
        type: '去程航班',
        date: inParsed.date,
        depTime: inParsed.depTime,
        arrTime: inParsed.arrTime,
        time: raw.flightInTime || '',
        flightNo: raw.flightInNo || '',
        dep: raw.flightInDep || '',
        arr: raw.flightInArr || '',
      },
      {
        id: uid(),
        direction: 'inbound',
        type: '回程航班',
        date: outParsed.date,
        depTime: outParsed.depTime,
        arrTime: outParsed.arrTime,
        time: raw.flightOutTime || '',
        flightNo: raw.flightOutNo || '',
        dep: raw.flightOutDep || '',
        arr: raw.flightOutArr || '',
      },
    ];
  }

  const legacyFlightFields = syncLegacyFlightFields(normalizedFlights);
  const { outboundDate, inboundDate } = deriveFlightDates(normalizedFlights);
  const globalFbUrl = getGlobalFirebaseUrlForUser(userId);
  const resolvedTripType = raw.tripType === 'domestic' ? 'domestic' : 'international';
  const isDomestic = resolvedTripType === 'domestic';

  const resolvedStartDate = isDomestic
    ? raw.startDate ||
      outboundDate ||
      extractDateFromStr(legacyFlightFields.flightInTime) ||
      ''
    : outboundDate ||
      raw.startDate ||
      extractDateFromStr(legacyFlightFields.flightInTime) ||
      '';
  const resolvedEndDate = isDomestic
    ? raw.endDate ||
      inboundDate ||
      extractDateFromStr(legacyFlightFields.flightOutTime) ||
      resolvedStartDate
    : inboundDate ||
      raw.endDate ||
      extractDateFromStr(legacyFlightFields.flightOutTime) ||
      resolvedStartDate;

  const merged: TravelGuideData = {
    ...base,
    ...raw,
    ...legacyFlightFields,
    tripType: resolvedTripType,
    startDate: resolvedStartDate,
    endDate: resolvedEndDate,
    flights: normalizedFlights,
    // 優先引用會員「⚙️ 設定」中的全域 Firebase 網址
    firebaseDbUrl: globalFbUrl || raw.firebaseDbUrl || '',
    firebaseRoomId:
      typeof raw.firebaseRoomId === 'string'
        ? raw.firebaseRoomId.trim()
        : projectId && !projectId.startsWith('draft_')
          ? projectId
          : '',
    ownerId: raw.ownerId || base.ownerId,
    ownerName: raw.ownerName || base.ownerName,
    isCoEditing: Boolean(raw.isCoEditing),
    publicShareId: typeof raw.publicShareId === 'string' ? raw.publicShareId.trim() : '',
    collaborators: Array.isArray(raw.collaborators) ? raw.collaborators : [],
    kickedCollaboratorIds: Array.isArray(raw.kickedCollaboratorIds) ? raw.kickedCollaboratorIds : [],
    hotels:
      raw.hotels && raw.hotels.length > 0
        ? raw.hotels.map((h) => ({
            ...h,
            id: h.id || uid(),
            amount: h.amount !== undefined && h.amount !== null ? String(h.amount) : '',
            currency: h.currency || 'TWD',
          }))
        : base.hotels,
    days:
      raw.days && raw.days.length > 0
        ? computeDayTitlesWithStartDate(
            raw.days,
            legacyFlightFields.flightInTime || '',
            resolvedStartDate
          )
        : base.days,
    shopping:
      raw.shopping && raw.shopping.length > 0
        ? raw.shopping.map((s) => ({
            ...s,
            id: s.id || uid(),
            amount: s.amount !== undefined && s.amount !== null ? String(s.amount) : '',
            currency: s.currency || 'TWD',
            purchased: Boolean(s.purchased),
          }))
        : base.shopping,
    coupons:
      raw.coupons && raw.coupons.length > 0
        ? raw.coupons.map((c) => ({ ...c, id: c.id || uid() }))
        : [],
    docs:
      raw.docs && raw.docs.length > 0
        ? raw.docs.map((d: any) => ({
            id: d.id || uid(),
            title: d.title || '',
            note: d.note || '',
            linkUrl: d.linkUrl || d.imageUrl || d.fileData || '',
            amount: d.amount !== undefined && d.amount !== null ? String(d.amount) : '',
            currency: d.currency || 'TWD',
          }))
        : base.docs,
    companions: typeof raw.companions === 'string' ? raw.companions : '',
    generalNote: typeof raw.generalNote === 'string' ? raw.generalNote : '',
    expenseTargetCurrency: raw.expenseTargetCurrency || 'TWD',
    expenseRateMode: raw.expenseRateMode === 'cash' ? 'cash' : 'spot',
    handbookTheme:
      raw.handbookTheme === 'alpine' ||
      raw.handbookTheme === 'paris' ||
      raw.handbookTheme === 'gundam' ||
      raw.handbookTheme === 'champagne' ||
      raw.handbookTheme === 'rose' ||
      raw.handbookTheme === 'peach'
        ? raw.handbookTheme
        : 'classic',
    createdAt:
      raw.createdAt ||
      inferCreatedAtFromProjectId(projectId) ||
      raw.buildTime ||
      new Date().toISOString(),
    buildTime: raw.buildTime || new Date().toISOString(),
  };

  if (!merged.startDate) {
    merged.startDate =
      (merged.hotels[0] && merged.hotels[0].checkIn) ||
      new Date().toISOString().split('T')[0];
  }
  if (!merged.endDate) {
    merged.endDate =
      (merged.hotels[0] && merged.hotels[0].checkOut) ||
      merged.startDate;
  }

  return merged;
}

/**
 * 將先前在舊帳號下建立的自建專案轉移歸屬給管理者帳號 (`admin` / `u_admin`) 專用，並從舊一般帳號中移除，
 * 讓這些專案只有以管理者帳號登入時才看得到；
 * 其他一般使用者登入自己的帳號時只會看到屬於該使用者自己的專案。
 */
function transferExistingProjectsToAdminOwner(): void {
  const adminUserId = 'u_admin';
  const adminHubKey = getHubKeyForUser(adminUserId);
  const transferFlagKey = 'admin_exclusive_projects_transferred_v2';

  if (safeGetStorage(transferFlagKey) === 'true' && safeGetStorage(adminHubKey)) {
    return;
  }

  const adminProjectsMap = new Map<string, ProjectMeta>();

  // 1. 先讀取目前已經在 u_admin 下的專案
  const existingAdminRaw = safeGetStorage(adminHubKey);
  if (existingAdminRaw) {
    try {
      const list: ProjectMeta[] = JSON.parse(existingAdminRaw);
      if (Array.isArray(list)) {
        list.forEach((p) => {
          if (p && p.id) adminProjectsMap.set(p.id, p);
        });
      }
    } catch {}
  }

  // 2. 掃描先前在舊帳號 (如 charles) 下建立的自建專案，將其擁有權正式移轉至 u_admin，並清空舊帳號下的這些專案
  try {
    const allKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) allKeys.push(k);
    }

    allKeys.forEach((key) => {
      if (
        (key === HUB_STORAGE_KEY || key.startsWith(`${HUB_STORAGE_KEY}_`)) &&
        key !== adminHubKey
      ) {
        const rawList = safeGetStorage(key);
        if (!rawList) return;
        const oldUserId =
          key === HUB_STORAGE_KEY ? '' : key.slice(`${HUB_STORAGE_KEY}_`.length);

        try {
          const list: ProjectMeta[] = JSON.parse(rawList);
          if (Array.isArray(list)) {
            list.forEach((p) => {
              if (!p || !p.id) return;
              if (!adminProjectsMap.has(p.id)) {
                adminProjectsMap.set(p.id, p);
              }
              const targetAdminGuideKey = getGuideKeyForUser(adminUserId, p.id);
              const oldGuideKey = oldUserId
                ? getGuideKeyForUser(oldUserId, p.id)
                : GUIDE_PREFIX + p.id;
              const candidateGuideRaw =
                safeGetStorage(oldGuideKey) || safeGetStorage(GUIDE_PREFIX + p.id);

              if (candidateGuideRaw && !safeGetStorage(targetAdminGuideKey)) {
                safeSetStorage(targetAdminGuideKey, candidateGuideRaw);
              }
              // 從舊一般帳號中移除此專案明細，確保只有管理者 admin 登入才看得到這些專案
              if (oldUserId && oldUserId !== adminUserId) {
                safeRemoveStorage(oldGuideKey);
              }
            });
          }
          // 移除舊帳號的專案清單，使舊帳號回歸新帳號狀態（不再持有這些管理者專用專案）
          if (oldUserId && oldUserId !== adminUserId) {
            safeRemoveStorage(key);
          }
        } catch {}
      }
    });
  } catch {}

  safeSetStorage(transferFlagKey, 'true');

  if (adminProjectsMap.size > 0) {
    const mergedList = Array.from(adminProjectsMap.values());
    const cleaned = purgeSampleProjectsIfHasCustomProjects(adminUserId, mergedList);
    safeSetStorage(adminHubKey, JSON.stringify(cleaned));
  }
}

function loadOrInitUserProjects(userId: string): ProjectMeta[] {
  // 確保先前那些屬於管理者專用的專案已移轉至 u_admin 帳號下
  transferExistingProjectsToAdminOwner();

  const userHubKey = getHubKeyForUser(userId);
  const existingUserHub = safeGetStorage(userHubKey);

  if (existingUserHub) {
    try {
      const parsed: ProjectMeta[] = JSON.parse(existingUserHub);
      if (Array.isArray(parsed)) {
        const cleaned = purgeSampleProjectsIfHasCustomProjects(userId, parsed);
        // 若帳號中仍保有舊版示範專案（未自訂過金額或屬前一版示範資料），自動升級為新版完整示範資料
        const sampleUpgradeFlag = `sample_expense_v3_${userId}`;
        if (!safeGetStorage(sampleUpgradeFlag)) {
          const sampleDataMap: Record<string, TravelGuideData> = {
            'tokyo-2026': DEFAULT_SAMPLE_DATA,
            'sapporo-2026': SAPPORO_SAMPLE_DATA,
            'hcmc-2026': HCMC_SAMPLE_DATA,
            'seoul-2026': SEOUL_SAMPLE_DATA,
          };
          const sampleMetaMap: Record<string, ProjectMeta> = {};
          DEFAULT_PROJECTS.forEach((m) => {
            sampleMetaMap[m.id] = m;
          });
          const isOldSeededSample = (obj: TravelGuideData | null): boolean => {
            if (!obj) return true;
            const hasAnyAmt =
              (obj.flights || []).some((f) => Boolean(f.amount && String(f.amount).trim())) ||
              (obj.hotels || []).some((h) => Boolean(h.amount && String(h.amount).trim())) ||
              (obj.shopping || []).some((s) => Boolean(s.amount && String(s.amount).trim())) ||
              (obj.docs || []).some((d) => Boolean(d.amount && String(d.amount).trim()));
            if (!hasAnyAmt) return true;
            const firstShop = (obj.shopping || [])[0];
            return Boolean(
              firstShop &&
                ((firstShop.id === 'shop-1' && firstShop.amount === '12800') ||
                  (firstShop.id === 'shop-sap-1' && firstShop.amount === '3600') ||
                  (firstShop.id === 'shop-hcmc-1' && firstShop.amount === '480000'))
            );
          };
          let metaChanged = false;
          const upgradedList = cleaned.map((meta) => {
            if (!sampleDataMap[meta.id]) return meta;
            const gKey = getGuideKeyForUser(userId, meta.id);
            const raw = safeGetStorage(gKey);
            let parsedObj: TravelGuideData | null = null;
            if (raw) {
              try {
                parsedObj = JSON.parse(raw) as TravelGuideData;
              } catch {}
            }
            if (isOldSeededSample(parsedObj)) {
              safeSetStorage(gKey, JSON.stringify(sampleDataMap[meta.id]));
              metaChanged = true;
              return {
                ...sampleMetaMap[meta.id],
                ...meta,
                tripType: meta.tripType || 'international',
                createdAt: meta.createdAt || sampleMetaMap[meta.id].createdAt,
                updatedAt: meta.updatedAt || sampleMetaMap[meta.id].updatedAt,
              };
            }
            return meta;
          });
          if (metaChanged) {
            safeSetStorage(userHubKey, JSON.stringify(upgradedList));
          }
          // 若刪除暫存區內有未自訂過的舊版示範專案，亦一併升級方便還原檢視
          const trashKey = getTrashKeyForUser(userId);
          const rawTrash = safeGetStorage(trashKey);
          if (rawTrash) {
            try {
              const trashEntries: TrashProjectEntry[] = JSON.parse(rawTrash);
              if (Array.isArray(trashEntries)) {
                let trashChanged = false;
                const nextTrash = trashEntries.map((entry) => {
                  const sid = entry?.project?.id;
                  if (sid && sampleDataMap[sid] && isOldSeededSample(entry.guideData || null)) {
                    trashChanged = true;
                    return {
                      ...entry,
                      project: {
                        ...sampleMetaMap[sid],
                        ...entry.project,
                        tripType: entry.project.tripType || 'international',
                        createdAt: entry.project.createdAt || sampleMetaMap[sid].createdAt,
                        updatedAt: entry.project.updatedAt || sampleMetaMap[sid].updatedAt,
                      },
                      guideData: sampleDataMap[sid],
                    };
                  }
                  return entry;
                });
                if (trashChanged) {
                  safeSetStorage(trashKey, JSON.stringify(nextTrash));
                }
              }
            } catch {}
          }
          safeSetStorage(sampleUpgradeFlag, '1');
          return upgradedList;
        }
        return cleaned;
      }
      return [...DEFAULT_PROJECTS];
    } catch {
      return [...DEFAULT_PROJECTS];
    }
  }

  // 若是第一位登入的會員且先前有未分帳號的舊專案，無損歸戶至該會員帳號下
  const legacyHubRaw = safeGetStorage(HUB_STORAGE_KEY);
  if (userId !== 'guest' && legacyHubRaw && !safeGetStorage('legacy_user_claimed_v3')) {
    try {
      const legacyProjects: ProjectMeta[] = JSON.parse(legacyHubRaw);
      if (Array.isArray(legacyProjects) && legacyProjects.length > 0) {
        legacyProjects.forEach((p) => {
          const oldData = safeGetStorage(GUIDE_PREFIX + p.id);
          if (oldData) {
            safeSetStorage(getGuideKeyForUser(userId, p.id), oldData);
          }
        });
        const cleanedLegacy = purgeSampleProjectsIfHasCustomProjects(userId, legacyProjects);
        safeSetStorage(userHubKey, JSON.stringify(cleanedLegacy));
        safeSetStorage('legacy_user_claimed_v3', userId);
        return cleanedLegacy;
      }
    } catch {}
  }

  // 新會員（尚無任何個人專案）預設初始化四大示範專案至其個人空間
  safeSetStorage(
    getGuideKeyForUser(userId, 'tokyo-2026'),
    JSON.stringify(DEFAULT_SAMPLE_DATA)
  );
  safeSetStorage(
    getGuideKeyForUser(userId, 'sapporo-2026'),
    JSON.stringify(SAPPORO_SAMPLE_DATA)
  );
  safeSetStorage(
    getGuideKeyForUser(userId, 'hcmc-2026'),
    JSON.stringify(HCMC_SAMPLE_DATA)
  );
  safeSetStorage(
    getGuideKeyForUser(userId, 'seoul-2026'),
    JSON.stringify(SEOUL_SAMPLE_DATA)
  );
  safeSetStorage(userHubKey, JSON.stringify(DEFAULT_PROJECTS));
  return [...DEFAULT_PROJECTS];
}

export type HubNavTab = 'all' | 'active' | 'completed' | 'trash' | 'members';

export interface GuideState extends TravelGuideData {
  activeView: 'hub' | 'generator';
  hubTab: HubNavTab;
  appTheme: HandbookThemeId;
  currentProjectId: string | null;
  isUnsavedNewProject: boolean;
  hasUnsavedDraftEdits: boolean;
  projects: ProjectMeta[];
  trashedProjects: TrashProjectEntry[];
  showInlinePreview: boolean;
  isPreviewModalOpen: boolean;
  isThemeModalOpen: boolean;

  // 左側選單切換大廳頁籤與全站版面主題（跨平台雲端同步）
  setHubTab: (tab: HubNavTab) => void;
  setAppTheme: (theme: HandbookThemeId) => void;
  syncAppThemeFromCloud: (targetUserId?: string) => Promise<void>;
  setThemeModalOpen: (open: boolean) => void;

  // 會員切換與全域設定連動 Actions
  reloadProjectsForUser: (userId: string) => void;
  syncGlobalSettingsToCurrentProject: () => void;
  getProjectDataById: (projectId: string) => TravelGuideData | null;
  replaceAllProjectsFromCloud: (
    projects: ProjectMeta[],
    guidesMap: Record<string, TravelGuideData>
  ) => void;

  // 專案大廳、刪除暫存區（10 天自動刪除）、封面更換、單一專案共編加入與預覽開窗 Actions
  openProjectInGenerator: (projectId: string, autoPreview?: boolean) => void;
  openProjectInPreviewModal: (projectId: string) => void;
  setPreviewModalOpen: (open: boolean) => void;
  updateProjectCover: (projectId: string, coverUrl: string) => void;
  autoPullHubFromCloudIfConfigured: () => Promise<void>;
  pruneDeletedSharedProjectsForCollaborator: () => Promise<void>;
  refreshOwnerCoEditingProjectsFromCloud: () => Promise<void>;
  removeCollaboratorByOwner: (projectId: string, collaboratorUserIdOrName: string) => Promise<void>;
  unblockCollaboratorByOwner: (projectId: string, kickedKey: string) => Promise<void>;
  disableCoEditingForCurrentProject: () => Promise<void>;
  removeSharedProjectDeletedByOwner: (projectIdOrRoomId: string) => void;
  joinSharedRoomProject: (roomId: string) => Promise<boolean>;
  createNewBlankTripAndEnter: () => void;
  discardUnsavedNewProject: () => void;
  returnToHub: () => void;
  saveCurrentProjectToHub: (options?: {
    archiveSamplesIfNeeded?: boolean;
  }) => { archivedSampleCount: number };
  deleteProjectFromHub: (projectId: string) => void;
  deleteAllProjectsToTrash: () => number;
  restoreProjectFromTrash: (projectId: string) => void;
  permanentlyDeleteFromTrash: (projectId: string) => void;
  emptyTrash: () => void;
  importProjectToHubFromJSON: (data: Partial<TravelGuideData>, fallbackFileName?: string) => string;
  setShowInlinePreview: (show: boolean) => void;

  // 產生器表單 Actions
  updateField: <K extends keyof TravelGuideData>(field: K, value: TravelGuideData[K]) => void;
  setFlightInTime: (timeStr: string) => void;
  setFlightOutTime: (timeStr: string) => void;
  setProjectDates: (startDate: string, endDate: string) => void;
  // Flights CRUD
  addFlight: (direction?: 'outbound' | 'inbound') => void;
  updateFlight: (id: string, partial: Partial<FlightItem>) => void;
  deleteFlight: (id: string) => void;
  // Days & Spots CRUD + Reorder
  addDay: () => void;
  updateDayTitle: (dayId: string, title: string) => void;
  deleteDay: (dayId: string) => void;
  moveDay: (dayIndex: number, direction: 'UP' | 'DOWN') => void;
  reorderDays: (fromIndex: number, toIndex: number) => void;
  moveSpot: (dayIndex: number, spotIndex: number, direction: 'UP' | 'DOWN') => void;
  reorderSpots: (dayIndex: number, fromIndex: number, toIndex: number) => void;
  addSpot: (dayIndex: number) => void;
  updateSpot: (dayIndex: number, spotId: string, partial: Partial<SpotItem>) => void;
  deleteSpot: (dayIndex: number, spotId: string) => void;
  // Hotels CRUD
  addHotel: () => void;
  updateHotel: (id: string, partial: Partial<HotelInfo>) => void;
  deleteHotel: (id: string) => void;
  // Shopping CRUD
  addShopping: () => void;
  updateShopping: (id: string, partial: Partial<ShoppingItem>) => void;
  toggleShoppingPurchasedInPreview: (id: string, purchased: boolean) => void;
  deleteShopping: (id: string) => void;
  // Coupons CRUD
  addCoupon: () => void;
  updateCoupon: (id: string, partial: Partial<CouponItem>) => void;
  deleteCoupon: (id: string) => void;
  // Docs CRUD
  addDoc: () => void;
  updateDoc: (id: string, partial: Partial<DocItem>) => void;
  deleteDoc: (id: string) => void;
  // Data Import / Reset
  importFromJSON: (
    data: Partial<TravelGuideData>,
    options?: { fromCloudSync?: boolean }
  ) => void;
  loadSampleData: () => void;
  resetToDefault: () => void;
  getSnapshot: () => TravelGuideData;
}

export const useGuideStore = create<GuideState>()((set, get) => {
  const initialUserId = getActiveUserId();
  const initialProjects = loadOrInitUserProjects(initialUserId);
  const initialTrash = loadAndPurgeUserTrash(initialUserId);

  let cloudHubPushTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * 若使用者在「⚙️ 設定」啟用了 Firebase 雲端模式（或專案本身有設定全域 Firebase 網址），
   * 自動在背景將最新大廳專案清單與各專案明細（包含上傳壓縮後的 Base64 封面圖片）同步至 Firebase，
   * 確保換一台瀏覽器或電腦打開時都能直接看到最新封面與專案。
   */
  const scheduleAutoPushHubToFirebase = (
    userId: string,
    username: string,
    projectsList: ProjectMeta[],
    immediate = false
  ) => {
    const resolved = resolveEffectiveHubFirebaseConfig(userId);
    const fbUrl = resolved.firebaseDbUrl;
    if (!fbUrl) return;

    if (cloudHubPushTimer) {
      clearTimeout(cloudHubPushTimer);
      cloudHubPushTimer = null;
    }

    const doPush = () => {
      pushEntireHubToFirebase(
        fbUrl,
        userId,
        username,
        projectsList,
        (id) => get().getProjectDataById(id),
        { slimMode: resolved.slimMode }
      ).catch(() => {});
    };

    if (immediate) {
      doPush();
    } else {
      cloudHubPushTimer = setTimeout(doPush, 1200);
    }
  };

  const persistCurrentProject = (nextState?: Partial<GuideState>, immediate = false) => {
    const s = { ...get(), ...nextState };
    const pid = s.currentProjectId;
    if (!pid) return;

    const userId = getActiveUserId();
    const username = useAuthStore.getState().currentUser?.username || 'guest';
    const globalFbUrl = getGlobalFirebaseUrlForUser(userId);

    const currentProjects = [...s.projects];
    const existingIdx = currentProjects.findIndex((p) => p.id === pid);
    const existingMeta = existingIdx !== -1 ? currentProjects[existingIdx] : undefined;

    const resolvedOwnerId = existingMeta?.isSharedWithMe
      ? existingMeta.ownerId || s.ownerId || 'shared_owner'
      : s.ownerId || existingMeta?.ownerId || userId;
    const resolvedOwnerName = existingMeta?.isSharedWithMe
      ? existingMeta.ownerName || s.ownerName || '旅伴'
      : s.ownerName || existingMeta?.ownerName || username;
    const resolvedIsCoEditing = Boolean(
      s.isCoEditing || existingMeta?.isCoEditing || existingMeta?.isSharedWithMe
    );

    const resolvedCollaborators = Array.isArray(s.collaborators)
      ? s.collaborators
      : existingMeta?.collaborators || [];
    const resolvedKickedIds = Array.isArray(s.kickedCollaboratorIds)
      ? s.kickedCollaboratorIds
      : [];

    const nowIso = new Date().toISOString();
    const resolvedCreatedAt =
      existingMeta?.createdAt ||
      s.createdAt ||
      inferCreatedAtFromProjectId(pid) ||
      existingMeta?.updatedAt ||
      nowIso;

    const resolvedRoomId = (
      s.firebaseRoomId !== undefined
        ? s.firebaseRoomId
        : existingMeta?.roomId || ''
    ).trim();

    const today = new Date().toISOString().split('T')[0];
    const { outboundDate, inboundDate } = deriveFlightDates(s.flights || []);
    const isDomestic = s.tripType === 'domestic';

    const inferredStart = isDomestic
      ? s.startDate ||
        outboundDate ||
        extractDateFromStr(s.flightInTime) ||
        (s.hotels[0] && s.hotels[0].checkIn) ||
        today
      : outboundDate ||
        extractDateFromStr(s.flightInTime) ||
        s.startDate ||
        (s.hotels[0] && s.hotels[0].checkIn) ||
        today;

    let inferredEnd = isDomestic
      ? s.endDate ||
        inboundDate ||
        extractDateFromStr(s.flightOutTime) ||
        (s.hotels[0] && s.hotels[0].checkOut) ||
        ''
      : inboundDate ||
        extractDateFromStr(s.flightOutTime) ||
        s.endDate ||
        (s.hotels[0] && s.hotels[0].checkOut) ||
        '';

    if (!inferredEnd && inferredStart && s.days.length > 0) {
      const d = new Date(inferredStart);
      if (!isNaN(d.getTime())) {
        d.setDate(d.getDate() + Math.max(0, s.days.length - 1));
        inferredEnd = d.toISOString().split('T')[0];
      }
    }
    if (!inferredEnd || inferredEnd < inferredStart) {
      inferredEnd = inferredStart;
    }

    // 尚未按下「💾 儲存」正式建檔的新專案草稿：絕不寫入 projects 大廳清單或 localStorage，徹底避免放棄返回大廳時一閃而過未建立專案
    if (s.isUnsavedNewProject && !immediate) {
      return {
        startDate: inferredStart,
        endDate: inferredEnd,
        firebaseRoomId: '',
        firebaseDbUrl: '',
        hasUnsavedDraftEdits: true,
      };
    }

    const resolvedBuildTime = immediate || Boolean(nextState) ? nowIso : s.buildTime || nowIso;

    const snapshot: TravelGuideData = {
      firebaseDbUrl: globalFbUrl || s.firebaseDbUrl,
      firebaseRoomId: resolvedRoomId,
      tripType: s.tripType || 'international',
      ownerId: resolvedOwnerId,
      ownerName: resolvedOwnerName,
      isCoEditing: resolvedIsCoEditing,
      publicShareId: s.publicShareId || existingMeta?.publicShareId || '',
      collaborators: resolvedCollaborators,
      kickedCollaboratorIds: resolvedKickedIds,
      guideTitle: s.guideTitle,
      guideSubtitle: s.guideSubtitle,
      guideSummary: s.guideSummary,
      companions: s.companions || '',
      startDate: s.startDate,
      endDate: s.endDate,
      coverUrl: s.coverUrl,
      flights: s.flights,
      flightInTime: s.flightInTime,
      flightInNo: s.flightInNo,
      flightInDep: s.flightInDep,
      flightInArr: s.flightInArr,
      flightOutTime: s.flightOutTime,
      flightOutNo: s.flightOutNo,
      flightOutDep: s.flightOutDep,
      flightOutArr: s.flightOutArr,
      hotels: s.hotels,
      days: s.days,
      shopping: s.shopping,
      coupons: s.coupons,
      docs: s.docs,
      generalNote: s.generalNote || '',
      expenseTargetCurrency: s.expenseTargetCurrency || 'TWD',
      expenseRateMode: s.expenseRateMode === 'cash' ? 'cash' : 'spot',
      handbookTheme: s.appTheme || s.handbookTheme || 'classic',
      createdAt: resolvedCreatedAt,
      buildTime: resolvedBuildTime,
    };

    safeSetStorage(getGuideKeyForUser(userId, pid), JSON.stringify(snapshot));

    const cleanTitle = (s.guideTitle || '').trim() || '未命名新旅程';
    const cleanCover =
      (s.coverUrl || '').trim() ||
      'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=600&q=80';

    const updatedMeta: ProjectMeta = {
      id: pid,
      title: cleanTitle,
      tripType: s.tripType || 'international',
      handbookTheme: s.appTheme || s.handbookTheme || 'classic',
      startDate: inferredStart,
      endDate: inferredEnd,
      cover: cleanCover,
      createdAt: resolvedCreatedAt,
      updatedAt: resolvedBuildTime,
      companions: (s.companions || '').trim(),
      ownerId: resolvedOwnerId,
      ownerName: resolvedOwnerName,
      isCoEditing: resolvedIsCoEditing,
      isSharedWithMe: Boolean(existingMeta?.isSharedWithMe),
      roomId: resolvedRoomId,
      publicShareId: s.publicShareId || existingMeta?.publicShareId || '',
      collaborators: resolvedCollaborators,
    };

    if (existingIdx !== -1) {
      currentProjects[existingIdx] = {
        ...currentProjects[existingIdx],
        ...updatedMeta,
        cover: (s.coverUrl || '').trim() || currentProjects[existingIdx].cover || cleanCover,
      };
    } else {
      currentProjects.unshift(updatedMeta);
    }

    const cleanedProjects = purgeSampleProjectsIfHasCustomProjects(userId, currentProjects);
    safeSetStorage(getHubKeyForUser(userId), JSON.stringify(cleanedProjects));

    // 若會員已綁定本機自動備份資料夾，背景自動寫入實體 .json 檔（預設防抖 900ms + 過濾注音半成品並自動清理同 ID 舊檔）
    syncProjectToLocalFolder(
      userId,
      username,
      cleanedProjects,
      pid,
      snapshot,
      immediate
    ).catch(() => {});

    // 完全只靠「💾 儲存」(immediate === true) 才上傳至雲端大廳與公開唯讀快照；一般打字編輯僅暫存本機
    if (immediate) {
      scheduleAutoPushHubToFirebase(userId, username, cleanedProjects, true);

      const resolvedPubShareId = (
        s.publicShareId ||
        existingMeta?.publicShareId ||
        safeGetStorage(`travel_public_shared_id_${pid}`) ||
        ''
      ).trim();
      const belongsToAnotherProject =
        Boolean(resolvedPubShareId) &&
        cleanedProjects.some(
          (p) =>
            p.id !== pid &&
            (p.id === resolvedPubShareId ||
              p.roomId === resolvedPubShareId ||
              p.publicShareId === resolvedPubShareId)
        );
      if (resolvedPubShareId && !belongsToAnotherProject) {
        clearPendingPublicGuidePushTimer();
        const frozenShareThemeRaw = safeGetStorage(
          `travel_public_shared_theme_${resolvedPubShareId}`
        );
        const frozenShareTheme: HandbookThemeId =
          frozenShareThemeRaw === 'classic' ||
          frozenShareThemeRaw === 'alpine' ||
          frozenShareThemeRaw === 'paris' ||
          frozenShareThemeRaw === 'gundam' ||
          frozenShareThemeRaw === 'champagne' ||
          frozenShareThemeRaw === 'rose' ||
          frozenShareThemeRaw === 'peach'
            ? frozenShareThemeRaw
            : snapshot.handbookTheme || 'classic';
        publishPublicReadOnlyGuide(resolvedPubShareId, {
          ...snapshot,
          handbookTheme: frozenShareTheme,
        }).catch(() => {});
      }
    }

    return {
      projects: cleanedProjects,
      startDate: inferredStart,
      endDate: inferredEnd,
      firebaseRoomId: resolvedRoomId,
      firebaseDbUrl: snapshot.firebaseDbUrl,
    };
  };

  const applyAndPersist = (updater: (state: GuideState) => Partial<GuideState>) => {
    set((state) => {
      const partial = updater(state);
      const syncResult = persistCurrentProject(partial, false);
      return {
        ...partial,
        ...(syncResult || {}),
        buildTime: new Date().toISOString(),
      };
    });
  };

  return {
    ...DEFAULT_SAMPLE_DATA,
    activeView: 'hub',
    hubTab: 'all',
    appTheme: loadSavedAppThemeForUser(initialUserId),
    currentProjectId: null,
    isUnsavedNewProject: false,
    hasUnsavedDraftEdits: false,
    projects: initialProjects,
    trashedProjects: initialTrash,
    showInlinePreview: false,
    isPreviewModalOpen: false,
    isThemeModalOpen: false,

    setAppTheme: (theme) => {
      const safeTheme: HandbookThemeId = sanitizeHandbookThemeId(theme) || 'classic';
      const nowIso = new Date().toISOString();
      const user = useAuthStore.getState().currentUser;
      if (user?.userId) {
        safeSetStorage(APP_THEME_USER_PREFIX + user.userId, safeTheme);
        safeSetStorage(APP_THEME_UPDATED_AT_PREFIX + user.userId, nowIso);
        saveCloudUserAppTheme(user.userId, user.username || '', safeTheme, nowIso).catch(
          () => {}
        );
      } else {
        safeSetStorage(APP_THEME_STORAGE_KEY, safeTheme);
      }
      set({ appTheme: safeTheme, handbookTheme: safeTheme });
    },

    syncAppThemeFromCloud: async (targetUserId) => {
      const user = useAuthStore.getState().currentUser;
      const uid = targetUserId || user?.userId || '';
      if (!uid || uid.startsWith('guest_')) return;

      const username = user && user.userId === uid ? user.username || '' : '';
      const cloudRes = await fetchCloudUserPreferences(uid, username);
      if (!cloudRes.ok) return;

      // 若非同步期間使用者已登出或切換成其他帳號，放棄寫入
      const latestUser = useAuthStore.getState().currentUser;
      if (!latestUser || latestUser.userId !== uid) return;

      const localUserTheme = readUserLocalTheme(uid);
      const localUpdatedAt = readUserLocalThemeUpdatedAt(uid);
      const localMs = localUpdatedAt ? Date.parse(localUpdatedAt) : 0;
      const cloudMs = cloudRes.appThemeUpdatedAt
        ? Date.parse(cloudRes.appThemeUpdatedAt)
        : 0;

      if (cloudRes.appTheme) {
        const shouldAdoptCloud =
          !localUpdatedAt ||
          !Number.isFinite(localMs) ||
          localMs <= 0 ||
          (Number.isFinite(cloudMs) && cloudMs >= localMs);

        if (shouldAdoptCloud) {
          const effectiveTs = cloudRes.appThemeUpdatedAt || new Date().toISOString();
          safeSetStorage(APP_THEME_USER_PREFIX + uid, cloudRes.appTheme);
          safeSetStorage(APP_THEME_UPDATED_AT_PREFIX + uid, effectiveTs);
          set({ appTheme: cloudRes.appTheme, handbookTheme: cloudRes.appTheme });
        } else if (localUserTheme && localUpdatedAt) {
          // 本機設定比雲端更新（例如離線時剛切完主題），回推至雲端
          saveCloudUserAppTheme(uid, username, localUserTheme, localUpdatedAt).catch(
            () => {}
          );
        }
        return;
      }

      // 雲端尚無該使用者的主題紀錄：將現有本機設定（含舊版全瀏覽器設定）無痛遷移至雲端一次
      const seedTheme = localUserTheme || readLegacyGlobalTheme();
      if (seedTheme) {
        const seedTs = localUpdatedAt || new Date().toISOString();
        safeSetStorage(APP_THEME_USER_PREFIX + uid, seedTheme);
        safeSetStorage(APP_THEME_UPDATED_AT_PREFIX + uid, seedTs);
        set({ appTheme: seedTheme, handbookTheme: seedTheme });
        saveCloudUserAppTheme(uid, username, seedTheme, seedTs).catch(() => {});
      }
    },

    setThemeModalOpen: (open) => set({ isThemeModalOpen: open }),

    setHubTab: (tab) => {
      clearPendingPublicGuidePushTimer();
      if (get().activeView === 'generator') {
        const syncResult = get().isUnsavedNewProject
          ? undefined
          : persistCurrentProject(undefined, false);
        set({
          ...(syncResult || {}),
          activeView: 'hub',
          hubTab: tab,
          currentProjectId: null,
          isUnsavedNewProject: false,
          hasUnsavedDraftEdits: false,
          publicShareId: '',
          isCoEditing: false,
          showInlinePreview: false,
          isPreviewModalOpen: false,
        });
      } else {
        set({ hubTab: tab });
      }
    },

    reloadProjectsForUser: (userId) => {
      clearPendingPublicGuidePushTimer();
      const userProjects = loadOrInitUserProjects(userId);
      const userTrash = loadAndPurgeUserTrash(userId);
      const cachedUserTheme = readUserLocalTheme(userId) || 'classic';
      set({
        projects: userProjects,
        trashedProjects: userTrash,
        appTheme: cachedUserTheme,
        handbookTheme: cachedUserTheme,
        activeView: 'hub',
        currentProjectId: null,
        isUnsavedNewProject: false,
        hasUnsavedDraftEdits: false,
        publicShareId: '',
        isCoEditing: false,
        showInlinePreview: false,
        isPreviewModalOpen: false,
      });
    },

    syncGlobalSettingsToCurrentProject: () => {
      const userId = getActiveUserId();
      const globalFbUrl = getGlobalFirebaseUrlForUser(userId);
      set({ firebaseDbUrl: globalFbUrl });
    },

    getProjectDataById: (projectId) => {
      const userId = getActiveUserId();
      const raw = safeGetStorage(getGuideKeyForUser(userId, projectId));
      if (!raw) return null;
      try {
        return normalizeGuideData(JSON.parse(raw), projectId, userId);
      } catch {
        return null;
      }
    },

    replaceAllProjectsFromCloud: (projects, guidesMap) => {
      const userId = getActiveUserId();
      const prevLocalProjects = get().projects;
      const prevLocalCoverById = new Map<string, string>();
      prevLocalProjects.forEach((lp) => {
        if (lp.cover && lp.cover.trim()) {
          prevLocalCoverById.set(lp.id, lp.cover.trim());
        }
      });

      const mergedProjects = projects.map((cp) => {
        const cloudCover = (cp.cover || '').trim();
        const cloudGuideCover = (guidesMap?.[cp.id]?.coverUrl || '').trim();
        const localFallbackCover = prevLocalCoverById.get(cp.id) || '';
        const resolvedCover = cloudCover || cloudGuideCover || localFallbackCover;
        return resolvedCover !== cp.cover ? { ...cp, cover: resolvedCover } : cp;
      });

      const mergedCoverById = new Map<string, string>();
      mergedProjects.forEach((p) => {
        if (p.cover && p.cover.trim()) mergedCoverById.set(p.id, p.cover.trim());
      });

      Object.entries(guidesMap).forEach(([pid, gData]) => {
        const normalized = normalizeGuideData(gData, pid, userId);
        if (!normalized.coverUrl || !normalized.coverUrl.trim()) {
          const existingLocalStr = safeGetStorage(getGuideKeyForUser(userId, pid));
          let existingLocalCover = '';
          if (existingLocalStr) {
            try {
              const parsed = JSON.parse(existingLocalStr);
              existingLocalCover = (parsed?.coverUrl || '').trim();
            } catch {}
          }
          normalized.coverUrl =
            mergedCoverById.get(pid) || existingLocalCover || normalized.coverUrl;
        }
        safeSetStorage(
          getGuideKeyForUser(userId, pid),
          JSON.stringify(normalized)
        );
      });

      const cleanedProjects = purgeSampleProjectsIfHasCustomProjects(userId, mergedProjects);
      safeSetStorage(getHubKeyForUser(userId), JSON.stringify(cleanedProjects));
      set({
        projects: cleanedProjects,
        activeView: 'hub',
        currentProjectId: null,
      });
    },

    openProjectInGenerator: (projectId, autoPreview = false) => {
      const userId = getActiveUserId();
      const savedStr = safeGetStorage(getGuideKeyForUser(userId, projectId));
      const projectMeta = get().projects.find((p) => p.id === projectId);
      let loadedData: TravelGuideData;

      if (savedStr) {
        try {
          loadedData = normalizeGuideData(JSON.parse(savedStr), projectId, userId);
        } catch {
          loadedData = createBlankGuideData(projectId, userId);
        }
      } else {
        loadedData = createBlankGuideData(projectId, userId);
        if (projectMeta) {
          loadedData.guideTitle = projectMeta.title;
          loadedData.startDate = projectMeta.startDate;
          loadedData.endDate = projectMeta.endDate;
          loadedData.coverUrl = projectMeta.cover;
          loadedData.flightInTime = projectMeta.startDate.replace(/-/g, '/');
          if (loadedData.flights[0]) {
            loadedData.flights[0].time = loadedData.flightInTime;
          }
        }
      }

      if (projectMeta) {
        if (!loadedData.startDate) loadedData.startDate = projectMeta.startDate;
        if (!loadedData.endDate) loadedData.endDate = projectMeta.endDate;
        if (!loadedData.coverUrl) loadedData.coverUrl = projectMeta.cover;
        if (projectMeta.ownerId) loadedData.ownerId = projectMeta.ownerId;
        if (projectMeta.ownerName) loadedData.ownerName = projectMeta.ownerName;
        if (projectMeta.isCoEditing || projectMeta.isSharedWithMe) {
          loadedData.isCoEditing = true;
        }
        if (projectMeta.roomId) loadedData.firebaseRoomId = projectMeta.roomId;
        if (projectMeta.publicShareId && !loadedData.publicShareId) {
          loadedData.publicShareId = projectMeta.publicShareId;
        }
        if (projectMeta.createdAt && !loadedData.createdAt) {
          loadedData.createdAt = projectMeta.createdAt;
        }
        if (
          projectMeta.collaborators &&
          (!loadedData.collaborators || loadedData.collaborators.length === 0)
        ) {
          loadedData.collaborators = projectMeta.collaborators;
        }
      }

      loadedData.firebaseDbUrl = getGlobalFirebaseUrlForUser(userId);
      loadedData.publicShareId = (loadedData.publicShareId || '').trim();
      clearPendingPublicGuidePushTimer();

      set({
        ...loadedData,
        currentProjectId: projectId,
        isUnsavedNewProject: false,
        hasUnsavedDraftEdits: false,
        activeView: 'generator',
        showInlinePreview: autoPreview,
        isPreviewModalOpen: false,
      });
    },

    openProjectInPreviewModal: (projectId) => {
      const userId = getActiveUserId();
      const savedStr = safeGetStorage(getGuideKeyForUser(userId, projectId));
      const projectMeta = get().projects.find((p) => p.id === projectId);
      let loadedData: TravelGuideData;

      if (savedStr) {
        try {
          loadedData = normalizeGuideData(JSON.parse(savedStr), projectId, userId);
        } catch {
          loadedData = createBlankGuideData(projectId, userId);
        }
      } else {
        loadedData = createBlankGuideData(projectId, userId);
        if (projectMeta) {
          loadedData.guideTitle = projectMeta.title;
          loadedData.startDate = projectMeta.startDate;
          loadedData.endDate = projectMeta.endDate;
          loadedData.coverUrl = projectMeta.cover;
        }
      }

      if (projectMeta) {
        if (!loadedData.startDate) loadedData.startDate = projectMeta.startDate;
        if (!loadedData.endDate) loadedData.endDate = projectMeta.endDate;
        if (!loadedData.coverUrl) loadedData.coverUrl = projectMeta.cover;
        if (projectMeta.ownerId) loadedData.ownerId = projectMeta.ownerId;
        if (projectMeta.ownerName) loadedData.ownerName = projectMeta.ownerName;
        if (projectMeta.isCoEditing || projectMeta.isSharedWithMe) {
          loadedData.isCoEditing = true;
        }
        if (projectMeta.roomId) loadedData.firebaseRoomId = projectMeta.roomId;
        if (projectMeta.publicShareId && !loadedData.publicShareId) {
          loadedData.publicShareId = projectMeta.publicShareId;
        }
        if (projectMeta.createdAt && !loadedData.createdAt) {
          loadedData.createdAt = projectMeta.createdAt;
        }
        if (
          projectMeta.collaborators &&
          (!loadedData.collaborators || loadedData.collaborators.length === 0)
        ) {
          loadedData.collaborators = projectMeta.collaborators;
        }
      }

      loadedData.firebaseDbUrl = getGlobalFirebaseUrlForUser(userId);
      loadedData.publicShareId = (loadedData.publicShareId || '').trim();
      clearPendingPublicGuidePushTimer();

      // 不切換至 generator 編輯頁，直接載入資料並在當前頁面開啟唯讀預覽開窗
      set({
        ...loadedData,
        currentProjectId: projectId,
        isUnsavedNewProject: false,
        hasUnsavedDraftEdits: false,
        isPreviewModalOpen: true,
      });

      // 若為共編專案（無論擁有者或受邀會員），開啟「📖 翻閱手冊」時立即向 /shared_rooms/<roomId>.json 拉取最新已儲存內容
      const isCoEditTarget = Boolean(
        projectMeta?.isCoEditing || projectMeta?.isSharedWithMe || loadedData.isCoEditing
      );
      const targetRoomId = (
        projectMeta?.roomId ||
        loadedData.firebaseRoomId ||
        ''
      ).trim();
      if (isCoEditTarget && targetRoomId) {
        const endpoint = getSharedRoomEndpointUrl(targetRoomId);
        if (endpoint) {
          fetch(`${endpoint}?t=${Date.now()}`, { cache: 'no-store' })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
              if (!data || data.deletedByOwner === true || data.closedByOwner === true || !data.state) {
                return;
              }
              const cloudIso = data.updatedAt || data.state.buildTime || '';
              const normalized = normalizeGuideData(data.state, projectId, userId);
              normalized.firebaseDbUrl = getGlobalFirebaseUrlForUser(userId);
              normalized.firebaseRoomId = targetRoomId;
              normalized.isCoEditing = true;
              normalized.ownerId = projectMeta?.ownerId || normalized.ownerId || loadedData.ownerId;
              normalized.ownerName = projectMeta?.ownerName || normalized.ownerName || loadedData.ownerName;
              normalized.publicShareId =
                (normalized.publicShareId || projectMeta?.publicShareId || loadedData.publicShareId || '').trim();
              if (!normalized.coverUrl?.trim() && loadedData.coverUrl?.trim()) {
                normalized.coverUrl = loadedData.coverUrl;
              }
              if (cloudIso) normalized.buildTime = cloudIso;

              // 寫回本機快取與大廳清單，確保之後直接點編輯也能看到這份最新內容
              safeSetStorage(getGuideKeyForUser(userId, projectId), JSON.stringify(normalized));
              const latestProjects = get().projects.map((p) =>
                p.id === projectId
                  ? {
                      ...p,
                      title: (normalized.guideTitle || '').trim() || p.title,
                      startDate: normalized.startDate || p.startDate,
                      endDate: normalized.endDate || p.endDate,
                      companions: (normalized.companions || '').trim(),
                      cover: normalized.coverUrl?.trim() || p.cover,
                      collaborators: normalized.collaborators || p.collaborators,
                      updatedAt: cloudIso || p.updatedAt,
                    }
                  : p
              );
              safeSetStorage(getHubKeyForUser(userId), JSON.stringify(latestProjects));

              // 若使用者仍停留在這份手冊的預覽視窗，立即熱更新畫面
              if (get().isPreviewModalOpen && get().currentProjectId === projectId) {
                set({
                  ...normalized,
                  projects: latestProjects,
                });
              } else {
                set({ projects: latestProjects });
              }
            })
            .catch(() => {});
        }
      }
    },

    setPreviewModalOpen: (open) => set({ isPreviewModalOpen: open }),

    updateProjectCover: (projectId, coverUrl) => {
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'guest';
      const cleanCover =
        (coverUrl || '').trim() ||
        'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=720&q=80';
      const nowIso = new Date().toISOString();

      // 1. 更新大廳卡片清單中的 cover
      const nextProjects = get().projects.map((p) =>
        p.id === projectId ? { ...p, cover: cleanCover, updatedAt: nowIso } : p
      );
      safeSetStorage(getHubKeyForUser(userId), JSON.stringify(nextProjects));

      // 2. 更新該專案明細中的 coverUrl
      const guideKey = getGuideKeyForUser(userId, projectId);
      const rawGuide = safeGetStorage(guideKey);
      let updatedGuide: TravelGuideData;
      if (rawGuide) {
        try {
          updatedGuide = normalizeGuideData(JSON.parse(rawGuide), projectId, userId);
        } catch {
          updatedGuide = createBlankGuideData(projectId, userId);
        }
      } else {
        updatedGuide = createBlankGuideData(projectId, userId);
        const meta = nextProjects.find((p) => p.id === projectId);
        if (meta) {
          updatedGuide.guideTitle = meta.title;
          updatedGuide.startDate = meta.startDate;
          updatedGuide.endDate = meta.endDate;
        }
      }
      updatedGuide.coverUrl = cleanCover;
      updatedGuide.buildTime = nowIso;
      safeSetStorage(guideKey, JSON.stringify(updatedGuide));

      // 3. 若目前正在編輯器開啟此專案，同步更新當前 state 的 coverUrl
      const isCurrent = get().currentProjectId === projectId;
      set({
        projects: nextProjects,
        ...(isCurrent ? { coverUrl: cleanCover, buildTime: nowIso } : {}),
      });

      // 4. 立即同步寫入本機綁定備份資料夾與 Firebase 雲端（含 Base64 圖片資料）
      syncProjectToLocalFolder(
        userId,
        username,
        nextProjects,
        projectId,
        updatedGuide,
        true
      ).catch(() => {});
      scheduleAutoPushHubToFirebase(userId, username, nextProjects, true);

      // 5. 若此專案已開啟共同編輯（或為受邀共編專案），同步立即寫入 /shared_rooms/<roomId>.json 並押上最新時間戳，避免進入編輯器時被舊封面覆蓋
      const targetMeta = nextProjects.find((p) => p.id === projectId);
      if (targetMeta?.isCoEditing || targetMeta?.isSharedWithMe || updatedGuide.isCoEditing) {
        const roomId = (
          targetMeta?.roomId ||
          updatedGuide.firebaseRoomId ||
          projectId
        ).trim();
        if (roomId) {
          restoreSharedRoomByOwner(
            roomId,
            { ...updatedGuide, buildTime: nowIso },
            updatedGuide.ownerId || targetMeta?.ownerId || userId,
            updatedGuide.ownerName || targetMeta?.ownerName || username,
            getGlobalFirebaseUrlForUser(userId)
          ).catch(() => {});
        }
      }

      // 6. 若此專案曾透過「🔗 分享手冊」發佈過唯讀連結，同步立即更新公開唯讀封面
      const pubShareId = (
        updatedGuide.publicShareId ||
        targetMeta?.publicShareId ||
        safeGetStorage(`travel_public_shared_id_${projectId}`) ||
        ''
      ).trim();
      if (pubShareId) {
        const frozenShareThemeRaw = safeGetStorage(
          `travel_public_shared_theme_${pubShareId}`
        );
        const frozenShareTheme: HandbookThemeId =
          frozenShareThemeRaw === 'classic' ||
          frozenShareThemeRaw === 'alpine' ||
          frozenShareThemeRaw === 'paris' ||
          frozenShareThemeRaw === 'gundam' ||
          frozenShareThemeRaw === 'champagne' ||
          frozenShareThemeRaw === 'rose' ||
          frozenShareThemeRaw === 'peach'
            ? frozenShareThemeRaw
            : updatedGuide.handbookTheme || 'classic';
        publishPublicReadOnlyGuide(pubShareId, {
          ...updatedGuide,
          handbookTheme: frozenShareTheme,
          buildTime: nowIso,
        }).catch(() => {});
      }
    },

    autoPullHubFromCloudIfConfigured: async () => {
      const user = useAuthStore.getState().currentUser;
      if (!user) return;
      const resolved = resolveEffectiveHubFirebaseConfig(user.userId);
      const fbUrl = resolved.firebaseDbUrl;
      if (!fbUrl) return;

      try {
        const res = await pullEntireHubFromFirebase(fbUrl, user.username, user.userId);
        if (res.ok && res.payload && Array.isArray(res.payload.projects)) {
          const cloudProjects = res.payload.projects;
          const cloudGuides = res.payload.guidesMap || {};
          if (cloudProjects.length > 0) {
            get().replaceAllProjectsFromCloud(cloudProjects, cloudGuides);
          }
        } else {
          // 若雲端尚無該帳號的大廳備份，但本機目前已有自建專案，自動將本機專案推播初始化上雲端
          const localProjects = get().projects;
          const hasCustomLocal = localProjects.some((p) => !isSampleProjectId(p.id));
          if (hasCustomLocal) {
            scheduleAutoPushHubToFirebase(user.userId, user.username, localProjects, true);
          }
        }
      } catch {}
      // 同步巡檢受邀共編的他人專案是否已被原主人刪除，並同步更新主人端共編專案的最新共編人清單
      await get().pruneDeletedSharedProjectsForCollaborator();
      await get().refreshOwnerCoEditingProjectsFromCloud();
    },

    refreshOwnerCoEditingProjectsFromCloud: async () => {
      const user = useAuthStore.getState().currentUser;
      if (!user) return;
      const currentProjects = get().projects;
      // 同時巡檢「我開啟的共編專案」與「我受邀參與的共編專案」，將 /shared_rooms/<roomId>.json 最新儲存內容完整同步回大廳與本機快取
      const coEditProjects = currentProjects.filter(
        (p) => Boolean(p.isCoEditing) || Boolean(p.isSharedWithMe)
      );
      if (coEditProjects.length === 0) return;

      let changed = false;
      const updatedMetaMap = new Map<string, Partial<ProjectMeta>>();
      const updatedGuideMap = new Map<string, TravelGuideData>();

      await Promise.all(
        coEditProjects.map(async (proj) => {
          const roomId = (proj.roomId || proj.id || '').trim();
          if (!roomId) return;
          try {
            const endpoint = getSharedRoomEndpointUrl(roomId);
            if (!endpoint) return;
            const res = await fetch(`${endpoint}?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json();
            if (!data || data.deletedByOwner === true || data.closedByOwner === true || !data.state) {
              return;
            }

            const cloudIso = data.updatedAt || data.state.buildTime || '';
            const gKey = getGuideKeyForUser(user.userId, proj.id);
            const gRaw = safeGetStorage(gKey);
            let localGuide: TravelGuideData | null = null;
            if (gRaw) {
              try {
                localGuide = JSON.parse(gRaw);
              } catch {}
            }

            const localIso = localGuide?.buildTime || proj.updatedAt || '';
            const cloudList: CollaboratorEntry[] = Array.isArray(data.state.collaborators)
              ? data.state.collaborators
              : proj.collaborators || [];
            const collabsChanged =
              JSON.stringify(cloudList) !== JSON.stringify(proj.collaborators || []);
            const contentChanged = Boolean(cloudIso && cloudIso !== localIso);

            if (contentChanged || collabsChanged || !localGuide) {
              const normalized = normalizeGuideData(data.state, proj.id, user.userId);
              normalized.firebaseDbUrl = getGlobalFirebaseUrlForUser(user.userId);
              normalized.firebaseRoomId = roomId;
              normalized.isCoEditing = true;
              if (proj.ownerId) normalized.ownerId = proj.ownerId;
              if (proj.ownerName) normalized.ownerName = proj.ownerName;
              if (!normalized.coverUrl?.trim() && (localGuide?.coverUrl || proj.cover)) {
                normalized.coverUrl = localGuide?.coverUrl || proj.cover;
              }
              normalized.createdAt =
                proj.createdAt || localGuide?.createdAt || normalized.createdAt;
              if (cloudIso) normalized.buildTime = cloudIso;

              safeSetStorage(gKey, JSON.stringify(normalized));
              updatedGuideMap.set(proj.id, normalized);
              updatedMetaMap.set(proj.id, {
                title: (normalized.guideTitle || '').trim() || proj.title,
                tripType: normalized.tripType || proj.tripType,
                startDate: normalized.startDate || proj.startDate,
                endDate: normalized.endDate || proj.endDate,
                companions: (normalized.companions || '').trim(),
                cover: normalized.coverUrl?.trim() || proj.cover,
                collaborators: cloudList,
                updatedAt: cloudIso || proj.updatedAt,
              });
              changed = true;
            }
          } catch {}
        })
      );

      if (changed) {
        const nextProjects = get().projects.map((p) =>
          updatedMetaMap.has(p.id) ? { ...p, ...updatedMetaMap.get(p.id) } : p
        );
        safeSetStorage(getHubKeyForUser(user.userId), JSON.stringify(nextProjects));
        const activePid = get().currentProjectId;
        if (activePid && updatedGuideMap.has(activePid) && get().isPreviewModalOpen) {
          set({
            ...updatedGuideMap.get(activePid)!,
            projects: nextProjects,
          });
        } else if (activePid && updatedMetaMap.has(activePid)) {
          set({
            projects: nextProjects,
            collaborators: updatedMetaMap.get(activePid)?.collaborators || get().collaborators,
          });
        } else {
          set({ projects: nextProjects });
        }
      }
    },

    removeCollaboratorByOwner: async (projectId, collaboratorKey) => {
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'admin';
      const targetMeta = get().projects.find((p) => p.id === projectId);
      if (!targetMeta || targetMeta.isSharedWithMe) return;

      const filterFn = (c: CollaboratorEntry) =>
        c.userId !== collaboratorKey && c.name !== collaboratorKey;

      const removedEntries = (targetMeta.collaborators || []).filter((c) => !filterFn(c));
      const nextCollabs = (targetMeta.collaborators || []).filter(filterFn);
      const nextProjects = get().projects.map((p) =>
        p.id === projectId ? { ...p, collaborators: nextCollabs } : p
      );
      safeSetStorage(getHubKeyForUser(userId), JSON.stringify(nextProjects));

      const keysToKick = new Set<string>([collaboratorKey]);
      removedEntries.forEach((entry) => {
        if (entry.userId) keysToKick.add(entry.userId);
        if (entry.name) keysToKick.add(entry.name);
      });

      const gKey = getGuideKeyForUser(userId, projectId);
      const gRaw = safeGetStorage(gKey);
      let updatedGuide: TravelGuideData | null = null;
      if (gRaw) {
        try {
          const parsed: TravelGuideData = JSON.parse(gRaw);
          parsed.collaborators = (parsed.collaborators || []).filter(filterFn);
          const kickedSet = new Set(parsed.kickedCollaboratorIds || []);
          keysToKick.forEach((k) => kickedSet.add(k));
          parsed.kickedCollaboratorIds = Array.from(kickedSet);
          parsed.buildTime = new Date().toISOString();
          safeSetStorage(gKey, JSON.stringify(parsed));
          updatedGuide = parsed;
        } catch {}
      }

      if (get().currentProjectId === projectId) {
        const currentKicked = new Set(get().kickedCollaboratorIds || []);
        keysToKick.forEach((k) => currentKicked.add(k));
        set({
          projects: nextProjects,
          collaborators: nextCollabs,
          kickedCollaboratorIds: Array.from(currentKicked),
          buildTime: new Date().toISOString(),
        });
      } else {
        set({ projects: nextProjects });
      }

      // 立即將更新後的共編人清單與封鎖名單同步推上 /shared_rooms/<roomId>.json
      const roomId = (targetMeta.roomId || projectId).trim();
      if (roomId && updatedGuide) {
        await restoreSharedRoomByOwner(
          roomId,
          updatedGuide,
          userId,
          username,
          getGlobalFirebaseUrlForUser(userId)
        );
      }
      scheduleAutoPushHubToFirebase(userId, username, nextProjects, true);
    },

    unblockCollaboratorByOwner: async (projectId, kickedKey) => {
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'admin';
      const targetMeta = get().projects.find((p) => p.id === projectId);
      if (!targetMeta || targetMeta.isSharedWithMe) return;

      const targetLower = (kickedKey || '').trim().toLowerCase();
      const filterKicked = (k: string) => k.trim().toLowerCase() !== targetLower;

      const gKey = getGuideKeyForUser(userId, projectId);
      const gRaw = safeGetStorage(gKey);
      let updatedGuide: TravelGuideData | null = null;
      if (gRaw) {
        try {
          const parsed: TravelGuideData = JSON.parse(gRaw);
          parsed.kickedCollaboratorIds = (parsed.kickedCollaboratorIds || []).filter(filterKicked);
          parsed.buildTime = new Date().toISOString();
          safeSetStorage(gKey, JSON.stringify(parsed));
          updatedGuide = parsed;
        } catch {}
      }

      if (get().currentProjectId === projectId) {
        const nextKicked = (get().kickedCollaboratorIds || []).filter(filterKicked);
        set({
          kickedCollaboratorIds: nextKicked,
          buildTime: new Date().toISOString(),
        });
      }

      const roomId = (targetMeta.roomId || projectId).trim();
      if (roomId && updatedGuide) {
        await restoreSharedRoomByOwner(
          roomId,
          updatedGuide,
          userId,
          username,
          getGlobalFirebaseUrlForUser(userId)
        );
      }
      scheduleAutoPushHubToFirebase(userId, username, get().projects, true);
    },

    disableCoEditingForCurrentProject: async () => {
      const s = get();
      const pid = s.currentProjectId;
      if (!pid) return;
      const user = useAuthStore.getState().currentUser;
      if (!user) return;
      const targetMeta = s.projects.find((p) => p.id === pid);
      if (targetMeta?.isSharedWithMe) return;

      const roomId = (s.firebaseRoomId || targetMeta?.roomId || pid).trim();
      const nowIso = new Date().toISOString();

      // 1. 立即下架雲端共編房間（寫入 closedByOwner + deletedByOwner，使所有線上旅伴與訪客自動退房並移出大廳）
      if (roomId) {
        await markSharedRoomClosedByOwner(roomId, user.userId, user.username);
      }

      // 2. 更新本地專案資料與大廳清單（關閉 isCoEditing、清空線上共編名單，保留 kickedCollaboratorIds 防重開後舊黑名單混入）
      const nextProjects = s.projects.map((p) =>
        p.id === pid
          ? { ...p, isCoEditing: false, collaborators: [], updatedAt: nowIso }
          : p
      );
      safeSetStorage(getHubKeyForUser(user.userId), JSON.stringify(nextProjects));

      const updatedSnapshot: TravelGuideData = {
        ...s.getSnapshot(),
        isCoEditing: false,
        collaborators: [],
        buildTime: nowIso,
      };
      safeSetStorage(getGuideKeyForUser(user.userId, pid), JSON.stringify(updatedSnapshot));

      set({
        isCoEditing: false,
        collaborators: [],
        projects: nextProjects,
        buildTime: nowIso,
      });

      syncProjectToLocalFolder(
        user.userId,
        user.username,
        nextProjects,
        pid,
        updatedSnapshot,
        true
      ).catch(() => {});
      scheduleAutoPushHubToFirebase(user.userId, user.username, nextProjects, true);
    },

    pruneDeletedSharedProjectsForCollaborator: async () => {
      const user = useAuthStore.getState().currentUser;
      if (!user) return;
      const currentProjects = get().projects;
      const sharedProjects = currentProjects.filter((p) => Boolean(p.isSharedWithMe));
      if (sharedProjects.length === 0) return;

      const deletedIds = new Set<string>();
      await Promise.all(
        sharedProjects.map(async (proj) => {
          const roomId = (proj.roomId || proj.id || '').trim();
          if (!roomId) return;
          try {
            const endpoint = getSharedRoomEndpointUrl(roomId);
            if (!endpoint) return;
            const res = await fetch(`${endpoint}?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json();
            // 若雲端節點為 null（已被主人永久刪除）、標記 deletedByOwner / closedByOwner === true，或自己已被主人踢除
            const isKicked = isUserInKickedList(
              data?.state?.kickedCollaboratorIds,
              user.userId,
              user.username,
              user.email
            );
            if (
              !data ||
              data.deletedByOwner === true ||
              data.closedByOwner === true ||
              !data.state ||
              isKicked
            ) {
              deletedIds.add(proj.id);
            }
          } catch {}
        })
      );

      if (deletedIds.size > 0) {
        const latestProjects = get().projects;
        const nextProjects = latestProjects.filter((p) => !deletedIds.has(p.id));
        deletedIds.forEach((pid) => {
          safeRemoveStorage(getGuideKeyForUser(user.userId, pid));
          removeProjectFileFromLocalTrash(user.userId, user.username, pid).catch(() => {});
        });
        safeSetStorage(getHubKeyForUser(user.userId), JSON.stringify(nextProjects));
        syncProjectToLocalFolder(user.userId, user.username, nextProjects, null, null, true).catch(
          () => {}
        );
        scheduleAutoPushHubToFirebase(user.userId, user.username, nextProjects, true);

        const activePid = get().currentProjectId;
        if (activePid && deletedIds.has(activePid)) {
          clearPendingPublicGuidePushTimer();
          set({
            projects: nextProjects,
            activeView: 'hub',
            currentProjectId: null,
            publicShareId: '',
            isCoEditing: false,
            isPreviewModalOpen: false,
          });
        } else {
          set({ projects: nextProjects });
        }
      }
    },

    removeSharedProjectDeletedByOwner: (projectIdOrRoomId) => {
      clearPendingPublicGuidePushTimer();
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'guest';
      const currentProjects = get().projects;
      const target = currentProjects.find(
        (p) =>
          p.isSharedWithMe &&
          (p.id === projectIdOrRoomId || p.roomId === projectIdOrRoomId)
      );
      const targetId = target ? target.id : projectIdOrRoomId;
      const nextProjects = currentProjects.filter((p) => p.id !== targetId);

      safeRemoveStorage(getGuideKeyForUser(userId, targetId));
      safeSetStorage(getHubKeyForUser(userId), JSON.stringify(nextProjects));
      syncProjectToLocalFolder(userId, username, nextProjects, null, null, true).catch(() => {});
      scheduleAutoPushHubToFirebase(userId, username, nextProjects, true);

      set({
        projects: nextProjects,
        activeView: 'hub',
        currentProjectId: null,
        publicShareId: '',
        isCoEditing: false,
        isPreviewModalOpen: false,
      });
    },

    joinSharedRoomProject: async (roomId) => {
      const cleanRoom = roomId.trim();
      if (!cleanRoom) return false;
      const currentUser = useAuthStore.getState().currentUser;
      if (!currentUser || !currentUser.email) {
        stripRoomParamFromUrl();
        showAppAlert('⚠️ 僅限已加入白名單的 Google 會員進入共同編輯功能。', {
          title: '無法加入共編',
          danger: true,
        });
        return false;
      }

      // 嚴格複驗白名單權限：只有存在於白名單的會員（或主管理者）才允許進入共編房間
      const whitelistAccess = await checkGoogleAccountAccess(currentUser.email);
      if (!whitelistAccess.ok || !whitelistAccess.allowed) {
        stripRoomParamFromUrl();
        useAuthStore
          .getState()
          .logout(
            whitelistAccess.message ||
              '⚠️ 僅限存在於系統白名單的會員進入共編功能；請聯繫管理者加入白名單。'
          );
        return false;
      }

      const userId = currentUser.userId;
      const username = currentUser.username || '旅伴';

      // 先從統一的管理者 Firebase /shared_rooms/<roomId>.json（或舊版 /guides/<roomId>.json）拉取該特定共編專案
      const base = getFirebaseDbUrl();
      if (!base) {
        showAppAlert('⚠️ 尚未設定 Firebase 連線資訊（env-config.js），無法進入共編房間。', {
          title: '連線設定缺失',
          danger: true,
        });
        return false;
      }
      const sharedEndpoint = `${base}shared_rooms/${encodeURIComponent(cleanRoom)}.json`;
      const legacyGuideEndpoint = `${base}guides/${encodeURIComponent(cleanRoom)}.json`;

      let cloudGuide: Partial<TravelGuideData> | null = null;
      let cloudUpdatedBy = '';
      let isDeletedByOwnerInCloud = false;
      let isClosedByOwnerInCloud = false;
      try {
        const res = await fetch(`${sharedEndpoint}?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.closedByOwner === true) {
            isClosedByOwnerInCloud = true;
          } else if (data?.deletedByOwner === true) {
            isDeletedByOwnerInCloud = true;
          } else if (data?.state) {
            cloudGuide = data.state;
            cloudUpdatedBy = data.updatedBy || '';
          }
        }
        if (!cloudGuide && !isDeletedByOwnerInCloud && !isClosedByOwnerInCloud) {
          const resLegacy = await fetch(`${legacyGuideEndpoint}?t=${Date.now()}`, {
            cache: 'no-store',
          });
          if (resLegacy.ok) {
            const dataLegacy = await resLegacy.json();
            if (dataLegacy?.closedByOwner === true) {
              isClosedByOwnerInCloud = true;
            } else if (dataLegacy?.deletedByOwner === true) {
              isDeletedByOwnerInCloud = true;
            } else if (dataLegacy?.state) {
              cloudGuide = dataLegacy.state;
              cloudUpdatedBy = dataLegacy.updatedBy || '';
            }
          }
        }
      } catch {}

      if (isClosedByOwnerInCloud || isDeletedByOwnerInCloud) {
        stripRoomParamFromUrl();
        const reasonMsg = isClosedByOwnerInCloud
          ? '⚠️ 此專案的共同編輯已被擁有者關閉，無法進入共編房間。'
          : '⚠️ 此共編專案已被專案主人刪除，無法進入共編房間。';
        get().removeSharedProjectDeletedByOwner(cleanRoom);
        showAppAlert(reasonMsg, {
          title: isClosedByOwnerInCloud ? '共編已關閉' : '共編專案已刪除',
          danger: true,
        });
        return false;
      }

      const currentList = get().projects;
      const existingMeta = currentList.find(
        (p) => p.id === cleanRoom || p.roomId === cleanRoom
      );

      let loadedData: TravelGuideData;
      if (cloudGuide) {
        loadedData = normalizeGuideData(cloudGuide, cleanRoom, userId);
        loadedData.firebaseRoomId = cleanRoom;
      } else {
        // 若本機已有此專案 ID（例如主揪自己在同一台瀏覽器點擊連結），直接讀取本機；否則建立該共編房間
        const localSaved = safeGetStorage(getGuideKeyForUser(userId, cleanRoom));
        if (localSaved) {
          try {
            loadedData = normalizeGuideData(JSON.parse(localSaved), cleanRoom, userId);
          } catch {
            loadedData = createBlankGuideData(cleanRoom, userId);
          }
        } else {
          loadedData = createBlankGuideData(cleanRoom, userId);
          loadedData.guideTitle = `共編旅程 (${cleanRoom})`;
        }
        loadedData.firebaseRoomId = cleanRoom;
      }

      const cloudOwnerId = cloudGuide?.ownerId;
      const cloudOwnerName = cloudGuide?.ownerName || cloudUpdatedBy || '主揪';

      // 判定當前登入者是否為該共編房間的原始主人（Owner）
      const isOwner = Boolean(
        (cloudOwnerId && cloudOwnerId === userId) ||
          (!cloudOwnerId && existingMeta && !existingMeta.isSharedWithMe)
      );

      loadedData.isCoEditing = true;
      loadedData.ownerId = isOwner ? userId : cloudOwnerId || 'shared_owner';
      loadedData.ownerName = isOwner ? username : cloudOwnerName;

      const currentUserEmail = currentUser.email || '';

      // 嚴格封鎖已被踢出的共編者：重開舊 ?room= 連結一律直接擋掉，不再自動解封
      if (
        !isOwner &&
        isUserInKickedList(
          loadedData.kickedCollaboratorIds,
          userId,
          username,
          currentUserEmail
        )
      ) {
        stripRoomParamFromUrl();
        const blockedMsg =
          '⚠️ 您已被專案擁有者移出此共編房間，無法透過此連結重新加入；如需重新加入，請聯繫專案擁有者解除封鎖。';
        get().removeSharedProjectDeletedByOwner(cleanRoom);
        showAppAlert(blockedMsg, {
          title: '已移出共編房間',
          danger: true,
        });
        return false;
      }

      // 若非房間主人（即受邀共編的白名單會員），自動將自己登記進此專案的共編人清單並寫回雲端
      if (!isOwner) {
        loadedData.collaborators = upsertCollaboratorEntry(
          loadedData.collaborators,
          {
            userId,
            name: username,
            role: 'member',
          },
          loadedData.ownerId,
          loadedData.ownerName
        );
        try {
          const nowIso = new Date().toISOString();
          await fetch(sharedEndpoint, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              state: { ...loadedData, firebaseDbUrl: '' },
              updatedAt: nowIso,
              updatedBy: username,
            }),
          });
        } catch {}
      }

      clearPendingPublicGuidePushTimer();

      // 絕不暴露底層 Firebase 網址
      loadedData.firebaseDbUrl = getGlobalFirebaseUrlForUser(userId);

      // 白名單會員模式：將這一個特定的共編專案加入個人大廳卡片清單，並直接打開雙欄編輯器
      const today = new Date().toISOString().split('T')[0];
      const nowIso = new Date().toISOString();
      const newMeta: ProjectMeta = {
        id: existingMeta ? existingMeta.id : cleanRoom,
        title: (loadedData.guideTitle || '').trim() || `共編旅程 (${cleanRoom})`,
        startDate: loadedData.startDate || today,
        endDate: loadedData.endDate || loadedData.startDate || today,
        cover:
          loadedData.coverUrl ||
          'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=600&q=80',
        createdAt:
          loadedData.createdAt ||
          existingMeta?.createdAt ||
          inferCreatedAtFromProjectId(cleanRoom) ||
          nowIso,
        updatedAt: loadedData.buildTime || nowIso,
        companions: (loadedData.companions || '').trim(),
        ownerId: loadedData.ownerId,
        ownerName: loadedData.ownerName,
        isCoEditing: true,
        isSharedWithMe: !isOwner,
        roomId: cleanRoom,
        collaborators: loadedData.collaborators || [],
      };

      const targetProjectId = newMeta.id;
      const existingIdx = currentList.findIndex((p) => p.id === targetProjectId);
      let nextProjects: ProjectMeta[];
      if (existingIdx !== -1) {
        nextProjects = currentList.map((p, idx) =>
          idx === existingIdx ? { ...p, ...newMeta } : p
        );
      } else {
        nextProjects = [newMeta, ...currentList];
      }

      safeSetStorage(getHubKeyForUser(userId), JSON.stringify(nextProjects));
      safeSetStorage(getGuideKeyForUser(userId, targetProjectId), JSON.stringify(loadedData));
      scheduleAutoPushHubToFirebase(userId, username, nextProjects, false);

      set({
        ...loadedData,
        currentProjectId: targetProjectId,
        isUnsavedNewProject: false,
        hasUnsavedDraftEdits: false,
        projects: nextProjects,
        activeView: 'generator',
        showInlinePreview: false,
        isPreviewModalOpen: false,
      });
      return true;
    },

    createNewBlankTripAndEnter: () => {
      clearPendingPublicGuidePushTimer();
      const userId = getActiveUserId();
      // 新建專案草稿完全留在記憶體中，不加入大廳 projects 清單、不編碼 Room ID、不上傳雲端；
      // 等到按下「💾 儲存」才正式建立並產生 YYYYMMDDHHMMSS+6碼，徹底杜絕放棄編輯返回大廳時一閃而過未建立專案
      const draftProjectId = `draft_${uid()}`;
      const today = new Date().toISOString().split('T')[0];
      const nowIso = new Date().toISOString();
      const blank = createBlankGuideData('', userId);
      blank.firebaseRoomId = '';
      blank.startDate = today;
      blank.endDate = today;
      blank.publicShareId = '';
      blank.createdAt = nowIso;
      blank.buildTime = nowIso;

      set({
        ...blank,
        firebaseRoomId: '',
        publicShareId: '',
        currentProjectId: draftProjectId,
        isUnsavedNewProject: true,
        hasUnsavedDraftEdits: false,
        activeView: 'generator',
        showInlinePreview: false,
        isPreviewModalOpen: false,
      });
    },

    discardUnsavedNewProject: () => {
      clearPendingPublicGuidePushTimer();
      set({
        activeView: 'hub',
        currentProjectId: null,
        isUnsavedNewProject: false,
        hasUnsavedDraftEdits: false,
        firebaseRoomId: '',
        publicShareId: '',
        isCoEditing: false,
        showInlinePreview: false,
        isPreviewModalOpen: false,
      });
    },

    returnToHub: () => {
      clearPendingPublicGuidePushTimer();
      if (get().isUnsavedNewProject) {
        get().discardUnsavedNewProject();
        return;
      }
      // 返回大廳僅做本機暫存，不自動上傳雲端（完全由「💾 儲存」控管雲端上傳）
      const syncResult = persistCurrentProject(undefined, false);
      set({
        ...(syncResult || {}),
        activeView: 'hub',
        currentProjectId: null,
        isUnsavedNewProject: false,
        hasUnsavedDraftEdits: false,
        publicShareId: '',
        isCoEditing: false,
        showInlinePreview: false,
      });
    },

    saveCurrentProjectToHub: (options) => {
      const sBefore = get();
      const activePid = sBefore.currentProjectId;
      const activeMetaBefore = activePid
        ? sBefore.projects.find((p) => p.id === activePid)
        : undefined;

      // 若為尚未按過儲存的新建草稿，於按下「💾 儲存」的這一刻才正式配發 YYYYMMDDHHMMSS+6碼作為專案與共編房間 ID
      let nextProjectId = activePid || '';
      let assignedRoomId = (sBefore.firebaseRoomId || activeMetaBefore?.roomId || '').trim();
      const existingIds = sBefore.projects.flatMap((p) => [
        p.id,
        p.roomId || '',
        p.publicShareId || '',
      ]);

      if (sBefore.isUnsavedNewProject || (nextProjectId && nextProjectId.startsWith('draft_'))) {
        const formalId = generateShortTripCode(existingIds);
        nextProjectId = formalId;
        assignedRoomId = formalId;
      } else if (
        !assignedRoomId &&
        nextProjectId &&
        !isSampleProjectId(nextProjectId) &&
        !activeMetaBefore?.isSharedWithMe
      ) {
        assignedRoomId = generateShortTripCode(existingIds);
      }

      const syncResult = persistCurrentProject(
        {
          currentProjectId: nextProjectId,
          firebaseRoomId: assignedRoomId,
          isUnsavedNewProject: false,
          hasUnsavedDraftEdits: false,
        },
        true
      );
      const nowIso = new Date().toISOString();
      if (syncResult) {
        set({
          ...syncResult,
          currentProjectId: nextProjectId,
          firebaseRoomId: assignedRoomId || syncResult.firebaseRoomId || '',
          isUnsavedNewProject: false,
          hasUnsavedDraftEdits: false,
          buildTime: nowIso,
        });
      }

      if (!options?.archiveSamplesIfNeeded) {
        return { archivedSampleCount: 0 };
      }

      const user = useAuthStore.getState().currentUser;
      const pid = get().currentProjectId;
      if (!user || !pid || isSampleProjectId(pid)) {
        return { archivedSampleCount: 0 };
      }

      const userId = user.userId;
      const username = user.username || 'member';
      const archivedFlagKey = `${SAMPLE_AUTO_ARCHIVED_PREFIX}${userId}`;
      if (safeGetStorage(archivedFlagKey) === '1') {
        return { archivedSampleCount: 0 };
      }

      const currentProjects = get().projects;
      const currentMeta = currentProjects.find((p) => p.id === pid);
      if (currentMeta?.isSharedWithMe) {
        return { archivedSampleCount: 0 };
      }

      const sampleMetas = currentProjects.filter((p) => isSampleProjectId(p.id));
      if (sampleMetas.length === 0) {
        safeSetStorage(archivedFlagKey, '1');
        return { archivedSampleCount: 0 };
      }

      const sampleFallbackMap: Record<string, TravelGuideData> = {
        'tokyo-2026': DEFAULT_SAMPLE_DATA,
        'sapporo-2026': SAPPORO_SAMPLE_DATA,
        'hcmc-2026': HCMC_SAMPLE_DATA,
        'seoul-2026': SEOUL_SAMPLE_DATA,
      };

      const deletedAt = new Date().toISOString();
      const expiresAt = new Date(Date.now() + TRASH_RETENTION_MS).toISOString();
      const existingTrash = loadAndPurgeUserTrash(userId);
      const existingTrashIds = new Set(existingTrash.map((t) => t.project.id));
      const newTrashEntries: TrashProjectEntry[] = [];

      sampleMetas.forEach((sampleMeta) => {
        const gKey = getGuideKeyForUser(userId, sampleMeta.id);
        const rawGuide = safeGetStorage(gKey);
        let guideObj: TravelGuideData;
        if (rawGuide) {
          try {
            guideObj = normalizeGuideData(JSON.parse(rawGuide), sampleMeta.id, userId);
          } catch {
            guideObj = sampleFallbackMap[sampleMeta.id] || createBlankGuideData(sampleMeta.id, userId);
          }
        } else {
          guideObj = sampleFallbackMap[sampleMeta.id] || createBlankGuideData(sampleMeta.id, userId);
        }

        if (!existingTrashIds.has(sampleMeta.id)) {
          newTrashEntries.push({
            project: sampleMeta,
            guideData: guideObj,
            deletedAt,
            expiresAt,
          });
        }
        safeRemoveStorage(gKey);
        moveProjectFileToLocalTrash(userId, username, sampleMeta.id, guideObj, deletedAt).catch(() => {});
      });

      const nextTrash = [...newTrashEntries, ...existingTrash];
      safeSetStorage(getTrashKeyForUser(userId), JSON.stringify(nextTrash));

      const nextProjects = currentProjects.filter((p) => !isSampleProjectId(p.id));
      safeSetStorage(getHubKeyForUser(userId), JSON.stringify(nextProjects));
      safeSetStorage(archivedFlagKey, '1');

      set({
        projects: nextProjects,
        trashedProjects: nextTrash,
      });

      scheduleAutoPushHubToFirebase(userId, username, nextProjects, true);
      return { archivedSampleCount: sampleMetas.length };
    },

    deleteProjectFromHub: (projectId) => {
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'guest';
      const targetMeta = get().projects.find((p) => p.id === projectId);
      const rawGuide = safeGetStorage(getGuideKeyForUser(userId, projectId));
      let guideData: TravelGuideData = createBlankGuideData(projectId, userId);

      if (rawGuide) {
        try {
          guideData = normalizeGuideData(JSON.parse(rawGuide), projectId, userId);
        } catch {}
      } else if (targetMeta) {
        guideData.guideTitle = targetMeta.title;
        guideData.startDate = targetMeta.startDate;
        guideData.endDate = targetMeta.endDate;
        guideData.coverUrl = targetMeta.cover;
      }

      const nowMs = Date.now();
      const deletedAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + TRASH_RETENTION_MS).toISOString();

      let nextTrash = loadAndPurgeUserTrash(userId).filter(
        (t) => t.project.id !== projectId
      );
      if (targetMeta) {
        nextTrash = [
          {
            project: targetMeta,
            guideData,
            deletedAt,
            expiresAt,
          },
          ...nextTrash,
        ];
        safeSetStorage(getTrashKeyForUser(userId), JSON.stringify(nextTrash));
      }

      const nextProjects = get().projects.filter((p) => p.id !== projectId);
      safeSetStorage(getHubKeyForUser(userId), JSON.stringify(nextProjects));
      safeRemoveStorage(getGuideKeyForUser(userId, projectId));

      // 情境 A：若刪除者為該專案主人 (!isSharedWithMe) 且該專案曾開啟共編，立即向 /shared_rooms/<roomId>.json 寫入 deletedByOwner: true
      const isProjectOwner = !targetMeta?.isSharedWithMe;
      const hadCoEditing = Boolean(targetMeta?.isCoEditing || guideData.isCoEditing);
      if (isProjectOwner && hadCoEditing) {
        const targetRoomId = targetMeta?.roomId || guideData.firebaseRoomId || projectId;
        markSharedRoomDeletedByOwner(
          targetRoomId,
          targetMeta?.ownerId || guideData.ownerId || userId,
          targetMeta?.ownerName || guideData.ownerName || username,
          getGlobalFirebaseUrlForUser(userId)
        );
      }

      // 將本機資料夾內的實體檔案移入「_刪除暫存區_10天自動清理」並更新專案總表與 Firebase 雲端
      moveProjectFileToLocalTrash(userId, username, projectId, guideData, deletedAt).catch(
        () => {}
      );
      syncProjectToLocalFolder(userId, username, nextProjects, null, null, true).catch(
        () => {}
      );
      scheduleAutoPushHubToFirebase(userId, username, nextProjects, true);

      set({
        projects: nextProjects,
        trashedProjects: nextTrash,
      });
    },

    deleteAllProjectsToTrash: () => {
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'guest';
      const currentProjects = get().projects;
      if (currentProjects.length === 0) return 0;

      const nowMs = Date.now();
      const deletedAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + TRASH_RETENTION_MS).toISOString();

      const newTrashEntries: TrashProjectEntry[] = currentProjects.map((meta) => {
        const rawGuide = safeGetStorage(getGuideKeyForUser(userId, meta.id));
        let guideData: TravelGuideData = createBlankGuideData(meta.id, userId);
        if (rawGuide) {
          try {
            guideData = normalizeGuideData(JSON.parse(rawGuide), meta.id, userId);
          } catch {}
        } else {
          guideData.guideTitle = meta.title;
          guideData.startDate = meta.startDate;
          guideData.endDate = meta.endDate;
          guideData.coverUrl = meta.cover;
        }

        safeRemoveStorage(getGuideKeyForUser(userId, meta.id));
        moveProjectFileToLocalTrash(userId, username, meta.id, guideData, deletedAt).catch(
          () => {}
        );

        // 情境 A：若為專案主人且曾開啟共編，寫入 deletedByOwner: true
        if (!meta.isSharedWithMe && (meta.isCoEditing || guideData.isCoEditing)) {
          const targetRoomId = meta.roomId || guideData.firebaseRoomId || meta.id;
          markSharedRoomDeletedByOwner(
            targetRoomId,
            meta.ownerId || guideData.ownerId || userId,
            meta.ownerName || guideData.ownerName || username,
            getGlobalFirebaseUrlForUser(userId)
          );
        }

        return {
          project: meta,
          guideData,
          deletedAt,
          expiresAt,
        };
      });

      const existingTrash = loadAndPurgeUserTrash(userId).filter(
        (t) => !currentProjects.some((p) => p.id === t.project.id)
      );
      const nextTrash = [...newTrashEntries, ...existingTrash];

      safeSetStorage(getTrashKeyForUser(userId), JSON.stringify(nextTrash));
      safeSetStorage(getHubKeyForUser(userId), JSON.stringify([]));
      syncProjectToLocalFolder(userId, username, [], null, null, true).catch(() => {});

      set({
        projects: [],
        trashedProjects: nextTrash,
      });
      return currentProjects.length;
    },

    restoreProjectFromTrash: (projectId) => {
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'guest';
      const currentTrash = loadAndPurgeUserTrash(userId);
      const entry = currentTrash.find((t) => t.project.id === projectId);
      if (!entry) return;

      const nextTrash = currentTrash.filter((t) => t.project.id !== projectId);
      safeSetStorage(getTrashKeyForUser(userId), JSON.stringify(nextTrash));

      const rawNextProjects = [
        entry.project,
        ...get().projects.filter((p) => p.id !== projectId),
      ];
      const nextProjects = purgeSampleProjectsIfHasCustomProjects(userId, rawNextProjects);

      safeSetStorage(getHubKeyForUser(userId), JSON.stringify(nextProjects));
      safeSetStorage(
        getGuideKeyForUser(userId, projectId),
        JSON.stringify(entry.guideData)
      );

      // 情境 B：若專案主人從暫存區還原先前已開啟共編的專案，重新將共編資料寫回 /shared_rooms/<roomId>.json
      if (!entry.project.isSharedWithMe && (entry.project.isCoEditing || entry.guideData.isCoEditing)) {
        const targetRoomId = entry.project.roomId || entry.guideData.firebaseRoomId || projectId;
        restoreSharedRoomByOwner(
          targetRoomId,
          entry.guideData,
          entry.project.ownerId || entry.guideData.ownerId || userId,
          entry.project.ownerName || entry.guideData.ownerName || username,
          getGlobalFirebaseUrlForUser(userId)
        );
      }

      // 從本機暫存區移除並重新寫回正式資料夾與 Firebase 雲端
      removeProjectFileFromLocalTrash(userId, username, projectId).catch(() => {});
      syncProjectToLocalFolder(
        userId,
        username,
        nextProjects,
        projectId,
        entry.guideData,
        true
      ).catch(() => {});
      scheduleAutoPushHubToFirebase(userId, username, nextProjects, true);

      set({
        projects: nextProjects,
        trashedProjects: nextTrash,
      });
    },

    permanentlyDeleteFromTrash: (projectId) => {
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'guest';
      const currentTrash = loadAndPurgeUserTrash(userId);
      const targetEntry = currentTrash.find((t) => t.project.id === projectId);

      // 情境 C：若專案主人永久刪除此共編專案，徹底從 /shared_rooms/<roomId>.json 刪除節點
      if (
        targetEntry &&
        !targetEntry.project.isSharedWithMe &&
        (targetEntry.project.isCoEditing || targetEntry.guideData?.isCoEditing)
      ) {
        const targetRoomId =
          targetEntry.project.roomId || targetEntry.guideData?.firebaseRoomId || projectId;
        permanentlyRemoveSharedRoomByOwner(targetRoomId, getGlobalFirebaseUrlForUser(userId));
      }

      const nextTrash = currentTrash.filter((t) => t.project.id !== projectId);
      safeSetStorage(getTrashKeyForUser(userId), JSON.stringify(nextTrash));
      removeProjectFileFromLocalTrash(userId, username, projectId).catch(() => {});
      set({ trashedProjects: nextTrash });
    },

    emptyTrash: () => {
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'guest';
      const currentTrash = loadAndPurgeUserTrash(userId);

      // 情境 C：清空暫存區時，將主人擁有的共編專案一併從 /shared_rooms/ 徹底刪除
      currentTrash.forEach((entry) => {
        if (
          !entry.project.isSharedWithMe &&
          (entry.project.isCoEditing || entry.guideData?.isCoEditing)
        ) {
          const targetRoomId =
            entry.project.roomId || entry.guideData?.firebaseRoomId || entry.project.id;
          permanentlyRemoveSharedRoomByOwner(targetRoomId, getGlobalFirebaseUrlForUser(userId));
        }
      });

      safeSetStorage(getTrashKeyForUser(userId), JSON.stringify([]));
      removeProjectFileFromLocalTrash(userId, username, '*').catch(() => {});
      set({ trashedProjects: [] });
    },

    importProjectToHubFromJSON: (raw, fallbackFileName = '匯入的旅程') => {
      const userId = getActiveUserId();
      const username = useAuthStore.getState().currentUser?.username || 'guest';
      const existingIds = get().projects.flatMap((p) => [
        p.id,
        p.roomId || '',
        p.publicShareId || '',
      ]);
      const newId = generateShortTripCode(existingIds);
      const pureTripRaw = extractTripContentOnlyFromJSON(raw);
      const normalized = normalizeGuideData(pureTripRaw, newId, userId);
      // 匯入為新專案時強制派發獨立 Room ID，絕不沿用原 JSON 的擁有者權限、共編或連線設定
      normalized.firebaseDbUrl = '';
      normalized.firebaseRoomId = newId;
      normalized.publicShareId = '';
      normalized.ownerId = userId;
      normalized.ownerName = username;
      normalized.isCoEditing = false;
      normalized.collaborators = [];
      normalized.kickedCollaboratorIds = [];
      const nowIso = new Date().toISOString();
      normalized.createdAt = nowIso;
      normalized.buildTime = nowIso;
      const title = (normalized.guideTitle || '').trim() || fallbackFileName;
      normalized.guideTitle = title;

      const newMeta: ProjectMeta = {
        id: newId,
        title,
        startDate: normalized.startDate || new Date().toISOString().split('T')[0],
        endDate:
          normalized.endDate || normalized.startDate || new Date().toISOString().split('T')[0],
        cover:
          normalized.coverUrl ||
          'https://images.unsplash.com/photo-1542051841857-5f90071e7989?auto=format&fit=crop&w=600&q=80',
        createdAt: nowIso,
        updatedAt: nowIso,
        companions: (normalized.companions || '').trim(),
        ownerId: userId,
        ownerName: username,
        isCoEditing: false,
        isSharedWithMe: false,
        roomId: newId,
        publicShareId: '',
      };

      const rawNextProjects = [newMeta, ...get().projects];
      const nextProjects = purgeSampleProjectsIfHasCustomProjects(userId, rawNextProjects);
      safeSetStorage(getHubKeyForUser(userId), JSON.stringify(nextProjects));
      safeSetStorage(getGuideKeyForUser(userId, newId), JSON.stringify(normalized));
      scheduleAutoPushHubToFirebase(userId, username, nextProjects, false);
      set({ projects: nextProjects });
      return title;
    },

    setShowInlinePreview: (show) => set({ showInlinePreview: show }),

    updateField: (field, value) =>
      applyAndPersist((state) => {
        if (field === 'tripType') {
          const nextType = value === 'domestic' ? 'domestic' : 'international';
          const mappedFlights = (state.flights || []).map((f) => {
            if (nextType === 'domestic') {
              if (f.type === '去程航班') return { ...f, type: '去程交通' };
              if (f.type === '回程航班') return { ...f, type: '回程交通' };
            } else {
              if (f.type === '去程交通') return { ...f, type: '去程航班' };
              if (f.type === '回程交通') return { ...f, type: '回程航班' };
            }
            return f;
          });
          return {
            tripType: nextType,
            flights: mappedFlights,
          };
        }
        return {
          [field]: value,
        };
      }),

    setFlightInTime: (timeStr) =>
      applyAndPersist((state) => {
        const extractedStart = extractDateFromStr(timeStr) || state.startDate || '';
        const updatedDays = computeDayTitlesWithStartDate(state.days, timeStr, extractedStart);
        const nextFlights = [...state.flights];
        if (nextFlights[0]) {
          nextFlights[0] = { ...nextFlights[0], time: timeStr };
        }
        return {
          flightInTime: timeStr,
          flights: nextFlights,
          startDate: extractedStart || state.startDate,
          days: updatedDays,
        };
      }),

    setFlightOutTime: (timeStr) =>
      applyAndPersist((state) => {
        const extractedEnd = extractDateFromStr(timeStr) || state.endDate || '';
        const nextFlights = [...state.flights];
        if (nextFlights.length > 1) {
          const lastIdx = nextFlights.length - 1;
          nextFlights[lastIdx] = { ...nextFlights[lastIdx], time: timeStr };
        }
        return {
          flightOutTime: timeStr,
          flights: nextFlights,
          endDate: extractedEnd || state.endDate,
        };
      }),

    setProjectDates: (startDate, endDate) =>
      applyAndPersist((state) => {
        const isDomestic = state.tripType === 'domestic';
        const effectiveStart = startDate || '';
        const effectiveEnd =
          endDate && (!effectiveStart || endDate >= effectiveStart)
            ? endDate
            : effectiveStart;
        const updatedDays = effectiveStart
          ? computeDayTitlesWithStartDate(
              state.days,
              isDomestic
                ? effectiveStart
                : state.flights[0]?.time || state.flightInTime || effectiveStart,
              effectiveStart
            )
          : state.days;
        return {
          startDate: effectiveStart,
          endDate: effectiveEnd,
          days: updatedDays,
        };
      }),

    addFlight: (direction = 'outbound') =>
      applyAndPersist((state) => {
        const isOutbound = direction === 'outbound';
        const isDomestic = state.tripType === 'domestic';
        const sameDirCount = state.flights.filter(
          (f) => (f.direction || 'outbound') === direction
        ).length;
        const defaultLabel = isDomestic
          ? isOutbound
            ? sameDirCount === 0
              ? '去程交通'
              : `去程第 ${sameDirCount + 1} 段`
            : sameDirCount === 0
              ? '回程交通'
              : `回程第 ${sameDirCount + 1} 段`
          : isOutbound
            ? sameDirCount === 0
              ? '去程航班'
              : `去程第 ${sameDirCount + 1} 段 / 轉機`
            : sameDirCount === 0
              ? '回程航班'
              : `回程第 ${sameDirCount + 1} 段 / 轉機`;

        const newFlight: FlightItem = {
          id: uid(),
          direction,
          type: defaultLabel,
          date: '',
          depTime: '',
          arrTime: '',
          time: '',
          flightNo: '',
          dep: '',
          arr: '',
          amount: '',
          currency: 'TWD',
        };

        const outbounds = state.flights.filter((f) => f.direction !== 'inbound');
        const inbounds = state.flights.filter((f) => f.direction === 'inbound');
        const nextFlights: FlightItem[] = isOutbound
          ? [...outbounds, newFlight, ...inbounds]
          : [...outbounds, ...inbounds, newFlight];

        return {
          flights: nextFlights,
          ...syncLegacyFlightFields(nextFlights),
        };
      }),

    updateFlight: (id, partial) =>
      applyAndPersist((state) => {
        const nextFlights = state.flights.map((f) => {
          if (f.id !== id) return f;
          const updated: FlightItem = { ...f, ...partial };
          // 若修改了 date / depTime / arrTime，自動同步組合顯示用 time 字串
          if (
            partial.date !== undefined ||
            partial.depTime !== undefined ||
            partial.arrTime !== undefined
          ) {
            updated.time = formatFlightTimeDisplay(
              updated.date,
              updated.depTime,
              updated.arrTime
            );
          } else if (partial.time !== undefined) {
            const parsed = parseFlightDateAndTimes(partial.time);
            if (parsed.date) updated.date = parsed.date;
            if (parsed.depTime) updated.depTime = parsed.depTime;
            if (parsed.arrTime) updated.arrTime = parsed.arrTime;
          }
          return updated;
        });

        const legacy = syncLegacyFlightFields(nextFlights);
        const { outboundDate, inboundDate } = deriveFlightDates(nextFlights);
        const isDomestic = state.tripType === 'domestic';

        const nextStartDate = isDomestic
          ? state.startDate || outboundDate || ''
          : outboundDate || state.startDate || '';
        const nextEndDate = isDomestic
          ? state.endDate || inboundDate || nextStartDate
          : inboundDate || outboundDate || state.endDate || nextStartDate;
        const updatedDays = computeDayTitlesWithStartDate(
          state.days,
          isDomestic ? nextStartDate : legacy.flightInTime || nextStartDate,
          nextStartDate
        );

        return {
          flights: nextFlights,
          ...legacy,
          days: updatedDays,
          startDate: nextStartDate,
          endDate: nextEndDate,
        };
      }),

    deleteFlight: (id) =>
      applyAndPersist((state) => {
        const nextFlights = state.flights.filter((f) => f.id !== id);
        const legacy = syncLegacyFlightFields(nextFlights);
        const { outboundDate, inboundDate } = deriveFlightDates(nextFlights);
        const isDomestic = state.tripType === 'domestic';
        const nextStartDate = isDomestic
          ? state.startDate || outboundDate || ''
          : outboundDate || state.startDate || '';
        const nextEndDate = isDomestic
          ? state.endDate || inboundDate || nextStartDate
          : inboundDate || outboundDate || state.endDate || nextStartDate;
        const updatedDays = computeDayTitlesWithStartDate(
          state.days,
          isDomestic ? nextStartDate : legacy.flightInTime || nextStartDate,
          nextStartDate
        );
        return {
          flights: nextFlights,
          ...legacy,
          days: updatedDays,
          startDate: nextStartDate,
          endDate: nextEndDate,
        };
      }),

    addDay: () =>
      applyAndPersist((state) => {
        const nextNum = state.days.length + 1;
        const rawNewDays: DayPlan[] = [
          ...state.days,
          {
            id: uid(),
            dayNumber: nextNum,
            title: `Day ${nextNum}｜`,
            spots: [
              {
                id: uid(),
                time: '',
                spot: '',
                enableMapLink: false,
                trans: '',
                routeUrl: '',
                note: '',
              },
            ],
          },
        ];
        return {
          days: computeDayTitlesWithStartDate(rawNewDays, state.flightInTime, state.startDate),
        };
      }),

    updateDayTitle: (dayId, title) =>
      applyAndPersist((state) => ({
        days: state.days.map((d) => (d.id === dayId ? { ...d, title } : d)),
      })),

    deleteDay: (dayId) =>
      applyAndPersist((state) => {
        const filtered = state.days.filter((d) => d.id !== dayId);
        return {
          days: computeDayTitlesWithStartDate(filtered, state.flightInTime, state.startDate),
        };
      }),

    moveDay: (dayIndex, direction) =>
      applyAndPersist((state) => {
        const targetIdx = direction === 'UP' ? dayIndex - 1 : dayIndex + 1;
        if (targetIdx < 0 || targetIdx >= state.days.length) return {};
        const nextDays = [...state.days];
        const temp = nextDays[dayIndex];
        nextDays[dayIndex] = nextDays[targetIdx];
        nextDays[targetIdx] = temp;
        return {
          days: computeDayTitlesWithStartDate(nextDays, state.flightInTime, state.startDate),
        };
      }),

    reorderDays: (fromIndex, toIndex) =>
      applyAndPersist((state) => {
        if (
          fromIndex === toIndex ||
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= state.days.length ||
          toIndex >= state.days.length
        ) {
          return {};
        }
        const nextDays = [...state.days];
        const [moved] = nextDays.splice(fromIndex, 1);
        nextDays.splice(toIndex, 0, moved);
        return {
          days: computeDayTitlesWithStartDate(nextDays, state.flightInTime, state.startDate),
        };
      }),

    moveSpot: (dayIndex, spotIndex, direction) =>
      applyAndPersist((state) => {
        const targetDay = state.days[dayIndex];
        if (!targetDay) return {};
        const newSpots = [...targetDay.spots];
        const swapTarget = direction === 'UP' ? spotIndex - 1 : spotIndex + 1;
        if (swapTarget < 0 || swapTarget >= newSpots.length) return {};
        const temp = newSpots[spotIndex];
        newSpots[spotIndex] = newSpots[swapTarget];
        newSpots[swapTarget] = temp;

        const updatedDays = [...state.days];
        updatedDays[dayIndex] = { ...targetDay, spots: newSpots };
        return { days: updatedDays };
      }),

    reorderSpots: (dayIndex, fromIndex, toIndex) =>
      applyAndPersist((state) => {
        const targetDay = state.days[dayIndex];
        if (!targetDay || fromIndex === toIndex) return {};
        const newSpots = [...targetDay.spots];
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= newSpots.length ||
          toIndex >= newSpots.length
        ) {
          return {};
        }
        const [moved] = newSpots.splice(fromIndex, 1);
        newSpots.splice(toIndex, 0, moved);
        const updatedDays = [...state.days];
        updatedDays[dayIndex] = { ...targetDay, spots: newSpots };
        return { days: updatedDays };
      }),

    addSpot: (dayIndex) =>
      applyAndPersist((state) => {
        const updatedDays = [...state.days];
        const targetDay = updatedDays[dayIndex];
        if (!targetDay) return {};
        updatedDays[dayIndex] = {
          ...targetDay,
          spots: [
            ...targetDay.spots,
            {
              id: uid(),
              time: '',
              spot: '',
              enableMapLink: false,
              trans: '',
              routeUrl: '',
              note: '',
            },
          ],
        };
        return { days: updatedDays };
      }),

    updateSpot: (dayIndex, spotId, partial) =>
      applyAndPersist((state) => {
        const updatedDays = [...state.days];
        const targetDay = updatedDays[dayIndex];
        if (!targetDay) return {};
        updatedDays[dayIndex] = {
          ...targetDay,
          spots: targetDay.spots.map((s) => (s.id === spotId ? { ...s, ...partial } : s)),
        };
        return { days: updatedDays };
      }),

    deleteSpot: (dayIndex, spotId) =>
      applyAndPersist((state) => {
        const updatedDays = [...state.days];
        const targetDay = updatedDays[dayIndex];
        if (!targetDay) return {};
        updatedDays[dayIndex] = {
          ...targetDay,
          spots: targetDay.spots.filter((s) => s.id !== spotId),
        };
        return { days: updatedDays };
      }),

    addHotel: () =>
      applyAndPersist((state) => ({
        hotels: [
          ...state.hotels,
          {
            id: uid(),
            checkIn: '',
            checkOut: '',
            name: '',
            engName: '',
            address: '',
            trans: '',
            amount: '',
            currency: 'TWD',
          },
        ],
      })),

    updateHotel: (id, partial) =>
      applyAndPersist((state) => ({
        hotels: state.hotels.map((h) => (h.id === id ? { ...h, ...partial } : h)),
      })),

    deleteHotel: (id) =>
      applyAndPersist((state) => ({
        hotels: state.hotels.filter((h) => h.id !== id),
      })),

    addShopping: () =>
      applyAndPersist((state) => ({
        shopping: [
          ...state.shopping,
          {
            id: uid(),
            cat: '',
            desc: '',
            amount: '',
            currency: 'TWD',
            purchased: false,
          },
        ],
      })),

    updateShopping: (id, partial) =>
      applyAndPersist((state) => ({
        shopping: state.shopping.map((item) =>
          item.id === id ? { ...item, ...partial } : item
        ),
      })),

    toggleShoppingPurchasedInPreview: (id, purchased) => {
      const sBefore = get();
      const pid = sBefore.currentProjectId;
      const meta = pid ? sBefore.projects.find((p) => p.id === pid) : undefined;
      const updatedShopping = sBefore.shopping.map((item) =>
        item.id === id ? { ...item, purchased } : item
      );
      if (sBefore.isUnsavedNewProject) {
        set({ shopping: updatedShopping, hasUnsavedDraftEdits: true });
        return;
      }
      const syncResult = persistCurrentProject({ shopping: updatedShopping }, true);
      const nowIso = new Date().toISOString();
      set({
        shopping: updatedShopping,
        ...(syncResult || {}),
        buildTime: nowIso,
      });

      // 若為共編專案，於唯讀預覽視窗打勾「已購買」時一併即時同步至 /shared_rooms/<roomId>.json，讓旅伴也能同步看到
      const isCoEditActive = Boolean(
        sBefore.isCoEditing || meta?.isCoEditing || meta?.isSharedWithMe
      );
      const roomId = (sBefore.firebaseRoomId || meta?.roomId || '').trim();
      if (isCoEditActive && roomId) {
        const user = useAuthStore.getState().currentUser;
        const snapshot = get().getSnapshot();
        restoreSharedRoomByOwner(
          roomId,
          { ...snapshot, buildTime: nowIso },
          snapshot.ownerId || meta?.ownerId || user?.userId || 'u_admin',
          user?.username || snapshot.ownerName || '旅伴',
          getGlobalFirebaseUrlForUser(user?.userId || 'guest')
        ).catch(() => {});
      }
    },

    deleteShopping: (id) =>
      applyAndPersist((state) => ({
        shopping: state.shopping.filter((item) => item.id !== id),
      })),

    addCoupon: () =>
      applyAndPersist((state) => ({
        coupons: [
          ...state.coupons,
          {
            id: uid(),
            title: '',
            url: '',
            desc: '',
          },
        ],
      })),

    updateCoupon: (id, partial) =>
      applyAndPersist((state) => ({
        coupons: state.coupons.map((c) => (c.id === id ? { ...c, ...partial } : c)),
      })),

    deleteCoupon: (id) =>
      applyAndPersist((state) => ({
        coupons: state.coupons.filter((c) => c.id !== id),
      })),

    addDoc: () =>
      applyAndPersist((state) => ({
        docs: [
          ...state.docs,
          {
            id: uid(),
            title: '',
            note: '',
            linkUrl: '',
            amount: '',
            currency: 'TWD',
          },
        ],
      })),

    updateDoc: (id, partial) =>
      applyAndPersist((state) => ({
        docs: state.docs.map((d) => (d.id === id ? { ...d, ...partial } : d)),
      })),

    deleteDoc: (id) =>
      applyAndPersist((state) => ({
        docs: state.docs.filter((d) => d.id !== id),
      })),

    importFromJSON: (data, options) => {
      // 情境 A：雲端共編房間同步拉取 (fromCloudSync: true) → 保留雲端原 buildTime 與共編名單，不偽造新的本地時間戳
      if (options?.fromCloudSync) {
        set((state) => {
          const pid = state.currentProjectId || 'default_trip';
          const currentMeta = state.projects.find((p) => p.id === pid);
          const userId = getActiveUserId();
          const normalized = normalizeGuideData(data, pid, userId);
          const lockedRoomId = (
            state.firebaseRoomId ||
            currentMeta?.roomId ||
            normalized.firebaseRoomId ||
            ''
          ).trim();
          normalized.firebaseRoomId = lockedRoomId;
          normalized.firebaseDbUrl = '';
          normalized.isCoEditing = true;
          if (currentMeta?.isSharedWithMe) {
            normalized.ownerId = currentMeta.ownerId || data.ownerId || state.ownerId;
            normalized.ownerName = currentMeta.ownerName || data.ownerName || state.ownerName;
          } else {
            normalized.ownerId = state.ownerId || currentMeta?.ownerId || normalized.ownerId;
            normalized.ownerName = state.ownerName || currentMeta?.ownerName || normalized.ownerName;
          }
          const cloudBuildTime = data.buildTime || normalized.buildTime || new Date().toISOString();
          normalized.buildTime = cloudBuildTime;

          safeSetStorage(getGuideKeyForUser(userId, pid), JSON.stringify(normalized));
          const nextProjects = state.projects.map((p) =>
            p.id === pid
              ? {
                  ...p,
                  title: (normalized.guideTitle || '').trim() || p.title,
                  tripType: normalized.tripType || p.tripType,
                  startDate: normalized.startDate || p.startDate,
                  endDate: normalized.endDate || p.endDate,
                  companions: (normalized.companions || '').trim(),
                  cover: normalized.coverUrl?.trim() || p.cover,
                  collaborators: normalized.collaborators || p.collaborators,
                  updatedAt: cloudBuildTime,
                }
              : p
          );
          safeSetStorage(getHubKeyForUser(userId), JSON.stringify(nextProjects));

          return {
            ...normalized,
            projects: nextProjects,
            buildTime: cloudBuildTime,
          };
        });
        return;
      }

      // 情境 B：使用者手動匯入 JSON 檔 → 僅寫入旅程資料，絕不帶入原檔擁有者權限、roomId、共編或連線資訊
      applyAndPersist((state) => {
        const currentMeta = state.projects.find((p) => p.id === state.currentProjectId);
        const userId = getActiveUserId();
        const username = useAuthStore.getState().currentUser?.username || 'admin';
        const pureTripData = extractTripContentOnlyFromJSON(data);
        const targetPid = state.currentProjectId || 'default_trip';
        const normalized = normalizeGuideData(pureTripData, targetPid, userId);
        const preservedRoomId =
          state.firebaseRoomId || currentMeta?.roomId || targetPid;

        normalized.firebaseDbUrl = '';
        normalized.firebaseRoomId = preservedRoomId;
        normalized.ownerId = currentMeta?.isSharedWithMe
          ? currentMeta.ownerId || state.ownerId || 'shared_owner'
          : state.ownerId || currentMeta?.ownerId || userId;
        normalized.ownerName = currentMeta?.isSharedWithMe
          ? currentMeta.ownerName || state.ownerName || '主揪'
          : state.ownerName || currentMeta?.ownerName || username;
        normalized.isCoEditing = Boolean(
          state.isCoEditing || currentMeta?.isCoEditing || currentMeta?.isSharedWithMe
        );
        normalized.publicShareId = state.publicShareId || currentMeta?.publicShareId || '';
        normalized.createdAt =
          state.createdAt ||
          currentMeta?.createdAt ||
          inferCreatedAtFromProjectId(targetPid) ||
          new Date().toISOString();
        normalized.collaborators = Array.isArray(state.collaborators)
          ? state.collaborators
          : currentMeta?.collaborators || [];
        normalized.kickedCollaboratorIds = Array.isArray(state.kickedCollaboratorIds)
          ? state.kickedCollaboratorIds
          : [];

        return { ...normalized };
      });
    },

    loadSampleData: () =>
      applyAndPersist(() => ({
        ...DEFAULT_SAMPLE_DATA,
      })),

    resetToDefault: () =>
      set((state) => {
        const today = new Date().toISOString().split('T')[0];
        const blank = createBlankGuideData(
          state.isUnsavedNewProject ? '' : state.currentProjectId || ''
        );
        blank.startDate = today;
        blank.endDate = today;
        if (state.isUnsavedNewProject) {
          return {
            ...blank,
            firebaseRoomId: '',
            publicShareId: '',
            hasUnsavedDraftEdits: false,
            buildTime: new Date().toISOString(),
          };
        }
        const syncResult = persistCurrentProject(blank, false);
        return {
          ...blank,
          ...(syncResult || {}),
          buildTime: new Date().toISOString(),
        };
      }),

    getSnapshot: () => {
      const s = get();
      const userId = getActiveUserId();
      const globalFbUrl = getGlobalFirebaseUrlForUser(userId);
      return {
        firebaseDbUrl: globalFbUrl || s.firebaseDbUrl,
        firebaseRoomId: (s.firebaseRoomId || '').trim(),
        tripType: s.tripType || 'international',
        ownerId: s.ownerId || userId,
        ownerName: s.ownerName || useAuthStore.getState().currentUser?.username || 'admin',
        isCoEditing: Boolean(s.isCoEditing),
        publicShareId: s.publicShareId || '',
        collaborators: Array.isArray(s.collaborators) ? s.collaborators : [],
        kickedCollaboratorIds: Array.isArray(s.kickedCollaboratorIds) ? s.kickedCollaboratorIds : [],
        guideTitle: s.guideTitle,
        guideSubtitle: s.guideSubtitle,
        guideSummary: s.guideSummary,
        companions: s.companions || '',
        startDate: s.startDate,
        endDate: s.endDate,
        coverUrl: s.coverUrl,
        flights: s.flights,
        flightInTime: s.flightInTime,
        flightInNo: s.flightInNo,
        flightInDep: s.flightInDep,
        flightInArr: s.flightInArr,
        flightOutTime: s.flightOutTime,
        flightOutNo: s.flightOutNo,
        flightOutDep: s.flightOutDep,
        flightOutArr: s.flightOutArr,
        hotels: s.hotels,
        days: s.days,
        shopping: s.shopping,
        coupons: s.coupons,
        docs: s.docs,
        generalNote: s.generalNote || '',
        expenseTargetCurrency: s.expenseTargetCurrency || 'TWD',
        expenseRateMode: s.expenseRateMode === 'cash' ? 'cash' : 'spot',
        handbookTheme: s.appTheme || s.handbookTheme || 'classic',
        createdAt: s.createdAt || '',
        buildTime: s.buildTime || new Date().toISOString(),
      };
    },
  };
});
