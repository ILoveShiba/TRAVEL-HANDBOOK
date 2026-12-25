import { getFirebaseDbUrl, isFirebaseDbConfigured } from './envConfig';
import { GoogleAuthProfile } from './firebaseAuth';
import { checkGoogleAccountAccess } from './whitelistService';
import { checkMemberDisabledStatus } from './memberRegistry';

export const DEVICE_PAIRING_TTL_MS = 120 * 1000;

export interface DevicePairingSessionRecord {
  code: string;
  status: 'pending' | 'approved';
  createdAt: string;
  expiresAt: string;
  approvedAt?: string;
  approvedProfile?: GoogleAuthProfile | null;
}

function getPairingEndpoint(code: string): string {
  const base = getFirebaseDbUrl();
  const clean = normalizePairingCode(code);
  if (!base || !clean) return '';
  return `${base}pwa_pair_sessions/${encodeURIComponent(clean)}.json`;
}

export function normalizePairingCode(raw?: string | null): string {
  return String(raw || '').replace(/\D+/g, '').slice(0, 6);
}

export function formatPairingCodeDisplay(code: string): string {
  const clean = normalizePairingCode(code);
  if (clean.length !== 6) return clean;
  return `${clean.slice(0, 3)} ${clean.slice(3)}`;
}

function generateSixDigitCode(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return String(100000 + (buf[0] % 900000));
    }
  } catch {}
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function buildPairingSafariUrl(code: string): string {
  const clean = normalizePairingCode(code);
  const baseUrl = window.location.origin + window.location.pathname;
  return `${baseUrl}?pwa_pair=${encodeURIComponent(clean)}`;
}

/**
 * 在 Firebase RTDB 建立一組 2 分鐘有效的 6 碼一次性配對工作階段
 */
export async function createDevicePairingSession(): Promise<{
  ok: boolean;
  code?: string;
  expiresAtMs?: number;
  message: string;
}> {
  if (!isFirebaseDbConfigured()) {
    return {
      ok: false,
      message: '尚未載入 Firebase 設定，無法建立裝置配對碼。',
    };
  }

  const code = generateSixDigitCode();
  const endpoint = getPairingEndpoint(code);
  const nowMs = Date.now();
  const expiresAtMs = nowMs + DEVICE_PAIRING_TTL_MS;
  const payload: DevicePairingSessionRecord = {
    code,
    status: 'pending',
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    approvedProfile: null,
  };

  try {
    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return { ok: false, message: `無法建立配對碼（HTTP ${res.status}），請稍後再試。` };
    }
    return {
      ok: true,
      code,
      expiresAtMs,
      message: '已建立 6 碼配對碼',
    };
  } catch {
    return {
      ok: false,
      message: '網路連線異常，無法建立裝置配對碼，請稍後再試。',
    };
  }
}

/**
 * 刪除雲端一次性配對紀錄
 */
export async function deleteDevicePairingSession(code: string): Promise<void> {
  const endpoint = getPairingEndpoint(code);
  if (!endpoint) return;
  try {
    await fetch(endpoint, { method: 'DELETE' });
  } catch {}
}

/**
 * 桌面網頁 App 輪詢檢查 Safari 是否已完成授權；一旦取得即刻刪除雲端暫存紀錄
 */
export async function pollDevicePairingSession(code: string): Promise<{
  status: 'pending' | 'approved' | 'expired' | 'missing' | 'error';
  profile?: GoogleAuthProfile;
}> {
  const endpoint = getPairingEndpoint(code);
  if (!endpoint) return { status: 'missing' };

  try {
    const res = await fetch(`${endpoint}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return { status: 'error' };
    const data = (await res.json()) as DevicePairingSessionRecord | null;
    if (!data) return { status: 'missing' };

    const expiresMs = Date.parse(data.expiresAt || '');
    if (Number.isFinite(expiresMs) && Date.now() > expiresMs) {
      deleteDevicePairingSession(code).catch(() => {});
      return { status: 'expired' };
    }

    if (data.status === 'approved' && data.approvedProfile?.uid && data.approvedProfile?.email) {
      const profile: GoogleAuthProfile = {
        uid: String(data.approvedProfile.uid).trim(),
        email: String(data.approvedProfile.email).trim(),
        displayName: String(data.approvedProfile.displayName || '').trim(),
        avatarUrl: String(data.approvedProfile.avatarUrl || '').trim(),
      };
      await deleteDevicePairingSession(code);
      return { status: 'approved', profile };
    }

    return { status: 'pending' };
  } catch {
    return { status: 'error' };
  }
}

/**
 * Safari 端（已登入白名單帳號）核准某組 6 碼配對碼
 */
export async function approveDevicePairingSession(
  rawCode: string,
  profile: GoogleAuthProfile
): Promise<{ ok: boolean; message: string }> {
  const code = normalizePairingCode(rawCode);
  if (code.length !== 6) {
    return { ok: false, message: '請輸入完整的 6 碼數字配對碼。' };
  }
  if (!profile?.uid || !profile?.email) {
    return { ok: false, message: '目前登入帳號資訊不完整，請重新登入 Safari 後再試。' };
  }
  if (!isFirebaseDbConfigured()) {
    return { ok: false, message: '尚未載入 Firebase 設定，無法進行配對授權。' };
  }

  const endpoint = getPairingEndpoint(code);
  try {
    const readRes = await fetch(`${endpoint}?t=${Date.now()}`, { cache: 'no-store' });
    if (!readRes.ok) {
      return { ok: false, message: '無法連線雲端檢查配對碼，請稍後再試。' };
    }
    const existing = (await readRes.json()) as DevicePairingSessionRecord | null;
    if (!existing) {
      return { ok: false, message: '找不到此配對碼或已失效，請確認桌面 App 顯示的 6 碼數字。' };
    }

    const expiresMs = Date.parse(existing.expiresAt || '');
    if (Number.isFinite(expiresMs) && Date.now() > expiresMs) {
      deleteDevicePairingSession(code).catch(() => {});
      return { ok: false, message: '此配對碼已逾時失效，請在桌面 App 點選「重新產生配對碼」。' };
    }

    if (existing.status === 'approved') {
      return { ok: false, message: '此配對碼已被使用，請在桌面 App 重新產生。' };
    }

    const access = await checkGoogleAccountAccess(profile.email);
    if (!access.ok || !access.allowed) {
      return { ok: false, message: access.message || '目前帳號無白名單登入權限，無法授權。' };
    }

    const disabled = await checkMemberDisabledStatus(`g_${profile.uid}`, profile.email);
    if (disabled.disabled) {
      return { ok: false, message: '目前帳號已被停用，無法授權裝置登入。' };
    }

    const patchRes = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'approved',
        approvedAt: new Date().toISOString(),
        approvedProfile: {
          uid: profile.uid,
          email: profile.email,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
        },
      }),
    });

    if (!patchRes.ok) {
      return { ok: false, message: `授權寫入失敗（HTTP ${patchRes.status}），請稍後再試。` };
    }

    return {
      ok: true,
      message: '已完成桌面 App 授權！請切回主畫面的「旅遊手冊」桌面 App，畫面將自動登入進入大廳。',
    };
  } catch {
    return { ok: false, message: '網路連線異常，授權失敗，請稍後再試。' };
  }
}
