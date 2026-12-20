import { useState, useEffect } from 'react';
import {
  collectOpenAccordionIds,
  setPdfPrintingInProgress,
} from './readProgress';

type AccordionCommandListener = (
  open: boolean,
  targetId?: string,
  exclusiveGroup?: string,
  restoreOpenSet?: Set<string>
) => void;
const commandListeners = new Set<AccordionCommandListener>();

type AccordionChangeListener = () => void;
const changeListeners = new Set<AccordionChangeListener>();

export const subscribeAccordionChange = (
  listener: AccordionChangeListener
): (() => void) => {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
};

export const notifyAccordionChange = (): void => {
  // 延遲至 React 完成最新 data-accordion-open DOM 更新後再通知監聽者保存
  const emit = () => {
    changeListeners.forEach((fn) => fn());
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(emit));
  } else {
    setTimeout(emit, 30);
  }
};

/**
 * 全域控制所有折疊面板展開或收合（供「全部展開 / 全部收合」與列印前呼叫）
 */
export const setAllAccordionsOpen = (open: boolean, notify = true): void => {
  commandListeners.forEach((fn) => fn(open));
  if (notify) notifyAccordionChange();
};

/**
 * 精準批次還原展開中的折疊面板 ID 清單（清單內的設為展開，其餘設為收合）
 */
export const restoreAccordionsByIds = (openIds: string[]): void => {
  const openSet = new Set(openIds || []);
  commandListeners.forEach((fn) => fn(false, undefined, undefined, openSet));
};

/**
 * 精準展開或收合指定 ID 的折疊面板
 */
export const setAccordionOpenById = (targetId: string, open: boolean): void => {
  if (!targetId) return;
  commandListeners.forEach((fn) => fn(open, targetId));
  notifyAccordionChange();
};

/**
 * 手風琴互斥展開：在同一個 exclusiveGroup 中只展開 activeId，其餘同層自動收合
 */
export const setAccordionExclusiveInGroup = (
  exclusiveGroup: string,
  activeId: string
): void => {
  if (!exclusiveGroup || !activeId) return;
  commandListeners.forEach((fn) => fn(true, activeId, exclusiveGroup));
  notifyAccordionChange();
};

export const useAccordionSync = (
  defaultOpen = false,
  accordionId?: string,
  accordionGroup?: string
): [boolean, (val: boolean) => void] => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  useEffect(() => {
    const handler: AccordionCommandListener = (
      open,
      targetId,
      exclusiveGroup,
      restoreOpenSet
    ) => {
      if (restoreOpenSet) {
        setIsOpen(Boolean(accordionId && restoreOpenSet.has(accordionId)));
        return;
      }
      if (exclusiveGroup) {
        if (accordionGroup === exclusiveGroup && accordionId) {
          setIsOpen(accordionId === targetId ? open : false);
        }
        return;
      }
      if (!targetId || (accordionId && targetId === accordionId)) {
        setIsOpen(open);
      }
    };
    commandListeners.add(handler);
    return () => {
      commandListeners.delete(handler);
    };
  }, [accordionId, accordionGroup]);

  return [isOpen, setIsOpen];
};

/**
 * 無痕列印與 PDF 匯出服務：
 * 1. 暫停寫入閱讀進度，避免臨時展開蓋掉使用者原本閱讀狀態
 * 2. 紀錄原本展開中的 ID 清單並全展開供列印
 * 3. 列印視窗關閉 (afterprint) 後精準恢復原本折疊狀態
 */
export const exportGuideToPdf = (): void => {
  const previousOpenIds = collectOpenAccordionIds(document);
  setPdfPrintingInProgress(true);
  setAllAccordionsOpen(true, false);

  let restored = false;
  const restoreStates = () => {
    if (restored) return;
    restored = true;
    restoreAccordionsByIds(previousOpenIds);
    setTimeout(() => {
      setPdfPrintingInProgress(false);
    }, 150);
    window.removeEventListener('afterprint', restoreStates);
  };

  window.addEventListener('afterprint', restoreStates, { once: true });

  requestAnimationFrame(() => {
    setTimeout(() => {
      window.print();
    }, 100);
  });
};
