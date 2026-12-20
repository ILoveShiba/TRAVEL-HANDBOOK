import React, { useEffect, useMemo, useState } from 'react';
import {
  RegisteredMemberRecord,
  fetchAllRegisteredMembers,
  setMemberDisabledByAdmin,
  clearMemberCloudDataAndDisable,
  removeMemberRecordAndData,
} from '../../services/memberRegistry';
import {
  WhitelistEntry,
  InviteTokenRecord,
  WhitelistRequestRecord,
  fetchWhitelist,
  addEmailToWhitelist,
  updateWhitelistRole,
  removeFromWhitelist,
  createInviteToken,
  fetchInviteTokens,
  revokeInviteToken,
  deleteInviteToken,
  fetchWhitelistRequests,
  approveWhitelistRequest,
  rejectWhitelistRequest,
  deleteWhitelistRequest,
  buildSystemInviteUrl,
} from '../../services/whitelistService';
import {
  getPrimaryAdminEmail,
  isPrimaryAdminEmail,
  normalizeEmail,
} from '../../services/envConfig';
import { getFirebaseProjectId } from '../../services/firebaseAuth';
import { useAuthStore } from '../../store/useAuthStore';

export interface AdminMembersPanelProps {
  onCountChange?: (count: number) => void;
}

interface UnifiedMemberRow {
  rowKey: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  isPrimaryAdmin: boolean;
  inWhitelist: boolean;
  role: 'admin' | 'member';
  note: string;
  addedAt: string;
  memberRecord?: RegisteredMemberRecord;
}

type UnifiedFilter = 'all' | 'admin' | 'active' | 'not_logged_in' | 'disabled';

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

async function copyToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

