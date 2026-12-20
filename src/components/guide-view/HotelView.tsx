import React from 'react';
import { Building2, MapPin, Calendar, Train } from 'lucide-react';
import { useGuideStore } from '../../store/useGuideStore';
import { DetailsAccordion } from '../common/DetailsAccordion';
import { SchemeCPlaceholder } from '../common/SchemeCPlaceholder';
import { Button } from '../common/Button';
import { buildGoogleMapsSearchUrl } from '../../services/googleMaps';
import {
  formatCurrencyAmount,
  normalizeCurrencyCode,
  parseExpenseAmount,
} from '../../services/exchangeRates';
import { getHandbookThemeConfig } from '../../services/handbookThemes';

export interface HotelViewProps {
  isEditable: boolean;
}

export const HotelView: React.FC<HotelViewProps> = ({ isEditable }) => {
  const hotels = useGuideStore((s) => s.hotels);
  const appTheme = useGuideStore((s) => s.appTheme);
  const isLiterary = getHandbookThemeConfig(appTheme).isLiterary;
  const addHotel = useGuideStore((s) => s.addHotel);
  const updateHotel = useGuideStore((s) => s.updateHotel);
  const deleteHotel = useGuideStore((s) => s.deleteHotel);

  const visibleHotels = isEditable
    ? hotels
    : hotels.filter((h) =>
        Boolean(
          (h.name && h.name.trim()) ||
            (h.engName && h.engName.trim()) ||
            (h.checkIn && h.checkIn.trim()) ||
            (h.checkOut && h.checkOut.trim()) ||
            (h.address && h.address.trim()) ||
            (h.trans && h.trans.trim())
        )
      );

  if (!isEditable && visibleHotels.length === 0) {
    return null;
  }

  return (
    <div id="preview-sync-hotels" className="rounded-2xl transition-all duration-200">
      <DetailsAccordion
        accordionId="sync-hotels"
        accordionGroup="preview-section"
        title={`住宿飯店 (${visibleHotels.length})`}
        icon={<Building2 className="w-5 h-5" />}
        defaultOpen={false}
        rightActions={
          isEditable ? (
            <Button size="sm" variant="primary" onClick={addHotel}>
              ➕ 新增飯店
            </Button>
          ) : undefined
        }
      >
        <div className={isLiterary && !isEditable ? 'divide-y' : 'space-y-2'}>
          {visibleHotels.map((hotel, index) => {
            const mapUrl = buildGoogleMapsSearchUrl(`${hotel.name} ${hotel.address}`.trim());
            const hasCheckIn = Boolean(hotel.checkIn && hotel.checkIn.trim());
            const hasCheckOut = Boolean(hotel.checkOut && hotel.checkOut.trim());
            const hasDates = hasCheckIn || hasCheckOut;
            const hasAddress = Boolean(hotel.address && hotel.address.trim());
            const hasTrans = Boolean(hotel.trans && hotel.trans.trim());
            const amt = parseExpenseAmount(hotel.amount);
            const curr = normalizeCurrencyCode(hotel.currency);

            if (isLiterary && !isEditable) {
              const dateLabel =
                hasCheckIn && hasCheckOut
                  ? `${hotel.checkIn.replace(/-/g, '.')} — ${hotel.checkOut.replace(/-/g, '.')}`
                  : hasCheckIn
                    ? `入住 ${hotel.checkIn.replace(/-/g, '.')}`
                    : hasCheckOut
                      ? `退房 ${hotel.checkOut.replace(/-/g, '.')}`
                      : '';
              return (
                <div
                  key={hotel.id}
                  id={`preview-sync-hotel-${hotel.id}`}
                  className="py-3.5 first:pt-1 last:pb-1 print-break-inside-avoid"
                  style={{ borderColor: 'var(--ht-border-soft)' }}
                >
                  <div
                    className="pl-3.5"
                    style={{ borderLeft: '2.5px solid var(--ht-accent)' }}
                  >
                    {/* 第一列：住宿編號 + 入住日期 + 金額 */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <div
                        className="text-[12px] font-bold tracking-wider"
                        style={{ color: 'var(--ht-ink-subtle)' }}
                      >
                        STAY {String(index + 1).padStart(2, '0')}
                        {dateLabel ? ` · ${dateLabel}` : ''}
                      </div>
                      {amt > 0 && (
                        <div
                          className="text-[12.5px] font-bold whitespace-nowrap"
                          style={{ color: 'var(--ht-ink-strong)' }}
                        >
                          {formatCurrencyAmount(amt, curr)}
                        </div>
                      )}
                    </div>

                    {/* 第二列：襯線飯店名稱 + 英文名 */}
                    <h4
                      className="font-serif font-bold text-[16px] leading-snug mb-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
                      style={{ color: 'var(--ht-ink-strong)' }}
                    >
                      <span>{(hotel.name || '').trim() || `住宿飯店 #${index + 1}`}</span>
                      {hotel.engName?.trim() && (
                        <span
                          className="font-sans text-[12px] font-normal"
                          style={{ color: 'var(--ht-ink-muted)' }}
                        >
                          {hotel.engName.trim()}
                        </span>
                      )}
                    </h4>

                    {/* 第三列：地址與交通 */}
                    {(hasAddress || hasTrans) && (
                      <div
                        className="space-y-1 text-[12.5px] leading-relaxed"
                        style={{ color: 'var(--ht-ink-muted)' }}
                      >
                        {hasAddress && (
                          <div>
                            <span
                              className="font-semibold mr-1.5"
                              style={{ color: 'var(--ht-ink)' }}
                            >
                              地址
                            </span>
                            <span>{hotel.address.trim()}</span>
                          </div>
                        )}
                        {hasTrans && (
                          <div>
                            <span
                              className="font-semibold mr-1.5"
                              style={{ color: 'var(--ht-ink)' }}
                            >
                              交通
                            </span>
                            <span>{hotel.trans.trim()}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 第四列：文青底線連結 */}
                    {mapUrl && (
                      <div className="mt-2">
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-[12px] font-bold no-underline pb-0.5 transition-opacity hover:opacity-75"
                          style={{
                            color: 'var(--ht-ink-subtle)',
                            borderBottom: '1px solid var(--ht-ink-subtle)',
                          }}
                        >
                          查看 Google 地圖 ↗
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={hotel.id}
                id={`preview-sync-hotel-${hotel.id}`}
                className="bg-stone-50 border border-stone-200 rounded-lg p-2.5 transition-all duration-200 print-break-inside-avoid"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                      住宿 #{index + 1}
                    </span>
                    <h4 className="font-bold text-stone-800 text-sm sm:text-base flex flex-wrap items-center gap-1.5">
                      <SchemeCPlaceholder
                        value={hotel.name}
                        placeholder="例：銀座三井花園飯店"
                        isEditable={isEditable}
                        onValueChange={(val) => updateHotel(hotel.id, { name: val })}
                      />
                      {(hotel.engName?.trim() || isEditable) && (
                        <span className="text-xs font-normal text-stone-500">
                          <SchemeCPlaceholder
                            value={hotel.engName || ''}
                            placeholder="英文名稱"
                            isEditable={isEditable}
                            onValueChange={(val) => updateHotel(hotel.id, { engName: val })}
                          />
                        </span>
                      )}
                    </h4>
                  </div>

                  <div className="flex items-center gap-2">
                    {mapUrl && (
                      <a
                        href={mapUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-900 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Google Maps 導航
                      </a>
                    )}
                    {isEditable && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => deleteHotel(hotel.id)}
                      >
                        ✕ 刪除飯店
                      </Button>
                    )}
                  </div>
                </div>

                {(isEditable || hasDates || hasAddress) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-stone-600 mt-2">
                    {(isEditable || hasDates) && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Calendar className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span className="font-semibold">入住期間：</span>
                        {isEditable ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="date"
                              value={hotel.checkIn}
                              onChange={(e) => updateHotel(hotel.id, { checkIn: e.target.value })}
                              className="border border-stone-300 rounded px-1.5 py-0.5 text-xs bg-white"
                            />
                            <span>~</span>
                            <input
                              type="date"
                              value={hotel.checkOut}
                              onChange={(e) => updateHotel(hotel.id, { checkOut: e.target.value })}
                              className="border border-stone-300 rounded px-1.5 py-0.5 text-xs bg-white"
                            />
                          </div>
                        ) : (
                          <span>
                            {hasCheckIn && hasCheckOut
                              ? `${hotel.checkIn} ~ ${hotel.checkOut}`
                              : hasCheckIn
                                ? `入住 ${hotel.checkIn}`
                                : `退房 ${hotel.checkOut}`}
                          </span>
                        )}
                      </div>
                    )}

                    {(isEditable || hasAddress) && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span className="font-semibold">地址：</span>
                        <SchemeCPlaceholder
                          value={hotel.address}
                          placeholder="例：東京都中央區銀座 8-13-1"
                          isEditable={isEditable}
                          onValueChange={(val) => updateHotel(hotel.id, { address: val })}
                        />
                      </div>
                    )}
                  </div>
                )}

                {(isEditable || hasTrans) && (
                  <div className="flex items-start gap-1.5 text-xs text-stone-600 mt-2 pt-2 border-t border-stone-200/70">
                    <Train className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                    <span className="font-semibold shrink-0">交通方式：</span>
                    <SchemeCPlaceholder
                      value={hotel.trans}
                      placeholder="例：新橋站 1 號出口步行 4 分鐘"
                      isEditable={isEditable}
                      onValueChange={(val) => updateHotel(hotel.id, { trans: val })}
                    />
                  </div>
                )}

                {parseExpenseAmount(hotel.amount) > 0 && (
                  <div className="mt-2 inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                    <span>💰</span>
                    <span>
                      {formatCurrencyAmount(
                        parseExpenseAmount(hotel.amount),
                        normalizeCurrencyCode(hotel.currency)
                      )}
                    </span>
                    <span className="text-[10.5px] font-semibold text-emerald-600">
                      ({normalizeCurrencyCode(hotel.currency)})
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
