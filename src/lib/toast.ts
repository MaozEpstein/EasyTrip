import { create } from 'zustand';

/** A short message at the bottom of the screen, with an optional "undo". Replaces the browser's confirmation windows. */
export interface Toast {
  id: number;
  text: string;
  /** Label and action of the one button, usually "ביטול". */
  action?: { label: string; run: () => void };
}

interface ToastState {
  current: Toast | null;
  show: (text: string, action?: Toast['action'], ms?: number) => void;
  hide: (id?: number) => void;
}

let next = 1;
let timer: ReturnType<typeof setTimeout> | undefined;

export const useToast = create<ToastState>((set, get) => ({
  current: null,
  show: (text, action, ms = action ? 9000 : 4000) => {
    const id = next++;
    clearTimeout(timer);
    set({ current: { id, text, action } });
    timer = setTimeout(() => get().hide(id), ms);
  },
  hide: (id) => {
    if (id !== undefined && get().current?.id !== id) return;
    clearTimeout(timer);
    set({ current: null });
  },
}));

/** Shorthand for code outside components. */
export const toast = (text: string, action?: Toast['action'], ms?: number) => useToast.getState().show(text, action, ms);
