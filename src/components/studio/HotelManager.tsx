import React from 'react';
import { CurrencyCode } from '../../types/guide';
import { useGuideStore } from '../../store/useGuideStore';
import { CURRENCY_OPTIONS } from '../../services/exchangeRates';

export const HotelManager: React.FC<{
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}> = ({ isActive = false, isOpen = false, onToggleOpen }) => {
  const hotels = useGuideStore((s) => s.hotels);
  const addHotel = useGuideStore((s) => s.addHotel);
  const updateHotel = useGuideStore((s) => s.updateHotel);
  const deleteHotel = useGuideStore((s) => s.deleteHotel);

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

              <div className="flex flex-wrap gap-1.5 mb-1.5">
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                    入住日期：
                  </label>
                  <input
                    type="date"
                    value={hotel.checkIn}
                    onChange={(e) => updateHotel(hotel.id, { checkIn: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                  />
                </div>
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                    退房日期：
                  </label>
                  <input
                    type="date"
                    value={hotel.checkOut}
                    onChange={(e) => updateHotel(hotel.id, { checkOut: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 mb-1.5">
                <div className="flex-1 min-w-[160px]">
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
                    className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
                  />
                </div>
                <div className="flex-1 min-w-[160px]">
                  <label className="block text-[12px] leading-tight font-bold mb-0.5 text-slate-600">
                    飯店英文名稱：
                  </label>
                  <input
                    type="text"
                    placeholder="例：Mitsui Garden Hotel Ginza"
                    value={hotel.engName || ''}
                    onChange={(e) => updateHotel(hotel.id, { engName: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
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
      </div>
    </details>
  );
};
