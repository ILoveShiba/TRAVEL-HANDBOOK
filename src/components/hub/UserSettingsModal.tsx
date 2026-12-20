import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useGuideStore } from '../../store/useGuideStore';
import {
  bindLocalBackupFolder,
  writeAllUserProjectsToLocalFolder,
  restoreProjectsFromLocalFolder,
} from '../../services/localFolderSync';

export const UserSettingsModal: React.FC = () => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const settings = useAuthStore((s) => s.settings);
  const isOpen = useAuthStore((s) => s.isSettingsModalOpen);
  const updateSettings = useAuthStore((s) => s.updateSettings);
  const setSettingsModalOpen = useAuthStore((s) => s.setSettingsModalOpen);

  const projects = useGuideStore((s) => s.projects);
  const getProjectDataById = useGuideStore((s) => s.getProjectDataById);
  const importProjectToHubFromJSON = useGuideStore((s) => s.importProjectToHubFromJSON);

  const [statusMsg, setStatusMsg] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStatusMsg('');
    }
  }, [isOpen]);

  if (!isOpen || !currentUser) return null;

  const handleBindLocalFolder = async () => {
    setIsBusy(true);
    const res = await bindLocalBackupFolder(currentUser.userId);
    if (res.ok) {
      updateSettings({
        localFolderName: res.folderName,
      });
      await writeAllUserProjectsToLocalFolder(
        currentUser.userId,
        currentUser.username,
        projects,
        getProjectDataById
      );
    }
    setStatusMsg(res.message);
    setIsBusy(false);
  };

  const handleBackupAllToLocalFolder = async () => {
    setIsBusy(true);
    const res = await writeAllUserProjectsToLocalFolder(
      currentUser.userId,
      currentUser.username,
      projects,
      getProjectDataById
    );
    setStatusMsg(res.message);
    setIsBusy(false);
  };

  const handleRestoreFromLocalFolder = async () => {
    setIsBusy(true);
    const res = await restoreProjectsFromLocalFolder(currentUser.userId);
    if (res.ok && res.restoredGuides.length > 0) {
      res.restoredGuides.forEach((guide) => {
        importProjectToHubFromJSON(guide, guide.guideTitle || '還原的旅程');
      });
    }
    setStatusMsg(res.message);
    setIsBusy(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 no-print"
      onClick={() => setSettingsModalOpen(false)}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
          <div>
            <h2 className="font-bold text-slate-900 text-base sm:text-lg">
              📂 本機離線儲存設定
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              帳號：<span className="font-bold text-blue-600">{currentUser.username}</span>
              {currentUser.email ? `（${currentUser.email}）` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 本機資料夾離線備份 */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">
              📂 本機資料夾額外備份（選用）
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                settings.localFolderName
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {settings.localFolderName
                ? `🟢 已綁定：${settings.localFolderName}`
                : '⚪ 尚未綁定'}
            </span>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            可額外綁定電腦資料夾（例：<code className="bg-white px-1 rounded border">D:\旅遊備份</code>），每次儲存專案時同步在電腦硬碟寫入實體 <code className="bg-white px-1 rounded border">.json</code> 離線備份檔。
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleBindLocalFolder}
              className="bg-[#475569] hover:bg-[#334155] disabled:opacity-50 text-white px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>📂 綁定備份資料夾</span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={handleBackupAllToLocalFolder}
              className="bg-slate-700 hover:bg-slate-800 disabled:opacity-50 text-white px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>💾 立即寫入資料夾</span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={handleRestoreFromLocalFolder}
              className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>🔄 從資料夾還原</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold">
            {statusMsg}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            className="px-5 py-2 rounded-xl bg-[#475569] hover:bg-[#334155] text-white text-xs font-bold cursor-pointer"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
};
