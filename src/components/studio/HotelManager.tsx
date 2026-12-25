import React, { useState } from 'react';
import { CurrencyCode } from '../../types/guide';
import { useGuideStore } from '../../store/useGuideStore';
import { CURRENCY_OPTIONS } from '../../services/exchangeRates';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { MobileBottomSheet } from './MobileBottomSheet';

export const HotelManager: React.FC<{
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}> = ({ isActive = false, isOpen = false, onToggleOpen }) => {
  const hotels = useGuideStore((s) => s.hotels);
  const addHotel = useGuideStore((s) => s.addHotel);
  const updateHotel = useGuideStore((s) => s.updateHotel);
  const deleteHotel = useGuideStore((s) => s.deleteHotel);
  const isMobile = useIsMobileViewport();
  const [editingHotelId, setEditingHotelId] = useState<string | null>(null);

  const editingHotel = editingHotelId
    ? hotels.find((h) => h.id === editingHotelId) || null
    : null;

  const handleMobileAddHotel = () => {
    const prevIds = new Set(hotels.map((h) => h.id));
    addHotel();
    const nextHotels = useGuideStore.getState().hotels;
    const created = nextHotels.find((h) => !prevIds.has(h.id)) || nextHotels[nextHotels.length - 1];
    if (created) {
      setEditingHotelId(created.id);
    }
  };

  return (
    <details
      id="studio-sec-3"
      open={isOpen}
      data-sync-section
      data-sync-id="sync-hotels"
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
            飯店資訊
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
          /* ==================== 手機版方案 B：清爽大字摘要卡片 + 底部抽屜編輯 ==================== */
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[17px] font-extrabold text-slate-900">
                🏨 住宿飯店（{hotels.length}）
              </h3>
              <button
                type="button"
                onClick={handleMobileAddHotel}
                className="px-3.5 py-2 rounded-xl bg-[#c86d51] hover:bg-[#b55e43] text-white text-[13.5px] font-extrabold cursor-pointer shadow-xs"
              >
                ＋ 新增飯店
              </button>
            </div>

            {hotels.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-sm text-slate-500">
                尚未設定住宿飯店，點擊右上「＋ 新增飯店」開始填寫。
              </div>
            ) : (
              <div className="space-y-2.5">
                {hotels.map((hotel, idx) => {
                  const dateLabel =
                    hotel.checkIn || hotel.checkOut
                      ? `${(hotel.checkIn || '未定').replace(/^\d{4}-/, '')} → ${(hotel.checkOut || '未定').replace(/^\d{4}-/, '')}`
                      : `飯店 #${idx + 1}`;
                  return (
                    <div
                      key={hotel.id}
                      data-sync-id={`sync-hotel-${hotel.id}`}
                      onClick={() => setEditingHotelId(hotel.id)}
                      className="bg-white border border-slate-200 border-l-4 border-l-[#91BADA] rounded-2xl p-4 shadow-xs active:scale-[0.99] transition-transform cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-bold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700">
                          📅 {dateLabel}
                        </span>
                        <span className="text-[12.5px] font-bold text-[#4C94BC]">
                          點擊編輯 ›
                        </span>
                      </div>
                      <div className="text-[16px] font-extrabold text-slate-900 leading-snug">
                        {hotel.name?.trim() || '未命名住宿飯店'}
                      </div>
                      {hotel.engName?.trim() && (
                        <div className="text-[13px] text-slate-500 truncate">
                          {hotel.engName}
                        </div>
                      )}
                      {(hotel.address?.trim() || hotel.trans?.trim()) && (
                        <div className="text-[13px] text-slate-600 leading-relaxed pt-0.5 space-y-0.5">
                          {hotel.address?.trim() && <div>📍 {hotel.address}</div>}
                          {hotel.trans?.trim() && <div>🚇 {hotel.trans}</div>}
                        </div>
                      )}
                      {hotel.amount !== undefined && String(hotel.amount).trim() !== '' && (
                        <div className="pt-2 mt-1 border-t border-dashed border-slate-200 text-[13.5px] font-bold text-slate-700 flex justify-between">
                          <span className="text-slate-400 font-semibold">費用</span>
                          <span>
                            {hotel.currency || 'TWD'} {Number(hotel.amount).toLocaleString()}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <MobileBottomSheet
              open={Boolean(editingHotel)}
              title="🏨 編輯住宿飯店"
              subtitle={editingHotel?.name?.trim() || '填寫完點擊右上「完成」'}
              onClose={() => setEditingHotelId(null)}
              onDelete={
                editingHotel
                  ? () => {
                      const targetId = editingHotel.id;
                      setEditingHotelId(null);
                      deleteHotel(targetId);
                    }
                  : undefined
              }
              deleteLabel="🗑️ 刪除此間飯店"
            >
              {editingHotel && (
                <div className="space-y-3.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">入住日期</label>
                    <input
                      type="date"
                      value={editingHotel.checkIn}
                      onChange={(e) =>
                        updateHotel(editingHotel.id, { checkIn: e.target.value })
                      }
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">退房日期</label>
                    <input
                      type="date"
                      value={editingHotel.checkOut}
                      onChange={(e) =>
                        updateHotel(editingHotel.id, { checkOut: e.target.value })
                      }
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      飯店中文名稱
                      <span className="text-xs font-normal text-slate-400 ml-1">
                        （自動產生 Google 地圖連結）
                      </span>
                    </label>
                    <input
                      type="text"
                      placeholder="例：銀座三井花園飯店"
                      value={editingHotel.name}
                      onChange={(e) =>
                        updateHotel(editingHotel.id, { name: e.target.value })
                      }
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">飯店英文名稱</label>
                    <input
                      type="text"
                      placeholder="例：Mitsui Garden Hotel Ginza"
                      value={editingHotel.engName || ''}
                      onChange={(e) =>
                        updateHotel(editingHotel.id, { engName: e.target.value })
                      }
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">飯店地址</label>
                    <input
                      type="text"
                      placeholder="例：東京都中央區銀座 8-13-1"
                      value={editingHotel.address}
                      onChange={(e) =>
                        updateHotel(editingHotel.id, { address: e.target.value })
                      }
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">交通方式</label>
                    <input
                      type="text"
                      placeholder="例：新橋站 1 號出口步行 4 分鐘"
                      value={editingHotel.trans}
                      onChange={(e) =>
                        updateHotel(editingHotel.id, { trans: e.target.value })
                      }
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
                        placeholder="選填金額（例：45000）"
                        value={editingHotel.amount ?? ''}
                        onChange={(e) =>
                          updateHotel(editingHotel.id, { amount: e.target.value })
                        }
                        className="w-full border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">幣別</label>
                      <select
                        value={editingHotel.currency || 'TWD'}
                        onChange={(e) =>
                          updateHotel(editingHotel.id, {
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
          /* ==================== 桌機版 (md+)：維持原本寬版編輯卡片 ==================== */
          <>
            <div id="hotelsContainer" className="space-y-1.5 mb-1.5">
              {hotels.map((hotel) => (
                <div
                  key={hotel.id}
                  data-sync-id={`sync-hotel-${hotel.id}`}
                  className="border-[1.5px] border-[#e2ded9] bg-[#fcfbf9] rounded-lg p-2 transition-all focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-400/45 focus-within:bg-white focus-within:shadow-sm"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-[#c86d51] text-[13px] leading-tight">
                      🏨 住宿飯店設定
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteHotel(hotel.id)}
                      className="bg-red-600 hover:bg-red-700 text-white px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer"
                    >
                      刪除
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mb-1.5">
                    <div className="min-w-0">
                      <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                        入住日期：
                      </label>
                      <input
                        type="date"
                        value={hotel.checkIn}
                        onChange={(e) => updateHotel(hotel.id, { checkIn: e.target.value })}
                        className="w-full min-w-0 px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                        退房日期：
                      </label>
                      <input
                        type="date"
                        value={hotel.checkOut}
                        onChange={(e) => updateHotel(hotel.id, { checkOut: e.target.value })}
                        className="w-full min-w-0 px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mb-1.5">
                    <div className="min-w-0">
                      <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                        飯店中文名稱：
                        <span className="text-[11px] text-slate-400 font-normal ml-1">
                          （自動產生 Google 地圖連結）
                        </span>
                      </label>
                      <input
                        type="text"
                        placeholder="例：銀座三井花園飯店"
                        value={hotel.name}
                        onChange={(e) => updateHotel(hotel.id, { name: e.target.value })}
                        className="w-full min-w-0 px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                        飯店英文名稱：
                      </label>
                      <input
                        type="text"
                        placeholder="例：Mitsui Garden Hotel Ginza"
                        value={hotel.engName || ''}
                        onChange={(e) => updateHotel(hotel.id, { engName: e.target.value })}
                        className="w-full min-w-0 px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                      />
                    </div>
                  </div>

                  <div className="mb-1.5">
                    <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                      飯店地址：
                    </label>
                    <input
                      type="text"
                      placeholder="例：東京都中央區銀座 8-13-1"
                      value={hotel.address}
                      onChange={(e) => updateHotel(hotel.id, { address: e.target.value })}
                      className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                      交通方式：
                    </label>
                    <input
                      type="text"
                      placeholder="例：新橋站 1 號出口步行 4 分鐘"
                      value={hotel.trans}
                      onChange={(e) => updateHotel(hotel.id, { trans: e.target.value })}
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
                        placeholder="選填金額（例：45000）"
                        value={hotel.amount ?? ''}
                        onChange={(e) => updateHotel(hotel.id, { amount: e.target.value })}
                        className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                        幣別：
                      </label>
                      <select
                        value={hotel.currency || 'TWD'}
                        onChange={(e) =>
                          updateHotel(hotel.id, { currency: e.target.value as CurrencyCode })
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
              onClick={addHotel}
              className="bg-[#c86d51] hover:bg-[#b55e43] text-white px-2.5 py-1.5 rounded-md text-xs font-bold cursor-pointer"
            >
              + 新增飯店
            </button>
          </>
        )}
      </div>
    </details>
  );
};
