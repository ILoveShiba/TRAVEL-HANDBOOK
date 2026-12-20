import { UserAccount } from '../store/useAuthStore';
import { getFirebaseDbUrl, isPrimaryAdminEmail } from './envConfig';

export interface RegisteredMemberRecord {
  userId: string;
  uid?: string;
  username: string;
  email?: string;
  avatarUrl?: string;
  provider: 'google' | 'local';
  createdAt: string;
  lastLoginAt: string;
  projectCount?: number;
  disabled?: boolean;
  disabledAt?: string;
}

function getBaseDbUrl(): string {
  return getFirebaseDbUrl();
}

function getMemberEndpoint(userId: string): string {
  return `${getBaseDbUrl()}registered_users/${encodeURIComponent(userId)}.json`;
}

function getAllMembersEndpoint(): string {
  return `${getBaseDbUrl()}registered_users.json`;
}

function getMemberWorkspaceEndpoint(userId: string): string {
  return `${getBaseDbUrl()}user_workspaces/${encodeURIComponent(userId.trim().toLowerCase())}.json`;
}

/**
 * 登入時登記或更新會員名冊紀錄；若該會員已被管理者停用，立即回傳 allowed: false 阻擋登入
 */
export async function recordMemberLoginAndCheckAccess(
  user: UserAccount,
  projectCount?: number
): Promise<{ allowed: boolean; message?: string }> {
  if (!user || isPrimaryAdminEmail(user.email)) {
    return { allowed: true };
  }

  try {
    const endpoint = getMemberEndpoint(user.userId);
    let existing: RegisteredMemberRecord | null = null;
    try {
      const checkRes = await fetch(endpoint);
      if (checkRes.ok) {
        existing = await checkRes.json();
      }
    } catch {}

    if (existing && existing.disabled === true) {
      return {
        allowed: false,
        message: '此帳號已被管理者停用，無法登入系統；如有疑問請聯繫管理者。',
      };
    }

    const nowIso = new Date().toISOString();
    const record: RegisteredMemberRecord = {
      userId: user.userId,
      uid: user.googleUid || existing?.uid || '',
      username: user.username,
      email: user.email || existing?.email || '',
      avatarUrl: user.avatarUrl || existing?.avatarUrl || '',
      provider: user.authProvider === 'google' ? 'google' : 'local',
      createdAt: existing?.createdAt || user.createdAt || nowIso,
      lastLoginAt: nowIso,
      projectCount:
        typeof projectCount === 'number'
          ? projectCount
          : typeof existing?.projectCount === 'number'
            ? existing.projectCount
            : 0,
      disabled: false,
      disabledAt: '',
    };

    await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });

    return { allowed: true };
  } catch {
    // 離線或網路異常時不誤擋既有合法使用者
    return { allowed: true };
  }
}

/**
 * 檢查單一會員是否被管理者停用（供啟動與定期巡檢即時踢出停用帳號）
 */
export async function checkMemberDisabledStatus(
  userId: string,
  email?: string
): Promise<{ disabled: boolean }> {
  if (!userId || userId.startsWith('guest_') || isPrimaryAdminEmail(email)) {
    return { disabled: false };
  }
  try {
    const res = await fetch(getMemberEndpoint(userId));
    if (!res.ok) return { disabled: false };
    const data: RegisteredMemberRecord | null = await res.json();
    return { disabled: Boolean(data && data.disabled === true) };
  } catch {
    return { disabled: false };
  }
}

/**
 * 背景同步更新該會員的專案數與最後活躍時間（供管理者面板顯示）
 */
export async function updateMemberProjectCount(
  userId: string,
  projectCount: number
): Promise<void> {
  if (!userId || userId === 'u_admin' || userId.startsWith('guest_')) return;
  try {
    await fetch(getMemberEndpoint(userId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectCount,
        lastLoginAt: new Date().toISOString(),
      }),
    });
  } catch {}
}

