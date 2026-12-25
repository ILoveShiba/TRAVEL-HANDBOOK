/**
 * 手機端「建立桌面 APP」支援工具：
 * - 偵測 iOS / Android 手機裝置（桌機網頁版不顯示建立桌面 APP 按鈕）
 * - 註冊極輕量 sw.js（不攔截快取）並攔截 Android Chrome 的 beforeinstallprompt，提供一鍵系統安裝
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let initialized = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

export function isIosDeviceEnv(): boolean {
  try {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isIosUa = /iPhone|iPad|iPod/i.test(ua);
    const isIpadOs =
      navigator.platform === 'MacIntel' &&
      typeof navigator.maxTouchPoints === 'number' &&
      navigator.maxTouchPoints > 1;
    return isIosUa || isIpadOs;
  } catch {
    return false;
  }
}

export function isAndroidDeviceEnv(): boolean {
  try {
    if (typeof navigator === 'undefined') return false;
    return /Android/i.test(navigator.userAgent || '');
  } catch {
    return false;
  }
}

export function isMobileDeviceEnv(): boolean {
  return isIosDeviceEnv() || isAndroidDeviceEnv();
}

export function initPwaInstallListener(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    notifyListeners();
  });

  try {
    const isSecure =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (isSecure && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  } catch {}
}

export function hasNativeInstallPrompt(): boolean {
  return Boolean(deferredInstallPrompt);
}

export function subscribeInstallPrompt(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export async function triggerNativePwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredInstallPrompt) return 'unavailable';
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  notifyListeners();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    return 'unavailable';
  }
}
