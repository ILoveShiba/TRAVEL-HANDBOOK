import { create } from 'zustand';

export interface AppDialogOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface QueuedDialog {
  id: number;
  kind: 'alert' | 'confirm';
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (result: boolean) => void;
}

interface DialogState {
  queue: QueuedDialog[];
  enqueue: (dialog: Omit<QueuedDialog, 'id'>) => void;
  resolveTop: (result: boolean) => void;
}

let nextDialogId = 1;

export const useDialogStore = create<DialogState>()((set, get) => ({
  queue: [],
  enqueue: (dialog) => {
    set((state) => ({
      queue: [...state.queue, { ...dialog, id: nextDialogId++ }],
    }));
  },
  resolveTop: (result) => {
    const current = get().queue[0];
    if (!current) return;
    set((state) => ({ queue: state.queue.slice(1) }));
    try {
      current.resolve(result);
    } catch {}
  },
}));

/**
 * 站內風格通知彈窗（取代瀏覽器原生 window.alert）
 */
export function showAppAlert(
  message: string,
  options?: Pick<AppDialogOptions, 'title' | 'confirmLabel' | 'danger'>
): Promise<void> {
  return new Promise((resolve) => {
    useDialogStore.getState().enqueue({
      kind: 'alert',
      title: options?.title || '系統提示',
      message: String(message || ''),
      confirmLabel: options?.confirmLabel || '我知道了',
      cancelLabel: '',
      danger: Boolean(options?.danger),
      resolve: () => resolve(),
    });
  });
}

/**
 * 站內風格確認彈窗（取代瀏覽器原生 window.confirm）
 */
export function showAppConfirm(
  message: string,
  options?: AppDialogOptions
): Promise<boolean> {
  return new Promise((resolve) => {
    useDialogStore.getState().enqueue({
      kind: 'confirm',
      title: options?.title || '請確認操作',
      message: String(message || ''),
      confirmLabel: options?.confirmLabel || '確定',
      cancelLabel: options?.cancelLabel || '取消',
      danger: Boolean(options?.danger),
      resolve,
    });
  });
}
