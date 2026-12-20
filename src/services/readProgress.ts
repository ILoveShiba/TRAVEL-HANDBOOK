/**
 * 唯讀手冊閱讀進度記憶服務（純本機 localStorage，各裝置與各登入帳號完全獨立隔離）
 * - 記錄展開中的折疊區塊 ID 清單 (openIds) 與捲動位置 (scrollY)
 * - 不上傳 Firebase 雲端，避免多使用者翻閱同一手冊時互相干擾
 */

export interface ReadOnlyProgress {
  openIds: string[];
  scrollY: number;
  updatedAt: number;
}

let pdfPrintingActive = false;

export function setPdfPrintingInProgress(active: boolean): void {
  pdfPrintingActive = active;
}

export function isPdfPrintingInProgress(): boolean {
  return pdfPrintingActive;
}

export function buildPublicReadProgressKey(shareId: string): string {
  return `travel_readonly_progress_pub_${encodeURIComponent((shareId || '').trim())}`;
}

export function buildModalReadProgressKey(userId: string, projectId: string): string {
  const safeUser = encodeURIComponent((userId || 'anon').trim());
  const safeProj = encodeURIComponent((projectId || 'default').trim());
  return `travel_readonly_progress_modal_${safeUser}_${safeProj}`;
}

export function loadReadProgress(storageKey: string): ReadOnlyProgress | null {
  if (!storageKey) return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.openIds)) return null;
    return {
      openIds: parsed.openIds.filter((id: unknown) => typeof id === 'string' && id.trim() !== ''),
      scrollY: typeof parsed.scrollY === 'number' && !isNaN(parsed.scrollY) ? Math.max(0, parsed.scrollY) : 0,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveReadProgress(
  storageKey: string,
  openIds: string[],
  scrollY: number
): void {
  if (!storageKey || pdfPrintingActive) return;
  try {
    const payload: ReadOnlyProgress = {
      openIds: Array.from(new Set(openIds.filter((id) => Boolean(id && id.trim())))),
      scrollY: Math.max(0, Math.round(scrollY || 0)),
      updatedAt: Date.now(),
    };
    localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {}
}

export function collectOpenAccordionIds(container?: ParentNode | null): string[] {
  const root = container || (typeof document !== 'undefined' ? document : null);
  if (!root) return [];
  const openEls = Array.from(
    root.querySelectorAll<HTMLElement>('[data-accordion-id][data-accordion-open="true"]')
  );
  return openEls
    .map((el) => (el.getAttribute('data-accordion-id') || '').trim())
    .filter(Boolean);
}
