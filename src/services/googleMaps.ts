import { HotelInfo } from '../types/guide';

export type TravelMode = 'driving' | 'transit' | 'walking' | 'bicycling';

function normalizeIsoDate(raw?: string): string {
  const s = (raw || '').trim();
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!m) return '';
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

function addDaysToIsoDate(isoDate: string, offsetDays: number): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + offsetDays));
  if (isNaN(dt.getTime())) return '';
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

/**
 * 依據旅程出發日與第 N 天，推算該天早上出發時所入住的飯店名稱：
 * 1. 優先比對「昨晚入住、當天早上仍住宿或退房」的飯店（checkIn < dayDate <= checkOut）
 * 2. 其次比對「當天入住」的飯店（checkIn <= dayDate <= checkOut，例如 Day 1）
 * 3. 若未填寫退房日，比對 checkIn <= dayDate 且最接近當天的飯店
 * 4. 若飯店皆未填日期但有飯店名稱，退回第一間有效飯店名稱
 */
export const resolveHotelNameForDay = (
  hotels: HotelInfo[] | undefined,
  startDate: string | undefined,
  dayIndex: number,
  dayTitle?: string
): string => {
  const validHotels = (hotels || []).filter((h) => Boolean((h?.name || '').trim()));
  if (validHotels.length === 0) return '';

  const baseStart = normalizeIsoDate(startDate);
  let dayDate = baseStart ? addDaysToIsoDate(baseStart, dayIndex) : '';

  if (!dayDate && dayTitle) {
    const fullMatch = dayTitle.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (fullMatch) {
      dayDate = `${fullMatch[1]}-${fullMatch[2].padStart(2, '0')}-${fullMatch[3].padStart(2, '0')}`;
    } else if (baseStart) {
      const mdMatch = dayTitle.match(/(\d{1,2})\/(\d{1,2})/);
      if (mdMatch) {
        dayDate = `${baseStart.slice(0, 4)}-${mdMatch[1].padStart(2, '0')}-${mdMatch[2].padStart(2, '0')}`;
      }
    }
  }

  if (dayDate) {
    const morningHotel = validHotels.find((h) => {
      const ci = normalizeIsoDate(h.checkIn);
      const co = normalizeIsoDate(h.checkOut);
      return Boolean(ci && co && ci < dayDate && dayDate <= co);
    });
    if (morningHotel) return morningHotel.name.trim();

    const sameDayHotel = validHotels.find((h) => {
      const ci = normalizeIsoDate(h.checkIn);
      const co = normalizeIsoDate(h.checkOut);
      return Boolean(ci && co && ci <= dayDate && dayDate <= co);
    });
    if (sameDayHotel) return sameDayHotel.name.trim();

    const openEndedMatches = validHotels
      .map((h) => ({ h, ci: normalizeIsoDate(h.checkIn) }))
      .filter((x) => Boolean(x.ci && x.ci <= dayDate))
      .sort((a, b) => b.ci.localeCompare(a.ci));
    if (openEndedMatches.length > 0) return openEndedMatches[0].h.name.trim();
  }

  return validHotels[0].name.trim();
};

/**
 * 根據地點名稱產生 Google Maps 搜尋連結
 */
export const buildGoogleMapsSearchUrl = (query: string): string => {
  const trimmed = query.trim();
  if (!trimmed) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`;
};

/**
 * 根據起點、終點與交通方式產生 Google Maps 導航路線 URL
 */
export const buildGoogleMapsDirectionUrl = (
  origin: string,
  destination: string,
  travelMode: TravelMode = 'transit'
): string => {
  const o = origin.trim();
  const d = destination.trim();
  if (!o && !d) return '';
  if (!o) return buildGoogleMapsSearchUrl(d);
  if (!d) return buildGoogleMapsSearchUrl(o);

  const params = new URLSearchParams({
    api: '1',
    origin: o,
    destination: d,
    travelmode: travelMode,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
};

function safeDecodeMapSegment(raw: string): string {
  const cleaned = String(raw || '').replace(/\+/g, ' ').trim();
  if (!cleaned) return '';
  try {
    return decodeURIComponent(cleaned).trim();
  } catch {
    return cleaned;
  }
}

/**
 * 從既有的 Google Maps 導航網址解析起點與終點名稱（相容舊專案與範例專案）
 */
export const parseGoogleMapsRouteEndpoints = (
  routeUrl?: string
): { origin: string; destination: string } => {
  const raw = (routeUrl || '').trim();
  if (!raw) return { origin: '', destination: '' };

  try {
    const parsed = new URL(raw);
    const qOrigin = (parsed.searchParams.get('origin') || '').trim();
    const qDest = (parsed.searchParams.get('destination') || '').trim();
    if (qOrigin || qDest) {
      return { origin: qOrigin, destination: qDest };
    }
    const dirMatch = parsed.pathname.match(/\/maps\/dir\/([^/]+)\/([^/]+)/i);
    if (dirMatch) {
      return {
        origin: safeDecodeMapSegment(dirMatch[1]),
        destination: safeDecodeMapSegment(dirMatch[2]),
      };
    }
    const qSearch = (parsed.searchParams.get('query') || '').trim();
    if (qSearch) {
      return { origin: '', destination: qSearch };
    }
  } catch {
    const dirMatch = raw.match(/\/maps\/dir\/([^/?#]+)\/([^/?#]+)/i);
    if (dirMatch) {
      return {
        origin: safeDecodeMapSegment(dirMatch[1]),
        destination: safeDecodeMapSegment(dirMatch[2]),
      };
    }
  }
  return { origin: '', destination: '' };
};

/**
 * 產生預覽顯示用的路線摘要文字：「從(起點)到(終點)」
 */
export const formatSpotRouteSummaryText = (
  routeOrigin?: string,
  routeDestination?: string,
  routeUrl?: string
): string => {
  const parsed = parseGoogleMapsRouteEndpoints(routeUrl);
  const origin = (routeOrigin || '').trim() || parsed.origin;
  const destination = (routeDestination || '').trim() || parsed.destination;
  if (origin && destination) {
    return `從${origin}到${destination}`;
  }
  if (destination) {
    return `前往${destination}`;
  }
  return '';
};

