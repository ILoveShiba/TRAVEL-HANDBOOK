import React from 'react';
import { ShoppingBag, Trash2 } from 'lucide-react';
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

export interface ShoppingViewProps {
  isEditable: boolean;
  onTogglePurchased?: (id: string, purchased: boolean) => void;
}

export const ShoppingView: React.FC<ShoppingViewProps> = ({
  isEditable,
  onTogglePurchased,
}) => {
  const shopping = useGuideStore((s) => s.shopping);
  const appTheme = useGuideStore((s) => s.appTheme);
  const isLiterary = getHandbookThemeConfig(appTheme).isLiterary;
  const addShopping = useGuideStore((s) => s.addShopping);
  const updateShopping = useGuideStore((s) => s.updateShopping);
  const toggleShoppingPurchasedInPreview = useGuideStore(
    (s) => s.toggleShoppingPurchasedInPreview
  );
  const deleteShopping = useGuideStore((s) => s.deleteShopping);

  const handlePurchasedToggle = (id: string, checked: boolean) => {
    if (onTogglePurchased) {
      onTogglePurchased(id, checked);
      return;
    }
    if (isEditable) {
      updateShopping(id, { purchased: checked });
    } else {
      toggleShoppingPurchasedInPreview(id, checked);
    }
  };

  const visibleShopping = isEditable
    ? shopping
    : shopping.filter((item) =>
        Boolean((item.cat && item.cat.trim()) || (item.desc && item.desc.trim()))
      );

  if (!isEditable && visibleShopping.length === 0) {
    return null;
  }

  const hasAnyAmount = visibleShopping.some((item) => parseExpenseAmount(item.amount) > 0);

  return (
    <div id="preview-sync-shopping" className="rounded-2xl transition-all duration-200">
      <DetailsAccordion
        accordionId="sync-shopping"
        accordionGroup="preview-section"
        title={`必買伴手禮與採買清單 (${visibleShopping.length})`}
        icon={<ShoppingBag className="w-5 h-5" />}
        defaultOpen={false}
        rightActions={
          isEditable ? (
            <Button size="sm" variant="primary" onClick={addShopping}>
              ➕ 新增列
            </Button>
          ) : undefined
        }
      >
        {isLiterary ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr
                  style={{
                    background: 'var(--ht-table-th-bg)',
                    color: 'var(--ht-table-th-ink)',
                    borderBottom: '1.5px solid var(--ht-border)',
                  }}
                >
                  <th className="py-2 px-2.5 font-bold whitespace-nowrap w-[124px]">
                    已購買請打勾
                  </th>
                  <th className="py-2 px-2.5 font-bold w-1/3">品項</th>
                  <th className="py-2 px-2.5 font-bold">備註</th>
                  {hasAnyAmount && (
                    <th className="py-2 px-2.5 font-bold text-right whitespace-nowrap">
                      金額
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {visibleShopping.map((item) => {
                  const amt = parseExpenseAmount(item.amount);
                  const curr = normalizeCurrencyCode(item.currency);
                  const isPurchased = Boolean(item.purchased);
                  return (
                    <tr
                      key={item.id}
                      className="print-break-inside-avoid transition-colors"
                      style={{
                        borderBottom: '1px solid var(--ht-border-soft)',
                      }}
                    >
                      <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handlePurchasedToggle(item.id, !isPurchased)}
                          aria-pressed={isPurchased}
                          aria-label={isPurchased ? '已購買' : '未購買'}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[12px] font-bold cursor-pointer select-none transition-opacity hover:opacity-85 whitespace-nowrap"
                          style={
                            isPurchased
                              ? {
                                  color: 'var(--ht-badge-ok-text)',
                                  background: 'var(--ht-badge-ok-bg)',
                                  border: '1px solid var(--ht-badge-ok-border)',
                                }
                              : {
                                  color: 'var(--ht-badge-todo-text)',
                                  background: 'var(--ht-badge-todo-bg)',
                                  border: '1px solid var(--ht-badge-todo-border)',
                                }
                          }
                        >
                          <span>{isPurchased ? '☑ 已購買' : '☐ 未購買'}</span>
                        </button>
                      </td>
                      <td
                        className="py-2.5 px-2.5 align-middle font-bold"
                        style={{ color: 'var(--ht-ink-strong)' }}
                      >
                        <SchemeCPlaceholder
                          value={item.cat}
                          placeholder="例：合利他命 EX Plus"
                          isEditable={isEditable}
                          onValueChange={(val) => updateShopping(item.id, { cat: val })}
                        />
                      </td>
                      <td
                        className="py-2.5 px-2.5 align-middle"
                        style={{ color: 'var(--ht-ink)' }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <SchemeCPlaceholder
                            value={item.desc}
                            placeholder="例：松本清或大國藥妝，滿 5,500 日圓出示護照免稅 10%"
                            isEditable={isEditable}
                            multiline
                            onValueChange={(val) => updateShopping(item.id, { desc: val })}
                          />
                          {isEditable && (
                            <button
                              type="button"
                              onClick={() => deleteShopping(item.id)}
                              className="text-red-500 hover:text-red-700 p-1 rounded shrink-0 no-print"
                              title="刪除此列"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      {hasAnyAmount && (
                        <td
                          className="py-2.5 px-2.5 align-middle text-right whitespace-nowrap font-semibold"
                          style={{ color: 'var(--ht-ink-strong)' }}
                        >
                          {amt > 0 ? formatCurrencyAmount(amt, curr) : '-'}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-stone-100 text-stone-700 border-b border-stone-200">
                <th className="py-2 px-2.5 font-bold text-center border-r border-stone-200 whitespace-nowrap w-[112px]">
                  已購買請打勾
                </th>
                <th className="py-2 px-3 font-bold w-1/3 border-r border-stone-200">
                  類別 / 採買品項
                </th>
                <th className="py-2 px-3 font-bold">建議地點與提醒</th>
                {hasAnyAmount && (
                  <th className="py-2 px-3 font-bold text-right border-l border-stone-200 whitespace-nowrap">
                    金額
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 bg-white">
              {visibleShopping.map((item) => {
                const amt = parseExpenseAmount(item.amount);
                const curr = normalizeCurrencyCode(item.currency);
                const isPurchased = Boolean(item.purchased);
                return (
                  <tr
                    key={item.id}
                    className={`print-break-inside-avoid ${
                      isPurchased ? 'bg-emerald-50/40 hover:bg-emerald-50/70' : 'hover:bg-stone-50/70'
                    }`}
                  >
                    <td className="py-2 px-2.5 align-middle text-center border-r border-stone-200 whitespace-nowrap">
                      <label
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold cursor-pointer select-none transition-colors ${
                          isPurchased
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200/80'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200/80'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isPurchased}
                          onChange={(e) => handlePurchasedToggle(item.id, e.target.checked)}
                          aria-label="已購買請打勾"
                          className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer"
                        />
                        <span>{isPurchased ? '已購買' : '未購買'}</span>
                      </label>
                    </td>
                    <td className="py-2 px-3 align-top font-semibold text-stone-800 border-r border-stone-200">
                      <SchemeCPlaceholder
                        value={item.cat}
                        placeholder="例：合利他命 EX Plus"
                        isEditable={isEditable}
                        onValueChange={(val) => updateShopping(item.id, { cat: val })}
                      />
                    </td>
                    <td className="py-2 px-3 align-top text-stone-600">
                      <div className="flex items-start justify-between gap-2">
                        <SchemeCPlaceholder
                          value={item.desc}
                          placeholder="例：松本清或大國藥妝，滿 5,500 日圓出示護照免稅 10%"
                          isEditable={isEditable}
                          multiline
                          onValueChange={(val) => updateShopping(item.id, { desc: val })}
                        />
                        {isEditable && (
                          <button
                            type="button"
                            onClick={() => deleteShopping(item.id)}
                            className="text-red-500 hover:text-red-700 p-1 rounded shrink-0 no-print"
                            title="刪除此列"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    {hasAnyAmount && (
                      <td className="py-2 px-3 align-top text-right whitespace-nowrap font-bold text-emerald-800 border-l border-stone-200">
                        {amt > 0 ? `${formatCurrencyAmount(amt, curr)} (${curr})` : '-'}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </DetailsAccordion>
    </div>
  );
};
