import {
  getFirebaseDbUrl,
  isFirebaseDbConfigured,
  normalizeEmail,
  isPrimaryAdminEmail,
  getPrimaryAdminEmail,
} from './envConfig';
import { GoogleAuthProfile } from './firebaseAuth';

export interface WhitelistEntry {
  email: string;
  displayName?: string;
  avatarUrl?: string;
  role: 'admin' | 'member';
  addedAt: string;
  addedBy: string;
  note?: string;
  inviteToken?: string;
}

export interface InviteTokenRecord {
  token: string;
  note: string;
  createdBy: string;
  createdAt: string;
  maxUses: number; // 0 = 不限次數；>= 1 = 限用次數
  usedCount: number;
  revoked: boolean;
}

export interface WhitelistRequestRecord {
  email: string;
  uid: string;
  displayName: string;
  avatarUrl: string;
  inviteToken: string;
  inviteNote: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

const TOKEN_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/**
 * 將 Email 轉換為 Firebase Realtime Database 安全鍵名（避免 . # $ [ ] / 違法字元）
 */
export function emailToFirebaseKey(email: string): string {
  return normalizeEmail(email).replace(
    /[.#$\[\]\/]/g,
    (ch) => `_${ch.charCodeAt(0).toString(16)}_`
  );
}

function getEndpoint(path: string): string {
  const base = getFirebaseDbUrl();
  if (!base) return '';
  return `${base}${path}.json`;
}

async function fetchJsonNoStore<T>(endpoint: string): Promise<{ ok: boolean; data: T | null; status?: number }> {
  if (!endpoint) return { ok: false, data: null };
  try {
    const res = await fetch(`${endpoint}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, data: null, status: res.status };
    const data = (await res.json()) as T | null;
    return { ok: true, data };
  } catch {
    return { ok: false, data: null };
  }
}

export function generateInviteTokenCode(): string {
  let code = '';
  for (let i = 0; i < 10; i++) {
    code += TOKEN_CHARS[Math.floor(Math.random() * TOKEN_CHARS.length)];
  }
  return `inv_${code}`;
}

export function buildSystemInviteUrl(token: string): string {
  const baseUrl = window.location.origin + window.location.pathname;
  return `${baseUrl}?invite=${encodeURIComponent(token.trim())}`;
}

/**
 * 檢查某 Google Email 是否允許登入系統，並回傳對應角色（主管理者 / 升級管理者 / 一般白名單會員）
 */
export async function checkGoogleAccountAccess(email?: string | null): Promise<{
  ok: boolean;
  allowed: boolean;
  role: 'admin' | 'member' | null;
  isPrimaryAdmin: boolean;
  entry?: WhitelistEntry | null;
  message?: string;
}> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) {
    return {
      ok: true,
      allowed: false,
      role: null,
      isPrimaryAdmin: false,
      message: '無法讀取 Google 帳號 Email，請確認授權設定。',
    };
  }

  if (isPrimaryAdminEmail(cleanEmail)) {
    return {
      ok: true,
      allowed: true,
      role: 'admin',
      isPrimaryAdmin: true,
      entry: {
        email: cleanEmail,
        role: 'admin',
        addedAt: '',
        addedBy: '.env 主管理者',
        note: '系統固定主管理者（由 .env 鎖定）',
      },
    };
  }

  if (!isFirebaseDbConfigured()) {
    return {
      ok: false,
      allowed: false,
      role: null,
      isPrimaryAdmin: false,
      message: '尚未載入 Firebase 設定（env-config.js），無法驗證白名單權限。',
    };
  }

  const endpoint = getEndpoint(`whitelist/${encodeURIComponent(emailToFirebaseKey(cleanEmail))}`);
  const res = await fetchJsonNoStore<WhitelistEntry>(endpoint);
  if (!res.ok) {
    return {
      ok: false,
      allowed: false,
      role: null,
      isPrimaryAdmin: false,
      message: '無法連線至 Firebase 驗證白名單權限，請確認網路連線後再試。',
    };
  }

  if (res.data && normalizeEmail(res.data.email) === cleanEmail) {
    return {
      ok: true,
      allowed: true,
      role: res.data.role === 'admin' ? 'admin' : 'member',
      isPrimaryAdmin: false,
      entry: res.data,
    };
  }

  return {
    ok: true,
    allowed: false,
    role: null,
    isPrimaryAdmin: false,
    message: `您的 Google 帳號（${cleanEmail}）尚未在允許登入白名單中，請向管理者索取邀請連結提出申請。`,
  };
}

/**
 * 讀取完整白名單（並確保固定主管理者顯示在清單中方便辨識）
 */
export async function fetchWhitelist(): Promise<{
  ok: boolean;
  entries: WhitelistEntry[];
  message?: string;
}> {
  if (!isFirebaseDbConfigured()) {
    return { ok: false, entries: [], message: '尚未載入 Firebase 設定（env-config.js）。' };
  }
  const res = await fetchJsonNoStore<Record<string, WhitelistEntry>>(getEndpoint('whitelist'));
  if (!res.ok) {
    return { ok: false, entries: [], message: '讀取白名單失敗，請確認網路與 Firebase 權限。' };
  }
  const rawList = res.data && typeof res.data === 'object' ? Object.values(res.data) : [];
  const entries = rawList
    .filter((item) => item && item.email)
    .sort((a, b) => {
      if (isPrimaryAdminEmail(a.email)) return -1;
      if (isPrimaryAdminEmail(b.email)) return 1;
      if (a.role === 'admin' && b.role !== 'admin') return -1;
      if (b.role === 'admin' && a.role !== 'admin') return 1;
      return (b.addedAt || '').localeCompare(a.addedAt || '');
    });
  return { ok: true, entries };
}

/**
 * 管理者手動新增 Email 至白名單（或更新備註／角色）
 */
export async function addEmailToWhitelist(
  email: string,
  options: {
    note?: string;
    role?: 'admin' | 'member';
    addedBy: string;
    displayName?: string;
    avatarUrl?: string;
    inviteToken?: string;
  }
): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, message: '請輸入正確的 Email 格式（例：name@gmail.com）。' };
  }
  if (isPrimaryAdminEmail(cleanEmail)) {
    return { ok: false, message: '此 Email 已是 .env 鎖定的固定主管理者，無需重複加入。' };
  }
  if (!isFirebaseDbConfigured()) {
    return { ok: false, message: '尚未載入 Firebase 設定（env-config.js）。' };
  }

  const endpoint = getEndpoint(`whitelist/${encodeURIComponent(emailToFirebaseKey(cleanEmail))}`);
  const entry: WhitelistEntry = {
    email: cleanEmail,
    displayName: options.displayName || '',
    avatarUrl: options.avatarUrl || '',
    role: options.role === 'admin' ? 'admin' : 'member',
    addedAt: new Date().toISOString(),
    addedBy: options.addedBy || getPrimaryAdminEmail() || 'admin',
    note: (options.note || '').trim(),
    inviteToken: options.inviteToken || '',
  };

  try {
    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ok: true, message: `已將 ${cleanEmail} 加入允許登入白名單！` };
  } catch {
    return { ok: false, message: '寫入白名單失敗，請確認網路與 Firebase 連線。' };
  }
}

/**
 * 管理者將白名單成員升級為管理者，或降回一般會員（固定主管理者不可降權）
 */
export async function updateWhitelistRole(
  email: string,
  role: 'admin' | 'member'
): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = normalizeEmail(email);
  if (isPrimaryAdminEmail(cleanEmail)) {
    return { ok: false, message: '固定主管理者由 .env 鎖定，無法變更權限。' };
  }
  const endpoint = getEndpoint(`whitelist/${encodeURIComponent(emailToFirebaseKey(cleanEmail))}`);
  if (!endpoint) return { ok: false, message: '尚未載入 Firebase 設定。' };

  try {
    const res = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return {
      ok: true,
      message:
        role === 'admin'
          ? `已將 ${cleanEmail} 升級為管理者！`
          : `已將 ${cleanEmail} 調整回一般會員。`,
    };
  } catch {
    return { ok: false, message: '更新白名單角色失敗，請稍後再試。' };
  }
}

/**
 * 將成員移出白名單（固定主管理者不可移除）
 */
export async function removeFromWhitelist(
  email: string
): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = normalizeEmail(email);
  if (isPrimaryAdminEmail(cleanEmail)) {
    return { ok: false, message: '固定主管理者由 .env 鎖定，無法移出白名單。' };
  }
  const endpoint = getEndpoint(`whitelist/${encodeURIComponent(emailToFirebaseKey(cleanEmail))}`);
  if (!endpoint) return { ok: false, message: '尚未載入 Firebase 設定。' };

  try {
    const res = await fetch(endpoint, { method: 'DELETE' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ok: true, message: `已將 ${cleanEmail} 移出白名單（對方下次檢查將自動登出且無法再登入）。` };
  } catch {
    return { ok: false, message: '移除白名單失敗，請稍後再試。' };
  }
}

/**
 * 管理者建立新的邀請連結（寫入 /invite_tokens/<token>.json）
 */
export async function createInviteToken(
  note: string,
  createdBy: string,
  maxUses = 1
): Promise<{ ok: boolean; record?: InviteTokenRecord; url?: string; message: string }> {
  if (!isFirebaseDbConfigured()) {
    return { ok: false, message: '尚未載入 Firebase 設定（env-config.js）。' };
  }
  const token = generateInviteTokenCode();
  const record: InviteTokenRecord = {
    token,
    note: note.trim(),
    createdBy: createdBy || getPrimaryAdminEmail() || 'admin',
    createdAt: new Date().toISOString(),
    maxUses: Math.max(0, Number.isFinite(maxUses) ? Math.floor(maxUses) : 1),
    usedCount: 0,
    revoked: false,
  };

  try {
    const res = await fetch(getEndpoint(`invite_tokens/${encodeURIComponent(token)}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const url = buildSystemInviteUrl(token);
    return { ok: true, record, url, message: '已建立邀請連結！' };
  } catch {
    return { ok: false, message: '建立邀請連結失敗，請確認網路與 Firebase 連線。' };
  }
}

export async function fetchInviteTokens(): Promise<{
  ok: boolean;
  tokens: InviteTokenRecord[];
  message?: string;
}> {
  if (!isFirebaseDbConfigured()) {
    return { ok: false, tokens: [], message: '尚未載入 Firebase 設定。' };
  }
  const res = await fetchJsonNoStore<Record<string, InviteTokenRecord>>(getEndpoint('invite_tokens'));
  if (!res.ok) {
    return { ok: false, tokens: [], message: '讀取邀請連結清單失敗。' };
  }
  const raw = res.data && typeof res.data === 'object' ? Object.values(res.data) : [];
  const tokens = raw
    .filter((t) => t && t.token)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return { ok: true, tokens };
}

export async function validateInviteToken(token: string): Promise<{
  ok: boolean;
  valid: boolean;
  record?: InviteTokenRecord;
  message?: string;
}> {
  const clean = (token || '').trim();
  if (!clean) {
    return { ok: true, valid: false, message: '缺少邀請代碼。' };
  }
  if (!isFirebaseDbConfigured()) {
    return { ok: false, valid: false, message: '尚未載入 Firebase 設定（env-config.js）。' };
  }
  const res = await fetchJsonNoStore<InviteTokenRecord>(
    getEndpoint(`invite_tokens/${encodeURIComponent(clean)}`)
  );
  if (!res.ok) {
    return { ok: false, valid: false, message: '無法連線驗證邀請連結，請稍後再試。' };
  }
  const rec = res.data;
  if (!rec || !rec.token) {
    return { ok: true, valid: false, message: '找不到此邀請連結，可能已被刪除或網址不完整。' };
  }
  if (rec.revoked) {
    return { ok: true, valid: false, record: rec, message: '此邀請連結已被管理者撤銷。' };
  }
  if (rec.maxUses > 0 && (rec.usedCount || 0) >= rec.maxUses) {
    return { ok: true, valid: false, record: rec, message: '此邀請連結已達使用次數上限。' };
  }
  return { ok: true, valid: true, record: rec };
}

export async function revokeInviteToken(
  token: string,
  revoked = true
): Promise<{ ok: boolean; message: string }> {
  const endpoint = getEndpoint(`invite_tokens/${encodeURIComponent(token.trim())}`);
  if (!endpoint) return { ok: false, message: '尚未載入 Firebase 設定。' };
  try {
    const res = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revoked }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ok: true, message: revoked ? '已撤銷此邀請連結。' : '已重新啟用此邀請連結。' };
  } catch {
    return { ok: false, message: '更新邀請連結狀態失敗。' };
  }
}

export async function deleteInviteToken(token: string): Promise<{ ok: boolean; message: string }> {
  const endpoint = getEndpoint(`invite_tokens/${encodeURIComponent(token.trim())}`);
  if (!endpoint) return { ok: false, message: '尚未載入 Firebase 設定。' };
  try {
    const res = await fetch(endpoint, { method: 'DELETE' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ok: true, message: '已刪除邀請連結紀錄。' };
  } catch {
    return { ok: false, message: '刪除邀請連結失敗。' };
  }
}

/**
 * 受邀人透過 ?invite=<token> 使用 Google 登入後送出加入白名單申請
 */
export async function submitWhitelistRequest(
  profile: GoogleAuthProfile,
  inviteRecord: InviteTokenRecord
): Promise<{
  ok: boolean;
  alreadyApproved?: boolean;
  record?: WhitelistRequestRecord;
  message: string;
}> {
  const cleanEmail = normalizeEmail(profile.email);
  if (!cleanEmail) {
    return { ok: false, message: '無法讀取 Google Email，請重新登入再試。' };
  }

  const access = await checkGoogleAccountAccess(cleanEmail);
  if (access.ok && access.allowed) {
    return { ok: true, alreadyApproved: true, message: '您已在允許登入白名單中！' };
  }

  const key = emailToFirebaseKey(cleanEmail);
  const record: WhitelistRequestRecord = {
    email: cleanEmail,
    uid: profile.uid,
    displayName: profile.displayName || cleanEmail.split('@')[0],
    avatarUrl: profile.avatarUrl || '',
    inviteToken: inviteRecord.token,
    inviteNote: inviteRecord.note || '',
    status: 'pending',
    requestedAt: new Date().toISOString(),
  };

  try {
    const res = await fetch(getEndpoint(`whitelist_requests/${encodeURIComponent(key)}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return {
      ok: true,
      alreadyApproved: false,
      record,
      message: '已送出加入申請，待管理者同意後即可登入使用！',
    };
  } catch {
    return { ok: false, message: '送出申請失敗，請確認網路連線後重試。' };
  }
}

export async function fetchWhitelistRequests(): Promise<{
  ok: boolean;
  requests: WhitelistRequestRecord[];
  message?: string;
}> {
  if (!isFirebaseDbConfigured()) {
    return { ok: false, requests: [], message: '尚未載入 Firebase 設定。' };
  }
  const res = await fetchJsonNoStore<Record<string, WhitelistRequestRecord>>(
    getEndpoint('whitelist_requests')
  );
  if (!res.ok) {
    return { ok: false, requests: [], message: '讀取待審核申請失敗。' };
  }
  const raw = res.data && typeof res.data === 'object' ? Object.values(res.data) : [];
  const requests = raw
    .filter((r) => r && r.email)
    .sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (b.status === 'pending' && a.status !== 'pending') return 1;
      return (b.requestedAt || '').localeCompare(a.requestedAt || '');
    });
  return { ok: true, requests };
}

/**
 * 管理者同意受邀人的申請 → 加入 /whitelist 並標記申請已通過 + 累計邀請連結使用次數
 */
export async function approveWhitelistRequest(
  req: WhitelistRequestRecord,
  reviewerName: string
): Promise<{ ok: boolean; message: string }> {
  const addRes = await addEmailToWhitelist(req.email, {
    note: req.inviteNote ? `邀請審核通過（${req.inviteNote}）` : '邀請連結審核通過',
    role: 'member',
    addedBy: reviewerName,
    displayName: req.displayName,
    avatarUrl: req.avatarUrl,
    inviteToken: req.inviteToken,
  });
  if (!addRes.ok) return addRes;

  const nowIso = new Date().toISOString();
  const key = emailToFirebaseKey(req.email);
  try {
    await fetch(getEndpoint(`whitelist_requests/${encodeURIComponent(key)}`), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'approved',
        reviewedAt: nowIso,
        reviewedBy: reviewerName,
      }),
    });
  } catch {}

  if (req.inviteToken) {
    try {
      const tokenEndpoint = getEndpoint(`invite_tokens/${encodeURIComponent(req.inviteToken)}`);
      const tokenRes = await fetchJsonNoStore<InviteTokenRecord>(tokenEndpoint);
      if (tokenRes.ok && tokenRes.data) {
        const nextCount = (tokenRes.data.usedCount || 0) + 1;
        await fetch(tokenEndpoint, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usedCount: nextCount }),
        });
      }
    } catch {}
  }

  return { ok: true, message: `已同意「${req.displayName || req.email}」加入白名單！` };
}

export async function rejectWhitelistRequest(
  email: string,
  reviewerName: string
): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = normalizeEmail(email);
  const key = emailToFirebaseKey(cleanEmail);
  const endpoint = getEndpoint(`whitelist_requests/${encodeURIComponent(key)}`);
  if (!endpoint) return { ok: false, message: '尚未載入 Firebase 設定。' };

  try {
    const res = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'rejected',
        reviewedAt: new Date().toISOString(),
        reviewedBy: reviewerName,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ok: true, message: `已拒絕 ${cleanEmail} 的加入申請。` };
  } catch {
    return { ok: false, message: '操作失敗，請稍後再試。' };
  }
}

export async function deleteWhitelistRequest(
  email: string
): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = normalizeEmail(email);
  const key = emailToFirebaseKey(cleanEmail);
  const endpoint = getEndpoint(`whitelist_requests/${encodeURIComponent(key)}`);
  if (!endpoint) return { ok: false, message: '尚未載入 Firebase 設定。' };

  try {
    const res = await fetch(endpoint, { method: 'DELETE' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ok: true, message: '已清除該筆申請紀錄。' };
  } catch {
    return { ok: false, message: '刪除申請紀錄失敗。' };
  }
}
