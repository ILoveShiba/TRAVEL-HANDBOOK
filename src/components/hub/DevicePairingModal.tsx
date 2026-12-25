import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import {
  approveDevicePairingSession,
  normalizePairingCode,
} from '../../services/devicePairingService';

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

  useEffect(() => {
    if (!open) return;
    setCodeInput(normalizePairingCode(initialCode));
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(false);
  }, [open, initialCode]);

  if (!open || !currentUser) return null;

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
        className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10.5px] font-bold tracking-widest uppercase text-[#77a4c9]">
              SAFARI 裝置授權
            </div>
            <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
              📱 配對手機桌面 App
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
              已完成桌面 App 授權！
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              請切回主畫面的「旅遊手冊」桌面 App，畫面將自動登入進入專案大廳。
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
          <form onSubmit={handleApprove} className="space-y-3.5">
            <p className="text-xs text-slate-600 leading-relaxed">
              輸入手機主畫面「網頁 App」上顯示的 6 碼數字，將以目前登入帳號（
              <strong className="text-slate-900">{currentUser.username}</strong>
              {currentUser.email ? ` / ${currentUser.email}` : ''}
              ）授權該裝置登入。
            </p>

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
                {submitting ? '授權驗證中...' : '✓ 確認授權桌面 App 登入'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
