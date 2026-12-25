import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import {
  approveDevicePairingSession,
  normalizePairingCode,
} from '../../services/devicePairingService';
import {
  isIosDeviceEnv,
  isAndroidDeviceEnv,
  hasNativeInstallPrompt,
  subscribeInstallPrompt,
  triggerNativePwaInstall,
} from '../../services/pwaInstall';

export interface DevicePairingModalProps {
  open: boolean;
  initialCode?: string | null;
  onClose: () => void;
}

export const DevicePairingModal: React.FC<DevicePairingModalProps> = ({
  open,
  initialCode,
  onClose,
}) => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const [codeInput, setCodeInput] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [canNativeInstall, setCanNativeInstall] = useState<boolean>(() =>
    hasNativeInstallPrompt()
  );
  const [installNotice, setInstallNotice] = useState<string>('');

  const isIos = isIosDeviceEnv();
  const isAndroid = isAndroidDeviceEnv();
  const hasPrefilledPairCode = normalizePairingCode(initialCode).length === 6;

  useEffect(() => {
    setCanNativeInstall(hasNativeInstallPrompt());
    return subscribeInstallPrompt(() => {
      setCanNativeInstall(hasNativeInstallPrompt());
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    setCodeInput(normalizePairingCode(initialCode));
    setErrorMsg('');
    setSuccessMsg('');
    setInstallNotice('');
    setSubmitting(false);
    setCanNativeInstall(hasNativeInstallPrompt());
  }, [open, initialCode]);

  if (!open || !currentUser) return null;

  const handleNativeInstall = async () => {
    setInstallNotice('');
    const outcome = await triggerNativePwaInstall();
    if (outcome === 'accepted') {
      setInstallNotice('✅ 已送出桌面 APP 建立要求！建立完成後打開桌面圖示，再輸入 6 碼完成配對即可。');
    } else if (outcome === 'dismissed') {
      setInstallNotice('已取消建立桌面 APP，隨時可再點擊重新建立。');
    } else {
      setInstallNotice('請點瀏覽器右上角「⋮」→「加到主畫面 / 安裝應用程式」建立桌面圖示。');
    }
  };

  const handleApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanCode = normalizePairingCode(codeInput);
    if (cleanCode.length !== 6) {
      setErrorMsg('請輸入完整的 6 碼數字配對碼。');
      return;
    }

    const googleUid =
      (currentUser.googleUid || '').trim() ||
      currentUser.userId.replace(/^g_/, '');

    setSubmitting(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await approveDevicePairingSession(cleanCode, {
        uid: googleUid,
        email: currentUser.email || '',
        displayName: currentUser.username || '',
        avatarUrl: currentUser.avatarUrl || '',
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setSuccessMsg(res.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              {hasPrefilledPairCode ? '📱 授權桌面 APP 登入' : '📱 建立桌面 APP'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 text-xs font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>

        {successMsg ? (
          <div className="space-y-4 text-center py-2">
            <div className="text-4xl">✅</div>
            <div className="text-base font-extrabold text-slate-900">
              已完成桌面 APP 授權！
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              請切回主畫面的「旅遊手冊」桌面 APP，畫面將自動登入進入專案大廳。
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
            >
              返回大廳
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* 步驟 1：建立手機桌面書籤／APP 圖示（非 ?pwa_pair= 直接配對時顯示） */}
            {!hasPrefilledPairCode && (
              <div className="rounded-xl bg-[#f4f8fc] border border-[#cde0f0] p-3.5 space-y-2.5">
                <div className="text-xs font-extrabold text-[#2b5478]">
                  步驟 1｜建立手機桌面圖示
                </div>

                {canNativeInstall ? (
                  <button
                    type="button"
                    onClick={handleNativeInstall}
                    className="w-full py-2.5 px-3 rounded-xl text-white text-sm font-extrabold cursor-pointer shadow-xs"
                    style={{
                      background:
                        'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                    }}
                  >
                    📲 一鍵建立手機桌面 APP
                  </button>
                ) : isIos ? (
                  <div className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                    <div className="flex items-start gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#77a4c9] text-white text-[11px] font-extrabold inline-flex items-center justify-center shrink-0">
                        1
                      </span>
                      <span>
                        點擊 Safari 底部工具列的 <strong>「分享 ↑」</strong> 按鈕
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#77a4c9] text-white text-[11px] font-extrabold inline-flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span>
                        往下滑選擇 <strong>「加入主畫面」</strong> → 點右上角 <strong>「加入」</strong>
                      </span>
                    </div>
                  </div>
                ) : isAndroid ? (
                  <p className="text-xs text-slate-700 leading-relaxed">
                    請點瀏覽器右上角 <strong>「⋮」</strong> → 選擇{' '}
                    <strong>「加到主畫面」</strong> 或 <strong>「安裝應用程式」</strong>{' '}
                    即可建立桌面圖示（若已安裝請直接進行步驟 2）。
                  </p>
                ) : (
                  <p className="text-xs text-slate-700 leading-relaxed">
                    請於手機瀏覽器將本頁加入主畫面，開啟桌面 APP 後再輸入下方配對碼。
                  </p>
                )}

                {installNotice && (
                  <div className="text-[11.5px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-2 leading-relaxed">
                    {installNotice}
                  </div>
                )}
              </div>
            )}

            {/* 步驟 2：輸入 6 碼授權登入 */}
            <form onSubmit={handleApprove} className="space-y-3">
              <div>
                {!hasPrefilledPairCode && (
                  <div className="text-xs font-extrabold text-slate-800 mb-1">
                    步驟 2｜首次開啟桌面 APP 配對登入
                  </div>
                )}
                <p className="text-xs text-slate-600 leading-relaxed">
                  打開桌面 APP 取得 6 碼數字並輸入於此，將以目前帳號（
                  <strong className="text-slate-900">{currentUser.username}</strong>
                  ）完成授權：
                </p>
              </div>

              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(normalizePairingCode(e.target.value));
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="輸入 6 碼數字"
                className="w-full text-center font-mono text-2xl font-extrabold tracking-[0.35em] py-3 px-4 rounded-xl border-2 border-[#91BADA] focus:border-[#5b8fb9] focus:outline-none text-slate-800 bg-slate-50/70"
              />

              {errorMsg && (
                <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 leading-relaxed">
                  ⚠️ {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting || normalizePairingCode(codeInput).length !== 6}
                  className="flex-[1.6] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-xs"
                >
                  {submitting ? '授權驗證中...' : '✓ 確認授權桌面 APP 登入'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
