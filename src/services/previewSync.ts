import { useEffect } from 'react';
import { setAllAccordionsOpen, setAccordionOpenById } from './pdfExport';

/**
 * 依左側編輯區塊的 syncId 展開右側即時預覽對應的折疊區塊
 */
function expandPreviewAccordionForSyncId(syncId: string, targetEl: HTMLElement | null): void {
  if (syncId === 'sync-flights' || syncId.startsWith('sync-flight-')) {
    setAccordionOpenById('sync-flights', true);
  } else if (syncId === 'sync-hotels' || syncId.startsWith('sync-hotel-')) {
    setAccordionOpenById('sync-hotels', true);
  } else if (syncId === 'sync-days') {
    setAccordionOpenById('sync-days', true);
  } else if (syncId.startsWith('sync-day-')) {
    setAccordionOpenById('sync-days', true);
    setAccordionOpenById(syncId, true);
  } else if (syncId.startsWith('sync-spot-')) {
    setAccordionOpenById('sync-days', true);
    const parentDayWrapper = targetEl?.closest<HTMLElement>('[id^="preview-sync-day-"]');
    if (parentDayWrapper) {
      const daySyncId = parentDayWrapper.id.replace(/^preview-/, '');
      setAccordionOpenById(daySyncId, true);
    }
  } else if (syncId === 'sync-shopping') {
    setAccordionOpenById('sync-shopping', true);
  } else if (syncId === 'sync-extras') {
    setAccordionOpenById('sync-extras', true);
  } else if (syncId === 'sync-notes') {
    setAccordionOpenById('sync-notes', true);
  }
}

/**
 * 將右側預覽面板捲動對齊至指定的 data-sync-id 目標並顯示高亮提示
 * @param autoExpand 預設 true：編輯／點擊左欄該章節時，自動同步展開右欄對應的該章節
 */
export function scrollPreviewToSyncId(
  syncId: string,
  highlight = true,
  autoExpand = true
): void {
  const guidePanel = document.getElementById('guide-scroll-viewport');
  const targetEl =
    document.getElementById(`preview-${syncId}`) ||
    (syncId === 'sync-companions' ? document.getElementById('preview-sync-hero') : null);
  if (!guidePanel || !targetEl) return;

  if (autoExpand) {
    expandPreviewAccordionForSyncId(syncId, targetEl);
  }

  requestAnimationFrame(() => {
    const panelRect = guidePanel.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    const offsetInsidePanel = targetRect.top - panelRect.top + guidePanel.scrollTop - 16;

    guidePanel.scrollTo({
      top: Math.max(0, offsetInsidePanel),
      behavior: 'smooth',
    });

    if (highlight) {
      document.querySelectorAll('.sync-highlight-active').forEach((el) => {
        el.classList.remove('sync-highlight-active', 'ring-2', 'ring-amber-500');
      });
      targetEl.classList.add('sync-highlight-active', 'ring-2', 'ring-amber-500');
    }
  });
}

/**
 * 雙欄同步對應 Hook：
 * 1. 初次進入產生器時，右側預覽預設全部收合 (setAllAccordionsOpen(false))
 * 2. 監聽左欄 (#studio-panel) 的 focusin / input / click 事件：
 *    - 同步更新目前正在編輯的章節外框提示 (onActiveSectionChange)
 *    - 自動同步展開右欄對應的那一章並平滑捲動對齊
 * 3. 被動視窗捲動時僅平滑跟隨，不會強行展開已收合的預覽章節
 */
export function usePreviewSync(
  activeView: 'hub' | 'generator',
  onActiveSectionChange?: (sectionId: string) => void
): void {
  useEffect(() => {
    if (activeView !== 'generator') return;

    // 進入編輯模式時，右側即時預覽預設全部收合
    setAllAccordionsOpen(false);

    let isUserInteractingWithForm = false;
    let interactionTimeout: number | undefined;

    const handleFormInteraction = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const sectionNode = target.closest<HTMLElement>('details[id^="studio-sec-"]');
      if (sectionNode?.id && onActiveSectionChange) {
        onActiveSectionChange(sectionNode.id);
      }

      const syncNode = target.closest<HTMLElement>('[data-sync-id]');
      if (!syncNode) return;

      const syncId = syncNode.getAttribute('data-sync-id');
      if (syncId) {
        isUserInteractingWithForm = true;
        window.clearTimeout(interactionTimeout);
        interactionTimeout = window.setTimeout(() => {
          isUserInteractingWithForm = false;
        }, 900);

        // 若是點擊已展開章節的 summary 要將它收合，不強行展開右欄；其餘編輯／展開操作自動展開右欄對應章節
        const clickedSummary = target.closest('summary');
        const parentSection = clickedSummary?.closest('details[data-sync-section]') as HTMLDetailsElement | null;
        const isClosingSection = Boolean(parentSection && parentSection.open && e.type === 'click');

        scrollPreviewToSyncId(syncId, true, !isClosingSection);
      }
    };

    const handleWindowScroll = () => {
      if (isUserInteractingWithForm) return;
      const studioPanel = document.getElementById('studio-panel');
      if (!studioPanel) return;

      const stickyHeaderHeight =
        document.getElementById('sticky-top-header')?.getBoundingClientRect().height || 110;
      const anchorLineY = stickyHeaderHeight + 50;

      const syncBlocks = Array.from(
        studioPanel.querySelectorAll<HTMLElement>('[data-sync-section]')
      );
      let activeBlock: HTMLElement | null = null;

      for (const block of syncBlocks) {
        const rect = block.getBoundingClientRect();
        if (rect.top <= anchorLineY + 60 && rect.bottom >= anchorLineY - 20) {
          activeBlock = block;
          break;
        }
      }

      if (activeBlock) {
        const syncId = activeBlock.getAttribute('data-sync-id');
        if (syncId) {
          scrollPreviewToSyncId(syncId, false, false);
        }
      }
    };

    const studioPanel = document.getElementById('studio-panel');
    studioPanel?.addEventListener('focusin', handleFormInteraction);
    studioPanel?.addEventListener('input', handleFormInteraction);
    studioPanel?.addEventListener('click', handleFormInteraction);
    window.addEventListener('scroll', handleWindowScroll, { passive: true });

    return () => {
      studioPanel?.removeEventListener('focusin', handleFormInteraction);
      studioPanel?.removeEventListener('input', handleFormInteraction);
      studioPanel?.removeEventListener('click', handleFormInteraction);
      window.removeEventListener('scroll', handleWindowScroll);
      window.clearTimeout(interactionTimeout);
    };
  }, [activeView, onActiveSectionChange]);
}
