import { TravelGuideData } from '../types/guide';
import { getFirebaseDbUrl } from './envConfig';

const MAX_PUBLIC_COVER_LEN = 240000;

function getPublicGuideEndpoint(shareId: string): string {
  const base = getFirebaseDbUrl();
  if (!base) return '';
  return `${base}public_guides/${encodeURIComponent(shareId.trim())}.json`;
}

function getSharedRoomFallbackEndpoint(shareId: string): string {
  const base = getFirebaseDbUrl();
  if (!base) return '';
  return `${base}shared_rooms/${encodeURIComponent(shareId.trim())}.json`;
}

function formatZhDate(rawDate?: string): string {
  const clean = (rawDate || '').trim();
  const match = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) return '';
  return `${match[1]}年${match[2].padStart(2, '0')}月${match[3].padStart(2, '0')}日`;
}

/**
 * 將手冊快照發佈至 /public_guides/<shareId>.json，供任何人免登入透過 ?view=<shareId> 全版唯讀翻閱
 * - 移除所有私密欄位（firebaseDbUrl、ownerId、collaborators、kickedCollaboratorIds）
 */
export async function publishPublicReadOnlyGuide(
  shareId: string,
  guideData: TravelGuideData
): Promise<{ ok: boolean; message: string }> {
  const cleanId = (shareId || '').trim();
  if (!cleanId) {
    return { ok: false, message: '無效的手冊代碼，無法建立分享連結。' };
  }

  try {
    const safeCover =
      guideData.coverUrl &&
      guideData.coverUrl.startsWith('data:image/') &&
      guideData.coverUrl.length > MAX_PUBLIC_COVER_LEN
        ? ''
        : guideData.coverUrl || '';

    const sanitizedGuide: TravelGuideData = {
      ...guideData,
      firebaseDbUrl: '',
      firebaseRoomId: cleanId,
      ownerId: '',
      ownerName: '',
      isCoEditing: false,
      collaborators: [],
      kickedCollaboratorIds: [],
      coverUrl: safeCover,
      buildTime: new Date().toISOString(),
    };

    const res = await fetch(getPublicGuideEndpoint(cleanId), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        state: sanitizedGuide,
        updatedAt: new Date().toISOString(),
      }),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return { ok: true, message: '已發佈最新版唯讀手冊！' };
  } catch (err) {
    console.warn('publishPublicReadOnlyGuide error:', err);
    return {
      ok: false,
      message: '無法連線至雲端發佈手冊，請確認網路連線後再試。',
    };
  }
}

/**
 * 免登入讀取最新唯讀手冊快照：
 * - 同時平行讀取 /public_guides/<shareId> 與 /shared_rooms/<shareId>（強制 cache: 'no-store' 避開 iOS Safari 快取）
 * - 嚴格比較 updatedAt 時間戳，永遠回傳「最後儲存時間最新」的那一份，確保共編或主帳號修改後立即同步
 */
export async function fetchPublicReadOnlyGuide(shareId: string): Promise<{
  ok: boolean;
  guideData?: TravelGuideData;
  updatedAt?: string;
  message?: string;
}> {
  const cleanId = (shareId || '').trim();
  if (!cleanId) {
    return { ok: false, message: '分享連結缺少手冊代碼。' };
  }

  const tsParam = `?t=${Date.now()}`;
  const fetchJsonNoCache = async (url: string): Promise<any> => {
    try {
      const res = await fetch(`${url}${tsParam}`, { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  };

  try {
    const [pubData, roomData] = await Promise.all([
      fetchJsonNoCache(getPublicGuideEndpoint(cleanId)),
      fetchJsonNoCache(getSharedRoomFallbackEndpoint(cleanId)),
    ]);

    // 若原共編房明確標記為已被主人刪除且沒有較新的公開快照，提示已刪除
    const pubValid = Boolean(pubData && pubData.deletedByOwner !== true && pubData.state);
    const roomValid = Boolean(roomData && roomData.deletedByOwner !== true && roomData.state);

    if (!pubValid && !roomValid) {
      return {
        ok: false,
        message: '找不到這份旅遊手冊，可能尚未發佈、已被刪除或連結代碼有誤。',
      };
    }

    const parseMs = (obj: any): number => {
      const iso = obj?.updatedAt || obj?.state?.buildTime || '';
      if (!iso) return 0;
      const ms = new Date(iso).getTime();
      return isNaN(ms) ? 0 : ms;
    };

    let chosen = pubValid ? pubData : roomData;
    if (pubValid && roomValid) {
      chosen = parseMs(roomData) > parseMs(pubData) ? roomData : pubData;
    }

    return {
      ok: true,
      guideData: chosen.state as TravelGuideData,
      updatedAt: chosen.updatedAt || chosen.state?.buildTime || '',
    };
  } catch (err) {
    console.warn('fetchPublicReadOnlyGuide error:', err);
    return {
      ok: false,
      message: '無法連線載入旅遊手冊，請確認網路連線後重新整理。',
    };
  }
}

export function buildPublicViewShareUrl(shareId: string): string {
  const baseUrl = window.location.origin + window.location.pathname;
  return `${baseUrl}?view=${encodeURIComponent(shareId.trim())}`;
}

export function buildPublicViewShareMessage(
  shareId: string,
  guideTitle?: string,
  startDate?: string
): { url: string; text: string } {
  const url = buildPublicViewShareUrl(shareId);
  const zhDate = formatZhDate(startDate);
  const title = (guideTitle || '').trim() || '這趟精彩旅程';
  const openingLine = zhDate
    ? `我們即將在 ${zhDate} 一起出發「${title}」！`
    : `我們即將一起出發「${title}」！`;

  const text = [
    'HELLO!! ✈️📖',
    openingLine,
    '這是本次的專屬旅遊手冊（免登入直接翻閱，可查航班交通、飯店、每日行程與地圖導航）：',
    '',
    `👉 ${url}`,
  ].join('\n');

  return { url, text };
}
