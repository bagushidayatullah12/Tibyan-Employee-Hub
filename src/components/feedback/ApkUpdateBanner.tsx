import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { useUIStore } from '@/stores/useUIStore';

interface ApkVersionManifest {
  versionCode: number;
  versionName: string;
  apkDownloadUrl?: string;
  releaseNotes?: string;
}

const DISMISSED_APK_KEY = 'tibyan_dismissed_apk_version_code';

/**
 * Displays a calm, monochrome update prompt ONLY inside the native Android APK shell
 * when the hosted `/version.json` advertises a higher versionCode than the installed APK.
 * Separate from PwaUpdateToast to preserve existing web-PWA update policy.
 */
export const ApkUpdateBanner: React.FC = () => {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [availableUpdate, setAvailableUpdate] = useState<{
    remoteCode: number;
    remoteName: string;
    localName: string;
    downloadUrl: string;
    notes?: string;
  } | null>(null);

  useEffect(() => {
    const versionInfo = capacitorPushBridge.getApkVersionInfo();
    if (!versionInfo.isNative || versionInfo.versionCode <= 0) {
      return;
    }

    let cancelled = false;
    const PRODUCTION_ORIGIN = 'https://tibyan-employee-hub.vercel.app';

    const fetchManifestFrom = async (
      manifestUrl: string,
      fallbackOrigin: string
    ): Promise<ApkVersionManifest | null> => {
      try {
        const res = await fetch(manifestUrl, {
          cache: 'no-store',
        });
        if (!res.ok) return null;
        const parsed = (await res.json()) as ApkVersionManifest;
        if (parsed && typeof parsed.versionCode === 'number') {
          return {
            ...parsed,
            apkDownloadUrl: new URL(
              parsed.apkDownloadUrl || '/tibyan-employee-hub.apk',
              fallbackOrigin
            ).toString(),
          };
        }
        return null;
      } catch {
        return null;
      }
    };

    const checkManifest = async () => {
      try {
        const isNativeLocalOrigin =
          typeof window !== 'undefined' && window.location.origin === 'https://localhost';
        const localBaseOrigin = isNativeLocalOrigin
          ? PRODUCTION_ORIGIN
          : typeof window !== 'undefined'
          ? window.location.origin
          : PRODUCTION_ORIGIN;

        let manifest = await fetchManifestFrom(
          `/version.json?t=${Date.now()}`,
          localBaseOrigin
        );

        if (
          isNativeLocalOrigin &&
          (!manifest || manifest.versionCode <= versionInfo.versionCode)
        ) {
          manifest = await fetchManifestFrom(
            `${PRODUCTION_ORIGIN}/version.json?t=${Date.now()}`,
            PRODUCTION_ORIGIN
          );
        }

        if (
          !manifest ||
          typeof manifest.versionCode !== 'number' ||
          manifest.versionCode <= versionInfo.versionCode
        ) {
          return;
        }

        const dismissed = Number(localStorage.getItem(DISMISSED_APK_KEY) || '0');
        if (dismissed >= manifest.versionCode) {
          return;
        }

        const resolvedUrl =
          manifest.apkDownloadUrl ||
          new URL('/tibyan-employee-hub.apk', localBaseOrigin).toString();

        if (!cancelled) {
          setAvailableUpdate({
            remoteCode: manifest.versionCode,
            remoteName: manifest.versionName || String(manifest.versionCode),
            localName: versionInfo.versionName || String(versionInfo.versionCode),
            downloadUrl: resolvedUrl,
            notes: manifest.releaseNotes,
          });
        }
      } catch {
        // Offline or manifest unavailable — skip banner silently
      }
    };

    void checkManifest();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!availableUpdate) return null;

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISSED_APK_KEY, String(availableUpdate.remoteCode));
    } catch {
      // ignore
    }
    setAvailableUpdate(null);
  };

  const handleDownload = () => {
    capacitorPushBridge.openExternalApkUpdate(availableUpdate.downloadUrl);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="apk-update-banner"
      className="mx-3 sm:mx-6 mt-[calc(var(--safe-top,0px)+8px)] mb-2 px-4 py-3 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-[var(--nx-ink)]" />
        <div className="min-w-0 text-xs space-y-0.5">
          <p className="font-bold text-[var(--nx-ink)]">
            {isAr
              ? `تحديث جديد لتطبيق أندرويد متاح (v${availableUpdate.remoteName})`
              : `Pembaruan Aplikasi Android Tersedia (v${availableUpdate.remoteName})`}
          </p>
          <p className="opacity-80 leading-snug text-[var(--nx-ink)]">
            {availableUpdate.notes ||
              `Versi terpasang Anda v${availableUpdate.localName}. Unduh pembaruan APK resmi agar seluruh fitur terbaru selaras.`}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 min-h-[36px] px-4 rounded-full bg-[var(--nx-surface-inverse)] text-[var(--nx-text-inverse)] text-xs font-semibold cursor-pointer active:scale-[0.98] transition-transform"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isAr ? 'تنزيل التحديث' : 'Unduh Pembaruan (.APK)'}</span>
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Tutup pemberitahuan pembaruan APK"
          className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] flex items-center justify-center cursor-pointer hover:opacity-90"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
