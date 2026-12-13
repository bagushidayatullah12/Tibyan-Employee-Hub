// src/stores/useNativeModalStore.ts
// Native App Modal Store for PWA Tibyan Employee Hub (Replaces browser popups: alert, confirm, prompt)

import { create } from 'zustand';

export type NativeModalType =
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'confirm'
  | 'choice'
  | 'prompt';

export type NativeChoiceResult = 'primary' | 'secondary' | 'dismissed';

export interface NativeModalOptions {
  title?: string;
  message: string;
  type?: NativeModalType;
  confirmText?: string;
  secondaryText?: string;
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
  handleSecondary: () => void;
  handleCancel: () => void;
}

function resolveDismissedValue(type?: NativeModalType): unknown {
  if (type === 'prompt') return null;
  if (type === 'choice') return 'dismissed';
  return false;
}

export const useNativeModalStore = create<NativeModalState>((set, get) => ({
  isOpen: false,
  options: null,
  resolver: null,

  openModal: (options, resolver) => {
    const { resolver: prevResolver, options: prevOptions } = get();
    if (prevResolver) {
      prevResolver(resolveDismissedValue(prevOptions?.type));
    }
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
    set({ isOpen: false, options: null, resolver: null });
    if (resolver) {
      if (options?.type === 'prompt') {
        resolver(inputValue ?? '');
      } else if (options?.type === 'choice') {
        resolver('primary');
      } else {
        resolver(true);
      }
    }
  },

  handleSecondary: () => {
    const { resolver, options } = get();
    set({ isOpen: false, options: null, resolver: null });
    if (resolver) {
      if (options?.type === 'choice') {
        resolver('secondary');
      } else {
        resolver(false);
      }
    }
  },

  handleCancel: () => {
    const { resolver, options } = get();
    set({ isOpen: false, options: null, resolver: null });
    if (resolver) {
      resolver(resolveDismissedValue(options?.type));
    }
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

/** Show an accessible 3-way action modal distinguishing primary action, secondary action, and explicit dismiss/cancel */
export function showNativeChoice(
  message: string,
  options?: Partial<Omit<NativeModalOptions, 'message' | 'type'>>
): Promise<NativeChoiceResult> {
  return new Promise((resolve) => {
    useNativeModalStore.getState().openModal(
      {
        title: options?.title || 'Pilih Tindakan',
        message,
        type: 'choice',
        confirmText: options?.confirmText || 'Lanjutkan',
        secondaryText: options?.secondaryText,
        cancelText: options?.cancelText || 'Batal',
        ...options,
      },
      (res: unknown) => {
        if (res === 'primary' || res === 'secondary') {
          resolve(res);
        } else {
          resolve('dismissed');
        }
      }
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
  choice: showNativeChoice,
  prompt: showNativePrompt,
};
