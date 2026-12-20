import { create } from 'zustand';
import {
  GoogleAuthProfile,
  signOutFirebaseGoogle,
} from '../services/firebaseAuth';
import {
  recordMemberLoginAndCheckAccess,
  checkMemberDisabledStatus,
} from '../services/memberRegistry';
import {
  getFirebaseDbUrl,
  isPrimaryAdminEmail,
  normalizeEmail,
} from '../services/envConfig';
import { checkGoogleAccountAccess } from '../services/whitelistService';

export interface UserAccount {
  userId: string;
  username: string;
  role: 'admin' | 'member';
  authProvider: 'google';
  email?: string;
  avatarUrl?: string;
  googleUid?: string;
  isPrimaryAdmin?: boolean;
  createdAt: string;
}

export function isGoogleUserId(userId?: string | null): boolean {
  return Boolean(userId && userId.startsWith('g_'));
}

export interface UserStorageSettings {
  localFolderName: string;
}

const USERS_LIST_KEY = 'travel_auth_users';
const CURRENT_USER_KEY = 'travel_auth_current_user';
const SETTINGS_PREFIX = 'user_settings_';

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, val: string): void {
  try {
    localStorage.setItem(key, val);
  } catch {}
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {}
}

function loadUsers(): UserAccount[] {
  const raw = safeGet(USERS_LIST_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((u) => u && u.userId && u.authProvider === 'google');
    }
  } catch {}
  return [];
}

export function loadUserSettings(userId: string): UserStorageSettings {
  const raw = safeGet(SETTINGS_PREFIX + userId);
  const defaults: UserStorageSettings = {
    localFolderName: '',
  };
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw);
    return {
      localFolderName: typeof parsed?.localFolderName === 'string' ? parsed.localFolderName : '',
    };
  } catch {
    return defaults;
  }
}

/**
 * 單一管理者 Firebase 連線解析：
 * - 所有 Google 登入使用者統一同步至管理者 Firebase（由 .env 產出之 env-config.js 提供）
 * - 管理者採完整模式；一般會員採瘦身模式以節省雲端流量
 */
export function resolveEffectiveHubFirebaseConfig(userId: string): {
  firebaseDbUrl: string;
  slimMode: boolean;
  usingBuiltInCloud: boolean;
} {
  const dbUrl = getFirebaseDbUrl();
  if (!dbUrl || !isGoogleUserId(userId)) {
    return {
      firebaseDbUrl: '',
      slimMode: false,
      usingBuiltInCloud: false,
    };
  }
  const currentUser = useAuthStore.getState().currentUser;
  const isAdmin = Boolean(
    currentUser && currentUser.userId === userId && currentUser.role === 'admin'
  );
  return {
    firebaseDbUrl: dbUrl,
    slimMode: !isAdmin,
    usingBuiltInCloud: true,
  };
}

export interface AuthState {
  currentUser: UserAccount | null;
  settings: UserStorageSettings;
  isSettingsModalOpen: boolean;
  authBannerMessage: string;

  loginWithGoogleProfile: (
    profile: GoogleAuthProfile
  ) => Promise<{
    ok: boolean;
    user?: UserAccount;
    notWhitelisted?: boolean;
    message: string;
  }>;
  refreshCurrentUserAccess: () => Promise<void>;
  logout: (bannerMessage?: string) => void;
  clearAuthBannerMessage: () => void;
  updateSettings: (partial: Partial<UserStorageSettings>) => void;
  setSettingsModalOpen: (open: boolean) => void;
}

function getInitialUser(): UserAccount | null {
  const users = loadUsers();
  const savedUserId = safeGet(CURRENT_USER_KEY);
  if (!savedUserId || !isGoogleUserId(savedUserId)) {
    // 若先前殘留舊版帳密登入 session，自動清除要求重新以 Google 登入
    if (savedUserId) safeRemove(CURRENT_USER_KEY);
    return null;
  }
  const found = users.find((u) => u.userId === savedUserId) || null;
  if (!found) return null;
  if (isPrimaryAdminEmail(found.email)) {
    return { ...found, role: 'admin', isPrimaryAdmin: true };
  }
  return found;
}

