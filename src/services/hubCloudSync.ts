import { ProjectMeta, TravelGuideData } from '../types/guide';
import { updateMemberProjectCount } from './memberRegistry';

export interface CloudWorkspacePayload {
  userId: string;
  username: string;
  updatedAt: string;
  projects: ProjectMeta[];
  guidesMap: Record<string, TravelGuideData>;
}

/**
 * 計算使用者雲端空間索引鍵：
 * - Google 帳號統一以不可變的 userId (g_<uid>) 儲存，避免重名或改名衝突
 * - 既有 admin 與一般本地帳號維持 username.toLowerCase()，100% 向下相容既有雲端資料
 */
export function resolveWorkspaceCloudKey(userId: string, username: string): string {
  if (userId && userId.startsWith('g_')) {
    return userId.trim().toLowerCase();
  }
  return (username || userId || 'guest').trim().toLowerCase();
}

// 經 imageUtils 壓縮後之本機封面約 35KB~75KB；僅攔截超過 ~180KB 的未壓縮巨型圖片，避免誤洗正常上傳的封面照
const MAX_CLOUD_DATA_URL_LENGTH = 240000;

function sanitizeCoverForCloud(url?: string): string {
  const val = (url || '').trim();
  if (!val) return '';
  if (val.toLowerCase().startsWith('data:image/') && val.length > MAX_CLOUD_DATA_URL_LENGTH) {
    return '';
  }
  return val;
}

function buildUserWorkspaceEndpoint(firebaseDbUrl: string, workspaceKey: string): string | null {
  const trimmed = (firebaseDbUrl || '').trim();
  if (!trimmed) return null;
  let base = trimmed;
  if (!base.endsWith('/')) base += '/';
  const safeUserKey = encodeURIComponent(workspaceKey.trim().toLowerCase());
  return `${base}user_workspaces/${safeUserKey}.json`;
}

/**
 * 將該會員的「專案大廳卡片清單」與「所有子專案完整明細」一鍵推播備份至 Firebase 雲端
 * - slimMode 為 true 時（Google 會員使用系統免費雲端同步），自動過濾大型 Base64 圖片以節省雲端流量
 */
export async function pushEntireHubToFirebase(
  firebaseDbUrl: string,
  userId: string,
  username: string,
  projects: ProjectMeta[],
  getProjectDataById: (id: string) => TravelGuideData | null,
  options?: { slimMode?: boolean }
): Promise<{ ok: boolean; message: string }> {
  const workspaceKey = resolveWorkspaceCloudKey(userId, username);
  const endpoint = buildUserWorkspaceEndpoint(firebaseDbUrl, workspaceKey);
  if (!endpoint) {
    return { ok: false, message: '請先在設定中填寫有效的 Firebase Realtime Database 網址！' };
  }

  const slimMode = Boolean(options?.slimMode);

  try {
    const cleanedProjects: ProjectMeta[] = slimMode
      ? projects.map((p) => ({
          ...p,
          cover: sanitizeCoverForCloud(p.cover),
        }))
      : projects;

    const guidesMap: Record<string, TravelGuideData> = {};
    for (const p of projects) {
      const data = getProjectDataById(p.id);
      if (data) {
        guidesMap[p.id] = slimMode
          ? {
              ...data,
              firebaseDbUrl: '',
              coverUrl: sanitizeCoverForCloud(data.coverUrl),
            }
          : data;
      }
    }

    const payload: CloudWorkspacePayload = {
      userId,
      username,
      updatedAt: new Date().toISOString(),
      projects: cleanedProjects,
      guidesMap,
    };

    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    // 非管理者帳號同步更新管理者會員名冊上的專案數量
    if (userId && userId !== 'u_admin' && !userId.startsWith('guest_')) {
      const ownCount = projects.filter((p) => !p.isSharedWithMe).length;
      updateMemberProjectCount(userId, ownCount).catch(() => {});
    }

    return {
      ok: true,
      message: slimMode
        ? `已透過免費跨裝置雲端（瘦身版）同步全部 ${projects.length} 筆旅遊專案！`
        : `已成功將帳號「${username}」的大廳與全部 ${projects.length} 筆旅遊專案同步至 Firebase 雲端！`,
    };
  } catch (err) {
    console.warn('Firebase Hub Push Error:', err);
    return {
      ok: false,
      message: '無法連線至 Firebase 雲端資料庫，請確認網址與資料庫讀寫權限 (Rules)。',
    };
  }
}

/**
 * 從 Firebase 雲端拉取該會員帳號下的所有專案大廳卡片與行程明細
 */
export async function pullEntireHubFromFirebase(
  firebaseDbUrl: string,
  username: string,
  userId?: string
): Promise<{
  ok: boolean;
  payload?: CloudWorkspacePayload;
  message: string;
}> {
  const workspaceKey = resolveWorkspaceCloudKey(userId || '', username);
  const endpoint = buildUserWorkspaceEndpoint(firebaseDbUrl, workspaceKey);
  if (!endpoint) {
    return { ok: false, message: '請先在設定中填寫有效的 Firebase Realtime Database 網址！' };
  }

  try {
    const res = await fetch(endpoint);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data: CloudWorkspacePayload | null = await res.json();
    if (!data || !Array.isArray(data.projects)) {
      return {
        ok: false,
        message: `雲端尚無帳號「${username}」的大廳備份紀錄，請先執行推播備份。`,
      };
    }

    return {
      ok: true,
      payload: data,
      message: `已從 Firebase 雲端成功同步 ${data.projects.length} 筆旅遊專案至本機！`,
    };
  } catch (err) {
    console.warn('Firebase Hub Pull Error:', err);
    return {
      ok: false,
      message: '從 Firebase 拉取資料失敗，請確認網路連線與資料庫網址。',
    };
  }
}
