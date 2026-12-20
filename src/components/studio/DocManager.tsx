import React from 'react';
import { CurrencyCode } from '../../types/guide';
import { useGuideStore } from '../../store/useGuideStore';
import { CURRENCY_OPTIONS } from '../../services/exchangeRates';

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
                  placeholder={isDomestic ? '例：高鐵訂票代碼 / 飯店訂房憑證' : '例：Visit Japan Web QR Code'}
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
                  placeholder={isDomestic ? '例：取票代碼 01234567，現場出示 QR Code' : '例：下機後連機場 Wi-Fi 開啟'}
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
      </div>
    </details>
  );
};
