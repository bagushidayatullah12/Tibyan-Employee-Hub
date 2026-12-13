// [Prinsip: 19. Empathy Map] & [Prinsip: 16. Qualitative Research] - Bahasa pemulihan rute yang tenang dan pelaporan konteks opsional.

import { useState } from 'react';
import { useRouteError, isRouteErrorResponse, useNavigate } from 'react-router-dom';
import { AlertTriangle, RotateCcw, Home, Send, CheckCircle2 } from 'lucide-react';
import { uxTelemetryService } from '../../services/uxTelemetryService';

interface RouteErrorFallbackProps {
  error?: unknown;
}

export function RouteErrorFallback({ error: propError }: RouteErrorFallbackProps = {}) {
  const navigate = useNavigate();
  const [note, setNote] = useState('');
  const [noteSent, setNoteSent] = useState(false);

  let routerError: unknown;
  try {
    routerError = useRouteError();
  } catch {
    routerError = null;
  }

  const error = propError || routerError;

  let errorMessage = 'Terjadi kesalahan tidak terduga pada sistem aplikasi.';
  let statusCode = 500;

  if (isRouteErrorResponse(error)) {
    statusCode = error.status;
    errorMessage = error.data?.message || error.statusText || 'Halaman atau sumber daya tidak ditemukan.';
  } else if (error instanceof Error) {
    errorMessage = error.message;
  }

  const handleSendNote = () => {
    if (!note.trim()) return;
    uxTelemetryService.recordQualitativeFeedback({
      source: 'route_error',
      category: `route_${statusCode}`,
      narrative: note,
    });
    setNoteSent(true);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--nx-canvas)] text-[var(--nx-ink)] p-4 sm:p-6">
      <div className="max-w-md w-full rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-6 sm:p-8 text-center space-y-5 text-[var(--nx-ink)]">
        <div className="text-[var(--nx-ink)] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-10 h-10 stroke-[1.5]" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <span className="nx-eyebrow inline-flex items-center">
            Kode Status {statusCode}
          </span>
          <h1 className="nx-display-title text-[var(--nx-ink)]">
            Kendala Antarmuka Aplikasi
          </h1>
          <p className="nx-page-subtitle">
            Tenang, sesi kerja Anda aman. Sistem mendeteksi kendala tampilan sesaat pada halaman ini. Silakan muat ulang atau kembali ke beranda.
          </p>
        </div>

        {errorMessage && (
          <div className="text-xs bg-[var(--nx-field)] p-3.5 rounded-[16px] text-start font-mono overflow-auto max-h-28 text-[var(--nx-ink)] border border-[var(--nx-hairline)]">
            {errorMessage}
          </div>
        )}

        {noteSent ? (
          <div className="flex items-center justify-center gap-2 text-xs font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[16px] p-3">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Catatan kendala berhasil direkam. Terima kasih!</span>
          </div>
        ) : (
          <div className="text-start space-y-1.5">
            <label htmlFor="route-error-note" className="block text-xs font-semibold text-[var(--nx-ink)]">
              Ceritakan kendala singkat (opsional)
            </label>
            <div className="flex gap-2">
              <input
                id="route-error-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Mis. gagal membuka detail data saat mengklik..."
                className="flex-1 min-h-[44px] px-3.5 rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/50"
              />
              <button
                type="button"
                onClick={handleSendNote}
                disabled={!note.trim()}
                aria-label="Kirim catatan kendala rute"
                className="min-w-[44px] min-h-[44px] px-3 rounded-[14px] border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] text-[var(--nx-ink)] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex-1 h-10 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] text-[13px] sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Muat Ulang Halaman</span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigate('/', { replace: true });
              window.location.reload();
            }}
            className="flex-1 h-10 px-4 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] active:scale-[0.98] transition-[transform,background-color] text-[13px] sm:text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            <span>Ke Beranda</span>
          </button>
        </div>
      </div>
    </div>
  );
}
