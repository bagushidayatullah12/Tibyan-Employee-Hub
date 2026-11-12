import { useRouteError, isRouteErrorResponse, useNavigate } from 'react-router-dom';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

interface RouteErrorFallbackProps {
  error?: unknown;
}

export function RouteErrorFallback({ error: propError }: RouteErrorFallbackProps = {}) {
  const navigate = useNavigate();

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

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--nx-canvas)] text-[var(--nx-text)] p-4 sm:p-6">
      <div className="max-w-md w-full rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-6 sm:p-8 text-center space-y-5">
        <div className="w-24 h-24 rounded-full bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-9 h-9 stroke-[1.5]" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] text-xs font-medium">
            Kode Status {statusCode}
          </span>
          <h1 className="text-2xl [font-weight:var(--nx-display-weight,300)] tracking-tight text-[var(--nx-text)]">
            Kendala Antarmuka Aplikasi
          </h1>
          <p className="text-[15px] text-[var(--nx-text-2)] leading-relaxed">
            Sistem mendeteksi kendala pada rendering komponen ini. Anda dapat mencoba memuat ulang atau kembali ke beranda.
          </p>
        </div>

        {errorMessage && (
          <div className="text-xs bg-[var(--nx-field)] p-3.5 rounded-[16px] text-start font-mono overflow-auto max-h-28 text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
            {errorMessage}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex-1 h-12 px-5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Muat Ulang Halaman</span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigate('/', { replace: true });
              window.location.reload();
            }}
            className="flex-1 h-12 px-5 rounded-full bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Ke Beranda</span>
          </button>
        </div>
      </div>
    </div>
  );
}
