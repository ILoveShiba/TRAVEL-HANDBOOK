import React, { useState } from 'react';
import { CurrencyCode, FlightItem } from '../../types/guide';
import { useGuideStore, parseFlightDateAndTimes } from '../../store/useGuideStore';
import { CURRENCY_OPTIONS } from '../../services/exchangeRates';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { MobileBottomSheet } from './MobileBottomSheet';

export const FlightSection: React.FC<{
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}> = ({ isActive = false, isOpen = false, onToggleOpen }) => {
  const tripType = useGuideStore((s) => s.tripType) || 'international';
  const flights = useGuideStore((s) => s.flights);
  const addFlight = useGuideStore((s) => s.addFlight);
  const updateFlight = useGuideStore((s) => s.updateFlight);
  const deleteFlight = useGuideStore((s) => s.deleteFlight);
  const isDomestic = tripType === 'domestic';
  const isMobile = useIsMobileViewport();
  const [editingFlightInfo, setEditingFlightInfo] = useState<{
    id: string;
    direction: 'outbound' | 'inbound';
  } | null>(null);

  const outboundFlights = flights.filter((f, idx) =>
    f.direction ? f.direction === 'outbound' : !f.type?.includes('回') && idx === 0
  );
  const inboundFlights = flights.filter((f, idx) =>
    f.direction ? f.direction === 'inbound' : f.type?.includes('回') || idx > 0
  );

  const editingFlight = editingFlightInfo
    ? flights.find((f) => f.id === editingFlightInfo.id) || null
    : null;

  const handleMobileAddFlight = (direction: 'outbound' | 'inbound') => {
    const prevIds = new Set(flights.map((f) => f.id));
    addFlight(direction);
    const nextFlights = useGuideStore.getState().flights;
    const created =
      nextFlights.find((f) => !prevIds.has(f.id)) || nextFlights[nextFlights.length - 1];
    if (created) {
      setEditingFlightInfo({ id: created.id, direction });
    }
  };

  const renderMobileFlightSummaryCard = (
    flight: FlightItem,
    indexInGroup: number,
    direction: 'outbound' | 'inbound'
  ) => {
    const isOutbound = direction === 'outbound';
    const fallbackParsed = parseFlightDateAndTimes(flight.time);
    const dateVal = flight.date !== undefined ? flight.date : fallbackParsed.date;
    const depTimeVal = flight.depTime !== undefined ? flight.depTime : fallbackParsed.depTime;
    const arrTimeVal = flight.arrTime !== undefined ? flight.arrTime : fallbackParsed.arrTime;

    return (
      <div
        key={flight.id}
        data-sync-id={`sync-flight-${flight.id}`}
        onClick={() => setEditingFlightInfo({ id: flight.id, direction })}
        className={`bg-white border border-slate-200 border-l-4 rounded-2xl p-4 shadow-xs active:scale-[0.99] transition-transform cursor-pointer space-y-1.5 ${
          isOutbound ? 'border-l-[#38516D]' : 'border-l-[#c86d51]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-[12px] font-bold px-2.5 py-0.5 rounded-md text-white ${
              isOutbound ? 'bg-[#1a2a3a]' : 'bg-[#7c2d12]'
            }`}
          >
            {flight.type?.trim() ||
              (isOutbound ? `去程 #${indexInGroup + 1}` : `回程 #${indexInGroup + 1}`)}
          </span>
          <span className="text-[12.5px] font-bold text-[#4C94BC]">點擊編輯 ›</span>
        </div>

        <div className="text-[16px] font-extrabold text-slate-900">
          {flight.flightNo?.trim() || (isDomestic ? '未填寫車次／交通' : '未填寫班機代號')}
        </div>

        <div className="text-[13.5px] font-semibold text-slate-700">
          {flight.dep?.trim() || '出發地'} → {flight.arr?.trim() || '目的地'}
        </div>

        <div className="text-[13px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-dashed border-slate-200">
          <span>
            📅 {dateVal || '未定日期'}
            {depTimeVal || arrTimeVal ? ` · ${depTimeVal || '--:--'} → ${arrTimeVal || '--:--'}` : ''}
          </span>
          {flight.amount !== undefined && String(flight.amount).trim() !== '' && (
            <span className="font-bold text-slate-700">
              {flight.currency || 'TWD'} {Number(flight.amount).toLocaleString()}
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderFlightCard = (
    flight: FlightItem,
    indexInGroup: number,
    direction: 'outbound' | 'inbound'
  ) => {
    const isOutbound = direction === 'outbound';
    const fallbackParsed = parseFlightDateAndTimes(flight.time);
    const dateVal = flight.date !== undefined ? flight.date : fallbackParsed.date;
    const depTimeVal = flight.depTime !== undefined ? flight.depTime : fallbackParsed.depTime;
    const arrTimeVal = flight.arrTime !== undefined ? flight.arrTime : fallbackParsed.arrTime;

    return (
      <div
        key={flight.id}
        data-sync-id={`sync-flight-${flight.id}`}
        className="border-[1.5px] border-[#e2ded9] bg-[#fcfbf9] rounded-lg p-2 transition-all focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-400/40 focus-within:bg-white focus-within:shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded text-white ${
                isOutbound ? 'bg-[#1a2a3a]' : 'bg-[#7c2d12]'
              }`}
            >
              {isOutbound ? `去程 #${indexInGroup + 1}` : `回程 #${indexInGroup + 1}`}
            </span>
            <input
              type="text"
              value={flight.type}
              onChange={(e) => updateFlight(flight.id, { type: e.target.value })}
              placeholder={
                isDomestic
                  ? isOutbound
                    ? '例：高鐵去程 / 自駕'
                    : '例：高鐵回程'
                  : isOutbound
                    ? '例：去程航班'
                    : '例：回程航班'
              }
              className="px-2 py-0.5 border border-slate-300 rounded text-xs font-bold text-[#c86d51] bg-white w-36"
            />
          </div>

          <button
            type="button"
            onClick={() => deleteFlight(flight.id)}
            className="bg-red-600 hover:bg-red-700 text-white px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer"
          >
            刪除
          </button>
        </div>

        {/* 第一排：日期 + 出發／起飛時間 + 抵達時間 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 mb-1.5">
          <div>
            <label className="block text-[11.5px] leading-tight font-bold mb-0.5 text-slate-600">
              {isDomestic ? '出發日期：' : '航班日期：'}
            </label>
            <input
              type="date"
              value={dateVal}
              onChange={(e) =>
                updateFlight(flight.id, {
                  direction,
                  date: e.target.value,
                  depTime: depTimeVal,
                  arrTime: arrTimeVal,
                })
              }
              className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
            />
          </div>

          <div>
            <label className="block text-[11.5px] leading-tight font-bold mb-0.5 text-slate-600">
              {isDomestic ? '出發時間：' : '起飛時間：'}
            </label>
            <input
              type="time"
              value={depTimeVal}
              onChange={(e) =>
                updateFlight(flight.id, {
                  direction,
                  date: dateVal,
                  depTime: e.target.value,
                  arrTime: arrTimeVal,
                })
              }
              className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
            />
          </div>

          <div>
            <label className="block text-[11.5px] leading-tight font-bold mb-0.5 text-slate-600">
              抵達時間：
            </label>
            <input
              type="time"
              value={arrTimeVal}
              onChange={(e) =>
                updateFlight(flight.id, {
                  direction,
                  date: dateVal,
                  depTime: depTimeVal,
                  arrTime: e.target.value,
                })
              }
              className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
            />
          </div>
        </div>

        {/* 第二排：班機代號／車次 + 出發地／機場 + 目的地／機場 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
          <div>
            <label className="block text-[11.5px] leading-tight font-bold mb-0.5 text-slate-600">
              {isDomestic ? '交通方式 / 車次：' : '班機代號：'}
            </label>
            <input
              type="text"
              placeholder={isDomestic ? '例：高鐵 0815 / 自駕租車' : '例：JX800'}
              value={flight.flightNo}
              onChange={(e) => updateFlight(flight.id, { flightNo: e.target.value })}
              className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
            />
          </div>

          <div>
            <label className="block text-[11.5px] leading-tight font-bold mb-0.5 text-slate-600">
              {isDomestic ? '出發地：' : '出發機場：'}
            </label>
            <input
              type="text"
              placeholder={isDomestic ? '例：台北車站 / 家裡出發' : '例：桃園機場 T1'}
              value={flight.dep}
              onChange={(e) => updateFlight(flight.id, { dep: e.target.value })}
              className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
            />
          </div>

          <div>
            <label className="block text-[11.5px] leading-tight font-bold mb-0.5 text-slate-600">
              {isDomestic ? '目的地：' : '抵達機場：'}
            </label>
            <input
              type="text"
              placeholder={isDomestic ? '例：左營站 / 台南市區' : '例：成田機場 T2'}
              value={flight.arr}
              onChange={(e) => updateFlight(flight.id, { arr: e.target.value })}
              className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
            />
          </div>
        </div>

        {/* 第三排（選填）：金額 + 幣別 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1.5 pt-1.5 border-t border-slate-200/70">
          <div>
            <label className="block text-[11.5px] leading-tight font-bold mb-0.5 text-slate-600">
              金額 <span className="text-[10.5px] font-normal text-slate-400">（選填）</span>：
            </label>
            <input
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              placeholder="選填金額（例：12800）"
              value={flight.amount ?? ''}
              onChange={(e) => updateFlight(flight.id, { amount: e.target.value })}
              className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug bg-white"
            />
          </div>
          <div>
            <label className="block text-[11.5px] leading-tight font-bold mb-0.5 text-slate-600">
              幣別：
            </label>
            <select
              value={flight.currency || 'TWD'}
              onChange={(e) =>
                updateFlight(flight.id, { currency: e.target.value as CurrencyCode })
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
    );
  };

  const renderMobileEditSheet = () => {
    if (!editingFlight || !editingFlightInfo) return null;
    const direction = editingFlightInfo.direction;
    const isOutbound = direction === 'outbound';
    const fallbackParsed = parseFlightDateAndTimes(editingFlight.time);
    const dateVal = editingFlight.date !== undefined ? editingFlight.date : fallbackParsed.date;
    const depTimeVal =
      editingFlight.depTime !== undefined ? editingFlight.depTime : fallbackParsed.depTime;
    const arrTimeVal =
      editingFlight.arrTime !== undefined ? editingFlight.arrTime : fallbackParsed.arrTime;

    return (
      <MobileBottomSheet
        open={Boolean(editingFlight)}
        title={
          isDomestic
            ? isOutbound
              ? '🚆 編輯去程交通'
              : '🚆 編輯回程交通'
            : isOutbound
              ? '🛫 編輯去程航班'
              : '🛬 編輯回程航班'
        }
        subtitle={editingFlight.flightNo?.trim() || '填寫完點擊右上「完成」'}
        onClose={() => setEditingFlightInfo(null)}
        onDelete={() => {
          const targetId = editingFlight.id;
          setEditingFlightInfo(null);
          deleteFlight(targetId);
        }}
        deleteLabel="🗑️ 刪除此段航程"
      >
        <div className="space-y-3.5">
          <div>
            <label className="block font-bold text-slate-700 mb-1">標籤名稱</label>
            <input
              type="text"
              value={editingFlight.type}
              onChange={(e) => updateFlight(editingFlight.id, { type: e.target.value })}
              placeholder={
                isDomestic
                  ? isOutbound
                    ? '例：高鐵去程 / 自駕'
                    : '例：高鐵回程'
                  : isOutbound
                    ? '例：去程航班'
                    : '例：回程航班'
              }
              className="w-full border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {isDomestic ? '出發日期' : '航班日期'}
            </label>
            <input
              type="date"
              value={dateVal}
              onChange={(e) =>
                updateFlight(editingFlight.id, {
                  direction,
                  date: e.target.value,
                  depTime: depTimeVal,
                  arrTime: arrTimeVal,
                })
              }
              className="w-full border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {isDomestic ? '出發時間' : '起飛時間'}
            </label>
            <input
              type="time"
              value={depTimeVal}
              onChange={(e) =>
                updateFlight(editingFlight.id, {
                  direction,
                  date: dateVal,
                  depTime: e.target.value,
                  arrTime: arrTimeVal,
                })
              }
              className="w-full border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">抵達時間</label>
            <input
              type="time"
              value={arrTimeVal}
              onChange={(e) =>
                updateFlight(editingFlight.id, {
                  direction,
                  date: dateVal,
                  depTime: depTimeVal,
                  arrTime: e.target.value,
                })
              }
              className="w-full border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {isDomestic ? '交通方式 / 車次' : '班機代號'}
            </label>
            <input
              type="text"
              placeholder={isDomestic ? '例：高鐵 0815 / 自駕租車' : '例：JX800'}
              value={editingFlight.flightNo}
              onChange={(e) => updateFlight(editingFlight.id, { flightNo: e.target.value })}
              className="w-full border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {isDomestic ? '出發地' : '出發機場'}
            </label>
            <input
              type="text"
              placeholder={isDomestic ? '例：台北車站 / 家裡出發' : '例：桃園機場 T1'}
              value={editingFlight.dep}
              onChange={(e) => updateFlight(editingFlight.id, { dep: e.target.value })}
              className="w-full border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {isDomestic ? '目的地' : '抵達機場'}
            </label>
            <input
              type="text"
              placeholder={isDomestic ? '例：左營站 / 台南市區' : '例：成田機場 T2'}
              value={editingFlight.arr}
              onChange={(e) => updateFlight(editingFlight.id, { arr: e.target.value })}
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
                placeholder="選填金額（例：12800）"
                value={editingFlight.amount ?? ''}
                onChange={(e) => updateFlight(editingFlight.id, { amount: e.target.value })}
                className="w-full border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">幣別</label>
              <select
                value={editingFlight.currency || 'TWD'}
                onChange={(e) =>
                  updateFlight(editingFlight.id, { currency: e.target.value as CurrencyCode })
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
      </MobileBottomSheet>
    );
  };

  return (
    <details
      id="studio-sec-2"
      open={isOpen}
      data-sync-section
      data-sync-id="sync-flights"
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
            {isDomestic ? '往返交通資訊' : '航班時間資訊'}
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
        {isDomestic && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-600 leading-relaxed">
            💡 國內旅遊選填：可記錄高鐵、台鐵、租車、客運或離島船班；若是自駕不想填寫，直接留白即可（預覽與匯出會自動隱藏）。
          </div>
        )}

        {isMobile ? (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[16px] font-extrabold text-slate-900">
                  {isDomestic ? '🚆 去程交通' : '🛫 去程航班'}（{outboundFlights.length}）
                </h3>
                <button
                  type="button"
                  onClick={() => handleMobileAddFlight('outbound')}
                  className="px-3 py-1.5 rounded-xl bg-[#38516D] text-white text-[13px] font-bold cursor-pointer"
                >
                  ＋ 新增去程
                </button>
              </div>
              {outboundFlights.length > 0 ? (
                <div className="space-y-2">
                  {outboundFlights.map((flight, idx) =>
                    renderMobileFlightSummaryCard(flight, idx, 'outbound')
                  )}
                </div>
              ) : (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-4 text-center text-sm text-slate-400">
                  {isDomestic ? '尚無去程交通（可留白）' : '尚無去程航班'}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[16px] font-extrabold text-slate-900">
                  {isDomestic ? '🚆 回程交通' : '🛬 回程航班'}（{inboundFlights.length}）
                </h3>
                <button
                  type="button"
                  onClick={() => handleMobileAddFlight('inbound')}
                  className="px-3 py-1.5 rounded-xl bg-[#c86d51] text-white text-[13px] font-bold cursor-pointer"
                >
                  ＋ 新增回程
                </button>
              </div>
              {inboundFlights.length > 0 ? (
                <div className="space-y-2">
                  {inboundFlights.map((flight, idx) =>
                    renderMobileFlightSummaryCard(flight, idx, 'inbound')
                  )}
                </div>
              ) : (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-4 text-center text-sm text-slate-400">
                  {isDomestic ? '尚無回程交通（可留白）' : '尚無回程航班'}
                </div>
              )}
            </div>

            {renderMobileEditSheet()}
          </div>
        ) : (
          <>
            {/* 區塊 A：去程航班／去程交通 */}
            <div className="border-[1.5px] border-blue-200 bg-blue-50/40 rounded-lg p-2 mb-2 transition-all focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-400/45 focus-within:shadow-sm">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[13px] leading-tight font-bold text-[#1a2a3a] flex items-center gap-1">
                  {isDomestic ? '🚆 去程交通' : '🛫 去程航班'}
                </span>
                <span className="text-xs text-slate-500 font-semibold">
                  {outboundFlights.length} 段
                </span>
              </div>

              <div className="space-y-1.5 mb-1.5">
                {outboundFlights.length > 0 ? (
                  outboundFlights.map((flight, idx) =>
                    renderFlightCard(flight, idx, 'outbound')
                  )
                ) : (
                  <div className="text-xs text-slate-400 bg-white border border-dashed border-slate-300 rounded p-2 text-center">
                    {isDomestic ? '尚無去程交通（自駕或無需記錄可留白）' : '尚無去程航班'}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => addFlight('outbound')}
                className="bg-[#c86d51] hover:bg-[#b55e43] text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors"
              >
                {isDomestic ? '+ 新增去程交通' : '+ 新增去程航班'}
              </button>
            </div>

            {/* 區塊 B：回程航班／回程交通 */}
            <div className="border-[1.5px] border-amber-200 bg-amber-50/40 rounded-lg p-2 transition-all focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-400/45 focus-within:shadow-sm">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[13px] leading-tight font-bold text-[#7c2d12] flex items-center gap-1">
                  {isDomestic ? '🚆 回程交通' : '🛬 回程航班'}
                </span>
                <span className="text-xs text-slate-500 font-semibold">
                  {inboundFlights.length} 段
                </span>
              </div>

              <div className="space-y-1.5 mb-1.5">
                {inboundFlights.length > 0 ? (
                  inboundFlights.map((flight, idx) =>
                    renderFlightCard(flight, idx, 'inbound')
                  )
                ) : (
                  <div className="text-xs text-slate-400 bg-white border border-dashed border-slate-300 rounded p-2 text-center">
                    {isDomestic ? '尚無回程交通（自駕或無需記錄可留白）' : '尚無回程航班'}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => addFlight('inbound')}
                className="bg-[#c86d51] hover:bg-[#b55e43] text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer"
              >
                {isDomestic ? '+ 新增回程交通' : '+ 新增回程航班'}
              </button>
            </div>
          </>
        )}
      </div>
    </details>
  );
};
