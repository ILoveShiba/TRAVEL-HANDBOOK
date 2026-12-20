import React from 'react';
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import {
  useAccordionSync,
  setAccordionExclusiveInGroup,
  notifyAccordionChange,
} from '../../services/pdfExport';

export interface DetailsAccordionProps {
  accordionId?: string;
  accordionGroup?: string;
  title: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  variant?: 'section' | 'day';
  rightActions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * 支援預設全收合與同層手風琴互斥展開的細節折疊卡片（方案 A 莫蘭迪石板藍配色）
 * 關鍵設計：始終保持 <details open> 避免瀏覽器 Shadow DOM 阻擋列印，
 * 改由 CSS `.accordion-collapsed` 在螢幕上隱藏內容，並在 `@media print` 強制 100% 展開。
 */
export const DetailsAccordion: React.FC<DetailsAccordionProps> = ({
  accordionId,
  accordionGroup,
  title,
  icon,
  badge,
  defaultOpen = false,
  variant = 'section',
  rightActions,
  children,
  className,
}) => {
  const [isOpen, setIsOpen] = useAccordionSync(
    defaultOpen,
    accordionId,
    accordionGroup
  );

  const handleSummaryClick = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    if (!isOpen && accordionGroup && accordionId) {
      // 同層手風琴互斥：開啟這一項時，同層其他項自動收合
      setAccordionExclusiveInGroup(accordionGroup, accordionId);
    } else {
      setIsOpen(!isOpen);
      notifyAccordionChange();
    }
  };

  return (
    <details
      open
      data-accordion-id={accordionId || ''}
      data-accordion-open={isOpen ? 'true' : 'false'}
      className={clsx(
        'transition-all print-accordion',
        variant === 'section'
          ? 'handbook-accordion-section bg-white border border-slate-300/90 rounded-xl shadow-2xs overflow-hidden mb-2'
          : clsx(
              'handbook-accordion-day bg-white border rounded-lg overflow-hidden mb-1.5',
              isOpen
                ? 'border-[#c86d51]/70 shadow-2xs'
                : 'border-amber-200/80'
            ),
        className
      )}
    >
      <summary
        onClick={handleSummaryClick}
        className={clsx(
          'cursor-pointer select-none flex items-center justify-between gap-2 transition-colors',
          variant === 'section'
            ? clsx(
                'px-3.5 py-2.5 text-white',
                isOpen
                  ? 'bg-[#334155] border-b border-slate-600/50'
                  : 'bg-[#3e4f63] hover:bg-[#334155]'
              )
            : clsx(
                'px-3 py-2 text-amber-950',
                isOpen
                  ? 'bg-amber-100/75 border-b border-amber-200/80 border-l-4 border-l-[#c86d51]'
                  : 'bg-amber-50/90 hover:bg-amber-100/60'
              )
        )}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {icon && (
            <span
              className={clsx(
                'shrink-0',
                variant === 'section' ? 'text-amber-300' : 'text-amber-700'
              )}
            >
              {icon}
            </span>
          )}
          <div
            className={clsx(
              'handbook-accordion-title font-bold truncate',
              variant === 'section'
                ? 'text-sm sm:text-[15px] text-white'
                : 'text-xs sm:text-sm text-amber-950'
            )}
          >
            {title}
          </div>
          {badge && <span className="shrink-0">{badge}</span>}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {rightActions && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="no-print flex items-center gap-1"
            >
              {rightActions}
            </div>
          )}
          <ChevronDown
            className={clsx(
              'w-4 h-4 transition-transform duration-200 no-print',
              variant === 'section' ? 'text-slate-200' : 'text-amber-700',
              isOpen && 'rotate-180'
            )}
          />
        </div>
      </summary>

      <div
        className={clsx(
          'accordion-content',
          !isOpen && 'accordion-collapsed',
          variant === 'section' ? 'p-3' : 'p-2.5 bg-white'
        )}
      >
        {children}
      </div>
    </details>
  );
};
