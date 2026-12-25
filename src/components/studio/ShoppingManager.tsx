import React, { useState } from 'react';
import { CurrencyCode } from '../../types/guide';
import { useGuideStore } from '../../store/useGuideStore';
import { CURRENCY_OPTIONS } from '../../services/exchangeRates';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { MobileBottomSheet } from './MobileBottomSheet';

export const ShoppingManager: React.FC<{
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}> = ({ isActive = false, isOpen = false, onToggleOpen }) => {
  const tripType = useGuideStore((s) => s.tripType) || 'international';
  const shopping = useGuideStore((s) => s.shopping);
  const addShopping = useGuideStore((s) => s.addShopping);
  const updateShopping = useGuideStore((s) => s.updateShopping);
  const deleteShopping = useGuideStore((s) => s.deleteShopping);
  const isDomestic = tripType === 'domestic';
  const isMobile = useIsMobileViewport();
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  const editingItem = editingItemId
    ? shopping.find((s) => s.id === editingItemId) || null
    : null;

  const handleMobileAddShopping = () => {
    const prevIds = new Set(shopping.map((s) => s.id));
    addShopping();
    const nextList = useGuideStore.getState().shopping;
    const created = nextList.find((s) => !prevIds.has(s.id)) || nextList[nextList.length - 1];
    if (created) {
      setEditingItemId(created.id);
    }
  };

  return (
    <details
      id="studio-sec-5"
      open={isOpen}
      data-sync-section
      data-sync-id="sync-shopping"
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
            購物採買清單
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
                🛍️ 購物清單（{shopping.length}）
              </h3>
              <button
                type="button"
                onClick={handleMobileAddShopping}
                className="px-3.5 py-2 rounded-xl bg-[#c86d51] text-white text-[13.5px] font-extrabold cursor-pointer shadow-xs"
              >
                ＋ 新增品項
              </button>
            </div>

            {shopping.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-sm text-slate-500">
                尚無購物項目，點擊右上「＋ 新增品項」開始建立。
              </div>
            ) : (
              <div className="space-y-2.5">
                {shopping.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => setEditingItemId(item.id)}
                    className={`rounded-2xl p-4 border shadow-xs cursor-pointer transition-colors space-y-2 ${
                      item.purchased
                        ? 'bg-emerald-50/70 border-emerald-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label
                        onClick={(e) => e.stopPropagation()}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[13px] font-bold cursor-pointer select-none ${
                          item.purchased
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 text-slate-700 border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(item.purchased)}
                          onChange={(e) =>
                            updateShopping(item.id, { purchased: e.target.checked })
                          }
                          className="w-4 h-4 accent-emerald-600"
                        />
                        <span>{item.purchased ? '已購買' : '待買'}</span>
                      </label>
                      <span className="text-[12.5px] font-bold text-[#4C94BC]">
                        點擊編輯 ›
                      </span>
                    </div>

                    <div className="text-[16px] font-extrabold text-slate-900">
                      {item.cat?.trim() || '未命名品項'}
                    </div>
                    {item.desc?.trim() && (
                      <div className="text-[13.5px] text-slate-600 leading-relaxed">
                        {item.desc}
                      </div>
                    )}
                    {item.amount !== undefined && String(item.amount).trim() !== '' && (
                      <div className="pt-1.5 border-t border-dashed border-slate-200 text-[13.5px] font-bold text-slate-700 flex justify-between">
                        <span className="text-slate-400 font-semibold">金額</span>
                        <span>
                          {item.currency || 'TWD'} {Number(item.amount).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <MobileBottomSheet
              open={Boolean(editingItem)}
              title="🛍️ 編輯購物項目"
              subtitle={editingItem?.cat?.trim() || '填寫完點擊右上「完成」'}
              onClose={() => setEditingItemId(null)}
              onDelete={
                editingItem
                  ? () => {
                      const targetId = editingItem.id;
                      setEditingItemId(null);
                      deleteShopping(targetId);
                    }
                  : undefined
              }
              deleteLabel="🗑️ 刪除此購物項目"
            >
              {editingItem && (
                <div className="space-y-3.5">
                  <label
                    className={`flex items-center justify-between px-3.5 py-3 rounded-xl border text-[15px] font-bold cursor-pointer ${
                      editingItem.purchased
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 text-slate-800 border-slate-300'
                    }`}
                  >
                    <span>已購買請打勾</span>
                    <input
                      type="checkbox"
                      checked={Boolean(editingItem.purchased)}
                      onChange={(e) =>
                        updateShopping(editingItem.id, { purchased: e.target.checked })
                      }
                      className="w-5 h-5 accent-emerald-600"
                    />
                  </label>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">品項名稱</label>
                    <input
                      type="text"
                      value={editingItem.cat}
                      placeholder={
                        isDomestic
                          ? '例：連得堂煎餅 / 在地伴手禮'
                          : '例：1. 合利他命'
                      }
                      onChange={(e) => updateShopping(editingItem.id, { cat: e.target.value })}
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {isDomestic ? '購買地點與預訂／限量提醒' : '購買地點與退稅提醒'}
                    </label>
                    <textarea
                      rows={3}
                      value={editingItem.desc}
                      placeholder={
                        isDomestic ? '購買地點與預訂／限量提醒' : '購買地點與退稅提醒'
                      }
                      onChange={(e) => updateShopping(editingItem.id, { desc: e.target.value })}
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
                        value={editingItem.amount ?? ''}
                        placeholder="選填金額"
                        onChange={(e) =>
                          updateShopping(editingItem.id, { amount: e.target.value })
                        }
                        className="w-full border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">幣別</label>
                      <select
                        value={editingItem.currency || 'TWD'}
                        onChange={(e) =>
                          updateShopping(editingItem.id, {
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
            <div id="shoppingContainer" className="space-y-1.5 mb-1.5">
              {shopping.map((item) => (
                <div
                  key={item.id}
                  className={`flex flex-wrap gap-1.5 items-center p-1.5 rounded-md border transition-all focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-400/45 focus-within:bg-white focus-within:shadow-sm ${
                    item.purchased
                      ? 'border-emerald-300 bg-emerald-50/50'
                      : 'border-[#e2ded9] bg-[#fcfbf9]'
                  }`}
                >
                  <label
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[12px] font-bold cursor-pointer select-none shrink-0 transition-colors ${
                      item.purchased
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                    title="勾選表示已購買，將自動納入費用明細與統計圓餅圖"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(item.purchased)}
                      onChange={(e) => updateShopping(item.id, { purchased: e.target.checked })}
                      className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer"
                    />
                    <span>已購買請打勾</span>
                  </label>
                  <input
                    type="text"
                    value={item.cat}
                    placeholder={isDomestic ? '品項 (例：連得堂煎餅 / 在地伴手禮)' : '品項 (例：1. 合利他命)'}
                    onChange={(e) => updateShopping(item.id, { cat: e.target.value })}
                    className="flex-[0.35] min-w-[140px] px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                  />
                  <input
                    type="text"
                    value={item.desc}
                    placeholder={isDomestic ? '購買地點與預訂／限量提醒' : '購買地點與退稅提醒'}
                    onChange={(e) => updateShopping(item.id, { desc: e.target.value })}
                    className="flex-[0.55] min-w-[160px] px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={item.amount ?? ''}
                      placeholder="金額(選填)"
                      onChange={(e) => updateShopping(item.id, { amount: e.target.value })}
                      className="w-[104px] px-2 py-1 border border-slate-300 rounded-md text-[13px] leading-snug bg-white"
                    />
                    <select
                      value={item.currency || 'TWD'}
                      onChange={(e) =>
                        updateShopping(item.id, { currency: e.target.value as CurrencyCode })
                      }
                      aria-label="幣別"
                      className="w-[108px] px-1.5 py-1 border border-slate-300 rounded-md text-[12.5px] leading-snug bg-white cursor-pointer"
                    >
                      {CURRENCY_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.code} {opt.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteShopping(item.id)}
                    className="bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded-md text-xs font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addShopping}
              className="bg-[#c86d51] hover:bg-[#b55e43] text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors"
            >
              + 新增購物項目
            </button>
          </>
        )}
      </div>
    </details>
  );
};
