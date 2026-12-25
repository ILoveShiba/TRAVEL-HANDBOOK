import React, { useState } from 'react';
import { CurrencyCode } from '../../types/guide';
import { useGuideStore } from '../../store/useGuideStore';
import { CURRENCY_OPTIONS } from '../../services/exchangeRates';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { MobileBottomSheet } from './MobileBottomSheet';

export const DocManager: React.FC<{
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}> = ({ isActive = false, isOpen = false, onToggleOpen }) => {
  const tripType = useGuideStore((s) => s.tripType) || 'international';
  const docs = useGuideStore((s) => s.docs);
  const addDoc = useGuideStore((s) => s.addDoc);
  const updateDoc = useGuideStore((s) => s.updateDoc);
  const deleteDoc = useGuideStore((s) => s.deleteDoc);
  const isDomestic = tripType === 'domestic';
  const isMobile = useIsMobileViewport();
  const [editingDocId, setEditingDocId] = useState<string | null>(null);

  const editingDoc = editingDocId
    ? docs.find((d) => d.id === editingDocId) || null
    : null;

  const handleMobileAddDoc = () => {
    const prevIds = new Set(docs.map((d) => d.id));
    addDoc();
    const nextList = useGuideStore.getState().docs;
    const created = nextList.find((d) => !prevIds.has(d.id)) || nextList[nextList.length - 1];
    if (created) {
      setEditingDocId(created.id);
    }
  };

  return (
    <details
      id="studio-sec-7"
      open={isOpen}
      data-sync-section
      data-sync-id="sync-extras"
      className={`group rounded-lg overflow-hidden mb-2 transition-all duration-150 ${
        isActive
          ? 'bg-[#fffcf9] border-2 border-[#c86d51] ring-2 ring-[#c86d51]/25 shadow-md'
          : 'bg-white border border-[#dcd7d0] shadow-2xs'
      }`}
    >
      <summary
        onClick={(e) => {
          if (onToggleOpen) {
            e.preventDefault();
            onToggleOpen();
          }
        }}
        className={`list-none cursor-pointer select-none flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
          isActive
            ? 'bg-[#334155] text-[#fde68a]'
            : 'bg-[#475569] hover:bg-[#3b495c] text-[#f8fafc]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="text-[14px] leading-tight font-bold border-l-4 border-[#c86d51] pl-2 truncate">
            電子票券與重要文件
          </div>
          {isActive && (
            <span title="目前編輯中" className="text-xs leading-none shrink-0">
              ✏️
            </span>
          )}
        </div>
        <span className="text-xs text-slate-300 font-semibold group-open:rotate-180 transition-transform shrink-0">
          ▼
        </span>
      </summary>

      <div className="p-2.5">
        {isMobile ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[17px] font-extrabold text-slate-900">
                📎 票券與文件（{docs.length}）
              </h3>
              <button
                type="button"
                onClick={handleMobileAddDoc}
                className="px-3.5 py-2 rounded-xl bg-[#c86d51] text-white text-[13.5px] font-extrabold cursor-pointer shadow-xs"
              >
                ＋ 新增票券
              </button>
            </div>

            {docs.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-sm text-slate-500">
                尚無票券或文件，點擊右上「＋ 新增票券」開始建立。
              </div>
            ) : (
              <div className="space-y-2.5">
                {docs.map((doc, idx) => (
                  <div
                    key={doc.id}
                    onClick={() => setEditingDocId(doc.id)}
                    className="bg-white border border-slate-200 border-l-4 border-l-[#2b6cb0] rounded-2xl p-4 shadow-xs cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-bold text-[#2b6cb0]">
                        📎 票券 / 文件 #{idx + 1}
                      </span>
                      <span className="text-[12.5px] font-bold text-[#4C94BC]">
                        點擊編輯 ›
                      </span>
                    </div>
                    <div className="text-[16px] font-extrabold text-slate-900">
                      {doc.title?.trim() || '未命名票券／文件'}
                    </div>
                    {doc.note?.trim() && (
                      <div className="text-[13.5px] text-slate-600 leading-relaxed">
                        {doc.note}
                      </div>
                    )}
                    {doc.linkUrl?.trim() && (
                      <div className="text-[12px] text-sky-700 truncate">🔗 {doc.linkUrl}</div>
                    )}
                    {doc.amount !== undefined && String(doc.amount).trim() !== '' && (
                      <div className="pt-1.5 border-t border-dashed border-slate-200 text-[13.5px] font-bold text-slate-700 flex justify-between">
                        <span className="text-slate-400 font-semibold">費用</span>
                        <span>
                          {doc.currency || 'TWD'} {Number(doc.amount).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <MobileBottomSheet
              open={Boolean(editingDoc)}
              title="📎 編輯票券 / 文件"
              subtitle={editingDoc?.title?.trim() || '填寫完點擊右上「完成」'}
              onClose={() => setEditingDocId(null)}
              onDelete={
                editingDoc
                  ? () => {
                      const targetId = editingDoc.id;
                      setEditingDocId(null);
                      deleteDoc(targetId);
                    }
                  : undefined
              }
              deleteLabel="🗑️ 刪除此票券／文件"
            >
              {editingDoc && (
                <div className="space-y-3.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">文件名稱</label>
                    <input
                      type="text"
                      placeholder={
                        isDomestic
                          ? '例：高鐵訂票代碼 / 飯店訂房憑證'
                          : '例：Visit Japan Web QR Code'
                      }
                      value={editingDoc.title}
                      onChange={(e) => updateDoc(editingDoc.id, { title: e.target.value })}
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">備註說明</label>
                    <textarea
                      rows={3}
                      placeholder={
                        isDomestic
                          ? '例：取票代碼 01234567，現場出示 QR Code'
                          : '例：下機後連機場 Wi-Fi 開啟'
                      }
                      value={editingDoc.note}
                      onChange={(e) => updateDoc(editingDoc.id, { note: e.target.value })}
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      票券 / 檔案連結網址
                    </label>
                    <input
                      type="text"
                      placeholder="例：https://... 或雲端硬碟連結"
                      value={editingDoc.linkUrl}
                      onChange={(e) => updateDoc(editingDoc.id, { linkUrl: e.target.value })}
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="pt-2 border-t border-slate-200 space-y-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        金額 <span className="text-xs font-normal text-slate-400">（選填）</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        placeholder="選填金額（例：2200）"
                        value={editingDoc.amount ?? ''}
                        onChange={(e) => updateDoc(editingDoc.id, { amount: e.target.value })}
                        className="w-full border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">幣別</label>
                      <select
                        value={editingDoc.currency || 'TWD'}
                        onChange={(e) =>
                          updateDoc(editingDoc.id, {
                            currency: e.target.value as CurrencyCode,
                          })
                        }
                        className="w-full border border-slate-300 bg-white"
                      >
                        {CURRENCY_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.code} {opt.name} ({opt.symbol})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </MobileBottomSheet>
          </div>
        ) : (
          <>
            <div id="docsContainer" className="space-y-1.5 mb-1.5">
              {docs.map((doc) => (
                <div
                  key={doc.id}
                  className="border-[1.5px] border-[#e2ded9] bg-[#fcfbf9] rounded-lg p-2 transition-all focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-400/45 focus-within:bg-white focus-within:shadow-sm"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-[#2b6cb0] text-[13px] leading-tight">
                      📎 票券 / 文件項目
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteDoc(doc.id)}
                      className="bg-red-600 hover:bg-red-700 text-white px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer"
                    >
                      刪除
                    </button>
                  </div>

                  <div className="mb-1.5">
                    <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                      文件名稱：
                    </label>
                    <input
                      type="text"
                      placeholder={
                        isDomestic
                          ? '例：高鐵訂票代碼 / 飯店訂房憑證'
                          : '例：Visit Japan Web QR Code'
                      }
                      value={doc.title}
                      onChange={(e) => updateDoc(doc.id, { title: e.target.value })}
                      className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                    />
                  </div>

                  <div className="mb-1.5">
                    <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                      備註說明：
                    </label>
                    <input
                      type="text"
                      placeholder={
                        isDomestic
                          ? '例：取票代碼 01234567，現場出示 QR Code'
                          : '例：下機後連機場 Wi-Fi 開啟'
                      }
                      value={doc.note}
                      onChange={(e) => updateDoc(doc.id, { note: e.target.value })}
                      className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                      票券 / 檔案連結網址：
                    </label>
                    <input
                      type="text"
                      placeholder="例：https://... 或雲端硬碟連結"
                      value={doc.linkUrl}
                      onChange={(e) => updateDoc(doc.id, { linkUrl: e.target.value })}
                      className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1.5 pt-1.5 border-t border-slate-200/70">
                    <div>
                      <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                        金額 <span className="text-[11px] font-normal text-slate-400">（選填）</span>：
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        placeholder="選填金額（例：2200）"
                        value={doc.amount ?? ''}
                        onChange={(e) => updateDoc(doc.id, { amount: e.target.value })}
                        className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                        幣別：
                      </label>
                      <select
                        value={doc.currency || 'TWD'}
                        onChange={(e) =>
                          updateDoc(doc.id, { currency: e.target.value as CurrencyCode })
                        }
                        className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white cursor-pointer"
                      >
                        {CURRENCY_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.code} {opt.name} ({opt.symbol})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addDoc}
              className="bg-[#c86d51] hover:bg-[#b55e43] text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors"
            >
              + 新增票券 / 文件
            </button>
          </>
        )}
      </div>
    </details>
  );
};
