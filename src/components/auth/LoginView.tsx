import React, { useState, useEffect, useRef } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { useGuideStore, DEFAULT_SAMPLE_DATA } from '../../store/useGuideStore';
import { GuideContainer } from '../guide-view/GuideContainer';
import { GuideAnchorBar } from '../guide-view/GuideAnchorBar';
import { InviteShowcaseCarousel } from './InviteShowcaseCarousel';
import { TravelGuideData } from '../../types/guide';
import { fetchPublicReadOnlyGuide } from '../../services/publicShare';
import { isFirebaseAuthConfigured } from '../../services/envConfig';
import {
  InviteTokenRecord,
  validateInviteToken,
  submitWhitelistRequest,
  checkGoogleAccountAccess,
} from '../../services/whitelistService';
import {
  setAllAccordionsOpen,
  restoreAccordionsByIds,
} from '../../services/pdfExport';
import {
  GoogleAuthProfile,
  signInWithGoogle,
  signOutFirebaseGoogle,
  consumePendingGoogleRedirect,
  preloadFirebaseAuthSdk,
  isFileProtocolEnv,
  isInAppWebViewEnv,
  isStandalonePwaEnv,
} from '../../services/firebaseAuth';
import {
  createDevicePairingSession,
  pollDevicePairingSession,
  deleteDevicePairingSession,
  buildPairingSafariUrl,
  formatPairingCodeDisplay,
  normalizePairingCode,
} from '../../services/devicePairingService';

const DEFAULT_POSTCARD_COVER =
  'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=900&q=80';

function formatZhDateLabel(rawDate?: string): string {
  const clean = (rawDate || '').trim();
  const match = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) return '';
  return `${match[1]}年${match[2].padStart(2, '0')}月${match[3].padStart(2, '0')}日`;
}

export interface LoginViewProps {
  invitedRoomId?: string | null;
  systemInviteToken?: string | null;
  pwaPairCode?: string | null;
  onClearSystemInvite?: () => void;
  onAuthSuccess: (userId: string, isGuest?: boolean) => void;
}

const GoogleLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
    />
    <path
      fill="#EA4335"
      d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
    />
  </svg>
);

