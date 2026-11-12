// src/components/feedback/PwaUpdateToast.tsx
// Non-intrusive banner prompting users to apply newly downloaded PWA updates

import React, { useState, useEffect } from 'react';
import { Sparkles, RefreshCw, X } from 'lucide-react';
import { onPwaUpdateAvailable, applyPwaUpdate, PWAUpdateState } from '@/utils/pwaRegistrar';

export const PwaUpdateToast: React.FC = () => {
  const [updateState, setUpdateState] = useState<PWAUpdateState>({
    hasUpdate: false,
    registration: null,
  });
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const unsubscribe = onPwaUpdateAvailable((state) => {
      setUpdateState(state);
      setDismissed(false);
    });
    return unsubscribe;
  }, []);

  if (!updateState.hasUpdate || dismissed) {
    return null;
  }

  return (
    <div
      data-testid="pwa-update-toast"
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 end-4 start-4 md:start-auto md:w-[400px] z-50 animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="p-4 rounded-[20px] bg-[var(--nx-ink)] text-[var(--nx-on-ink)] shadow-[var(--nx-shadow-menu)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-white/15 text-[var(--nx-gold)] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-medium leading-tight">
              Pembaruan Aplikasi Tersedia
            </h4>
            <p className="text-xs opacity-80 leading-tight mt-0.5">
              Versi terbaru siap digunakan.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => applyPwaUpdate(updateState.registration)}
            className="h-9 px-4 rounded-full bg-[var(--nx-on-ink)] text-[var(--nx-ink)] text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Perbarui</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="w-9 h-9 rounded-full inline-flex items-center justify-center opacity-75 hover:opacity-100 hover:bg-white/10 transition-colors cursor-pointer"
            title="Tutup pemberitahuan"
            aria-label="Tutup pemberitahuan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
