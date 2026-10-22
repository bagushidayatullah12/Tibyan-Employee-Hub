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
    <div className="fixed bottom-16 md:bottom-6 right-4 left-4 md:left-auto md:w-96 z-50 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="p-4 rounded-2xl bg-surface dark:bg-surface-dark border border-primary/30 shadow-2xl backdrop-blur-xl flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center shrink-0 shadow-md">
            <Sparkles className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-appText dark:text-appText-dark">
              Pembaruan Aplikasi Tersedia
            </h4>
            <p className="text-[10px] text-appText-muted dark:text-appText-darkMuted leading-tight">
              Versi terbaru siap digunakan.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => applyPwaUpdate(updateState.registration)}
            className="btn-primary text-[11px] px-3 py-1.5 flex items-center gap-1 shadow-sm font-bold"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Perbarui</span>
          </button>
          <button
            onClick={() => setDismissed(true)}
            className="p-1.5 rounded-lg text-appText-muted hover:bg-black/5 dark:hover:bg-white/5"
            title="Tutup pemberitahuan"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
