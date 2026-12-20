import React from 'react';
import { PlaneTakeoff, PlaneLanding, Train, Clock, ArrowRight } from 'lucide-react';
import { useGuideStore } from '../../store/useGuideStore';
import { DetailsAccordion } from '../common/DetailsAccordion';
import { SchemeCPlaceholder } from '../common/SchemeCPlaceholder';
import { Button } from '../common/Button';
import {
  formatCurrencyAmount,
  normalizeCurrencyCode,
  parseExpenseAmount,
} from '../../services/exchangeRates';
import { getHandbookThemeConfig } from '../../services/handbookThemes';

export interface FlightViewProps {
  isEditable: boolean;
}

export const FlightView: React.FC<FlightViewProps> = ({ isEditable }) => {
  const tripType = useGuideStore((s) => s.tripType) || 'international';
  const appTheme = useGuideStore((s) => s.appTheme);
  const isLiterary = getHandbookThemeConfig(appTheme).isLiterary;
  const flights = useGuideStore((s) => s.flights);
  const addFlight = useGuideStore((s) => s.addFlight);
  const updateFlight = useGuideStore((s) => s.updateFlight);
  const deleteFlight = useGuideStore((s) => s.deleteFlight);
  const isDomestic = tripType === 'domestic';

  const visibleFlights = isEditable
    ? flights
    : flights.filter((f) =>
        Boolean(
          (f.flightNo && f.flightNo.trim()) ||
            (f.time && f.time.trim()) ||
            (f.dep && f.dep.trim()) ||
            (f.arr && f.arr.trim())
        )
      );

  if (!isEditable && visibleFlights.length === 0) {
    return null;
  }

  return (
    <div id="preview-sync-flights" className="rounded-2xl transition-all duration-200">
      <DetailsAccordion
        accordionId="sync-flights"
        accordionGroup="preview-section"
        title={
          isDomestic
            ? `往返交通資訊 (${visibleFlights.length} 段)`
            : `航班資訊 (${visibleFlights.length} 段航程)`
        }
        icon={isDomestic ? <Train className="w-5 h-5" /> : <PlaneTakeoff className="w-5 h-5" />}
        defaultOpen={false}
        rightActions={
          isEditable ? (
            <Button size="sm" variant="primary" onClick={() => addFlight('outbound')}>
              {isDomestic ? '➕ 新增交通' : '➕ 新增航班'}
            </Button>
          ) : undefined
        }
      >
        <div className={isLiterary ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'grid grid-cols-1 md:grid-cols-2 gap-2'}>
          {visibleFlights.map((flight, index) => {
            const isReturn =
              flight.direction === 'inbound' ||
              (!flight.direction && (flight.type.includes('回') || index % 2 === 1));
            const hasFlightNo = Boolean(flight.flightNo && flight.flightNo.trim());
            const hasTime = Boolean(flight.time && flight.time.trim());
            const hasDep = Boolean(flight.dep && flight.dep.trim());
            const hasArr = Boolean(flight.arr && flight.arr.trim());
            const showRouteBox = isEditable || hasDep || hasArr;
            const showRouteArrow = isEditable || (hasDep && hasArr);
            const fallbackDirectionLabel = isDomestic
              ? isReturn
                ? '回程交通'
                : '去程交通'
              : isReturn
                ? '回程航班'
                : '去程航班';
            const amt = parseExpenseAmount(flight.amount);
            const curr = normalizeCurrencyCode(flight.currency);

            if (isLiterary && !isEditable) {
              return (
                <div
                  key={flight.id}
                  id={`preview-sync-flight-${flight.id}`}
                  className="rounded-[6px] px-4 py-3.5 transition-all duration-200 print-break-inside-avoid"
                  style={{
                    background: 'var(--ht-surface)',
                    border: '1px solid var(--ht-border)',
                    borderLeft: `3px solid ${isReturn ? 'var(--ht-primary)' : 'var(--ht-accent)'}`,
                  }}
                >
                  {/* 頂部：去/回程標籤 + 班機/車次 + 金額 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className="inline-block px-2 py-0.5 rounded-[3px] text-[11.5px] font-bold whitespace-nowrap"
                        style={
                          isReturn
                            ? {
                                color: 'var(--ht-badge-todo-text)',
                                background: 'var(--ht-badge-todo-bg)',
                                border: '1px solid var(--ht-badge-todo-border)',
                              }
                            : {
                                color: 'var(--ht-badge-ok-text)',
                                background: 'var(--ht-badge-ok-bg)',
                                border: '1px solid var(--ht-badge-ok-border)',
                              }
                        }
                      >
                        {(flight.type || '').trim() || fallbackDirectionLabel}
                      </span>
                      {hasFlightNo && (
                        <span
                          className="text-[13.5px] font-bold truncate"
                          style={{ color: 'var(--ht-ink-strong)' }}
                        >
                          {flight.flightNo.trim()}
                        </span>
                      )}
                    </div>

                    {amt > 0 && (
                      <span
                        className="text-[12.5px] font-bold whitespace-nowrap"
                        style={{ color: 'var(--ht-ink-strong)' }}
                      >
                        {formatCurrencyAmount(amt, curr)}
                      </span>
                    )}
                  </div>

                  {/* 時間 */}
                  {hasTime && (
                    <div
                      className="text-[12px] font-bold tracking-wider mb-2"
                      style={{ color: 'var(--ht-ink-subtle)' }}
                    >
                      {flight.time.trim()}
                    </div>
                  )}

                  {/* 起迄路線（文青登機證虛線軌道） */}
                  {showRouteBox && (
                    <div
                      className="flex flex-wrap items-center gap-2.5 pt-2"
                      style={{ borderTop: '1px solid var(--ht-border-soft)' }}
                    >
                      {hasDep && (
                        <span
                          className="font-serif font-bold text-[15px] leading-snug"
                          style={{ color: 'var(--ht-ink-strong)' }}
                        >
                          {flight.dep.trim()}
                        </span>
                      )}
                      {showRouteArrow && (
                        <span
                          className="flex-1 min-w-[24px] flex items-center gap-1"
                          aria-hidden="true"
                        >
                          <span
                            className="flex-1 block"
                            style={{ borderTop: '1.5px dashed var(--ht-timeline-line)' }}
                          />
                          <span
                            className="text-[11px] font-bold leading-none"
                            style={{ color: 'var(--ht-accent)' }}
                          >
                            ▸
                          </span>
                        </span>
                      )}
                      {hasArr && (
                        <span
                          className="font-serif font-bold text-[15px] leading-snug"
                          style={{ color: 'var(--ht-ink-strong)' }}
                        >
                          {flight.arr.trim()}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div
                key={flight.id}
                id={`preview-sync-flight-${flight.id}`}
                className="bg-stone-50 border border-stone-200 rounded-lg p-2.5 transition-all duration-200 print-break-inside-avoid"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-sm font-bold px-3 py-1 rounded-md ${
                      isReturn
                        ? 'bg-stone-200 text-stone-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {isDomestic ? (
                      <Train className="w-4 h-4" />
                    ) : isReturn ? (
                      <PlaneLanding className="w-4 h-4" />
                    ) : (
                      <PlaneTakeoff className="w-4 h-4" />
                    )}
                    {isEditable ? (
                      <SchemeCPlaceholder
                        value={flight.type}
                        placeholder={fallbackDirectionLabel}
                        isEditable={isEditable}
                        onValueChange={(val) => updateFlight(flight.id, { type: val })}
                      />
                    ) : (
                      <span>{(flight.type || '').trim() || fallbackDirectionLabel}</span>
                    )}
                  </span>

                  {(hasFlightNo || isEditable) && (
                    <div className="flex items-center gap-2">
                      {(hasFlightNo || isEditable) && (
                        <span className="text-base font-bold text-stone-800">
                          <SchemeCPlaceholder
                            value={flight.flightNo}
                            placeholder="例：JX800 星宇航空"
                            isEditable={isEditable}
                            onValueChange={(val) => updateFlight(flight.id, { flightNo: val })}
                          />
                        </span>
                      )}

                      {isEditable && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => deleteFlight(flight.id)}
                          className="!px-2 !py-0.5"
                        >
                          ✕ 刪除
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {(hasTime || isEditable) && (
                  <div
                    className={`flex items-center gap-1.5 text-sm sm:text-[15px] font-semibold text-stone-800 ${
                      showRouteBox ? 'mb-2' : ''
                    }`}
                  >
                    <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>時間：</span>
                    <SchemeCPlaceholder
                      value={flight.time}
                      placeholder="例：2026/11/20 08:30 - 12:35"
                      isEditable={isEditable}
                      onValueChange={(val) => updateFlight(flight.id, { time: val })}
                      className="!font-semibold text-stone-800"
                    />
                  </div>
                )}

                {showRouteBox && (
                  <div className="flex flex-wrap items-center gap-2 text-sm sm:text-[15px] font-semibold bg-white border border-stone-200/80 rounded-lg px-3 py-2">
                    {(hasDep || isEditable) && (
                      <SchemeCPlaceholder
                        value={flight.dep}
                        placeholder="例：TPE 桃園 T1"
                        isEditable={isEditable}
                        onValueChange={(val) => updateFlight(flight.id, { dep: val })}
                      />
                    )}
                    {showRouteArrow && (
                      <ArrowRight className="w-4 h-4 text-amber-700 shrink-0" />
                    )}
                    {(hasArr || isEditable) && (
                      <SchemeCPlaceholder
                        value={flight.arr}
                        placeholder="例：NRT 成田 T2"
                        isEditable={isEditable}
                        onValueChange={(val) => updateFlight(flight.id, { arr: val })}
                      />
                    )}
                  </div>
                )}

                {parseExpenseAmount(flight.amount) > 0 && (
                  <div className="mt-2 inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                    <span>💰</span>
                    <span>
                      {formatCurrencyAmount(
                        parseExpenseAmount(flight.amount),
                        normalizeCurrencyCode(flight.currency)
                      )}
                    </span>
                    <span className="text-[10.5px] font-semibold text-emerald-600">
                      ({normalizeCurrencyCode(flight.currency)})
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </DetailsAccordion>
    </div>
  );
};
