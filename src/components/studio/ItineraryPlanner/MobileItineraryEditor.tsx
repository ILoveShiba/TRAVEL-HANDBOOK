import React, { useState, useEffect } from 'react';
import { useGuideStore } from '../../../store/useGuideStore';
import { resolveHotelNameForDay } from '../../../services/googleMaps';
import { showAppAlert, showAppConfirm } from '../../../store/useDialogStore';
import { MobileBottomSheet } from '../MobileBottomSheet';

/**
 * 手機端方案 B 每日行程編輯器：
 * - 頂部水平天數分頁（2pt 圓角）＋「＋ 新增天數」
 * - 單日標題與排序控制
 * - 景點摘要卡片清單（支援直接 ⬆ / ⬇ 調整順序），點擊卡片滑出底部抽屜專注編輯
 */
export const MobileItineraryEditor: React.FC = () => {
  const days = useGuideStore((s) => s.days);
  const hotels = useGuideStore((s) => s.hotels);
  const startDate = useGuideStore((s) => s.startDate);
  const addDay = useGuideStore((s) => s.addDay);
  const updateDayTitle = useGuideStore((s) => s.updateDayTitle);
  const deleteDay = useGuideStore((s) => s.deleteDay);
  const moveDay = useGuideStore((s) => s.moveDay);
  const addSpot = useGuideStore((s) => s.addSpot);
  const moveSpot = useGuideStore((s) => s.moveSpot);
  const updateSpot = useGuideStore((s) => s.updateSpot);
  const deleteSpot = useGuideStore((s) => s.deleteSpot);

  const [selectedDayId, setSelectedDayId] = useState<string>(() => days[0]?.id || '');
  const [editingSpotId, setEditingSpotId] = useState<string | null>(null);
  const [customMapStart, setCustomMapStart] = useState<string | null>(null);
  const [customMapEnd, setCustomMapEnd] = useState<string | null>(null);

  useEffect(() => {
    if (days.length === 0) {
      setSelectedDayId('');
      return;
    }
    if (!days.some((d) => d.id === selectedDayId)) {
      setSelectedDayId(days[0].id);
    }
  }, [days, selectedDayId]);

  const activeDayIndex = Math.max(
    0,
    days.findIndex((d) => d.id === selectedDayId)
  );
  const activeDay = days[activeDayIndex] || days[0] || null;

  const editingSpotIndex =
    activeDay && editingSpotId
      ? activeDay.spots.findIndex((s) => s.id === editingSpotId)
      : -1;
  const editingSpot =
    activeDay && editingSpotIndex >= 0 ? activeDay.spots[editingSpotIndex] : null;

  // 每次開啟不同景點抽屜或景點順序變動時，重設起終點預設值
  useEffect(() => {
    setCustomMapStart(null);
    setCustomMapEnd(null);
  }, [editingSpotId, editingSpotIndex]);

  const dayHotelName = activeDay
    ? resolveHotelNameForDay(hotels, startDate, activeDayIndex, activeDay.title)
    : '';

  const defaultMapStart =
    activeDay && editingSpotIndex >= 0
      ? (editingSpot?.routeOrigin || '').trim() ||
        (
          editingSpotIndex === 0
            ? dayHotelName
            : activeDay.spots[editingSpotIndex - 1]?.spot || ''
        ).trim()
      : '';
  const defaultMapEnd =
    (editingSpot?.routeDestination || '').trim() || (editingSpot?.spot || '').trim();
  const effectiveMapStart = customMapStart !== null ? customMapStart : defaultMapStart;
  const effectiveMapEnd = customMapEnd !== null ? customMapEnd : defaultMapEnd;

  const handleAddDayAndSelect = () => {
    const prevIds = new Set(days.map((d) => d.id));
    addDay();
    const nextDays = useGuideStore.getState().days;
    const created = nextDays.find((d) => !prevIds.has(d.id)) || nextDays[nextDays.length - 1];
    if (created) {
      setSelectedDayId(created.id);
    }
  };

  const handleAddSpotAndEdit = () => {
    if (!activeDay) return;
    const prevIds = new Set(activeDay.spots.map((s) => s.id));
    addSpot(activeDayIndex);
    const updatedDay = useGuideStore
      .getState()
      .days.find((d) => d.id === activeDay.id);
    if (!updatedDay) return;
    const created =
      updatedDay.spots.find((s) => !prevIds.has(s.id)) ||
      updatedDay.spots[updatedDay.spots.length - 1];
    if (created) {
      setEditingSpotId(created.id);
    }
  };

  const handleBuildMapUrl = () => {
    if (!activeDay || !editingSpot) return;
    const start = effectiveMapStart.trim();
    const end = effectiveMapEnd.trim();
    if (start && end) {
      updateSpot(activeDayIndex, editingSpot.id, {
        routeUrl: `https://www.google.com/maps/dir/${encodeURIComponent(start)}/${encodeURIComponent(end)}`,
        routeOrigin: start,
        routeDestination: end,
      });
    } else if (end) {
      updateSpot(activeDayIndex, editingSpot.id, {
        routeUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(end)}`,
        routeOrigin: '',
        routeDestination: end,
      });
    } else {
      showAppAlert('請至少填寫「終點」或「景點名稱」！', {
        title: '路線產生提醒',
      });
    }
  };

  const handleDeleteCurrentDay = async () => {
    if (!activeDay) return;
    const ok = await showAppConfirm(
      `確定要刪除 Day ${activeDayIndex + 1}（含底下 ${activeDay.spots.length} 個景點）嗎？`,
      {
        title: '🗑️ 刪除天數確認',
        confirmLabel: '確定刪除',
        danger: true,
      }
    );
    if (ok) {
      deleteDay(activeDay.id);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* 1. 天數橫向分頁列（2pt 圓角）＋ 新增天數 */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {days.map((day, idx) => {
          const isSelected = activeDay?.id === day.id;
          return (
            <button
              key={day.id}
              type="button"
              onClick={() => setSelectedDayId(day.id)}
              style={{ borderRadius: '2pt' }}
              className={`px-3.5 py-2 text-[13.5px] font-extrabold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#38516D] text-white border-[#38516D] shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Day {idx + 1}
              <span className="ml-1 text-[11.5px] opacity-80">({day.spots.length})</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={handleAddDayAndSelect}
          style={{ borderRadius: '2pt' }}
          className="px-3.5 py-2 text-[13.5px] font-extrabold border border-dashed border-[#c86d51] bg-amber-50/70 text-[#b55e43] whitespace-nowrap shrink-0 cursor-pointer"
        >
          ＋ 新增天數
        </button>
      </div>

      {!activeDay ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-sm text-slate-500">
          尚未建立行程天數，請點擊上方「＋ 新增天數」開始規劃。
        </div>
      ) : (
        <>
          {/* 2. 當天標題設定與天數排序 */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-extrabold text-slate-800">
                📅 Day {activeDayIndex + 1} 主題標題
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={activeDayIndex === 0}
                  onClick={() => moveDay(activeDayIndex, 'UP')}
                  title="往前一天"
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  ← 前移
                </button>
                <button
                  type="button"
                  disabled={activeDayIndex === days.length - 1}
                  onClick={() => moveDay(activeDayIndex, 'DOWN')}
                  title="往後一天"
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  後移 →
                </button>
                <button
                  type="button"
                  onClick={handleDeleteCurrentDay}
                  title="刪除這一天"
                  className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
                >
                  刪除
                </button>
              </div>
            </div>
            <input
              type="text"
              value={activeDay.title}
              onChange={(e) => updateDayTitle(activeDay.id, e.target.value)}
              placeholder={`例：Day ${activeDayIndex + 1} 淺草寺與晴空塔散策`}
              className="w-full border border-slate-300 bg-white"
            />
          </div>

          {/* 3. 景點摘要清單標頭與新增按鈕 */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <h3 className="text-[16px] font-extrabold text-slate-900">
              📍 Day {activeDayIndex + 1} 景點（{activeDay.spots.length}）
            </h3>
            <button
              type="button"
              onClick={handleAddSpotAndEdit}
              className="px-3.5 py-2 rounded-xl bg-[#c86d51] hover:bg-[#b55e43] text-white text-[13.5px] font-extrabold cursor-pointer shadow-xs"
            >
              ＋ 新增景點
            </button>
          </div>

          {/* 4. 景點摘要卡片清單 */}
          {activeDay.spots.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-sm text-slate-500">
              這一天還沒有安排景點，點擊右上「＋ 新增景點」開始加入！
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeDay.spots.map((spot, idx) => (
                <div
                  key={spot.id}
                  data-sync-id={`sync-spot-${spot.id}`}
                  onClick={() => setEditingSpotId(spot.id)}
                  className="bg-white border border-slate-200 border-l-4 border-l-[#91BADA] rounded-2xl p-4 shadow-xs active:scale-[0.99] transition-transform cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[12px] font-extrabold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 shrink-0">
                        {spot.time?.trim() ? `⏰ ${spot.time}` : `第 ${idx + 1} 站`}
                      </span>
                      {spot.time?.trim() && (
                        <span className="text-[12px] font-bold text-slate-400 shrink-0">
                          #{idx + 1}
                        </span>
                      )}
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSpot(activeDayIndex, idx, 'UP')}
                        title="上移景點"
                        className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-35 text-slate-700 text-xs font-bold inline-flex items-center justify-center cursor-pointer"
                      >
                        ⬆
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeDay.spots.length - 1}
                        onClick={() => moveSpot(activeDayIndex, idx, 'DOWN')}
                        title="下移景點"
                        className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-35 text-slate-700 text-xs font-bold inline-flex items-center justify-center cursor-pointer"
                      >
                        ⬇
                      </button>
                    </div>
                  </div>

                  <div className="text-[16px] font-extrabold text-slate-900 leading-snug">
                    {spot.spot?.trim() || '未命名景點（點擊填寫）'}
                  </div>

                  {spot.trans?.trim() && (
                    <div className="text-[13px] text-slate-600 leading-relaxed">
                      🚆 {spot.trans}
                    </div>
                  )}

                  {spot.note?.trim() && (
                    <div className="text-[13px] text-slate-500 leading-relaxed line-clamp-2">
                      📝 {spot.note}
                    </div>
                  )}

                  <div className="pt-1.5 flex items-center justify-between text-[12px]">
                    <span className="text-slate-400">
                      {spot.routeUrl?.trim() ? '🗺️ 已設定導航連結' : spot.enableMapLink ? '📍 自動轉 Google 地圖' : ''}
                    </span>
                    <span className="font-bold text-[#4C94BC]">點擊編輯 ›</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 5. 景點底部抽屜編輯面板 */}
          <MobileBottomSheet
            open={Boolean(editingSpot)}
            title={`📍 編輯 Day ${activeDayIndex + 1} · 景點 #${editingSpotIndex + 1}`}
            subtitle={editingSpot?.spot?.trim() || '填寫完點擊右上「完成」'}
            onClose={() => setEditingSpotId(null)}
            onDelete={
              editingSpot
                ? () => {
                    const targetSpotId = editingSpot.id;
                    setEditingSpotId(null);
                    deleteSpot(activeDayIndex, targetSpotId);
                  }
                : undefined
            }
            deleteLabel="🗑️ 刪除此景點"
          >
            {editingSpot && (
              <div className="space-y-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">時間</label>
                  <input
                    type="text"
                    value={editingSpot.time}
                    placeholder="例：14:00 - 16:00"
                    onChange={(e) =>
                      updateSpot(activeDayIndex, editingSpot.id, { time: e.target.value })
                    }
                    className="w-full border border-slate-300 bg-white"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block font-bold text-slate-700">景點名稱</label>
                  <input
                    type="text"
                    value={editingSpot.spot}
                    placeholder="例：淺草寺雷門 / Hekkelun"
                    onChange={(e) =>
                      updateSpot(activeDayIndex, editingSpot.id, { spot: e.target.value })
                    }
                    className="w-full border border-slate-300 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateSpot(activeDayIndex, editingSpot.id, {
                        enableMapLink: !editingSpot.enableMapLink,
                      })
                    }
                    className={`w-full py-2.5 px-3 rounded-xl text-[14px] font-bold border cursor-pointer flex items-center justify-center gap-2 ${
                      editingSpot.enableMapLink
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-slate-50 border-slate-300 text-slate-700'
                    }`}
                  >
                    <span>{editingSpot.enableMapLink ? '☑' : '☐'}</span>
                    <span>自動產生 Google 地圖連結</span>
                  </button>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">交通路線</label>
                  <input
                    type="text"
                    value={editingSpot.trans}
                    placeholder="例：搭計程車 15 分 / 步行 10 分鐘"
                    onChange={(e) =>
                      updateSpot(activeDayIndex, editingSpot.id, { trans: e.target.value })
                    }
                    className="w-full border border-slate-300 bg-white"
                  />
                </div>

                {/* Google Maps 導航生成器（手機單欄大字防爆框版） */}
                <div className="bg-[#ebf8ff] border border-dashed border-[#90cdf4] rounded-2xl p-3.5 space-y-2.5">
                  <div className="text-[14px] font-extrabold text-[#2b6cb0]">
                    🗺️ Google Maps 導航生成器
                  </div>
                  <div>
                    <label className="block text-[13px] font-bold text-slate-600 mb-1">
                      起點
                    </label>
                    <input
                      type="text"
                      value={effectiveMapStart}
                      onChange={(e) => setCustomMapStart(e.target.value)}
                      placeholder={
                        editingSpotIndex === 0
                          ? '預設帶入當天飯店名稱'
                          : '預設帶入上一個景點名稱'
                      }
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[13px] font-bold text-slate-600 mb-1">
                      終點
                    </label>
                    <input
                      type="text"
                      value={effectiveMapEnd}
                      onChange={(e) => setCustomMapEnd(e.target.value)}
                      placeholder="預設帶入此景點名稱"
                      className="w-full border border-slate-300 bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleBuildMapUrl}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[14px] font-extrabold cursor-pointer shadow-xs"
                  >
                    ⚡ 自動產生路線導航
                  </button>
                  {editingSpot.routeUrl?.trim() && (
                    <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3 py-2 text-[12.5px] font-bold">
                      <span>✅ 已產生路線導航（預覽頁將顯示連結）</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateSpot(activeDayIndex, editingSpot.id, {
                            routeUrl: '',
                            routeOrigin: '',
                            routeDestination: '',
                          })
                        }
                        className="text-rose-600 hover:text-rose-700 font-bold text-xs px-2 py-0.5 rounded bg-white border border-rose-200 cursor-pointer shrink-0"
                      >
                        清除
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    注意事項 / 備註
                  </label>
                  <textarea
                    rows={3}
                    value={editingSpot.note}
                    placeholder="例：必吃焦糖布丁、記得先抽整理券。"
                    onChange={(e) =>
                      updateSpot(activeDayIndex, editingSpot.id, { note: e.target.value })
                    }
                    className="w-full border border-slate-300 bg-white"
                  />
                </div>
              </div>
            )}
          </MobileBottomSheet>
        </>
      )}
    </div>
  );
};
