import React, { useState, useEffect, useRef } from 'react';
import { DayPlan } from '../../../types/guide';
import { useGuideStore } from '../../../store/useGuideStore';
import { resolveHotelNameForDay } from '../../../services/googleMaps';
import { SpotCard } from './SpotCard';

export interface DayCardProps {
  day: DayPlan;
  dayIndex: number;
  totalDays?: number;
  isDayOpen?: boolean;
  onToggleDayOpen?: () => void;
  onDragStartDay?: (index: number) => void;
  onDragOverDay?: (index: number) => void;
  onDragEndDay?: () => void;
}

export const DayCard: React.FC<DayCardProps> = ({
  day,
  dayIndex,
  totalDays = 1,
  isDayOpen = false,
  onToggleDayOpen,
  onDragStartDay,
  onDragOverDay,
  onDragEndDay,
}) => {
  const updateDayTitle = useGuideStore((s) => s.updateDayTitle);
  const deleteDay = useGuideStore((s) => s.deleteDay);
  const moveDay = useGuideStore((s) => s.moveDay);
  const addSpot = useGuideStore((s) => s.addSpot);
  const moveSpot = useGuideStore((s) => s.moveSpot);
  const reorderSpots = useGuideStore((s) => s.reorderSpots);
  const updateSpot = useGuideStore((s) => s.updateSpot);
  const deleteSpot = useGuideStore((s) => s.deleteSpot);
  const hotels = useGuideStore((s) => s.hotels);
  const startDate = useGuideStore((s) => s.startDate);

  const dayHotelName = resolveHotelNameForDay(hotels, startDate, dayIndex, day.title);

  const [isDayDraggable, setIsDayDraggable] = useState(false);
  const [dragSpotIdx, setDragSpotIdx] = useState<number | null>(null);
  // 點開該天時預設全部展開景點，且點選／編輯任一景點時不收合其他景點（各景點獨立開關）
  const [expandedSpotIds, setExpandedSpotIds] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    if (isDayOpen) {
      day.spots.forEach((s) => {
        init[s.id] = true;
      });
    }
    return init;
  });
  const prevDayOpenRef = useRef<boolean>(isDayOpen);
  const prevSpotIdsRef = useRef<Set<string>>(new Set(day.spots.map((s) => s.id)));
  const pendingExpandNewestRef = useRef<boolean>(false);

  // 每當點開這一天（由收合轉展開）時，預設將該天所有景點全部展開
  useEffect(() => {
    if (isDayOpen && !prevDayOpenRef.current) {
      const allOpen: Record<string, boolean> = {};
      day.spots.forEach((s) => {
        allOpen[s.id] = true;
      });
      setExpandedSpotIds(allOpen);
    }
    prevDayOpenRef.current = isDayOpen;
  }, [isDayOpen, day.spots]);

  useEffect(() => {
    if (pendingExpandNewestRef.current) {
      const newlyAdded = day.spots.filter((s) => !prevSpotIdsRef.current.has(s.id));
      if (newlyAdded.length > 0) {
        setExpandedSpotIds((prev) => {
          const next = { ...prev };
          newlyAdded.forEach((s) => {
            next[s.id] = true;
          });
          return next;
        });
      }
      pendingExpandNewestRef.current = false;
    }
    prevSpotIdsRef.current = new Set(day.spots.map((s) => s.id));
  }, [day.spots]);

  const anySpotOpen = day.spots.some((s) => Boolean(expandedSpotIds[s.id]));

  const toggleAllSpotsInDay = () => {
    const nextOpen = !anySpotOpen;
    const map: Record<string, boolean> = {};
    day.spots.forEach((s) => {
      map[s.id] = nextOpen;
    });
    setExpandedSpotIds(map);
  };

  return (
    <div
      data-sync-id={`sync-day-${day.id}`}
      draggable={isDayDraggable}
      onDragStart={() => onDragStartDay?.(dayIndex)}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOverDay?.(dayIndex);
      }}
      onDragEnd={() => {
        setIsDayDraggable(false);
        onDragEndDay?.();
      }}
      className={`border-[1.8px] rounded-lg mb-2 transition-all focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-400/45 focus-within:shadow-sm ${
        isDayOpen
          ? 'border-blue-400/80 bg-[#fbfbfa] p-2 shadow-2xs'
          : 'border-slate-300 bg-white p-1.5 hover:border-slate-400'
      }`}
    >
      <div
        onClick={() => onToggleDayOpen?.()}
        className={`flex flex-wrap items-center justify-between gap-1.5 rounded-md px-2 py-1 cursor-pointer select-none transition-colors ${
          isDayOpen
            ? 'bg-slate-200/80 border border-slate-300 mb-1.5'
            : 'bg-slate-100/80 hover:bg-slate-200/70'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span
            onMouseDown={(e) => {
              e.stopPropagation();
              setIsDayDraggable(true);
            }}
            onMouseUp={(e) => {
              e.stopPropagation();
              setIsDayDraggable(false);
            }}
            onClick={(e) => e.stopPropagation()}
            title="按住拖曳排序整天"
            className="text-[12.5px] leading-tight font-bold text-[#1a2a3a] cursor-grab select-none shrink-0"
          >
            ☰ Day {dayIndex + 1}
          </span>

          {!isDayOpen && day.title && (
            <span className="text-xs font-semibold text-slate-700 truncate">
              · {day.title.replace(/^Day\s*\d+\s*/i, '')}
            </span>
          )}

          <span className="text-[11px] font-normal text-slate-500 shrink-0">
            ({day.spots.length} 個景點)
          </span>
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {isDayOpen && day.spots.length > 0 && (
            <button
              type="button"
              onClick={toggleAllSpotsInDay}
              title={anySpotOpen ? '收合此天所有景點' : '展開此天所有景點'}
              className="bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer"
            >
              {anySpotOpen ? '▲ 收合景點' : '▼ 展開景點'}
            </button>
          )}
          <button
            type="button"
            disabled={dayIndex === 0}
            onClick={() => moveDay(dayIndex, 'UP')}
            title="上移整天"
            className="bg-slate-600 hover:bg-slate-700 disabled:opacity-40 text-white px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer"
          >
            ⬆
          </button>
          <button
            type="button"
            disabled={dayIndex === totalDays - 1}
            onClick={() => moveDay(dayIndex, 'DOWN')}
            title="下移整天"
            className="bg-slate-600 hover:bg-slate-700 disabled:opacity-40 text-white px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer"
          >
            ⬇
          </button>
          <button
            type="button"
            onClick={() => deleteDay(day.id)}
            className="bg-red-600 hover:bg-red-700 text-white px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer"
          >
            刪除此天
          </button>
          <button
            type="button"
            onClick={() => onToggleDayOpen?.()}
            title={isDayOpen ? '收合此天' : '展開編輯此天'}
            className="text-slate-600 hover:text-slate-900 px-1 py-0.5 text-[11px] font-bold cursor-pointer"
          >
            {isDayOpen ? '▲' : '▼'}
          </button>
        </div>
      </div>

      {isDayOpen && (
        <>
          <div className="mb-1.5">
            <label className="block text-[11.5px] leading-tight font-bold text-slate-600 mb-0.5">
              當日標題：
            </label>
            <input
              type="text"
              value={day.title}
              placeholder={`例：Day ${dayIndex + 1} (08/15 六)｜抵達東京．銀座探索`}
              onChange={(e) => updateDayTitle(day.id, e.target.value)}
              className="w-full px-2 py-1 border border-slate-300 rounded-md text-[13.5px] leading-snug font-bold bg-white"
            />
          </div>

          <div>
            {day.spots.map((spot, spotIndex) => (
              <SpotCard
                key={spot.id}
                spot={spot}
                spotIndex={spotIndex}
                totalSpots={day.spots.length}
                previousSpotName={
                  spotIndex > 0
                    ? (day.spots[spotIndex - 1]?.spot || '').trim()
                    : dayHotelName
                }
                isOpen={Boolean(expandedSpotIds[spot.id])}
                onToggleOpen={() =>
                  setExpandedSpotIds((prev) => ({
                    ...prev,
                    [spot.id]: !prev[spot.id],
                  }))
                }
                onMove={(direction) => moveSpot(dayIndex, spotIndex, direction)}
                onUpdate={(partial) => updateSpot(dayIndex, spot.id, partial)}
                onDelete={() => deleteSpot(dayIndex, spot.id)}
                onDragStartSpot={(idx) => setDragSpotIdx(idx)}
                onDragOverSpot={(targetIdx) => {
                  if (dragSpotIdx !== null && dragSpotIdx !== targetIdx) {
                    reorderSpots(dayIndex, dragSpotIdx, targetIdx);
                    setDragSpotIdx(targetIdx);
                  }
                }}
                onDragEndSpot={() => setDragSpotIdx(null)}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              pendingExpandNewestRef.current = true;
              addSpot(dayIndex);
            }}
            className="bg-[#c86d51] hover:bg-[#b55e43] text-white px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors"
          >
            + 新增景點時段
          </button>
        </>
      )}
    </div>
  );
};