export const AdminMembersPanel: React.FC<AdminMembersPanelProps> = ({
  onCountChange,
}) => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const actorLabel = currentUser?.email || currentUser?.username || 'admin';
  const primaryAdminEmail = getPrimaryAdminEmail();

  const [whitelist, setWhitelist] = useState<WhitelistEntry[]>([]);
  const [members, setMembers] = useState<RegisteredMemberRecord[]>([]);
  const [requests, setRequests] = useState<WhitelistRequestRecord[]>([]);
  const [tokens, setTokens] = useState<InviteTokenRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string>('');
  const [searchText, setSearchText] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<UnifiedFilter>('all');
  const [toastMsg, setToastMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  // 手動新增白名單表單
  const [newEmail, setNewEmail] = useState<string>('');
  const [newNote, setNewNote] = useState<string>('');
  const [newRole, setNewRole] = useState<'member' | 'admin'>('member');

  // 建立邀請連結表單
  const [inviteNote, setInviteNote] = useState<string>('');
  const [inviteMaxUses, setInviteMaxUses] = useState<number>(1);
  const [showHistoryRequests, setShowHistoryRequests] = useState<boolean>(false);

  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 4500);
  };

  const loadAll = async () => {
    setLoading(true);
    setErrorMsg('');
    const [wRes, mRes, rRes, tRes] = await Promise.all([
      fetchWhitelist(),
      fetchAllRegisteredMembers(),
      fetchWhitelistRequests(),
      fetchInviteTokens(),
    ]);

    if (!wRes.ok) {
      setErrorMsg(wRes.message || '讀取白名單失敗');
    } else {
      setWhitelist(wRes.entries);
    }

    if (!mRes.ok) {
      setErrorMsg((prev) => prev || mRes.message || '讀取會員名冊失敗');
    } else {
      setMembers(mRes.members);
    }

    if (rRes.ok) {
      setRequests(rRes.requests);
    }
    if (tRes.ok) {
      setTokens(tRes.tokens);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadAll();
  }, []);

  // 將固定主管理者、白名單 (/whitelist) 與已註冊會員 (/registered_users) 合併為單一清單
  const unifiedRows = useMemo<UnifiedMemberRow[]>(() => {
    const byEmail = new Map<string, UnifiedMemberRow>();
    const noEmailRows: UnifiedMemberRow[] = [];

    if (primaryAdminEmail) {
      byEmail.set(primaryAdminEmail, {
        rowKey: `email:${primaryAdminEmail}`,
        email: primaryAdminEmail,
        displayName: '',
        avatarUrl: '',
        isPrimaryAdmin: true,
        inWhitelist: true,
        role: 'admin',
        note: '系統固定主管理者（由 .env 鎖定）',
        addedAt: '',
      });
    }

    whitelist.forEach((entry) => {
      const email = normalizeEmail(entry.email);
      if (!email) return;
      const existing = byEmail.get(email);
      if (existing?.isPrimaryAdmin) {
        existing.displayName = existing.displayName || entry.displayName || '';
        existing.avatarUrl = existing.avatarUrl || entry.avatarUrl || '';
        return;
      }
      byEmail.set(email, {
        rowKey: `email:${email}`,
        email,
        displayName: entry.displayName || '',
        avatarUrl: entry.avatarUrl || '',
        isPrimaryAdmin: isPrimaryAdminEmail(email),
        inWhitelist: true,
        role: entry.role === 'admin' ? 'admin' : 'member',
        note: entry.note || '',
        addedAt: entry.addedAt || '',
      });
    });

    members.forEach((m) => {
      const email = normalizeEmail(m.email);
      if (email && byEmail.has(email)) {
        const row = byEmail.get(email)!;
        row.memberRecord = m;
        row.displayName = m.username || row.displayName;
        row.avatarUrl = m.avatarUrl || row.avatarUrl;
      } else if (email) {
        byEmail.set(email, {
          rowKey: `email:${email}`,
          email,
          displayName: m.username || '',
          avatarUrl: m.avatarUrl || '',
          isPrimaryAdmin: isPrimaryAdminEmail(email),
          inWhitelist: isPrimaryAdminEmail(email),
          role: isPrimaryAdminEmail(email) ? 'admin' : 'member',
          note: '',
          addedAt: m.createdAt || '',
          memberRecord: m,
        });
      } else {
        noEmailRows.push({
          rowKey: `uid:${m.userId}`,
          email: '',
          displayName: m.username || m.userId,
          avatarUrl: m.avatarUrl || '',
          isPrimaryAdmin: false,
          inWhitelist: false,
          role: 'member',
          note: '舊版無 Email 帳號紀錄',
          addedAt: m.createdAt || '',
          memberRecord: m,
        });
      }
    });

    const combined = [...Array.from(byEmail.values()), ...noEmailRows];
    combined.sort((a, b) => {
      if (a.isPrimaryAdmin !== b.isPrimaryAdmin) return a.isPrimaryAdmin ? -1 : 1;
      if (a.inWhitelist !== b.inWhitelist) return a.inWhitelist ? -1 : 1;
      if (a.role === 'admin' && b.role !== 'admin') return -1;
      if (b.role === 'admin' && a.role !== 'admin') return 1;
      const timeA = a.memberRecord?.lastLoginAt || a.addedAt || '';
      const timeB = b.memberRecord?.lastLoginAt || b.addedAt || '';
      return timeB.localeCompare(timeA);
    });
    return combined;
  }, [whitelist, members, primaryAdminEmail]);

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests]
  );
  const processedRequests = useMemo(
    () => requests.filter((r) => r.status !== 'pending'),
    [requests]
  );

  const stats = useMemo(() => {
    const whitelistCount = unifiedRows.filter((r) => r.inWhitelist).length;
    const adminCount = unifiedRows.filter((r) => r.inWhitelist && r.role === 'admin').length;
    const activeLoggedCount = unifiedRows.filter(
      (r) => r.memberRecord && !r.memberRecord.disabled
    ).length;
    const notLoggedCount = unifiedRows.filter(
      (r) => r.inWhitelist && !r.memberRecord && !r.isPrimaryAdmin
    ).length;
    const disabledCount = unifiedRows.filter((r) => Boolean(r.memberRecord?.disabled)).length;
    const totalCloudProjects = members.reduce(
      (sum, m) => sum + (typeof m.projectCount === 'number' ? m.projectCount : 0),
      0
    );
    const activeTokenCount = tokens.filter(
      (t) => !t.revoked && (t.maxUses === 0 || (t.usedCount || 0) < t.maxUses)
    ).length;
    return {
      total: unifiedRows.length,
      whitelistCount,
      adminCount,
      activeLoggedCount,
      notLoggedCount,
      disabledCount,
      pendingCount: pendingRequests.length,
      activeTokenCount,
      totalCloudProjects,
    };
  }, [unifiedRows, members, tokens, pendingRequests.length]);

  useEffect(() => {
    onCountChange?.(stats.whitelistCount);
  }, [stats.whitelistCount, onCountChange]);

  const filteredRows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (statusFilter === 'admin' && !(row.inWhitelist && row.role === 'admin')) return false;
      if (statusFilter === 'active' && !(row.memberRecord && !row.memberRecord.disabled)) {
        return false;
      }
      if (statusFilter === 'not_logged_in' && !(row.inWhitelist && !row.memberRecord)) {
        return false;
      }
      if (statusFilter === 'disabled' && !row.memberRecord?.disabled) return false;
      if (!q) return true;
      return (
        row.email.toLowerCase().includes(q) ||
        row.displayName.toLowerCase().includes(q) ||
        row.note.toLowerCase().includes(q) ||
        (row.memberRecord?.userId || '').toLowerCase().includes(q)
      );
    });
  }, [unifiedRows, searchText, statusFilter]);

  const handleAddEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setBusyKey('add_email');
    setErrorMsg('');
    const res = await addEmailToWhitelist(newEmail, {
      note: newNote,
      role: newRole,
      addedBy: actorLabel,
    });
    setBusyKey('');
    if (res.ok) {
      setNewEmail('');
      setNewNote('');
      setNewRole('member');
      showToast(res.message);
      await loadAll();
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleToggleRole = (row: UnifiedMemberRow) => {
    const nextRole = row.role === 'admin' ? 'member' : 'admin';
    setConfirmAction({
      title: nextRole === 'admin' ? '⬆️ 升級為管理者確認' : '⬇️ 降回一般會員確認',
      message:
        nextRole === 'admin'
          ? `確定要將「${row.displayName || row.email}」（${row.email}）升級為管理者嗎？\n\n升級後對方可管理白名單、審核邀請連結與檢視會員狀態（無法更動固定主管理者）。`
          : `確定要將「${row.displayName || row.email}」（${row.email}）降回一般會員嗎？`,
      confirmLabel: nextRole === 'admin' ? '確定升級為管理者' : '確定降為一般會員',
      danger: false,
      onConfirm: async () => {
        setBusyKey(row.rowKey);
        const res = await updateWhitelistRole(row.email, nextRole);
        setBusyKey('');
        if (res.ok) {
          showToast(res.message);
          await loadAll();
        } else {
          setErrorMsg(res.message);
        }
      },
    });
  };

  const handleRemoveFromWhitelist = (row: UnifiedMemberRow) => {
    setConfirmAction({
      title: '✕ 移出白名單確認',
      message: `確定要將「${row.displayName || row.email}」（${row.email}）移出允許登入白名單嗎？\n\n移出後對方將無法再登入系統，且若正在使用系統將於下次權限檢查自動登出（既有的雲端專案資料會保留，若需刪除資料請改點「🗑️ 清資料並停用」）。`,
      confirmLabel: '確定移出白名單',
      danger: true,
      onConfirm: async () => {
        setBusyKey(row.rowKey);
        const res = await removeFromWhitelist(row.email);
        setBusyKey('');
        if (res.ok) {
          showToast(res.message);
          await loadAll();
        } else {
          setErrorMsg(res.message);
        }
      },
    });
  };

  const handleReAddToWhitelist = async (row: UnifiedMemberRow) => {
    if (!row.email) return;
    setBusyKey(row.rowKey);
    const res = await addEmailToWhitelist(row.email, {
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      note: '重新加入白名單',
      role: 'member',
      addedBy: actorLabel,
    });
    setBusyKey('');
    if (res.ok) {
      showToast(res.message);
      await loadAll();
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleToggleDisable = (row: UnifiedMemberRow) => {
    const member = row.memberRecord;
    if (!member) return;
    const willDisable = !member.disabled;
    setConfirmAction({
      title: willDisable ? '🚫 停用會員帳號確認' : '✅ 解除停用確認',
      message: willDisable
        ? `確定要停用「${row.displayName || row.email}」嗎？\n\n停用後對方將立即無法登入並被自動登出系統（其雲端專案仍會保留，隨時可解除停用）。`
        : `確定要解除「${row.displayName || row.email}」的停用狀態嗎？`,
      confirmLabel: willDisable ? '確定停用帳號' : '確定解除停用',
      danger: willDisable,
      onConfirm: async () => {
        setBusyKey(row.rowKey);
        const res = await setMemberDisabledByAdmin(member.userId, willDisable);
        setBusyKey('');
        if (res.ok) {
          showToast(res.message);
          await loadAll();
        } else {
          setErrorMsg(res.message);
        }
      },
    });
  };

  const handleClearDataAndDisable = (row: UnifiedMemberRow) => {
    const member = row.memberRecord;
    if (!member) return;
    setConfirmAction({
      title: '🗑️ 清除雲端資料並停用／移出白名單',
      message: `確定要永久刪除「${row.displayName || row.email}」在雲端的所有旅遊專案，並同時停用此帳號且移出白名單嗎？\n\n此動作無法復原。`,
      confirmLabel: '確定清除資料並停用',
      danger: true,
      onConfirm: async () => {
        setBusyKey(row.rowKey);
        const res = await clearMemberCloudDataAndDisable(member.userId);
        if (row.email && row.inWhitelist && !row.isPrimaryAdmin) {
          await removeFromWhitelist(row.email);
        }
        setBusyKey('');
        if (res.ok) {
          showToast('已清除該會員雲端資料並移出白名單！');
          await loadAll();
        } else {
          setErrorMsg(res.message);
        }
      },
    });
  };

  const handleRemoveMemberRecord = (row: UnifiedMemberRow) => {
    const member = row.memberRecord;
    if (!member) return;
    setConfirmAction({
      title: '🗑️ 刪除歷史會員紀錄與雲端資料',
      message: `確定要徹底刪除「${row.displayName || member.userId}」的會員紀錄與雲端專案資料嗎？`,
      confirmLabel: '確定刪除',
      danger: true,
      onConfirm: async () => {
        setBusyKey(row.rowKey);
        const res = await removeMemberRecordAndData(member.userId);
        setBusyKey('');
        if (res.ok) {
          showToast(res.message);
          await loadAll();
        } else {
          setErrorMsg(res.message);
        }
      },
    });
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('create_invite');
    setErrorMsg('');
    const res = await createInviteToken(inviteNote, actorLabel, inviteMaxUses);
    setBusyKey('');
    if (res.ok && res.url) {
      await copyToClipboard(res.url);
      setInviteNote('');
      showToast('已建立並複製邀請連結！受邀人登入申請後，於下方點選同意即可加入白名單。');
      await loadAll();
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleCopyInviteUrl = async (token: string, withMessage = false) => {
    const url = buildSystemInviteUrl(token);
    if (withMessage) {
      const msg = [
        'HELLO!! 邀請你一起使用「旅行手冊製作系統」✈️📖',
        '請點選以下專屬邀請連結並以 Google 帳號登入送出申請，我按同意後就能立刻開始使用：',
        '',
        `👉 ${url}`,
      ].join('\n');
      await copyToClipboard(msg);
      showToast('已複製完整邀請訊息（可直接貼到 LINE 分享）！');
    } else {
      await copyToClipboard(url);
      showToast('已複製邀請網址！');
    }
  };

  const handleApproveRequest = async (req: WhitelistRequestRecord) => {
    setBusyKey(`req_${req.email}`);
    const res = await approveWhitelistRequest(req, actorLabel);
    setBusyKey('');
    if (res.ok) {
      showToast(res.message);
      await loadAll();
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleRejectRequest = async (req: WhitelistRequestRecord) => {
    setConfirmAction({
      title: '✕ 拒絕加入白名單確認',
      message: `確定要拒絕「${req.displayName || req.email}」（${req.email}）的加入申請嗎？`,
      confirmLabel: '確定拒絕',
      danger: true,
      onConfirm: async () => {
        setBusyKey(`req_${req.email}`);
        const res = await rejectWhitelistRequest(req.email, actorLabel);
        setBusyKey('');
        if (res.ok) {
          showToast(res.message);
          await loadAll();
        } else {
          setErrorMsg(res.message);
        }
      },
    });
  };

  const firebaseUsersConsoleUrl = `https://console.firebase.google.com/project/${getFirebaseProjectId()}/authentication/users`;

  return (
    <section className="space-y-5">
      {/* KPI 統計摘要卡 */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500">會員總數（白名單）</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {stats.whitelistCount}
          </div>
        </div>
        <div className="bg-white border border-indigo-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[11px] font-bold text-indigo-700">管理者人數</div>
          <div className="text-2xl font-extrabold text-indigo-700 mt-0.5">
            {stats.adminCount}
          </div>
        </div>
        <div
          className={`rounded-xl p-3.5 shadow-xs border ${
            stats.pendingCount > 0
              ? 'bg-amber-50 border-amber-300'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="text-[11px] font-bold text-amber-800">待審核申請</div>
          <div className="text-2xl font-extrabold text-amber-600 mt-0.5">
            {stats.pendingCount}
          </div>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[11px] font-bold text-emerald-700">有效邀請連結</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-0.5">
            {stats.activeTokenCount}
          </div>
        </div>
        <div className="bg-white border border-blue-200 rounded-xl p-3.5 shadow-xs col-span-2 sm:col-span-1">
          <div className="text-[11px] font-bold text-blue-700">會員雲端專案數</div>
          <div className="text-2xl font-extrabold text-blue-700 mt-0.5">
            {stats.totalCloudProjects}
          </div>
        </div>
      </div>

      {toastMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold">
          ✅ {toastMsg}
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-bold">
          ⚠️ {errorMsg}
        </div>
      )}

      {/* ==================== 區塊 1：待審核白名單申請 ==================== */}
      <div
        className={`rounded-xl border shadow-xs overflow-hidden ${
          pendingRequests.length > 0
            ? 'bg-amber-50/50 border-amber-300'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="px-4 py-3 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 bg-white/85">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">
              ⏳ 待審核邀請申請
            </h2>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                pendingRequests.length > 0
                  ? 'bg-amber-500 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {pendingRequests.length}
            </span>
          </div>
          {processedRequests.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistoryRequests((v) => !v)}
              className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              {showHistoryRequests
                ? '隱藏歷史審核紀錄 ▲'
                : `檢視歷史紀錄 (${processedRequests.length}) ▼`}
            </button>
          )}
        </div>

        <div className="p-4 space-y-2.5">
          {pendingRequests.length === 0 ? (
            <div className="text-xs text-slate-400 text-center py-2">
              目前沒有待審核的申請（分享下方邀請連結後，受邀人送出的申請會即時出現於此）
            </div>
          ) : (
            pendingRequests.map((req) => (
              <div
                key={req.email}
                className="bg-white border border-amber-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {req.avatarUrl ? (
                    <img
                      src={req.avatarUrl}
                      alt={req.displayName}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 font-bold text-sm flex items-center justify-center shrink-0">
                      {(req.displayName || req.email || '?').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {req.displayName || '未命名申請人'}
                    </div>
                    <div className="text-xs text-slate-600 font-mono truncate">
                      {req.email}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      申請時間：{formatDateTime(req.requestedAt)}
                      {req.inviteNote ? ` · 來源備註：${req.inviteNote}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyKey === `req_${req.email}`}
                    onClick={() => handleApproveRequest(req)}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-xs"
                  >
                    ✅ 同意加入白名單
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `req_${req.email}`}
                    onClick={() => handleRejectRequest(req)}
                    className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-bold cursor-pointer transition-colors"
                  >
                    ✕ 拒絕
                  </button>
                </div>
              </div>
            ))
          )}

          {showHistoryRequests && processedRequests.length > 0 && (
            <div className="pt-3 mt-3 border-t border-slate-200 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-500">歷史審核紀錄</div>
              {processedRequests.map((req) => (
                <div
                  key={req.email}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${
                        req.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {req.status === 'approved' ? '已核准' : '已拒絕'}
                    </span>
                    <span className="font-bold text-slate-800">{req.displayName}</span>
                    <span className="text-slate-500 font-mono">{req.email}</span>
                    <span className="text-[11px] text-slate-400">
                      · {formatDateTime(req.reviewedAt || req.requestedAt)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteWhitelistRequest(req.email);
                      await loadAll();
                    }}
                    className="text-[11px] text-slate-400 hover:text-rose-600 font-bold cursor-pointer"
                  >
                    清除紀錄
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ==================== 區塊 2：建立與管理邀請連結 ==================== */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <h2 className="text-sm font-extrabold text-slate-900">
            🔗 建立邀請連結（分享給受邀人申請加入白名單）
          </h2>
        </div>

        <div className="p-4 space-y-3.5">
          <form onSubmit={handleCreateInvite} className="flex flex-wrap items-end gap-2.5">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                邀請備註（選填，方便審核時辨識受邀對象）
              </label>
              <input
                type="text"
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value)}
                placeholder="例：給小明 / 北海道同行好友"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="w-36">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                可使用人數上限
              </label>
              <select
                value={inviteMaxUses}
                onChange={(e) => setInviteMaxUses(Number(e.target.value))}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm bg-white focus:border-blue-600 focus:outline-none cursor-pointer"
              >
                <option value={1}>限 1 人使用</option>
                <option value={5}>限 5 人使用</option>
                <option value={10}>限 10 人使用</option>
                <option value={0}>不限次數</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={busyKey === 'create_invite'}
              className="px-4 py-2 rounded-lg bg-[#c86d51] hover:bg-[#b55e43] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer shadow-xs"
            >
              ➕ 建立並複製邀請連結
            </button>
          </form>

          {tokens.length > 0 && (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {tokens.map((t) => {
                const exhausted = t.maxUses > 0 && (t.usedCount || 0) >= t.maxUses;
                const isActive = !t.revoked && !exhausted;
                return (
                  <div
                    key={t.token}
                    className="p-3 bg-white flex flex-wrap items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${
                            isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : t.revoked
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {isActive ? '🟢 有效' : t.revoked ? '🚫 已撤銷' : '已額滿'}
                        </span>
                        <span className="font-bold text-slate-900">
                          {t.note || '未填備註邀請連結'}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          ({t.token})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        已核准：{t.usedCount || 0} / {t.maxUses === 0 ? '不限' : t.maxUses} 人 · 建立於{' '}
                        {formatDateTime(t.createdAt)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {isActive && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCopyInviteUrl(t.token, true)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            📋 複製邀請訊息
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyInviteUrl(t.token, false)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                          >
                            🔗 純網址
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await revokeInviteToken(t.token, !t.revoked);
                          if (res.ok) {
                            showToast(res.message);
                            await loadAll();
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                      >
                        {t.revoked ? '♻️ 啟用' : '🚫 撤銷'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmAction({
                            title: '🗑️ 刪除邀請連結確認',
                            message: '確定要刪除此邀請連結紀錄嗎？',
                            confirmLabel: '確定刪除',
                            danger: true,
                            onConfirm: async () => {
                              const res = await deleteInviteToken(t.token);
                              if (res.ok) {
                                showToast(res.message);
                                await loadAll();
                              }
                            },
                          });
                        }}
                        className="px-2 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-[11px] font-bold cursor-pointer"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ==================== 區塊 3：白名單與會員統一清單 ==================== */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900">
            👥 會員管理清單（白名單權限、登入狀態與專案數一站管理）
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={loadAll}
              className="bg-[#475569] hover:bg-[#334155] disabled:opacity-50 text-white px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
            >
              🔄 {loading ? '讀取中...' : '重新整理'}
            </button>
            <a
              href={firebaseUsersConsoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1"
            >
              <span>🔗 Firebase 後台</span>
            </a>
          </div>
        </div>

        <div className="p-4 space-y-4">
          {/* 直接手動新增白名單表單 */}
          <form
            onSubmit={handleAddEmail}
            className="flex flex-wrap items-end gap-2.5 pb-3.5 border-b border-slate-100"
          >
            <div className="flex-1 min-w-[210px]">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                直接新增 Google Email 至白名單
              </label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="例：friend@gmail.com"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="w-44">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                備註（選填）
              </label>
              <input
                type="text"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="例：旅伴 Anna"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="w-32">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                權限角色
              </label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'member' | 'admin')}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm bg-white focus:border-blue-600 focus:outline-none cursor-pointer"
              >
                <option value="member">一般會員</option>
                <option value="admin">管理者</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={busyKey === 'add_email'}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer shadow-xs"
            >
              ➕ 加入白名單
            </button>
          </form>

          {/* 搜尋與狀態篩選列 */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="🔍 搜尋會員名稱、Email、備註或 UID..."
              className="flex-1 min-w-[200px] px-3 py-1.5 border border-slate-300 rounded-lg text-xs sm:text-sm focus:border-blue-600 focus:outline-none"
            />

            <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5 text-xs font-bold">
              {(
                [
                  ['all', `全部 (${stats.total})`],
                  ['admin', `管理者 (${stats.adminCount})`],
                  ['active', `已登入 (${stats.activeLoggedCount})`],
                  ['not_logged_in', `未登入 (${stats.notLoggedCount})`],
                  ['disabled', `停用 (${stats.disabledCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    statusFilter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 合併清單列表 */}
          {loading && unifiedRows.length === 0 ? (
            <div className="border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              ⏳ 正在從 Firebase 雲端載入白名單與會員資料...
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center text-sm text-slate-400">
              找不到符合條件的白名單會員。
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRows.map((row) => {
                const isBusy = busyKey === row.rowKey;
                const member = row.memberRecord;
                const isDisabled = Boolean(member?.disabled);
                return (
                  <div
                    key={row.rowKey}
                    className={`border rounded-xl p-4 shadow-2xs transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                      row.isPrimaryAdmin
                        ? 'border-amber-300 bg-amber-50/40'
                        : isDisabled
                          ? 'border-rose-300 bg-rose-50/30'
                          : !row.inWhitelist
                            ? 'border-slate-300 bg-slate-50/70'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {/* 左側：頭像與完整資訊 */}
                    <div className="flex items-start gap-3 min-w-0">
                      {row.avatarUrl ? (
                        <img
                          src={row.avatarUrl}
                          alt={row.displayName || row.email}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full border border-slate-300 shrink-0 object-cover"
                        />
                      ) : (
                        <div
                          className={`w-10 h-10 rounded-full font-bold text-sm flex items-center justify-center shrink-0 ${
                            row.isPrimaryAdmin
                              ? 'bg-amber-500 text-white'
                              : row.role === 'admin' && row.inWhitelist
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-700 text-white'
                          }`}
                        >
                          {row.isPrimaryAdmin
                            ? '👑'
                            : (row.displayName || row.email || '?').slice(0, 1).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {row.displayName || row.email || '未命名會員'}
                          </span>

                          {row.isPrimaryAdmin ? (
                            <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                              👑 固定主管理者 (.env)
                            </span>
                          ) : row.inWhitelist ? (
                            row.role === 'admin' ? (
                              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                                🛡️ 管理者
                              </span>
                            ) : (
                              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                                ✅ 白名單會員
                              </span>
                            )
                          ) : (
                            <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                              ⚠️ 未在白名單
                            </span>
                          )}

                          {member ? (
                            <span
                              className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${
                                isDisabled
                                  ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              }`}
                            >
                              {isDisabled ? '🚫 已停用' : '🟢 已登入啟用'}
                            </span>
                          ) : (
                            !row.isPrimaryAdmin && (
                              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                ⚪ 尚未登入
                              </span>
                            )
                          )}
                        </div>

                        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          {row.email && <span className="font-mono font-medium">📧 {row.email}</span>}
                          {row.note && <span className="text-slate-500">📝 {row.note}</span>}
                          {member?.userId && (
                            <span className="font-mono text-[11px] text-slate-400">
                              ID: {member.userId}
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          {member ? (
                            <>
                              <span>🧳 雲端專案：{member.projectCount ?? 0} 筆</span>
                              <span>📅 首次登入：{formatDateTime(member.createdAt)}</span>
                              <span>🕒 最後上線：{formatDateTime(member.lastLoginAt)}</span>
                            </>
                          ) : (
                            row.addedAt && <span>📅 加入白名單：{formatDateTime(row.addedAt)}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 右側：合併權限與帳號操作按鈕（固定主管理者鎖定保護） */}
                    {!row.isPrimaryAdmin && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {row.inWhitelist ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleRole(row)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                                row.role === 'admin'
                                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                                  : 'bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border-indigo-200'
                              }`}
                            >
                              {row.role === 'admin' ? '⬇️ 降為會員' : '⬆️ 升為管理者'}
                            </button>

                            {member && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleToggleDisable(row)}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                                    isDisabled
                                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                      : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                                  }`}
                                >
                                  {isDisabled ? '✅ 解除停用' : '🚫 停用'}
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleClearDataAndDisable(row)}
                                  title="永久刪除該會員雲端專案並停用與移出白名單"
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  🗑️ 清資料並移除
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRemoveFromWhitelist(row)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              ✕ 移出白名單
                            </button>
                          </>
                        ) : (
                          <>
                            {row.email && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleReAddToWhitelist(row)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-50"
                              >
                                ➕ 加回白名單
                              </button>
                            )}
                            {member && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRemoveMemberRecord(row)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 cursor-pointer disabled:opacity-50"
                              >
                                🗑️ 清除紀錄與資料
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 確認視窗 */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmAction(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 mb-2">
              {confirmAction.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line leading-relaxed mb-5">
              {confirmAction.message}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmAction.onConfirm;
                  setConfirmAction(null);
                  await fn();
                }}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer shadow-xs ${
                  confirmAction.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
