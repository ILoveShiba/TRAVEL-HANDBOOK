/**
 * Firebase Authentication (Google 登入) 純前端動態載入服務
 * - 透過官方 CDN 按需載入 firebase-app-compat / firebase-auth-compat，無需額外打包體積且支援單檔 HTML
 * - 內建 file:// 離線環境偵測與 LINE / IG / FB 內建瀏覽器 (WebView) 友善提示
 * - 若彈窗被瀏覽器封鎖 (auth/popup-blocked) 自動降級為 signInWithRedirect
 */

export interface GoogleAuthProfile {
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string;
}

export interface GoogleSignInResult {
  ok: boolean;
  profile?: GoogleAuthProfile;
  redirecting?: boolean;
  cancelled?: boolean;
  message: string;
}

import {
  getFirebaseWebConfig,
  getFirebaseProjectId,
  isFirebaseAuthConfigured,
} from './envConfig';

export { getFirebaseProjectId };

export function isFileProtocolEnv(): boolean {
  try {
    return typeof window !== 'undefined' && window.location.protocol === 'file:';
  } catch {
    return false;
  }
}

export function isInAppWebViewEnv(): boolean {
  try {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /(Line\/|FBAN|FBAV|Instagram|MicroMessenger|Weibo)/i.test(ua);
  } catch {
    return false;
  }
}

const FIREBASE_SDK_VERSION = '10.12.5';
const PENDING_REDIRECT_FLAG = 'travel_google_auth_redirect_pending';

let sdkLoadPromise: Promise<any> | null = null;

function injectScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('No document environment'));
      return;
    }
    const existing = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
    if (existing) {
      if (existing.getAttribute('data-loaded') === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.setAttribute('data-loaded', 'true');
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

async function ensureFirebaseAuthInstance(): Promise<any> {
  if (typeof window === 'undefined') {
    throw new Error('Browser environment required');
  }
  if (!isFirebaseAuthConfigured()) {
    throw new Error(
      '尚未載入 Firebase 設定（env-config.js），請先在本機設定 .env 並執行 node scripts/gen-env-config.cjs。'
    );
  }

  const w = window as any;
  if (w.firebase && typeof w.firebase.auth === 'function') {
    if (!w.firebase.apps || w.firebase.apps.length === 0) {
      w.firebase.initializeApp(getFirebaseWebConfig());
    }
    return w.firebase.auth();
  }

  if (!sdkLoadPromise) {
    sdkLoadPromise = (async () => {
      await injectScriptOnce(
        `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-app-compat.js`
      );
      await injectScriptOnce(
        `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-auth-compat.js`
      );
      const fb = (window as any).firebase;
      if (!fb || typeof fb.auth !== 'function') {
        throw new Error('Firebase Auth SDK 未正確載入');
      }
      if (!fb.apps || fb.apps.length === 0) {
        fb.initializeApp(getFirebaseWebConfig());
      }
      return fb.auth();
    })().catch((err) => {
      sdkLoadPromise = null;
      throw err;
    });
  }

  return sdkLoadPromise;
}

function extractProfile(fbUser: any): GoogleAuthProfile {
  const email = (fbUser?.email || '').trim();
  const fallbackName = email ? email.split('@')[0] : 'Google 旅伴';
  const displayName = (fbUser?.displayName || '').trim() || fallbackName;
  return {
    uid: String(fbUser?.uid || '').trim(),
    email,
    displayName,
    avatarUrl: (fbUser?.photoURL || '').trim(),
  };
}

function mapFirebaseAuthError(err: any): { message: string; cancelled?: boolean } {
  const code = String(err?.code || '');
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return { message: '已取消 Google 登入視窗。', cancelled: true };
  }
  if (code === 'auth/unauthorized-domain') {
    return {
      message:
        '目前網域尚未加入 Firebase 授權網域，請確認 Firebase Console → Authentication → Settings → Authorized domains 已加入此網域。',
    };
  }
  if (code === 'auth/network-request-failed') {
    return { message: '網路連線異常，無法連線至 Google 登入服務，請稍後再試。' };
  }
  if (code === 'auth/user-disabled') {
    return { message: '此 Google 帳號已在 Firebase 後台被停用，請聯繫管理者。' };
  }
  if (code === 'auth/operation-not-allowed') {
    return {
      message: '尚未在 Firebase Console 啟用 Google 登入方式，請先於後台開啟。',
    };
  }
  return {
    message: `Google 登入失敗（${code || err?.message || '未知錯誤'}），請稍後再試。`,
  };
}

/**
 * 觸發 Google 帳號登入（優先 Popup，若瀏覽器封鎖彈窗則自動改走 Redirect）
 */
export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  if (isFileProtocolEnv()) {
    return {
      ok: false,
      message:
        '本地雙擊開檔 (file://) 不支援 Google 登入，請透過網站網址或本機伺服器 (localhost) 開啟，或使用一般帳密登入。',
    };
  }

  if (isInAppWebViewEnv()) {
    return {
      ok: false,
      message:
        '偵測到 LINE / IG / FB 內建瀏覽器，Google 政策禁止在內建瀏覽器登入；請點右上角「⋯」選擇「以 Safari / Chrome 開啟」，或改用一般帳號登入／訪客共編。',
    };
  }

  try {
    const auth = await ensureFirebaseAuthInstance();
    const fb = (window as any).firebase;
    const provider = new fb.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    const cred = await auth.signInWithPopup(provider);
    if (!cred?.user?.uid) {
      return { ok: false, message: '無法取得 Google 帳號資訊，請重新嘗試。' };
    }

    return {
      ok: true,
      profile: extractProfile(cred.user),
      message: 'Google 登入成功！',
    };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/popup-blocked') {
      try {
        const auth = await ensureFirebaseAuthInstance();
        const fb = (window as any).firebase;
        const provider = new fb.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        try {
          sessionStorage.setItem(PENDING_REDIRECT_FLAG, '1');
        } catch {}
        await auth.signInWithRedirect(provider);
        return {
          ok: true,
          redirecting: true,
          message: '正在跳轉至 Google 登入頁面...',
        };
      } catch (redirectErr: any) {
        const mapped = mapFirebaseAuthError(redirectErr);
        return { ok: false, message: mapped.message, cancelled: mapped.cancelled };
      }
    }

    const mapped = mapFirebaseAuthError(err);
    return { ok: false, message: mapped.message, cancelled: mapped.cancelled };
  }
}

/**
 * 頁面載入時檢查是否有未完成的 Google Redirect 登入回傳結果
 */
export async function consumePendingGoogleRedirect(): Promise<GoogleSignInResult | null> {
  if (isFileProtocolEnv()) return null;
  let hasPending = false;
  try {
    hasPending = sessionStorage.getItem(PENDING_REDIRECT_FLAG) === '1';
  } catch {}
  if (!hasPending) return null;

  try {
    sessionStorage.removeItem(PENDING_REDIRECT_FLAG);
  } catch {}

  try {
    const auth = await ensureFirebaseAuthInstance();
    const cred = await auth.getRedirectResult();
    if (cred?.user?.uid) {
      return {
        ok: true,
        profile: extractProfile(cred.user),
        message: 'Google 登入成功！',
      };
    }
    return null;
  } catch (err: any) {
    const mapped = mapFirebaseAuthError(err);
    return { ok: false, message: mapped.message, cancelled: mapped.cancelled };
  }
}

/**
 * 登出 Firebase Auth（不阻斷本地登出流程）
 */
export async function signOutFirebaseGoogle(): Promise<void> {
  try {
    const w = typeof window !== 'undefined' ? (window as any) : null;
    if (w?.firebase && typeof w.firebase.auth === 'function' && w.firebase.apps?.length > 0) {
      await w.firebase.auth().signOut();
    }
  } catch {}
}
