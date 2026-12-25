import React, { useState } from 'react';
import {
  CalendarDays,
  MapPin,
  Navigation,
  Trash2,
  Train,
  StickyNote,
} from 'lucide-react';
import { useGuideStore } from '../../store/useGuideStore';
import { DetailsAccordion } from '../common/DetailsAccordion';
import { SchemeCPlaceholder } from '../common/SchemeCPlaceholder';
import { Button } from '../common/Button';
import {
  buildGoogleMapsSearchUrl,
  resolveHotelNameForDay,
  formatSpotRouteSummaryText,
} from '../../services/googleMaps';
import { RouteGeneratorDialog } from '../studio/ItineraryPlanner/RouteGeneratorDialog';
import { getHandbookThemeConfig } from '../../services/handbookThemes';

export interface ItineraryViewProps {
  isEditable: boolean;
}

export const ItineraryView: React.FC<ItineraryViewProps> = ({ isEditable }) => {
  const days = useGuideStore((s) => s.days);
  const hotels = useGuideStore((s) => s.hotels);
  const startDate = useGuideStore((s) => s.startDate);
  const appTheme = useGuideStore((s) => s.appTheme);
  const isLiterary = getHandbookThemeConfig(appTheme).isLiterary;
  const addDay = useGuideStore((s) => s.addDay);
  const updateDayTitle = useGuideStore((s) => s.updateDayTitle);
  const deleteDay = useGuideStore((s) => s.deleteDay);
  const addSpot = useGuideStore((s) => s.addSpot);
  const moveSpot = useGuideStore((s) => s.moveSpot);
  const updateSpot = useGuideStore((s) => s.updateSpot);
  const deleteSpot = useGuideStore((s) => s.deleteSpot);

  const [routeTarget, setRouteTarget] = useState<{
    dayIndex: number;
    spotId: string;
    origin: string;
    destination: string;
  } | null>(null);

  return (
    <div id="preview-sync-days" className="rounded-2xl transition-all duration-200">
      <DetailsAccordion
        accordionId="sync-days"
        accordionGroup="preview-section"
        title={`每日行程規劃 (${days.length} 天)`}
        icon={<CalendarDays className="w-5 h-5" />}
        defaultOpen={false}
        rightActions={
          isEditable ? (
            <Button size="sm" variant="primary" onClick={addDay}>
              ➕ 新增天數
            </Button>
          ) : undefined
        }
      >
        <div className="space-y-1.5">
          {days.map((day, dayIndex) => (
            <div
              key={day.id}
              id={`preview-sync-day-${day.id}`}
              className="rounded-xl transition-all duration-200"
            >
              <DetailsAccordion
                accordionId={`sync-day-${day.id}`}
                accordionGroup="preview-day"
                variant="day"
                defaultOpen={false}
                title={
                  isEditable ? (
                    <SchemeCPlaceholder
                      value={day.title}
                      placeholder={`Day ${dayIndex + 1}｜當日行程主題`}
                      isEditable={isEditable}
                      onValueChange={(val) => updateDayTitle(day.id, val)}
                    />
                  ) : (
                    <span>{(day.title || '').trim() || `Day ${dayIndex + 1}`}</span>
                  )
                }
                rightActions={
                  isEditable ? (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => addSpot(dayIndex)}
                        className="!py-1 !px-2"
                      >
                        ➕ 景點
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => deleteDay(day.id)}
                        className="!py-1 !px-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ) : undefined
                }
              >
                <div className="handbook-timeline-wrap space-y-2">
                  {(isEditable
                    ? day.spots
                    : day.spots.filter((s) =>
                        Boolean(
                          (s.time && s.time.trim()) ||
                            (s.spot && s.spot.trim()) ||
                            (s.trans && s.trans.trim()) ||
                            (s.note && s.note.trim()) ||
                            (s.routeUrl && s.routeUrl.trim())
                        )
                      )
                  ).map((spot, spotIndex) => {
                    const spotSearchUrl = spot.enableMapLink
                      ? buildGoogleMapsSearchUrl(spot.spot)
                      : '';
                    const dayHotelName = resolveHotelNameForDay(
                      hotels,
                      startDate,
                      dayIndex,
                      day.title
                    );
                    const prevSpotName =
                      spotIndex > 0
                        ? (day.spots[spotIndex - 1]?.spot || '').trim()
                        : dayHotelName;
                    const hasTime = Boolean(spot.time && spot.time.trim());
                    const hasSpotName = Boolean(spot.spot && spot.spot.trim());
                    const hasTrans = Boolean(spot.trans && spot.trans.trim());
                    const hasNote = Boolean(spot.note && spot.note.trim());
                    const routeSummaryText = spot.routeUrl
                      ? formatSpotRouteSummaryText(
                          spot.routeOrigin,
                          spot.routeDestination,
                          spot.routeUrl
                        )
                      : '';

                    if (isLiterary && !isEditable) {
                      const descLines = [
                        hasTrans ? spot.trans.trim() : '',
                        hasNote ? spot.note.trim() : '',
                      ].filter(Boolean);
                      return (
                        <div
                          key={spot.id}
                          id={`preview-sync-spot-${spot.id}`}
                          className="handbook-timeline-spot print-break-inside-avoid"
                        >
                          {hasTime && (
                            <div
                              className="text-[12px] font-bold tracking-wider"
                              style={{ color: 'var(--ht-ink-subtle)' }}
                            >
                              {spot.time.trim()}
                            </div>
                          )}

                          {(hasSpotName || (spot.enableMapLink && spotSearchUrl)) && (
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mt-0.5 mb-1">
                              {hasSpotName && (
                                <h5
                                  className="font-serif font-bold text-[15px] leading-snug m-0"
                                  style={{ color: 'var(--ht-ink-strong)' }}
                                >
                                  {spot.spot.trim()}
                                </h5>
                              )}
                              {spot.enableMapLink && spotSearchUrl && (
                                <a
                                  href={spotSearchUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-block text-[12px] font-bold no-underline pb-0.5 transition-opacity hover:opacity-75 shrink-0"
                                  style={{
                                    color: 'var(--ht-ink-subtle)',
                                    borderBottom: '1px solid var(--ht-ink-subtle)',
                                  }}
                                >
                                  查看景點地圖 ↗
                                </a>
                              )}
                            </div>
                          )}

                          {spot.routeUrl && (
                            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 mb-1">
                              {routeSummaryText && (
                                <span
                                  className="text-[12.5px] font-semibold leading-relaxed"
                                  style={{ color: 'var(--ht-ink-muted)' }}
                                >
                                  {routeSummaryText}
                                </span>
                              )}
                              <a
                                href={spot.routeUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-block text-[12px] font-bold no-underline pb-0.5 transition-opacity hover:opacity-75 shrink-0"
                                style={{
                                  color: 'var(--ht-ink-subtle)',
                                  borderBottom: '1px solid var(--ht-ink-subtle)',
                                }}
                              >
                                路線導航 ↗
                              </a>
                            </div>
                          )}

                          {descLines.length > 0 && (
                            <div
                              className="text-[12.5px] leading-relaxed whitespace-pre-line space-y-0.5"
                              style={{ color: 'var(--ht-ink-muted)' }}
                            >
                              {descLines.map((line, i) => (
                                <p key={i} className="m-0">
                                  {line}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={spot.id}
                        id={`preview-sync-spot-${spot.id}`}
                        className="handbook-timeline-spot border-l-4 border-amber-600 bg-stone-50/90 rounded-r-lg p-2.5 border-y border-r border-stone-200/80 transition-all duration-200 print-break-inside-avoid"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {(hasTime || isEditable) && (
                              <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-900">
                                <SchemeCPlaceholder
                                  value={spot.time}
                                  placeholder="例：14:00 - 16:00"
                                  isEditable={isEditable}
                                  onValueChange={(val) =>
                                    updateSpot(dayIndex, spot.id, { time: val })
                                  }
                                />
                              </span>
                            )}

                            {(hasSpotName || isEditable) && (
                              <h5 className="font-bold text-stone-900 text-sm sm:text-base">
                                <SchemeCPlaceholder
                                  value={spot.spot}
                                  placeholder="例：淺草寺 雷門"
                                  isEditable={isEditable}
                                  onValueChange={(val) =>
                                    updateSpot(dayIndex, spot.id, { spot: val })
                                  }
                                />
                              </h5>
                            )}

                            {spot.enableMapLink && spotSearchUrl && (
                              <a
                                href={spotSearchUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-900 bg-white px-2.5 py-0.5 rounded-lg border border-amber-200 shadow-2xs shrink-0"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                查看景點地圖
                              </a>
                            )}
                          </div>

                          {/* 編輯模式控制項 */}
                          {isEditable && (
                            <div className="flex flex-wrap items-center gap-1 no-print">
                              <button
                                type="button"
                                onClick={() =>
                                  updateSpot(dayIndex, spot.id, {
                                    enableMapLink: !spot.enableMapLink,
                                  })
                                }
                                className={`text-[11px] font-semibold px-2 py-1 rounded-lg border cursor-pointer ${
                                  spot.enableMapLink
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white text-stone-600 border-stone-300 hover:bg-stone-100'
                                }`}
                              >
                                {spot.enableMapLink ? '☑ 自動轉地圖' : '☐ 自動轉地圖'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setRouteTarget({
                                    dayIndex,
                                    spotId: spot.id,
                                    origin: prevSpotName,
                                    destination: spot.spot,
                                  })
                                }
                                className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300"
                              >
                                📍 點我編輯可生成路線導航
                              </button>
                              <button
                                type="button"
                                disabled={spotIndex === 0}
                                onClick={() => moveSpot(dayIndex, spotIndex, 'UP')}
                                className="px-2 py-1 text-xs rounded border border-stone-300 bg-white hover:bg-stone-100 disabled:opacity-40"
                                title="上移"
                              >
                                ⬆
                              </button>
                              <button
                                type="button"
                                disabled={spotIndex === day.spots.length - 1}
                                onClick={() => moveSpot(dayIndex, spotIndex, 'DOWN')}
                                className="px-2 py-1 text-xs rounded border border-stone-300 bg-white hover:bg-stone-100 disabled:opacity-40"
                                title="下移"
                              >
                                ⬇
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteSpot(dayIndex, spot.id)}
                                className="px-2 py-1 text-xs rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                                title="刪除景點"
                              >
                                ✕
                              </button>
                            </div>
                          )}
                        </div>

                        {spot.routeUrl && (
                          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-stone-700 mt-1 mb-1">
                            {routeSummaryText && (
                              <span className="font-semibold text-stone-700">
                                {routeSummaryText}
                              </span>
                            )}
                            <a
                              href={spot.routeUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200 shadow-2xs shrink-0"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              路線導航
                            </a>
                          </div>
                        )}

                        {(isEditable || hasTrans || hasNote) && (
                          <div className="space-y-1.5 text-xs sm:text-sm text-stone-600 mt-2">
                            {(isEditable || hasTrans) && (
                              <div className="flex items-start gap-1.5">
                                <Train className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-1" />
                                <span className="font-semibold text-stone-700 shrink-0">交通：</span>
                                <SchemeCPlaceholder
                                  value={spot.trans}
                                  placeholder="例：搭乘銀座線至淺草站步行 3 分鐘"
                                  isEditable={isEditable}
                                  onValueChange={(val) =>
                                    updateSpot(dayIndex, spot.id, { trans: val })
                                  }
                                />
                              </div>
                            )}

                            {(isEditable || hasNote) && (
                              <div className="flex items-start gap-1.5">
                                <StickyNote className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-1" />
                                <span className="font-semibold text-stone-700 shrink-0">備註：</span>
                                <SchemeCPlaceholder
                                  value={spot.note}
                                  placeholder="例：必拍雷門大燈籠、品嚐仲見世通人形燒"
                                  isEditable={isEditable}
                                  multiline
                                  onValueChange={(val) =>
                                    updateSpot(dayIndex, spot.id, { note: val })
                                  }
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </DetailsAccordion>
            </div>
          ))}
        </div>

        <RouteGeneratorDialog
          isOpen={Boolean(routeTarget)}
          defaultOrigin={routeTarget?.origin || ''}
          defaultDestination={routeTarget?.destination || ''}
          onClose={() => setRouteTarget(null)}
          onApplyRoute={(routeUrl) => {
            if (routeTarget) {
              updateSpot(routeTarget.dayIndex, routeTarget.spotId, { routeUrl });
            }
          }}
        />
      </DetailsAccordion>
    </div>
  );
};
