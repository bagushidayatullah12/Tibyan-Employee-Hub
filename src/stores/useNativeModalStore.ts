// src/stores/useNativeModalStore.ts
// Native App Modal Store for PWA Tibyan Employee Hub (Replaces browser popups: alert, confirm, prompt)

import { create } from 'zustand';

export type NativeModalType = 'info' | 'success' | 'warning' | 'danger' | 'confirm' | 'prompt';

export interface NativeModalOptions {
  title?: string;
  message: string;
  type?: NativeModalType;
  confirmText?: string;
  cancelText?: string;
  promptPlaceholder?: string;
  promptDefaultValue?: string;
  promptRequired?: boolean;
}

interface NativeModalState {
  isOpen: boolean;
  options: NativeModalOptions | null;
  resolver: ((value: unknown) => void) | null;
  openModal: (options: NativeModalOptions, resolver: (val: unknown) => void) => void;
  closeModal: () => void;
  handleConfirm: (inputValue?: string) => void;
  handleCancel: () => void;
}

export const useNativeModalStore = create<NativeModalState>((set, get) => ({
  isOpen: false,
  options: null,
  resolver: null,

  openModal: (options, resolver) => {
    set({
      isOpen: true,
      options,
      resolver,
    });
  },

  closeModal: () => {
    set({
      isOpen: false,
      options: null,
      resolver: null,
    });
  },

  handleConfirm: (inputValue) => {
    const { resolver, options } = get();
    if (resolver) {
      if (options?.type === 'prompt') {
        resolver(inputValue ?? '');
      } else if (options?.type === 'confirm' || options?.type === 'warning' || options?.type === 'danger') {
        resolver(true);
      } else {
        resolver(true);
      }
    }
    set({ isOpen: false, options: null, resolver: null });
  },

  handleCancel: () => {
    const { resolver, options } = get();
    if (resolver) {
      if (options?.type === 'prompt') {
        resolver(null);
      } else {
        resolver(false);
      }
    }
    set({ isOpen: false, options: null, resolver: null });
  },
}));

/**
 * Native App Modal Helpers
 */

/** Show an accessible native app alert modal */
export function showNativeAlert(
  message: string,
  options?: Partial<Omit<NativeModalOptions, 'message'>>
): Promise<void> {
  return new Promise((resolve) => {
    useNativeModalStore.getState().openModal(
      {
        title: options?.title || 'Informasi',
        message,
        type: options?.type || 'info',
        confirmText: options?.confirmText || 'Mengerti',
        ...options,
      },
      () => resolve()
    );
  });
}

/** Show an accessible native app confirmation modal (returns true if confirmed, false if cancelled) */
export function showNativeConfirm(
  message: string,
  options?: Partial<Omit<NativeModalOptions, 'message'>>
): Promise<boolean> {
  return new Promise((resolve) => {
    useNativeModalStore.getState().openModal(
      {
        title: options?.title || 'Konfirmasi Tindakan',
        message,
        type: options?.type || 'confirm',
        confirmText: options?.confirmText || 'Lanjutkan',
        cancelText: options?.cancelText || 'Batal',
        ...options,
      },
      (res: unknown) => resolve(Boolean(res))
    );
  });
}

/** Show an accessible native app prompt modal with input field (returns input value string or null if cancelled) */
export function showNativePrompt(
  message: string,
  options?: Partial<Omit<NativeModalOptions, 'message'>>
): Promise<string | null> {
  return new Promise((resolve) => {
    useNativeModalStore.getState().openModal(
      {
        title: options?.title || 'Input Diperlukan',
        message,
        type: 'prompt',
        confirmText: options?.confirmText || 'Kirim',
        cancelText: options?.cancelText || 'Batal',
        promptPlaceholder: options?.promptPlaceholder || 'Tuliskan tanggapan Anda...',
        promptDefaultValue: options?.promptDefaultValue || '',
        promptRequired: options?.promptRequired ?? true,
        ...options,
      },
      (res: unknown) => resolve(typeof res === 'string' ? res : null)
    );
  });
}

export const nativeModal = {
  alert: showNativeAlert,
  confirm: showNativeConfirm,
  prompt: showNativePrompt,
};