export const LoginView: React.FC<LoginViewProps> = ({
  invitedRoomId,
  systemInviteToken,
  pwaPairCode,
  onClearSystemInvite,
  onAuthSuccess,
}) => {
  const hasRoomInvite = Boolean(invitedRoomId && invitedRoomId.trim());
  const hasSystemInvite = Boolean(systemInviteToken && systemInviteToken.trim());
  const cleanPwaPairCode = normalizePairingCode(pwaPairCode);

  const [errorMsg, setErrorMsg] = useState('');
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [samplePreviewOpen, setSamplePreviewOpen] = useState(false);
  const [previewOverlayMeta, setPreviewOverlayMeta] = useState<{
    title: string;
    badge: string;
    ctaLabel: string;
  }>({
    title: DEFAULT_SAMPLE_DATA.guideTitle.replace(/^\(範例\)\s*/, ''),
    badge: '範例試閱 · 唯讀',
    ctaLabel: '✨ 立即開始製作',
  });
  const [invitedTripPreview, setInvitedTripPreview] = useState<TravelGuideData | null>(null);

  // 系統邀請連結 (?invite=xxx) 狀態
  const [inviteCheckLoading, setInviteCheckLoading] = useState<boolean>(hasSystemInvite);
  const [inviteValid, setInviteValid] = useState<boolean>(false);
  const [inviteRecord, setInviteRecord] = useState<InviteTokenRecord | null>(null);
  const [inviteInvalidMsg, setInviteInvalidMsg] = useState<string>('');
  const [pendingApprovalProfile, setPendingApprovalProfile] =
    useState<GoogleAuthProfile | null>(null);
  const [checkingApproval, setCheckingApproval] = useState<boolean>(false);
  const [copiedCurrentUrl, setCopiedCurrentUrl] = useState<boolean>(false);

  // 手機桌面全螢幕網頁 App（Standalone PWA）一次性配對碼狀態
  const [pairingCode, setPairingCode] = useState<string>('');
  const [pairingExpiresAtMs, setPairingExpiresAtMs] = useState<number>(0);
  const [pairingSecondsLeft, setPairingSecondsLeft] = useState<number>(0);
  const [pairingCreating, setPairingCreating] = useState<boolean>(false);
  const [pairingVerifying, setPairingVerifying] = useState<boolean>(false);
  const [copiedPairUrl, setCopiedPairUrl] = useState<boolean>(false);
  const activePairingCodeRef = useRef<string>('');

  const loginCardRef = useRef<HTMLDivElement>(null);

  const loginWithGoogleProfile = useAuthStore((s) => s.loginWithGoogleProfile);
  const authBannerMessage = useAuthStore((s) => s.authBannerMessage);
  const clearAuthBannerMessage = useAuthStore((s) => s.clearAuthBannerMessage);

  const isFileEnv = isFileProtocolEnv();
  const isWebViewEnv = isInAppWebViewEnv();
  const isStandaloneEnv = isStandalonePwaEnv();
  const firebaseReady = isFirebaseAuthConfigured();

  // 進入登入頁時立即背景預載 Firebase Auth SDK，讓手機 Safari 首次點擊登入即可同步開啟彈窗
  useEffect(() => {
    preloadFirebaseAuthSdk();
  }, []);

  // 離開登入頁時自動清理未完成的一次性配對碼
  useEffect(() => {
    return () => {
      if (activePairingCodeRef.current) {
        deleteDevicePairingSession(activePairingCodeRef.current).catch(() => {});
        activePairingCodeRef.current = '';
      }
    };
  }, []);

  // 倒數計時器與每 2 秒輪詢 Safari 授權狀態
  useEffect(() => {
    if (!pairingCode || !pairingExpiresAtMs) return;
    let active = true;

    const tickCountdown = () => {
      const left = Math.max(0, Math.ceil((pairingExpiresAtMs - Date.now()) / 1000));
      setPairingSecondsLeft(left);
      if (left <= 0 && active) {
        const expiredCode = pairingCode;
        activePairingCodeRef.current = '';
        setPairingCode('');
        setPairingExpiresAtMs(0);
        setErrorMsg('配對碼已逾時失效，請重新產生一組 6 碼配對碼。');
        deleteDevicePairingSession(expiredCode).catch(() => {});
      }
    };
    tickCountdown();
    const countdownTimer = window.setInterval(tickCountdown, 1000);

    const pollOnce = async () => {
      if (!active || pairingVerifying) return;
      const pollRes = await pollDevicePairingSession(pairingCode);
      if (!active) return;

      if (pollRes.status === 'approved' && pollRes.profile) {
        activePairingCodeRef.current = '';
        setPairingVerifying(true);
        setErrorMsg('');
        try {
          const authRes = await loginWithGoogleProfile(pollRes.profile);
          if (!active) return;
          if (!authRes.ok) {
            setPairingCode('');
            setPairingExpiresAtMs(0);
            setErrorMsg(authRes.message);
            return;
          }
          if (authRes.user) {
            setPairingCode('');
            setPairingExpiresAtMs(0);
            onAuthSuccess(authRes.user.userId, false);
          }
        } finally {
          if (active) setPairingVerifying(false);
        }
      } else if (pollRes.status === 'expired' || pollRes.status === 'missing') {
        activePairingCodeRef.current = '';
        setPairingCode('');
        setPairingExpiresAtMs(0);
        setErrorMsg('配對碼已失效或過期，請重新產生。');
      }
    };

    const pollTimer = window.setInterval(pollOnce, 2000);
    return () => {
      active = false;
      window.clearInterval(countdownTimer);
      window.clearInterval(pollTimer);
    };
  }, [pairingCode, pairingExpiresAtMs, pairingVerifying, loginWithGoogleProfile, onAuthSuccess]);

  const handleStartDevicePairing = async () => {
    if (pairingCreating || pairingVerifying) return;
    setErrorMsg('');
    setPairingCreating(true);
    try {
      if (activePairingCodeRef.current) {
        await deleteDevicePairingSession(activePairingCodeRef.current);
        activePairingCodeRef.current = '';
      }
      const res = await createDevicePairingSession();
      if (!res.ok || !res.code || !res.expiresAtMs) {
        setErrorMsg(res.message);
        return;
      }
      activePairingCodeRef.current = res.code;
      setPairingCode(res.code);
      setPairingExpiresAtMs(res.expiresAtMs);
      setPairingSecondsLeft(Math.ceil((res.expiresAtMs - Date.now()) / 1000));
    } finally {
      setPairingCreating(false);
    }
  };

  const handleCopyPairUrl = async () => {
    if (!pairingCode) return;
    const url = buildPairingSafariUrl(pairingCode);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPairUrl(true);
      window.setTimeout(() => setCopiedPairUrl(false), 2200);
    } catch {
      setErrorMsg(`請複製此網址貼到 Safari 開啟：${url}`);
    }
  };

  const handleCopyCurrentUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedCurrentUrl(true);
      window.setTimeout(() => setCopiedCurrentUrl(false), 2000);
    } catch {
      setErrorMsg(`請手動複製網址並於 Safari 開啟：${window.location.href}`);
    }
  };

  const renderStandalonePairingSection = () => {
    if (pairingVerifying) {
      return (
        <div
          className="rounded-xl p-5 text-center space-y-2"
          style={{
            background: 'linear-gradient(135deg, #f3f8fc 0%, #faf4f7 100%)',
            border: '1.5px solid #91BADA',
          }}
        >
          <div className="text-3xl">🔐</div>
          <div className="text-sm font-extrabold text-[#2d3748]">
            已收到 Safari 授權，正在登入大廳...
          </div>
        </div>
      );
    }

    if (!pairingCode) {
      return (
        <div className="space-y-3">
          <p className="text-xs text-[#707d91] leading-relaxed text-center">
            首次使用請先取得配對碼，至 Safari 完成一次授權，往後開啟即自動保持登入。
          </p>
          <button
            type="button"
            disabled={pairingCreating || !firebaseReady}
            onClick={handleStartDevicePairing}
            className="w-full py-3 px-4 rounded-lg text-white font-bold text-sm transition-all cursor-pointer disabled:opacity-55 flex items-center justify-center gap-2"
            style={{
              background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
              boxShadow: '0 4px 14px rgba(119, 164, 201, 0.28)',
            }}
          >
            <span>{pairingCreating ? '⏳ 正在產生配對碼...' : '🔑 取得 6 碼裝置配對碼'}</span>
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <div
          className="rounded-xl p-4 text-center"
          style={{
            background: 'linear-gradient(135deg, #f3f8fc 0%, #faf4f7 100%)',
            border: '1.5px solid #91BADA',
          }}
        >
          <div className="text-[11px] font-bold text-[#64748b]">一次性配對碼</div>
          <div className="font-mono text-3xl font-black tracking-[0.22em] text-[#1e3a5f] my-1.5">
            {formatPairingCodeDisplay(pairingCode)}
          </div>
          <div className="text-[11.5px] font-semibold text-[#64748b]">
            有效倒數：{pairingSecondsLeft} 秒
          </div>
          <div className="mt-2.5 flex items-center justify-center gap-2 text-xs font-bold text-[#3b6d96]">
            <span className="inline-block w-2 h-2 rounded-full bg-[#77a4c9] animate-pulse" />
            <span>等待 Safari 授權中（自動偵測）...</span>
          </div>
        </div>

        <p className="text-[11.5px] text-[#5a6a7e] leading-relaxed bg-[#f8fafc] border border-[#e2e8f0] rounded-lg px-3 py-2">
          請至 Safari 開啟本網站並登入 → 點左側選單「<strong>📱 配對手機桌面 App</strong>」輸入上方 6 碼；或直接複製下方配對網址貼到 Safari 開啟。
        </p>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleCopyPairUrl}
            className="w-full py-2.5 px-3 rounded-lg text-white font-bold text-xs transition-all cursor-pointer"
            style={{
              background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
            }}
          >
            {copiedPairUrl ? '✓ 已複製配對網址，請貼到 Safari 開啟' : '📋 複製配對網址到 Safari 開啟'}
          </button>
          <button
            type="button"
            disabled={pairingCreating}
            onClick={handleStartDevicePairing}
            className="w-full py-2 px-3 rounded-lg bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 font-bold text-xs cursor-pointer"
          >
            🔄 重新產生配對碼
          </button>
        </div>
      </div>
    );
  };

  // 驗證 ?invite=<token>
  useEffect(() => {
    if (!hasSystemInvite || !systemInviteToken) {
      setInviteCheckLoading(false);
      setInviteValid(false);
      setInviteRecord(null);
      setInviteInvalidMsg('');
      return;
    }
    let active = true;
    setInviteCheckLoading(true);
    validateInviteToken(systemInviteToken.trim()).then((res) => {
      if (!active) return;
      setInviteCheckLoading(false);
      if (res.ok && res.valid && res.record) {
        setInviteValid(true);
        setInviteRecord(res.record);
        setInviteInvalidMsg('');
      } else {
        setInviteValid(false);
        setInviteRecord(res.record || null);
        setInviteInvalidMsg(res.message || '此邀請連結已失效或已撤銷。');
      }
    });
    return () => {
      active = false;
    };
  }, [hasSystemInvite, systemInviteToken]);

  // 透過 ?room=xxx 進入共編室時，背景讀取該房間摘要供明信片卡片呈現
  useEffect(() => {
    if (!hasRoomInvite || !invitedRoomId) {
      setInvitedTripPreview(null);
      return;
    }
    let active = true;
    fetchPublicReadOnlyGuide(invitedRoomId.trim()).then((res) => {
      if (!active) return;
      if (res.ok && res.guideData) {
        setInvitedTripPreview(res.guideData);
      }
    });
    return () => {
      active = false;
    };
  }, [hasRoomInvite, invitedRoomId]);

  useEffect(() => {
    if (authBannerMessage) {
      setErrorMsg(authBannerMessage);
      clearAuthBannerMessage();
    }
  }, [authBannerMessage, clearAuthBannerMessage]);

  const completeInviteWithGoogleProfile = async (
    profile: GoogleAuthProfile,
    activeInvite: InviteTokenRecord
  ) => {
    const reqRes = await submitWhitelistRequest(profile, activeInvite);
    if (!reqRes.ok) {
      await signOutFirebaseGoogle();
      setErrorMsg(reqRes.message);
      return;
    }
    if (reqRes.alreadyApproved) {
      const authRes = await loginWithGoogleProfile(profile);
      if (!authRes.ok) {
        setErrorMsg(authRes.message);
        return;
      }
      if (authRes.user) {
        onAuthSuccess(authRes.user.userId, false);
      }
      return;
    }
    // 尚未核准 → 進入等待管理者同意畫面，並先登出 Firebase Auth 等待核准
    await signOutFirebaseGoogle();
    setPendingApprovalProfile(profile);
    setErrorMsg('');
  };

  // 若手機瀏覽器剛從 Google Redirect 登入返回，自動完成登入或邀請申請流程
  useEffect(() => {
    let active = true;
    consumePendingGoogleRedirect().then(async (res) => {
      if (!active || !res) return;
      if (!res.ok) {
        if (!res.cancelled) setErrorMsg(res.message);
        return;
      }
      if (res.profile) {
        setIsGoogleLoading(true);
        try {
          if (hasSystemInvite && systemInviteToken) {
            const vRes = await validateInviteToken(systemInviteToken.trim());
            if (vRes.ok && vRes.valid && vRes.record) {
              await completeInviteWithGoogleProfile(res.profile, vRes.record);
              return;
            }
          }
          const authRes = await loginWithGoogleProfile(res.profile);
          if (!authRes.ok) {
            setErrorMsg(authRes.message);
            return;
          }
          if (authRes.user) {
            onAuthSuccess(authRes.user.userId, false);
          }
        } finally {
          if (active) setIsGoogleLoading(false);
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 等待管理者同意白名單時，每 8 秒自動檢查是否已被核准，通過即自動進入系統
  useEffect(() => {
    if (!pendingApprovalProfile) return;
    let active = true;
    const poll = async () => {
      const access = await checkGoogleAccountAccess(pendingApprovalProfile.email);
      if (!active) return;
      if (access.ok && access.allowed) {
        const authRes = await loginWithGoogleProfile(pendingApprovalProfile);
        if (active && authRes.ok && authRes.user) {
          setPendingApprovalProfile(null);
          onAuthSuccess(authRes.user.userId, false);
        }
      }
    };
    const timer = window.setInterval(poll, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pendingApprovalProfile, loginWithGoogleProfile, onAuthSuccess]);

  const handleManualCheckApproval = async () => {
    if (!pendingApprovalProfile || checkingApproval) return;
    setCheckingApproval(true);
    setErrorMsg('');
    try {
      const access = await checkGoogleAccountAccess(pendingApprovalProfile.email);
      if (access.ok && access.allowed) {
        const authRes = await loginWithGoogleProfile(pendingApprovalProfile);
        if (authRes.ok && authRes.user) {
          setPendingApprovalProfile(null);
          onAuthSuccess(authRes.user.userId, false);
          return;
        }
        setErrorMsg(authRes.message);
      } else {
        setErrorMsg('管理者尚未審核通過，請稍候再檢查或通知管理者至「會員管理」點選同意。');
      }
    } finally {
      setCheckingApproval(false);
    }
  };

  const handleOpenSamplePreview = (themeOverride?: 'classic' | 'paris') => {
    const cleanTitle = DEFAULT_SAMPLE_DATA.guideTitle.replace(/^\(範例\)\s*/, '');
    useGuideStore.setState({
      ...DEFAULT_SAMPLE_DATA,
      guideTitle: cleanTitle,
      appTheme: themeOverride || useGuideStore.getState().appTheme || 'classic',
      handbookTheme: themeOverride || useGuideStore.getState().appTheme || 'classic',
      firebaseDbUrl: '',
      isCoEditing: false,
    });
    setPreviewOverlayMeta({
      title: cleanTitle,
      badge: '範例試閱 · 唯讀',
      ctaLabel: hasSystemInvite ? '✨ 返回申請加入' : '✨ 立即開始製作',
    });
    setSamplePreviewOpen(true);
    setTimeout(() => {
      restoreAccordionsByIds(['sync-flights']);
    }, 60);
  };

  const handleOpenInvitedTripPreview = () => {
    const targetData = invitedTripPreview;
    if (!targetData) return;
    useGuideStore.setState({
      tripType: targetData.tripType || 'international',
      guideTitle: targetData.guideTitle || '',
      guideSubtitle: targetData.guideSubtitle || '',
      guideSummary: targetData.guideSummary || '',
      companions: targetData.companions || '',
      startDate: targetData.startDate || '',
      endDate: targetData.endDate || '',
      coverUrl: targetData.coverUrl || '',
      flights: Array.isArray(targetData.flights) ? targetData.flights : [],
      flightInTime: targetData.flightInTime || '',
      flightInNo: targetData.flightInNo || '',
      flightInDep: targetData.flightInDep || '',
      flightInArr: targetData.flightInArr || '',
      flightOutTime: targetData.flightOutTime || '',
      flightOutNo: targetData.flightOutNo || '',
      flightOutDep: targetData.flightOutDep || '',
      flightOutArr: targetData.flightOutArr || '',
      hotels: Array.isArray(targetData.hotels) ? targetData.hotels : [],
      days: Array.isArray(targetData.days) ? targetData.days : [],
      shopping: Array.isArray(targetData.shopping) ? targetData.shopping : [],
      coupons: Array.isArray(targetData.coupons) ? targetData.coupons : [],
      docs: Array.isArray(targetData.docs) ? targetData.docs : [],
      generalNote: targetData.generalNote || '',
      firebaseDbUrl: '',
      isCoEditing: false,
    });
    setPreviewOverlayMeta({
      title: (targetData.guideTitle || '').trim() || '共編旅遊手冊',
      badge: '行程預覽 · 唯讀',
      ctaLabel: '🤝 立即加入共編',
    });
    setSamplePreviewOpen(true);
    setTimeout(() => {
      restoreAccordionsByIds(['sync-flights']);
    }, 60);
  };

  const handleStartFromSamplePreview = () => {
    setSamplePreviewOpen(false);
    setTimeout(() => {
      loginCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const handleGoogleSignIn = async (mode: 'login' | 'invite' = 'login') => {
    setErrorMsg('');
    setIsGoogleLoading(true);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        if (!res.cancelled) {
          setErrorMsg(res.message);
        }
        return;
      }
      if (res.redirecting) {
        return;
      }
      if (res.profile) {
        if (mode === 'invite' && inviteRecord) {
          await completeInviteWithGoogleProfile(res.profile, inviteRecord);
          return;
        }
        const authRes = await loginWithGoogleProfile(res.profile);
        if (!authRes.ok) {
          setErrorMsg(authRes.message);
          return;
        }
        if (authRes.user) {
          onAuthSuccess(authRes.user.userId, false);
        }
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const renderPreviewOverlay = () => {
    if (!samplePreviewOpen) return null;
    const isParisPreview = !hasRoomInvite;
    return (
      <div
        id="preview-modal-overlay"
        data-handbook-theme={isParisPreview ? 'paris' : 'classic'}
        className="handbook-theme-root fixed inset-0 z-50 bg-[#f7f6f3] w-full flex flex-col overflow-hidden preview-fullscreen-shell text-slate-800"
      >
        <div
          className="bg-[#0f172a] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 shadow-xs"
          style={
            isParisPreview
              ? {
                  background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                  borderBottom: '2px solid #D9D8E8',
                }
              : undefined
          }
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="text-sm sm:text-base font-bold text-[#f4d068] truncate"
              style={isParisPreview ? { color: '#ffffff' } : undefined}
            >
              {previewOverlayMeta.title}
            </span>
            <span className="text-[11px] bg-black/25 text-white/90 px-2 py-0.5 rounded-full border border-white/20 whitespace-nowrap shrink-0">
              {previewOverlayMeta.badge}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAllAccordionsOpen(true, false)}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
            >
              全展開
            </button>
            <button
              type="button"
              onClick={() => setAllAccordionsOpen(false, false)}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
            >
              全收合
            </button>
            <button
              type="button"
              onClick={handleStartFromSamplePreview}
              className="bg-[#c86d51] hover:bg-[#b55e43] text-white px-3 py-1 rounded-md text-xs font-bold cursor-pointer"
              style={isParisPreview ? { backgroundColor: '#C7A8B0' } : undefined}
            >
              {previewOverlayMeta.ctaLabel}
            </button>
            <button
              type="button"
              onClick={() => setSamplePreviewOpen(false)}
              title="關閉預覽"
              className="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        <GuideAnchorBar />

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 sm:px-6 sm:py-4 pb-10">
          <div className="max-w-5xl mx-auto">
            <GuideContainer isEditable={false} isModalView={true} />
          </div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // 情境 0：透過管理者「系統邀請連結 (?invite=xxx)」進入 → 春櫻晴藍 1:1 雙欄白名單申請頁
  // =========================================================================
  if (hasSystemInvite) {
    return (
      <div
        className="min-h-screen relative overflow-hidden flex items-center justify-center px-4 py-8 sm:px-6"
        style={{
          background: 'linear-gradient(155deg, #ecebf5 0%, #f7f6fb 36%, #fcf9fa 70%, #f4eaec 100%)',
          color: '#414c5e',
        }}
      >
        <div className="relative z-10 w-full max-w-[1040px] grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          {/* 左欄 (1)：精簡標題 ＋ 直式三模式左右滑動輪播 */}
          <InviteShowcaseCarousel
            onOpenSamplePreview={() => handleOpenSamplePreview('paris')}
          />

          {/* 右欄 (1)：現有受邀加入白名單卡片（春櫻晴藍風格） */}
          <div
            ref={loginCardRef}
            className="w-full bg-white rounded-[14px] overflow-hidden"
            style={{
              border: '1px solid #D9D8E8',
              boxShadow: '0 14px 36px rgba(145, 165, 190, 0.24)',
            }}
          >
            <div
              className="px-5 py-3 flex items-center justify-between gap-2 text-white"
              style={{
                background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                borderBottom: '2px solid #D9D8E8',
              }}
            >
              <span className="text-xs font-bold tracking-wider">
                旅行手冊製作系統 · 受邀加入申請
              </span>
            </div>

            <div className="p-6 sm:p-7 space-y-4">
              <div className="text-center">
                <div
                  className="inline-flex items-center text-[11.5px] font-bold px-3 py-1 rounded-[4px] mb-2.5"
                  style={{
                    color: '#855764',
                    backgroundColor: '#f6eaec',
                    border: '1px solid #C7A8B0',
                  }}
                >
                  受邀白名單申請
                </div>
                <h2
                  className="font-serif text-[21px] font-bold tracking-wide"
                  style={{ color: '#2d3748' }}
                >
                  申請加入使用白名單
                </h2>
                <p
                  className="text-xs mt-1.5 leading-relaxed"
                  style={{ color: '#707d91' }}
                >
                  驗證您的 Google 帳號並送出申請，待管理者點選同意後即可登入使用系統。
                </p>
              </div>

              {!firebaseReady && (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold px-3 py-2.5 rounded-xl">
                  ⚠️ 尚未載入 env-config.js，請先於本機設定 .env 並執行 node scripts/gen-env-config.cjs。
                </div>
              )}

              {inviteCheckLoading ? (
                <div className="py-8 text-center text-sm text-[#707d91]">
                  ⏳ 正在驗證邀請連結有效性...
                </div>
              ) : pendingApprovalProfile ? (
                <div className="space-y-4">
                  <div
                    className="rounded-xl p-4 space-y-2.5"
                    style={{
                      backgroundColor: '#f3f8fc',
                      border: '1px solid #91BADA',
                    }}
                  >
                    <div className="text-sm font-extrabold" style={{ color: '#365f82' }}>
                      ⏳ 申請已送出，等待管理者同意
                    </div>
                    <div
                      className="flex items-center gap-2.5 bg-white rounded-lg p-2.5"
                      style={{ border: '1px solid #D9D8E8' }}
                    >
                      {pendingApprovalProfile.avatarUrl && (
                        <img
                          src={pendingApprovalProfile.avatarUrl}
                          alt={pendingApprovalProfile.displayName}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#2d3748] truncate">
                          {pendingApprovalProfile.displayName}
                        </div>
                        <div className="text-[11px] text-[#707d91] truncate">
                          {pendingApprovalProfile.email}
                        </div>
                      </div>
                    </div>
                    <p className="text-[11.5px] leading-relaxed" style={{ color: '#415b73' }}>
                      請通知管理者至「會員管理」點選同意；核准後本頁面會自動幫您進入系統，或點擊下方按鈕立即檢查。
                    </p>
                  </div>

                  {errorMsg && (
                    <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold px-3 py-2.5 rounded-xl">
                      ℹ️ {errorMsg}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={checkingApproval}
                    onClick={handleManualCheckApproval}
                    className="w-full py-2.5 px-4 rounded-lg disabled:opacity-55 text-white font-bold text-sm cursor-pointer shadow-xs transition-opacity hover:opacity-95"
                    style={{
                      background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                    }}
                  >
                    {checkingApproval ? '⏳ 正在檢查審核狀態...' : '🔄 重新檢查是否已核准'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPendingApprovalProfile(null);
                      setErrorMsg('');
                      onClearSystemInvite?.();
                    }}
                    className="w-full py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors"
                    style={{
                      backgroundColor: '#f7f6fb',
                      border: '1px solid #D9D8E8',
                      color: '#414c5e',
                    }}
                  >
                    返回系統首頁
                  </button>
                </div>
              ) : !inviteValid ? (
                <div className="space-y-4">
                  <div
                    className="text-xs font-semibold px-3.5 py-3 rounded-xl leading-relaxed"
                    style={{
                      backgroundColor: '#f9eff1',
                      border: '1px solid #C7A8B0',
                      color: '#7c4b58',
                    }}
                  >
                    ⚠️ {inviteInvalidMsg || '此邀請連結無效或已失效，請向管理者重新索取。'}
                  </div>
                  <button
                    type="button"
                    onClick={() => onClearSystemInvite?.()}
                    className="w-full py-2.5 rounded-lg text-white text-xs font-bold cursor-pointer"
                    style={{
                      background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
                    }}
                  >
                    前往系統首頁
                  </button>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {inviteRecord?.note && (
                    <div
                      className="rounded-lg px-3.5 py-2.5 text-xs"
                      style={{
                        backgroundColor: '#f5f4fa',
                        border: '1px solid #D9D8E8',
                        borderLeft: '3px solid #91BADA',
                        color: '#414c5e',
                      }}
                    >
                      <span className="font-bold text-[#707d91]">邀請備註：</span>
                      <span className="font-bold text-[#2d3748]">{inviteRecord.note}</span>
                    </div>
                  )}

                  {errorMsg && (
                    <div
                      className="text-xs font-semibold px-3 py-2.5 rounded-lg"
                      style={{
                        backgroundColor: '#f9eff1',
                        border: '1px solid #C7A8B0',
                        color: '#7c4b58',
                      }}
                    >
                      ⚠️ {errorMsg}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isGoogleLoading || isFileEnv || !firebaseReady}
                    onClick={() => handleGoogleSignIn('invite')}
                    className="w-full py-3 px-4 rounded-lg bg-white hover:bg-[#f4f9fd] disabled:opacity-55 disabled:cursor-not-allowed text-[#2d3748] font-bold text-sm transition-all cursor-pointer flex items-center justify-center gap-2.5"
                    style={{
                      border: '1.5px solid #91BADA',
                      boxShadow: '0 3px 12px rgba(145, 186, 218, 0.22)',
                    }}
                  >
                    <GoogleLogoSvg className="w-4 h-4 shrink-0" />
                    <span>
                      {isGoogleLoading
                        ? '正在連線 Google 帳號...'
                        : '使用 Google 帳號登入並申請加入'}
                    </span>
                  </button>

                  {isWebViewEnv && (
                    <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      ℹ️ 偵測到 LINE / IG / FB 內建瀏覽器，若無法彈出 Google 登入請點右上角「⋯」改以 Chrome / Safari 開啟。
                    </p>
                  )}

                  {!isFileEnv && isStandaloneEnv && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 space-y-1.5 leading-relaxed">
                      <p>
                        ℹ️ 請先複製此邀請連結並於 Safari / Chrome 開啟完成 Google 申請；核准後即可透過桌面 App 的 6 碼配對碼快速登入。
                      </p>
                      <button
                        type="button"
                        onClick={handleCopyCurrentUrl}
                        className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {copiedCurrentUrl ? '✓ 已複製邀請網址，請貼到 Safari 開啟' : '複製邀請網址到 Safari 開啟'}
                      </button>
                    </div>
                  )}

                  <div
                    className="pt-3.5 space-y-2 text-xs leading-relaxed"
                    style={{
                      borderTop: '1px solid #ece8ef',
                      color: '#707d91',
                    }}
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className="w-[18px] h-[18px] rounded-full text-[10.5px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5"
                        style={{
                          backgroundColor: '#ebf3fa',
                          border: '1px solid #91BADA',
                          color: '#467499',
                        }}
                      >
                        1
                      </span>
                      <span>點擊上方按鈕以 Google 帳號驗證身份並自動送出加入申請。</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span
                        className="w-[18px] h-[18px] rounded-full text-[10.5px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5"
                        style={{
                          backgroundColor: '#ebf3fa',
                          border: '1px solid #91BADA',
                          color: '#467499',
                        }}
                      >
                        2
                      </span>
                      <span>管理者於「會員管理」同意後，頁面將自動帶您進入個人旅遊大廳。</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onClearSystemInvite?.()}
                    className="w-full py-2 rounded-lg text-[#707d91] hover:text-[#2d3748] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    已有白名單權限？返回首頁直接登入
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {renderPreviewOverlay()}
      </div>
    );
  }

  // =========================================================================
  // 情境 A：透過共編邀請連結 (?room=xxx) 進入 → 風格 B 暖陽明信片雙欄邀請頁
  // =========================================================================
  if (hasRoomInvite) {
    const invitedTitle = (invitedTripPreview?.guideTitle || '').trim() || '這趟精彩旅程';
    const invitedOwner = (invitedTripPreview?.ownerName || '').trim() || '旅伴主揪';
    const invitedDateZh = formatZhDateLabel(invitedTripPreview?.startDate);
    const invitedCover =
      (invitedTripPreview?.coverUrl || '').trim() || DEFAULT_POSTCARD_COVER;

    return (
      <div className="min-h-screen bg-gradient-to-br from-[#fdf8f1] via-[#f6efe4] to-[#ece3d5] text-slate-800 flex items-center justify-center px-4 py-7 sm:px-6 lg:px-10">
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
          {/* 左欄：暖陽明信片風格共編邀請區 */}
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 shadow-2xs">
              <span>💌 旅伴共同編輯邀請函</span>
            </div>

            <h1 className="font-serif text-2xl sm:text-3xl lg:text-[2.25rem] font-bold leading-snug text-slate-900">
              HELLO!! 一起出發
              <br />
              <span className="text-[#c86d51]">「{invitedTitle}」</span>
            </h1>

            {/* 實體明信片感旅程封面預覽卡 */}
            <div className="bg-white rounded-2xl p-2.5 border border-[#dfd5c7] shadow-md">
              <div
                className="h-32 sm:h-36 rounded-xl relative bg-cover bg-center overflow-hidden bg-slate-800"
                style={{
                  backgroundImage: `linear-gradient(90deg, rgba(15,23,42,0.82) 0%, rgba(15,23,42,0.42) 62%, rgba(15,23,42,0.16) 100%), url('${invitedCover}')`,
                }}
              >
                <div className="absolute inset-0 p-3.5 flex flex-col justify-between text-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#c86d51] text-white shadow-xs">
                      👤 主揪：{invitedOwner}
                    </span>
                    {invitedDateZh && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-black/50 text-amber-200 backdrop-blur-xs">
                        📅 {invitedDateZh} 出發
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="font-bold text-base sm:text-lg drop-shadow-xs line-clamp-1">
                      {invitedTitle}
                    </div>
                    <div className="text-[11.5px] text-slate-200">
                      以下這份是我們的專屬旅遊手冊，加入即可查看最新行程並一起共同編輯！
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-1.5 pt-2.5 pb-1 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] text-slate-600 font-medium">
                  隨時補充想去的景點、餐廳與必買清單
                </span>
                {invitedTripPreview && (
                  <button
                    type="button"
                    onClick={handleOpenInvitedTripPreview}
                    className="px-3 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer transition-colors"
                  >
                    📖 先免登入預覽行程
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                loginCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }
              className="lg:hidden w-full py-2.5 rounded-xl bg-[#0f766e] hover:bg-[#115e59] text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              🚀 立即以 Google 帳號登入加入共編 ↓
            </button>

            {/* 4 張共編專屬安心特色卡 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div className="bg-white/90 border border-[#e3dacd] rounded-xl p-3 shadow-2xs">
                <div className="text-xs font-bold text-[#0f766e] mb-0.5">
                  🛡️ 白名單會員專屬共編
                </div>
                <div className="text-[11.5px] text-slate-600 leading-relaxed">
                  僅限已核准加入系統白名單的 Google 會員登入參與編輯，確保行程隱私安全。
                </div>
              </div>

              <div className="bg-white/90 border border-[#e3dacd] rounded-xl p-3 shadow-2xs">
                <div className="text-xs font-bold text-[#0f766e] mb-0.5">
                  ⭐ 自動收進個人大廳
                </div>
                <div className="text-[11.5px] text-slate-600 leading-relaxed">
                  登入加入後，這趟共編旅程會自動收藏進您的個人大廳，電腦手機跨裝置同步看。
                </div>
              </div>

              <div className="bg-white/90 border border-[#e3dacd] rounded-xl p-3 shadow-2xs">
                <div className="text-xs font-bold text-[#0f766e] mb-0.5">
                  💾 按下儲存同步雲端
                </div>
                <div className="text-[11.5px] text-slate-600 leading-relaxed">
                  改完行程按右下角「💾 儲存」，最新內容與照片立即同步給所有旅伴。
                </div>
              </div>

              <div className="bg-white/90 border border-[#e3dacd] rounded-xl p-3 shadow-2xs">
                <div className="text-xs font-bold text-[#0f766e] mb-0.5">
                  🔒 單一旅程隱私隔離
                </div>
                <div className="text-[11.5px] text-slate-600 leading-relaxed">
                  此邀請連結只開放這趟共同旅行，彼此其他私人行程完全隔離保密。
                </div>
              </div>
            </div>
          </div>

          {/* 右欄：加入旅伴行程共編室操作卡片（僅限白名單 Google 會員） */}
          <div
            ref={loginCardRef}
            className="lg:col-span-5 bg-white text-slate-800 border border-[#dfd5c7] rounded-2xl p-5 sm:p-6 shadow-xl w-full max-w-md mx-auto lg:max-w-none space-y-4"
          >
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                🤝 加入旅伴行程共編室
              </h2>
              <p className="text-[11.5px] text-slate-500 mt-0.5">
                請以系統白名單內的 Google 帳號登入並加入共同編輯
              </p>
            </div>

            {!firebaseReady && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold px-3 py-2.5 rounded-xl">
                ⚠️ 尚未載入 env-config.js，請先於本機設定 .env 後執行 node scripts/gen-env-config.cjs。
              </div>
            )}

            {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2.5 rounded-xl leading-relaxed">
                ⚠️ {errorMsg}
              </div>
            )}

            {!isFileEnv && isStandaloneEnv ? (
              renderStandalonePairingSection()
            ) : (
              <>
                <button
                  type="button"
                  disabled={isGoogleLoading || isFileEnv || !firebaseReady}
                  onClick={() => handleGoogleSignIn('login')}
                  className="w-full py-3 px-4 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-55 disabled:cursor-not-allowed text-slate-800 font-bold text-sm transition-colors cursor-pointer shadow-sm border-2 border-slate-300 flex items-center justify-center gap-2.5"
                >
                  <GoogleLogoSvg className="w-5 h-5 shrink-0" />
                  <span>
                    {isGoogleLoading
                      ? '正在連線 Google 登入...'
                      : '使用 Google 帳號登入並加入共編'}
                  </span>
                </button>

                {!isFileEnv && isWebViewEnv && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    ℹ️ 偵測到 LINE / IG / FB 內建瀏覽器，若無法使用 Google 登入請點右上角「⋯」改以 Chrome / Safari 開啟。
                  </p>
                )}
              </>
            )}

            <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl px-3.5 py-2.5 text-[11.5px] text-amber-950 leading-relaxed">
              🛡️ <b>僅限白名單會員共編</b>：只有已存在於系統白名單中的 Google 會員才能進入共編室。若您尚未開通權限，請先向管理者索取系統邀請連結申請加入。
            </div>
          </div>
        </div>

        {renderPreviewOverlay()}
      </div>
    );
  }

  // =========================================================================
  // 情境 B：一般首頁進入 → 春櫻晴藍左右雙欄首頁（純 Google 白名單登入）
  // =========================================================================
  return (
    <div
      className="min-h-screen relative overflow-hidden flex items-center justify-center px-4 py-8 sm:px-6 lg:px-10"
      style={{
        background: 'linear-gradient(155deg, #ecebf5 0%, #f7f6fb 36%, #fcf9fa 70%, #f4eaec 100%)',
        color: '#414c5e',
      }}
    >
      <div className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
        {/* 左欄：系統亮點介紹 ＋ 免登入先試翻範例手冊 */}
        <div className="lg:col-span-7 space-y-4">
          <div
            className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em]"
            style={{ color: '#6b96ba' }}
          >
            <span
              className="w-6 h-0.5 rounded-full inline-block"
              style={{ backgroundColor: '#C7A8B0' }}
            />
            <span>TRAVEL HANDBOOK STUDIO</span>
          </div>

          <h1
            className="font-serif text-2xl sm:text-[1.75rem] lg:text-[2rem] xl:text-[2.15rem] font-bold leading-snug"
            style={{ color: '#2d3748' }}
          >
            把每一趟自由行，整理成
            <span
              className="whitespace-nowrap inline-block px-0.5"
              style={{
                color: '#6b96ba',
                background: 'linear-gradient(180deg, transparent 64%, rgba(216,192,192,0.45) 64%)',
              }}
            >
              手機一滑就懂
            </span>
            <br className="hidden sm:inline" />
            的專屬旅遊手冊
          </h1>

          <p
            className="text-xs sm:text-sm lg:text-[15px] leading-relaxed max-w-2xl"
            style={{ color: '#707d91' }}
          >
            不管國內自駕或出國自由行，航班高鐵、住宿導航、每日景點與優惠票券一站收整；還能揪旅伴即時共同編輯，或一鍵傳送「免登入唯讀手冊」給同行親友隨時翻閱。
          </p>

          {/* 行動按鈕：免登入先試翻真實範例手冊 ＋ 手機版快速下滑至登入卡 */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => handleOpenSamplePreview('paris')}
              className="px-4 py-2.5 rounded-lg text-white text-xs sm:text-sm font-bold shadow-md cursor-pointer inline-flex items-center gap-1.5 transition-all hover:opacity-95 hover:-translate-y-0.5"
              style={{
                backgroundColor: '#C7A8B0',
                boxShadow: '0 6px 18px rgba(199, 168, 176, 0.35)',
              }}
            >
              <span>📖 免登入・先試翻東京範例手冊</span>
            </button>

            <button
              type="button"
              onClick={() =>
                loginCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }
              className="lg:hidden px-3.5 py-2.5 rounded-lg bg-white text-xs font-bold cursor-pointer"
              style={{
                border: '1px solid #D9D8E8',
                color: '#414c5e',
              }}
            >
              🚀 前往 Google 登入 ↓
            </button>
          </div>

          {/* 4 大核心特色紙感卡片 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div
              className="bg-white/95 rounded-lg p-3.5"
              style={{
                border: '1px solid #D9D8E8',
                borderLeft: '3px solid #91BADA',
                boxShadow: '0 4px 14px rgba(168, 184, 200, 0.14)',
              }}
            >
              <div
                className="font-serif text-xs sm:text-[13.5px] font-bold mb-1"
                style={{ color: '#2d3748' }}
              >
                ✈️ 國內 / 國外雙模式
              </div>
              <div className="text-[11.5px] leading-relaxed" style={{ color: '#707d91' }}>
                自動切換航班機場或高鐵自駕欄位，未填欄位自動隱藏，手冊版面乾淨清爽。
              </div>
            </div>

            <div
              className="bg-white/95 rounded-lg p-3.5"
              style={{
                border: '1px solid #D9D8E8',
                borderLeft: '3px solid #C7A8B0',
                boxShadow: '0 4px 14px rgba(168, 184, 200, 0.14)',
              }}
            >
              <div
                className="font-serif text-xs sm:text-[13.5px] font-bold mb-1"
                style={{ color: '#2d3748' }}
              >
                🤝 白名單旅伴共同編輯
              </div>
              <div className="text-[11.5px] leading-relaxed" style={{ color: '#707d91' }}>
                分享連結給白名單旅伴一起排行程，改完按儲存即時同步，不怕互相覆蓋。
              </div>
            </div>

            <div
              className="bg-white/95 rounded-lg p-3.5"
              style={{
                border: '1px solid #D9D8E8',
                borderLeft: '3px solid #C7A8B0',
                boxShadow: '0 4px 14px rgba(168, 184, 200, 0.14)',
              }}
            >
              <div
                className="font-serif text-xs sm:text-[13.5px] font-bold mb-1"
                style={{ color: '#2d3748' }}
              >
                📱 免登入唯讀分享＋記憶進度
              </div>
              <div className="text-[11.5px] leading-relaxed" style={{ color: '#707d91' }}>
                分享給長輩或親友免登入直接翻閱，每次打開還會自動停回上次看到的位置。
              </div>
            </div>

            <div
              className="bg-white/95 rounded-lg p-3.5"
              style={{
                border: '1px solid #D9D8E8',
                borderLeft: '3px solid #91BADA',
                boxShadow: '0 4px 14px rgba(168, 184, 200, 0.14)',
              }}
            >
              <div
                className="font-serif text-xs sm:text-[13.5px] font-bold mb-1"
                style={{ color: '#2d3748' }}
              >
                📄 PDF ＋ 離線網頁隨身帶
              </div>
              <div className="text-[11.5px] leading-relaxed" style={{ color: '#707d91' }}>
                內建 Google Maps 地圖導航，支援匯出紙本 PDF 或沒網路也能開的離線網頁。
              </div>
            </div>
          </div>
        </div>

        {/* 右欄：純 Google 白名單登入卡片（春櫻晴藍風格） */}
        <div
          ref={loginCardRef}
          className="lg:col-span-5 bg-white rounded-[14px] overflow-hidden w-full max-w-md mx-auto lg:max-w-none"
          style={{
            border: '1px solid #D9D8E8',
            boxShadow: '0 14px 36px rgba(145, 165, 190, 0.24)',
          }}
        >
          <div
            className="px-5 py-3 flex items-center justify-between gap-2 text-white"
            style={{
              background: 'linear-gradient(90deg, #77a4c9 0%, #91BADA 48%, #C7A8B0 100%)',
              borderBottom: '2px solid #D9D8E8',
            }}
          >
            <span className="text-xs font-bold tracking-wider">
              旅行手冊製作系統 · 會員登入
            </span>
          </div>

          <div className="p-6 sm:p-7 space-y-4">
            <div className="text-center">
              <h2
                className="font-serif text-lg sm:text-xl font-bold tracking-wide"
                style={{ color: '#2d3748' }}
              >
                ✈️ 旅遊手冊管理中心
              </h2>
              <p className="text-xs mt-1" style={{ color: '#707d91' }}>
                請使用已核准的 Google 帳號登入個人大廳
              </p>
            </div>

            {!firebaseReady && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold px-3 py-2.5 rounded-xl leading-relaxed">
                ⚠️ 尚未載入 <code className="bg-amber-100 px-1 rounded">env-config.js</code>，請於本機設定 <code className="bg-amber-100 px-1 rounded">.env</code> 後執行 <code className="bg-amber-100 px-1 rounded">node scripts/gen-env-config.cjs</code>。
              </div>
            )}

            {cleanPwaPairCode.length === 6 && !isStandaloneEnv && (
              <div
                className="text-xs font-semibold px-3.5 py-2.5 rounded-lg leading-relaxed"
                style={{
                  backgroundColor: '#f0f7fc',
                  border: '1px solid #91BADA',
                  color: '#2b5478',
                }}
              >
                📱 桌面 App 配對授權（配對碼：<strong>{formatPairingCodeDisplay(cleanPwaPairCode)}</strong>）— 請先使用 Google 帳號登入，登入後將自動開啟授權確認視窗。
              </div>
            )}

            {errorMsg && (
              <div
                className="text-xs font-semibold px-3.5 py-2.5 rounded-lg leading-relaxed"
                style={{
                  backgroundColor: '#f9eff1',
                  border: '1px solid #C7A8B0',
                  color: '#7c4b58',
                }}
              >
                ⚠️ {errorMsg}
              </div>
            )}

            {!isFileEnv && isStandaloneEnv ? (
              renderStandalonePairingSection()
            ) : (
              <>
                <button
                  type="button"
                  disabled={isGoogleLoading || isFileEnv || !firebaseReady}
                  onClick={() => handleGoogleSignIn('login')}
                  className="w-full py-3 px-4 rounded-lg bg-white hover:bg-[#f4f9fd] disabled:opacity-55 disabled:cursor-not-allowed text-[#2d3748] font-bold text-sm transition-all cursor-pointer flex items-center justify-center gap-2.5"
                  style={{
                    border: '1.5px solid #91BADA',
                    boxShadow: '0 3px 12px rgba(145, 186, 218, 0.22)',
                  }}
                >
                  <GoogleLogoSvg className="w-5 h-5 shrink-0" />
                  <span>
                    {isGoogleLoading ? '正在連線 Google 登入...' : '使用 Google 帳號登入'}
                  </span>
                </button>

                {isFileEnv && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    ℹ️ 本機雙擊開檔 (file://) 不支援 Google 登入，請改用本機伺服器（執行 啟動網站.bat）或網站網址開啟。
                  </p>
                )}
                {!isFileEnv && isWebViewEnv && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    ℹ️ 偵測到 LINE / IG / FB 內建瀏覽器，若無法使用 Google 登入請點右上角「⋯」改以 Chrome / Safari 開啟。
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {renderPreviewOverlay()}
    </div>
  );
};
