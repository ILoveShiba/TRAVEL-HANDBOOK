import { getFirebaseDbUrl, isFirebaseDbConfigured } from './envConfig';
import { HandbookThemeId } from '../types/guide';
import { resolveWorkspaceCloudKey } from './hubCloudSync';

export interface UserPreferencesRecord {
  appTheme?: HandbookThemeId;
  appThemeUpdatedAt?: string;
}

const VALID_THEMES: ReadonlySet<string> = new Set([
  'classic',
  'alpine',
  'paris',
  'gundam',
  'champagne',
  'rose',
  'peach',
]);

export function sanitizeHandbookThemeId(raw?: string | null): HandbookThemeId | null {
  const val = String(raw || '').trim();
  if (VALID_THEMES.has(val)) {
    return val as HandbookThemeId;
  }
  return null;
}

function buildUserPreferencesEndpoint(userId: string, username = ''): string | null {
  if (!isFirebaseDbConfigured() || !userId) return null;
  const base = getFirebaseDbUrl();
  if (!base) return null;
  const key = resolveWorkspaceCloudKey(userId, username);
  if (!key) return null;
  return `${base}user_preferences/${encodeURIComponent(key)}.json`;
}

/**
 * 從 Firebase 讀取該使用者跨平台最新一次的偏好設定（版面主題等）
 */
export async function fetchCloudUserPreferences(
  userId: string,
  username = ''
): Promise<{
  ok: boolean;
  appTheme: HandbookThemeId | null;
  appThemeUpdatedAt: string;
}> {
  const endpoint = buildUserPreferencesEndpoint(userId, username);
  if (!endpoint) {
    return { ok: false, appTheme: null, appThemeUpdatedAt: '' };
  }
  try {
    const res = await fetch(`${endpoint}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) {
      return { ok: false, appTheme: null, appThemeUpdatedAt: '' };
    }
    const data = (await res.json()) as UserPreferencesRecord | null;
    if (!data || typeof data !== 'object') {
      return { ok: true, appTheme: null, appThemeUpdatedAt: '' };
    }
    const parsedTheme = sanitizeHandbookThemeId(data.appTheme);
    const updatedAt = typeof data.appThemeUpdatedAt === 'string' ? data.appThemeUpdatedAt.trim() : '';
    return {
      ok: true,
      appTheme: parsedTheme,
      appThemeUpdatedAt: updatedAt,
    };
  } catch {
    return { ok: false, appTheme: null, appThemeUpdatedAt: '' };
  }
}

/**
 * 將使用者最新選擇的版面主題與時間戳記即時同步寫入 Firebase（輕量 PATCH）
 */
export async function saveCloudUserAppTheme(
  userId: string,
  username: string,
  theme: HandbookThemeId,
  updatedAtIso: string
): Promise<boolean> {
  const endpoint = buildUserPreferencesEndpoint(userId, username);
  if (!endpoint) return false;
  try {
    const res = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appTheme: theme,
        appThemeUpdatedAt: updatedAtIso,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
