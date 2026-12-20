import React from 'react';
import { useGuideStore } from '../../store/useGuideStore';
import {
  collectGuideExpenses,
  collectUnpurchasedShoppingItems,
} from '../../services/exchangeRates';
import { ExpenseStatsBoard } from '../common/ExpenseStatsBoard';

export const ExpenseStatsSection: React.FC<{
  isActive?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}> = ({ isActive = false, isOpen = false, onToggleOpen }) => {
  const tripType = useGuideStore((s) => s.tripType) || 'international';
  const flights = useGuideStore((s) => s.flights);
  const hotels = useGuideStore((s) => s.hotels);
  const shopping = useGuideStore((s) => s.shopping);
  const docs = useGuideStore((s) => s.docs);

  const count = collectGuideExpenses({ tripType, flights, hotels, shopping, docs }).length;
  const todoCount = collectUnpurchasedShoppingItems({ shopping }).length;

  return (
    <details
      id="studio-sec-9"
      open={isOpen}
      data-sync-section
      data-sync-id="sync-expenses"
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
            費用預算統計與圓餅圖
          </div>
          {count > 0 && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-amber-200 shrink-0">
              已計 {count} 筆
            </span>
          )}
          {todoCount > 0 && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-100 shrink-0">
              待買 {todoCount} 筆
            </span>
          )}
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
        <ExpenseStatsBoard persistPreferences={true} />
      </div>
    </details>
  );
};
