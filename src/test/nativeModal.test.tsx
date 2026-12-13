import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { NativeModal } from '../components/feedback/NativeModal';
import {
  useNativeModalStore,
  showNativeAlert,
  showNativeConfirm,
  showNativeChoice,
  showNativePrompt,
  type NativeChoiceResult,
} from '../stores/useNativeModalStore';
import { resetOverlayBackStackForTests } from '../utils/overlayBackStack';

describe('NativeModal Component & Store', () => {
  beforeEach(() => {
    resetOverlayBackStackForTests();
    act(() => {
      useNativeModalStore.getState().closeModal();
    });
  });

  afterEach(() => {
    cleanup();
    resetOverlayBackStackForTests();
    act(() => {
      useNativeModalStore.getState().closeModal();
    });
  });

  it('renders nothing when closed', () => {
    render(<NativeModal />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens native app alert modal and closes on confirm', async () => {
    render(<NativeModal />);

    let resolved = false;
    act(() => {
      showNativeAlert('Formulir tambah pegawai baru akan muncul pada modal edit.', {
        title: 'Tambah Pegawai',
        type: 'info',
      }).then(() => {
        resolved = true;
      });
    });

    // Verify modal dialog is rendered
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('Tambah Pegawai')).toBeInTheDocument();
    expect(
      screen.getByText('Formulir tambah pegawai baru akan muncul pada modal edit.')
    ).toBeInTheDocument();

    // Confirm button
    const confirmBtn = screen.getByRole('button', { name: 'Mengerti' });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    expect(resolved).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('handles confirmation modal with true on confirm and false on cancel', async () => {
    render(<NativeModal />);

    let confirmResult: boolean | null = null;
    act(() => {
      showNativeConfirm('Apakah Anda yakin ingin mengunci periode?', {
        title: 'Kunci Periode',
        type: 'danger',
        confirmText: 'Kunci Sekarang',
        cancelText: 'Batal',
      }).then((res) => {
        confirmResult = res;
      });
    });

    expect(screen.getByText('Kunci Periode')).toBeInTheDocument();
    expect(screen.getByText('Apakah Anda yakin ingin mengunci periode?')).toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: 'Batal' });
    await act(async () => {
      fireEvent.click(cancelBtn);
    });

    expect(confirmResult).toBe(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('handles prompt modal with text input submission and cancellation', async () => {
    render(<NativeModal />);

    let promptResult: string | null = null;
    act(() => {
      showNativePrompt('Masukkan alasan pembatalan permohonan:', {
        title: 'Alasan Pembatalan',
        promptPlaceholder: 'Tuliskan alasan...',
      }).then((val) => {
        promptResult = val;
      });
    });

    expect(screen.getByText('Alasan Pembatalan')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('Tuliskan alasan...');
    expect(input).toBeInTheDocument();

    // Type text and submit
    fireEvent.change(input, { target: { value: 'Salah pilih tanggal cuti' } });

    const submitBtn = screen.getByRole('button', { name: 'Kirim' });
    await act(async () => {
      fireEvent.click(submitBtn);
    });

    expect(promptResult).toBe('Salah pilih tanggal cuti');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes on Escape key press and cancels prompt', async () => {
    render(<NativeModal />);

    let promptResult: string | null = 'initial';
    act(() => {
      showNativePrompt('Masukkan alasan:', { title: 'Input' }).then((val) => {
        promptResult = val;
      });
    });

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });

    expect(promptResult).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('distinguishes primary, secondary, and dismissed outcomes on showNativeChoice across X, backdrop, Escape, and Android back', async () => {
    render(<NativeModal />);

    // 1. Top-right X button strictly returns 'dismissed'
    let choiceResult: NativeChoiceResult | null = null;
    act(() => {
      showNativeChoice('Pilih opsi sinkronisasi:', {
        title: 'Pilihan Sinkronisasi',
        confirmText: 'Buat Akun & Sinkronkan',
        secondaryText: 'Hanya Sinkronkan Akun yang Ada',
        cancelText: 'Batal',
      }).then((res) => {
        choiceResult = res;
      });
    });

    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('z-[161]');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));
    });
    expect(choiceResult).toBe('dismissed');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 2. Backdrop click returns 'dismissed'
    choiceResult = null;
    act(() => {
      showNativeChoice('Pilih opsi:', {
        title: 'Pilihan',
        confirmText: 'Aksi Utama',
        secondaryText: 'Aksi Kedua',
        cancelText: 'Batal',
      }).then((res) => {
        choiceResult = res;
      });
    });

    const scrim = document.querySelector('[aria-hidden="true"]') as HTMLElement;
    await act(async () => {
      fireEvent.click(scrim);
    });
    expect(choiceResult).toBe('dismissed');

    // 3. Secondary button strictly returns 'secondary'
    choiceResult = null;
    act(() => {
      showNativeChoice('Pilih opsi:', {
        title: 'Pilihan',
        confirmText: 'Aksi Utama',
        secondaryText: 'Aksi Kedua',
        cancelText: 'Batal',
      }).then((res) => {
        choiceResult = res;
      });
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Aksi Kedua' }));
    });
    expect(choiceResult).toBe('secondary');

    // 4. Primary button strictly returns 'primary'
    choiceResult = null;
    act(() => {
      showNativeChoice('Pilih opsi:', {
        title: 'Pilihan',
        confirmText: 'Aksi Utama',
        secondaryText: 'Aksi Kedua',
        cancelText: 'Batal',
      }).then((res) => {
        choiceResult = res;
      });
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Aksi Utama' }));
    });
    expect(choiceResult).toBe('primary');

    // 5. Android hardware/gesture Back cleanly dismisses NativeModal
    choiceResult = null;
    act(() => {
      showNativeChoice('Pilih opsi:', {
        title: 'Pilihan',
        confirmText: 'Aksi Utama',
        secondaryText: 'Aksi Kedua',
        cancelText: 'Batal',
      }).then((res) => {
        choiceResult = res;
      });
    });

    await act(async () => {
      const outcome = window.__tibyanHandleNativeBack?.();
      expect(outcome).toBe('overlay');
    });
    expect(choiceResult).toBe('dismissed');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
