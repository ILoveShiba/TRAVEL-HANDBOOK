/**
 * 統一環境設定存取層（讀取由 .env 產生的 env-config.js -> window.__APP_ENV__）
 * - 原始碼與建置後的 index.html 均不含任何 Firebase 金鑰或管理者 Email
 * - 本機開發請設定 .env 並執行 `node scripts/gen-env-config.cjs` 產生不進 Git 的 env-config.js
 */

export interface AppEnvConfig {
  VITE_FIREBASE_DB_URL?: string;
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_ADMIN_EMAIL?: string;
}

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

function readWindowEnv(): AppEnvConfig {
  try {
    const w = window as unknown as { __APP_ENV__?: AppEnvConfig };
    if (w && w.__APP_ENV__ && typeof w.__APP_ENV__ === 'object') {
      return w.__APP_ENV__;
    }
  } catch {}
  return {};
}

function getEnvValue(key: keyof AppEnvConfig): string {
  const env = readWindowEnv();
  const raw = env[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export function getFirebaseDbUrl(): string {
  let url = getEnvValue('VITE_FIREBASE_DB_URL');
  if (url && !url.endsWith('/')) {
    url += '/';
  }
  return url;
}

export function getFirebaseWebConfig(): FirebaseWebConfig {
  return {
    apiKey: getEnvValue('VITE_FIREBASE_API_KEY'),
    authDomain: getEnvValue('VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: getEnvValue('VITE_FIREBASE_PROJECT_ID'),
    appId: getEnvValue('VITE_FIREBASE_APP_ID'),
  };
}

export function getFirebaseProjectId(): string {
  return getEnvValue('VITE_FIREBASE_PROJECT_ID');
}

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function getPrimaryAdminEmail(): string {
  return normalizeEmail(getEnvValue('VITE_ADMIN_EMAIL'));
}

export function isPrimaryAdminEmail(email?: string | null): boolean {
  const target = normalizeEmail(email);
  const primary = getPrimaryAdminEmail();
  return Boolean(primary && target && target === primary);
}

export function isFirebaseDbConfigured(): boolean {
  const url = getFirebaseDbUrl();
  return Boolean(url && /^https?:\/\//i.test(url));
}

export function isFirebaseAuthConfigured(): boolean {
  const cfg = getFirebaseWebConfig();
  return Boolean(cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId);
}
