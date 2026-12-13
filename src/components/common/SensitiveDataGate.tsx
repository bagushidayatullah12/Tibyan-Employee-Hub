import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import { useUIStore } from '@/stores/useUIStore';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { Button } from '@/components/ui';

export interface SensitiveDataGateProps {
  title?: string;
  description?: string;
  children: React.ReactNode;
}

/**
 * Optional local security gate for sensitive financial/personal views inside the native Android APK.
 * Transparently passes through on web browsers or when the user leaves Biometric Lock disabled.
 */
export const SensitiveDataGate: React.FC<SensitiveDataGateProps> = ({
  title = 'Dokumen Gaji Dilindungi Kunci Biometrik',
  description = 'Verifikasi sidik jari, wajah, atau PIN perangkat untuk menampilkan rincian slip gaji Anda.',
  children,
}) => {
  const { biometricLockEnabled } = useUIStore();
  const canUseBiometric = capacitorPushBridge.canUseNativeBiometric();
  const shouldGate = biometricLockEnabled && canUseBiometric;

  const [unlocked, setUnlocked] = useState<boolean>(!shouldGate);
  const [authenticating, setAuthenticating] = useState<boolean>(false);
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const promptedOnceRef = useRef(false);

  const handleUnlock = useCallback(async () => {
    setAuthenticating(true);
    setErrorReason(null);
    try {
      const res = await capacitorPushBridge.authenticateWithNativeBiometric(
        'Verifikasi Keamanan Slip Gaji',
        'Konfirmasi identitas Anda untuk melihat data penggajian'
      );
      if (res.authenticated) {
        setUnlocked(true);
      } else {
        setErrorReason(
          res.reason === 'no_device_lock'
            ? 'Aktifkan kunci layar/sidik jari pada pengaturan Android terlebih dahulu.'
            : 'Verifikasi biometrik dibatalkan atau belum berhasil. Silakan coba lagi.'
        );
      }
    } finally {
      setAuthenticating(false);
    }
  }, []);

  useEffect(() => {
    if (!shouldGate) {
      setUnlocked(true);
      return;
    }
    setUnlocked(false);
    if (!promptedOnceRef.current) {
      promptedOnceRef.current = true;
      void handleUnlock();
    }
  }, [shouldGate, handleUnlock]);

  if (!shouldGate || unlocked) {
    return <>{children}</>;
  }

  return (
    <div
      data-testid="sensitive-data-gate"
      className="rounded-[24px] border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] p-6 sm:p-10 text-center text-[var(--nx-ink)] space-y-4 my-4"
    >
      <div className="w-16 h-16 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] mx-auto flex items-center justify-center">
        <Lock className="w-7 h-7 text-[var(--nx-ink)]" />
      </div>

      <div className="space-y-1.5 max-w-md mx-auto">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
          <span>Proteksi Privasi Penggajian</span>
        </div>
        <h2 className="text-lg font-bold text-[var(--nx-ink)]">{title}</h2>
        <p className="text-xs text-[var(--nx-ink)] opacity-80 leading-relaxed">
          {description}
        </p>
      </div>

      {errorReason && (
        <p className="text-xs font-medium text-[var(--nx-ink)] bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-xl px-3 py-2 max-w-md mx-auto">
          {errorReason}
        </p>
      )}

      <div className="pt-1">
        <Button
          type="button"
          onClick={() => void handleUnlock()}
          disabled={authenticating}
          className="rounded-full gap-2"
        >
          <Fingerprint className="w-4 h-4" />
          <span>
            {authenticating
              ? 'Memeriksa Biometrik...'
              : 'Buka Kunci dengan Biometrik / PIN'}
          </span>
        </Button>
      </div>
    </div>
  );
};