/**
 * 管理者專屬：讀取所有註冊會員清單（依最後上線時間由新到舊排序）
 * 同步比對實際 user_workspaces 內的專案陣列筆數（含範例專案），避免快取計數落差
 */
export async function fetchAllRegisteredMembers(): Promise<{
  ok: boolean;
  members: RegisteredMemberRecord[];
  message?: string;
}> {
  try {
    const [res, wsRes] = await Promise.all([
      fetch(getAllMembersEndpoint()),
      fetch(`${getBaseDbUrl()}user_workspaces.json`).catch(() => null),
    ]);
    if (!res.ok) {
      return {
        ok: false,
        members: [],
        message: `讀取會員名冊失敗（HTTP ${res.status}）`,
      };
    }
    const raw: Record<string, RegisteredMemberRecord> | null = await res.json();
    if (!raw || typeof raw !== 'object') {
      return { ok: true, members: [] };
    }
    let workspacesMap: Record<string, { projects?: unknown[] }> = {};
    if (wsRes && wsRes.ok) {
      try {
        const wsRaw = await wsRes.json();
        if (wsRaw && typeof wsRaw === 'object') {
          workspacesMap = wsRaw;
        }
      } catch {}
    }

    const list = Object.values(raw)
      .filter((item) => item && item.userId)
      .map((item) => {
        const uidKey = item.userId.trim().toLowerCase();
        const unameKey = (item.username || '').trim().toLowerCase();
        const ws =
          workspacesMap[uidKey] ||
          (unameKey ? workspacesMap[unameKey] : undefined);
        if (ws && Array.isArray(ws.projects)) {
          return {
            ...item,
            projectCount: ws.projects.length,
          };
        }
        return item;
      })
      .sort((a, b) => (b.lastLoginAt || '').localeCompare(a.lastLoginAt || ''));
    return { ok: true, members: list };
  } catch (err) {
    console.warn('fetchAllRegisteredMembers error:', err);
    return {
      ok: false,
      members: [],
      message: '無法連線至 Firebase 雲端讀取會員名冊，請確認網路連線。',
    };
  }
}

/**
 * 管理者專屬：停用或解除停用特定會員帳號
 */
export async function setMemberDisabledByAdmin(
  userId: string,
  disabled: boolean
): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch(getMemberEndpoint(userId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        disabled,
        disabledAt: disabled ? new Date().toISOString() : '',
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return {
      ok: true,
      message: disabled
        ? '已停用此會員帳號（對方將立即被阻擋登入並無法使用系統）。'
        : '已解除停用，此會員可重新登入使用。',
    };
  } catch {
    return { ok: false, message: '更新會員狀態失敗，請確認網路與 Firebase 連線。' };
  }
}

/**
 * 管理者專屬：清除會員雲端專案資料並停用帳號（防止重新登入取回資料）
 */
export async function clearMemberCloudDataAndDisable(
  userId: string
): Promise<{ ok: boolean; message: string }> {
  try {
    await fetch(getMemberWorkspaceEndpoint(userId), { method: 'DELETE' });
    const res = await fetch(getMemberEndpoint(userId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        disabled: true,
        disabledAt: new Date().toISOString(),
        projectCount: 0,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return {
      ok: true,
      message: '已清除該會員的雲端專案資料並停用帳號。',
    };
  } catch {
    return { ok: false, message: '清除會員雲端資料失敗，請稍後再試。' };
  }
}

/**
 * 管理者專屬：自名冊中永久移除紀錄並刪除該會員雲端專案資料
 */
export async function removeMemberRecordAndData(
  userId: string
): Promise<{ ok: boolean; message: string }> {
  try {
    await fetch(getMemberWorkspaceEndpoint(userId), { method: 'DELETE' });
    const res = await fetch(getMemberEndpoint(userId), { method: 'DELETE' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return {
      ok: true,
      message: '已從會員名冊移除並刪除其雲端專案資料。',
    };
  } catch {
    return { ok: false, message: '移除會員紀錄失敗，請稍後再試。' };
  }
}
