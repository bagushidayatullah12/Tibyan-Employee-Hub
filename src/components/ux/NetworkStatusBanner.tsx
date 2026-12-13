// [Prinsip: 15. Contextual Inquiry] - Adaptasi terhadap kondisi jaringan nyata (offline, koneksi 2G lambat, mode Save-Data).
// [Prinsip: 01. User Experience] - Memastikan pengguna tetap mengetahui status data tersimpan secara lokal & antrean sinkronisasi outbox.
// [Prinsip: 19. Empathy Map] - Nada tenang dan meyakinkan saat koneksi terputus.

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  WifiOff,
  Gauge,
  RefreshCw,
  CloudUpload,
  ChevronDown,
  ChevronUp,
  Trash2,
  RotateCw,
} from 'lucide-react';
import { useUIStore } from '@/stores/useUIStore';
import { useUxEnvironment } from '@/hooks/useUxEnvironment';
import {
  hasCompletedInitialAppPaint,
  NX_MOTION_SPRINGS,
  shouldReduceMotion,
} from '@/utils/motionEngine';
import {
  offlineMutationQueue,
  type OfflineMutationItem,
} from '@/utils/offlineMutationQueue';

interface NetworkStatusBannerProps {
  onRetry?: () => void;
}

export const NetworkStatusBanner: React.FC<NetworkStatusBannerProps> = ({ onRetry }) => {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const env = useUxEnvironment();

  const [queueItems, setQueueItems] = useState<OfflineMutationItem[]>(() =>
    offlineMutationQueue.getSnapshot()
  );
  const [expanded, setExpanded] = useState(false);
  const [isSyncingAll, setIsSyncingAll] = useState(false);

  useEffect(() => {
    let active = true;
    void offlineMutationQueue.list().then((items) => {
      if (active) setQueueItems(items);
    });
    const unsub = offlineMutationQueue.subscribe((items) => {
      if (active) setQueueItems(items);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const hasOutbox = queueItems.length > 0;
  const shouldShowNetworkWarning =
    !env.isOnline || env.networkQuality === 'slow' || env.saveData;

  if (!shouldShowNetworkWarning && !hasOutbox) {
    return null;
  }

  const isOffline = !env.isOnline;
  const failedCount = queueItems.filter((item) => item.status === 'failed').length;

  const handleFlushNow = async () => {
    setIsSyncingAll(true);
    try {
      await offlineMutationQueue.flushAll({ force: true });
      if (onRetry) onRetry();
    } finally {
      setIsSyncingAll(false);
    }
  };

  const reduce = shouldReduceMotion();
  const shouldAnimate = !reduce && hasCompletedInitialAppPaint();
  const bannerClassName =
    'mx-3 sm:mx-6 my-2 px-4 py-3 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] space-y-2.5';

  const bannerBody = (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          {isOffline ? (
            <WifiOff
              aria-hidden="true"
              className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-[var(--nx-ink)]"
            />
          ) : hasOutbox ? (
            <CloudUpload
              aria-hidden="true"
              className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-[var(--nx-ink)]"
            />
          ) : (
            <Gauge
              aria-hidden="true"
              className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-[var(--nx-ink)]"
            />
          )}

          <div className="min-w-0 text-xs leading-snug">
            <p className="font-semibold text-[var(--nx-ink)]">
              {isOffline
                ? isAr
                  ? 'أنت الآن في وضع عدم الاتصال بالإنترنت'
                  : 'Anda sedang dalam mode luring (offline)'
                : hasOutbox
                  ? isAr
                    ? `يوجد ${queueItems.length} معاملات في انتظار المزامنة`
                    : `${queueItems.length} pengajuan tersimpan dalam antrean sinkronisasi`
                  : isAr
                    ? 'تم تفعيل وضع توفير البيانات تلقائياً'
                    : 'Mode hemat data & koneksi lambat aktif'}
            </p>
            <p className="opacity-75 mt-0.5">
              {isOffline
                ? hasOutbox
                  ? `${queueItems.length} data tersimpan aman di antrean perangkat dan akan dikirim otomatis saat online.`
                  : isAr
                    ? 'لا تقلق، التغييرات والمسودات محفوظة محلياً بأمان وستستمر عند عودة الاتصال.'
                    : 'Tenang, draf formulir tersimpan otomatis di perangkat dan siap dikirim saat terhubung kembali.'
                : hasOutbox
                  ? failedCount > 0
                    ? `${failedCount} item perlu dicoba ulang secara manual atau dihapus dari antrean.`
                    : 'Koneksi telah pulih. Klik Sinkronkan Sekarang untuk mengirim data tertunda ke server.'
                  : isAr
                    ? 'تم تبسيط بعض الانتقالات والصور لتجربة أسرع على شبكتك الحالية.'
                    : 'Animasi dan pemuatan berat disederhanakan agar layar tetap responsif di jaringan Anda.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasOutbox && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center justify-center gap-1 min-h-[36px] px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] text-xs font-medium cursor-pointer active:scale-[0.98] transition-transform"
            >
              <span>Antrean ({queueItems.length})</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {hasOutbox && env.isOnline && (
            <button
              type="button"
              onClick={() => void handleFlushNow()}
              disabled={isSyncingAll}
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-text-inverse)] text-xs font-medium cursor-pointer active:scale-[0.98] disabled:opacity-60 transition-transform"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncingAll ? 'animate-spin' : ''}`}
              />
              <span>
                {isSyncingAll ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}
              </span>
            </button>
          )}

          {!hasOutbox && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-text-inverse)] text-xs font-medium shrink-0 cursor-pointer active:scale-[0.98] transition-transform"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'إعادة المحاولة' : 'Periksa Koneksi'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Outbox Items Inspector */}
      {hasOutbox && expanded && (
        <div className="pt-2 border-t border-[var(--nx-hairline)] space-y-2">
          {queueItems.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold text-[var(--nx-ink)] truncate">
                  {item.summary}
                </p>
                <p className="text-[11px] text-[var(--nx-ink)] opacity-75">
                  Status:{' '}
                  {item.status === 'syncing'
                    ? 'Sedang mengirim...'
                    : item.status === 'failed'
                      ? `Gagal (${item.attempts}x) — ${item.lastError || 'Perlu coba ulang'}`
                      : 'Menunggu sinkronisasi'}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {env.isOnline && (
                  <button
                    type="button"
                    onClick={() => void offlineMutationQueue.retryItem(item.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] font-medium text-[var(--nx-ink)] cursor-pointer hover:opacity-90"
                  >
                    <RotateCw className="w-3 h-3" />
                    <span>Coba Lagi</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void offlineMutationQueue.discard(item.id)}
                  aria-label={`Hapus ${item.summary} dari antrean`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] font-medium text-[var(--nx-ink)] cursor-pointer hover:opacity-90"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );

  if (!shouldAnimate) {
    return (
      <div role="status" aria-live="polite" data-testid="network-status-banner" className={bannerClassName}>
        {bannerBody}
      </div>
    );
  }

  return (
    <motion.div
      role="status"
      aria-live="polite"
      data-testid="network-status-banner"
      initial={{ opacity: 0.9, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={NX_MOTION_SPRINGS.gentleSpring}
      className={bannerClassName}
    >
      {bannerBody}
    </motion.div>
  );
};
