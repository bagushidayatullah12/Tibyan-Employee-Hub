import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { NativeModal } from '../components/feedback/NativeModal';
import {
  useNativeModalStore,
  showNativeAlert,
  showNativeConfirm,
  showNativePrompt,
} from '../stores/useNativeModalStore';

describe('NativeModal Component & Store', () => {
  beforeEach(() => {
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
});