export const useAuthStore = create<AuthState>()((set, get) => {
  const initUser = getInitialUser();
  const initSettings = initUser
    ? loadUserSettings(initUser.userId)
    : { localFolderName: '' };

  return {
    currentUser: initUser,
    settings: initSettings,
    isSettingsModalOpen: false,
    authBannerMessage: '',

    loginWithGoogleProfile: async (profile) => {
      if (!profile || !profile.uid) {
        return { ok: false, message: '無法取得 Google 帳號資料，請重新嘗試。' };
      }

      const cleanEmail = normalizeEmail(profile.email);
      const access = await checkGoogleAccountAccess(cleanEmail);
      if (!access.ok) {
        await signOutFirebaseGoogle();
        return {
          ok: false,
          message: access.message || '無法驗證白名單權限，請稍後再試。',
        };
      }
      if (!access.allowed || !access.role) {
        await signOutFirebaseGoogle();
        return {
          ok: false,
          notWhitelisted: true,
          message:
            access.message ||
            `您的 Google 帳號（${cleanEmail}）尚未在允許登入白名單中，請向管理者索取邀請連結提出申請。`,
        };
      }

      const userId = `g_${profile.uid}`;
      const nowIso = new Date().toISOString();
      const users = loadUsers();
      const existingIdx = users.findIndex((u) => u.userId === userId);
      const existingUser = existingIdx !== -1 ? users[existingIdx] : null;

      const googleUser: UserAccount = {
        userId,
        username: profile.displayName || existingUser?.username || cleanEmail.split('@')[0] || 'Google 旅伴',
        role: access.role,
        authProvider: 'google',
        email: cleanEmail,
        avatarUrl: profile.avatarUrl || existingUser?.avatarUrl || '',
        googleUid: profile.uid,
        isPrimaryAdmin: access.isPrimaryAdmin,
        createdAt: existingUser?.createdAt || nowIso,
      };

      const memberCheck = await recordMemberLoginAndCheckAccess(googleUser);
      if (!memberCheck.allowed) {
        await signOutFirebaseGoogle();
        return {
          ok: false,
          message:
            memberCheck.message ||
            '此帳號已被管理者停用，無法登入系統；如有疑問請聯繫管理者。',
        };
      }

      const nextUsers =
        existingIdx !== -1
          ? users.map((u, i) => (i === existingIdx ? googleUser : u))
          : [...users, googleUser];
      safeSet(USERS_LIST_KEY, JSON.stringify(nextUsers));
      safeSet(CURRENT_USER_KEY, googleUser.userId);

      const userSettings = loadUserSettings(googleUser.userId);
      safeSet(SETTINGS_PREFIX + googleUser.userId, JSON.stringify(userSettings));

      set({
        currentUser: googleUser,
        settings: userSettings,
        isSettingsModalOpen: false,
        authBannerMessage: '',
      });
      return {
        ok: true,
        user: googleUser,
        message: `歡迎 ${googleUser.username} 使用 Google 帳號登入！`,
      };
    },

    refreshCurrentUserAccess: async () => {
      const user = get().currentUser;
      if (!user) return;

      const access = await checkGoogleAccountAccess(user.email);
      if (access.ok && !access.allowed) {
        get().logout(
          '您的帳號已不在允許登入白名單中，系統已自動登出；如有疑問請聯繫管理者。'
        );
        return;
      }

      const disabledRes = await checkMemberDisabledStatus(user.userId, user.email);
      if (disabledRes.disabled) {
        get().logout('您的帳號已被管理者停用，系統已自動登出；如有疑問請聯繫管理者。');
        return;
      }

      if (access.ok && access.role && (access.role !== user.role || Boolean(access.isPrimaryAdmin) !== Boolean(user.isPrimaryAdmin))) {
        const updatedUser: UserAccount = {
          ...user,
          role: access.role,
          isPrimaryAdmin: access.isPrimaryAdmin,
        };
        const users = loadUsers();
        const nextUsers = users.map((u) => (u.userId === updatedUser.userId ? updatedUser : u));
        safeSet(USERS_LIST_KEY, JSON.stringify(nextUsers));
        set({ currentUser: updatedUser });
      }
    },

    logout: (bannerMessage) => {
      safeRemove(CURRENT_USER_KEY);
      signOutFirebaseGoogle().catch(() => {});
      try {
        const url = new URL(window.location.href);
        let changed = false;
        if (url.searchParams.has('room')) {
          url.searchParams.delete('room');
          changed = true;
        }
        if (url.searchParams.has('invite')) {
          url.searchParams.delete('invite');
          changed = true;
        }
        if (changed) {
          window.history.replaceState({}, '', url.toString());
        }
      } catch {}
      set({
        currentUser: null,
        isSettingsModalOpen: false,
        authBannerMessage: typeof bannerMessage === 'string' ? bannerMessage : '',
      });
    },

    clearAuthBannerMessage: () => set({ authBannerMessage: '' }),

    updateSettings: (partial) => {
      const user = get().currentUser;
      const nextSettings: UserStorageSettings = {
        ...get().settings,
        ...partial,
      };
      if (user) {
        safeSet(SETTINGS_PREFIX + user.userId, JSON.stringify(nextSettings));
      }
      set({ settings: nextSettings });
    },

    setSettingsModalOpen: (open) => set({ isSettingsModalOpen: open }),
  };
});
