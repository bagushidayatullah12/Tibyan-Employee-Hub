import { lazy, Suspense, useEffect, useState } from 'react';
import { Bell, BellOff, ChevronDown, ChevronLeft, MapPin, Send, Volume2, VolumeX, X } from 'lucide-react';
import {
  getHijriDateInfo,
  getNextPrayerStatus,
  getTibyanQiblaInfo,
  type PrayerId,
} from '@/utils/prayerTimes';
import { useUIStore } from '@/stores/useUIStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useDevPrayerSimulatorStore } from '@/stores/useDevPrayerSimulatorStore';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import {
  isObligatoryPrayerId,
  loadPrayerPushPrefs,
  setPrayerPushEnabled,
  setSinglePrayerPushEnabled,
  type ObligatoryPrayerId,
} from '@/utils/prayerNotificationEngine';
import { getPushPermissionStatus, type PushPermissionStatus } from '@/utils/notificationEngine';
import { notificationService } from '@/services/notificationService';
import { prayerNotificationService } from '@/services/prayerNotificationService';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { KaabaEmblemIcon, QiblaCompassWidget } from './QiblaCompassWidget';
import { ModalPortal } from '@/components/common';
import { useOverlayBackHandler } from '@/hooks/useOverlayBackHandler';
import { cn } from '@/utils/cn';

const PrayerLocationModal = lazy(() =>
  import('./PrayerLocationModal').then((m) => ({
    default: m.PrayerLocationModal,
  }))
);

export { KaabaEmblemIcon };

export interface PrayerScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  referenceDate?: Date;
  branchLabel?: string;
}

const STORAGE_KEY_AUDIO = 'tibyan:prayer-audio-prefs';

function loadAudioPrefs(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AUDIO);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return {
    subuh: true,
    syuruq: false,
    dzuhur: true,
    ashar: true,
    maghrib: true,
    isya: true,
    tahajud: true,
    imsak: false,
    dhuha: false,
  };
}

// KaabaEmblemIcon is imported & re-exported from ./QiblaCompassWidget

export function PrayerScheduleModal({
  isOpen,
  onClose,
  referenceDate,
  branchLabel,
}: PrayerScheduleModalProps) {
  const { locale } = useUIStore();
  const { profile } = useAuthStore();
  const isAr = locale === 'ar';

  const devSimulatedDate = useDevPrayerSimulatorStore((s) => s.simulatedDate);
  const activeEffectiveDate = referenceDate || devSimulatedDate || null;

  const locationStore = usePrayerLocationStore();
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const locationCoords = locationStore.getActiveCoordinates();

  const [now, setNow] = useState<Date>(() => activeEffectiveDate || new Date());
  const [showAdditional, setShowAdditional] = useState(false);
  const [audioPrefs, setAudioPrefs] = useState<Record<string, boolean>>(() => loadAudioPrefs());
  const [masterPushEnabled, setMasterPushEnabled] = useState<boolean>(() => loadPrayerPushPrefs().enabled);
  const [pushPermission, setPushPermission] = useState<PushPermissionStatus>(() => getPushPermissionStatus());
  const [testSent, setTestSent] = useState(false);

  useEffect(() => {
    const syncPermAndPrefs = () => {
      const prefs = loadPrayerPushPrefs();
      setMasterPushEnabled(prefs.enabled);
      setAudioPrefs((prev) => ({ ...prev, ...prefs.prayers }));
      setPushPermission(getPushPermissionStatus());
    };
    window.addEventListener('tibyan:prayer-push-prefs-changed', syncPermAndPrefs);
    window.addEventListener('tibyan:push-permission-changed', syncPermAndPrefs);
    return () => {
      window.removeEventListener('tibyan:prayer-push-prefs-changed', syncPermAndPrefs);
      window.removeEventListener('tibyan:push-permission-changed', syncPermAndPrefs);
    };
  }, []);

  useEffect(() => {
    if (activeEffectiveDate) {
      setNow(activeEffectiveDate);
      return;
    }
    if (!isOpen) return;
    setNow(new Date());
    const timer = setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => clearInterval(timer);
  }, [isOpen, activeEffectiveDate]);

  useOverlayBackHandler({
    isOpen,
    onClose,
    id: 'prayer-schedule-modal',
    priority: 10,
  });

  if (!isOpen) return null;

  const prayerStatus = getNextPrayerStatus(now, locationCoords);
  const hijriInfo = getHijriDateInfo(now);
  const qiblaInfo = getTibyanQiblaInfo(
    locationCoords,
    locationStore.displayNameId,
    locationStore.displayNameAr
  );

  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark');
  const washGradient = isDark
    ? prayerStatus.visualTheme.modalHeaderWashDark
    : prayerStatus.visualTheme.modalHeaderWashLight;

  const togglePrayerAudio = (id: PrayerId) => {
    const nextValue = !audioPrefs[id];
    if (isObligatoryPrayerId(id)) {
      const updated = setSinglePrayerPushEnabled(id, nextValue);
      setAudioPrefs((prev) => ({ ...prev, ...updated.prayers }));
      prayerNotificationService.syncNativePrayerBridge();
      return;
    }

    setAudioPrefs((prev) => {
      const next = { ...prev, [id]: nextValue };
      try {
        localStorage.setItem(STORAGE_KEY_AUDIO, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleToggleMasterPrayerPush = () => {
    const nextEnabled = !masterPushEnabled;
    const updated = setPrayerPushEnabled(nextEnabled);
    setMasterPushEnabled(updated.enabled);
    prayerNotificationService.syncNativePrayerBridge();
  };

  const handleActivateOsPermission = async () => {
    const res = await notificationService.requestPushPermissionAndSubscribe({
      userId: profile?.id || undefined,
      employeeId: profile?.employee_id || undefined,
      institutionId: profile?.institution_id || undefined,
    });
    setPushPermission(res.status);
  };

  const handleSendTestPrayerPush = async () => {
    const targetId: ObligatoryPrayerId = isObligatoryPrayerId(prayerStatus.nextPrayer.id)
      ? prayerStatus.nextPrayer.id
      : 'dzuhur';
    setTestSent(true);
    await prayerNotificationService.sendTestPrayerNotification(targetId);
    setTimeout(() => setTestSent(false), 2500);
  };

  const isNativeApk = capacitorPushBridge.isNativeAndroidApk();

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'مواقيت الصلاة واتجاه القبلة' : 'Jadwal Sholat dan Arah Kiblat'}
        data-testid="prayer-schedule-modal"
        className="fixed inset-0 z-[70] flex items-start sm:items-center justify-center bg-black/50 p-0 sm:p-4 md:p-6 overflow-hidden"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          data-testid="prayer-modal-dialog-card"
          className="relative w-full max-w-[440px] md:max-w-[820px] lg:max-w-[920px] min-h-dvh max-h-[100dvh] sm:min-h-0 sm:max-h-[92dvh] md:max-h-[88dvh] overflow-y-auto md:overflow-hidden sm:rounded-[32px] bg-[var(--nx-canvas)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] flex flex-col md:flex-row"
        >
          {/* Left Panel (Desktop) / Top Header Wash (Mobile): Ambient Solar Wash + Qibla + Location + Dates */}
          <div
            data-testid="prayer-modal-header-wash"
            data-prayer-phase={prayerStatus.visualTheme.phaseId}
            style={{ background: washGradient }}
            className="px-4 pt-[calc(var(--safe-top,0px)+14px)] pb-3 md:w-[44%] lg:w-[42%] md:shrink-0 md:px-6 md:pt-5 md:pb-5 md:justify-between md:overflow-y-auto flex flex-col items-center text-center relative border-b-0 md:border-e border-[var(--nx-hairline)]"
          >
            {/* Subtle Atmospheric Concentric Sky Dome Halos */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-56 overflow-hidden"
            >
              <div className="absolute -top-28 left-1/2 -translate-x-1/2 w-[310px] h-[220px] rounded-full bg-white/15 border border-white/25" />
              <div className="absolute -top-36 left-1/2 -translate-x-1/2 w-[210px] h-[175px] rounded-full bg-white/10 border border-white/20" />
            </div>

            {/* Top Navigation Row */}
            <div className="relative z-10 w-full flex items-center justify-between md:justify-center gap-2 mb-1">
              <button
                type="button"
                onClick={onClose}
                aria-label={isAr ? 'إغلاق' : 'Tutup'}
                data-testid="close-prayer-modal-btn"
                className="md:hidden w-10 h-10 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] shadow-[0_2px_10px_rgba(0,0,0,0.06)] text-[var(--nx-ink)] inline-flex items-center justify-center shrink-0 active:scale-[0.98] transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
              >
                <ChevronLeft className="w-5 h-5 rtl:rotate-180" />
              </button>

              <div className="min-w-0 flex-1 px-2 md:px-1">
                <button
                  type="button"
                  data-testid="btn-open-prayer-location"
                  onClick={() => setIsLocationModalOpen(true)}
                  className="group flex flex-col items-center justify-center mx-auto max-w-full cursor-pointer active:scale-[0.98] transition-transform rounded-2xl md:px-3 md:py-1.5 md:hover:bg-[var(--nx-surface)]/45"
                  title={isAr ? 'تغيير الموقع الجغرافي ومواقيت الصلاة' : 'Ubah Lokasi Presisi Jadwal Sholat'}
                >
                  <div className="flex items-center justify-center gap-1 max-w-full">
                    <MapPin className="w-3.5 h-3.5 text-[var(--nx-ink)] opacity-65 shrink-0" />
                    <h2 className="text-[17px] font-medium text-[var(--nx-ink)] truncate transition-colors">
                      {branchLabel || (isAr ? qiblaInfo.locationAr : qiblaInfo.locationId)}
                    </h2>
                    <span className="text-[11px] text-[var(--nx-ink)] opacity-75 font-medium shrink-0">
                      ({locationStore.timezoneLabel})
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--nx-ink)] opacity-80 truncate group-hover:underline">
                    {locationStore.isCustom
                      ? (isAr ? 'الموقع مخصص • انقر للتعديل' : 'Lokasi Khusus • Klik untuk ubah')
                      : (isAr ? qiblaInfo.authorityAr : qiblaInfo.authorityId)}
                  </p>
                </button>
              </div>

              {/* Symmetry spacer on mobile so location stays mathematically centered */}
              <div aria-hidden="true" className="w-10 shrink-0 md:hidden" />
            </div>

          <div className="relative z-10 w-full">
            <QiblaCompassWidget
              qiblaInfo={qiblaInfo}
              coordinates={locationCoords}
              now={now}
              isAr={isAr}
              isActive={isOpen && !isLocationModalOpen}
              onOpenLocationModal={() => setIsLocationModalOpen(true)}
            />
          </div>

          {/* Minimalist Unified Date & Active Phase Anchor */}
          <div
            data-testid="modal-hijri-date-header"
            className="relative z-10 w-full mt-2.5 pt-2.5 border-t border-[var(--nx-hairline)] space-y-0.5"
          >
            <p className="text-[16px] sm:text-[17px] font-semibold text-[var(--nx-ink)] tracking-tight nx-tabular">
              {isAr ? hijriInfo.formattedGregorianAr : hijriInfo.formattedGregorianId}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-[var(--nx-ink)] opacity-75 nx-tabular">
              <span>{isAr ? hijriInfo.formattedAr : hijriInfo.formattedId}</span>
              <span aria-hidden="true" className="opacity-45">
                •
              </span>
              <span
                data-testid="modal-prayer-phase-badge"
                className="inline-flex items-center gap-1.5"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)]"
                  aria-hidden="true"
                />
                <span>
                  {isAr
                    ? prayerStatus.visualTheme.phaseLabelAr
                    : prayerStatus.visualTheme.phaseLabelId}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Right Panel (Desktop) / Bottom List (Mobile): Prayer Times, Sunnah & Push Control */}
        <div
          data-testid="prayer-modal-schedule-panel"
          className="px-4 pt-2 pb-[calc(var(--safe-bottom,0px)+24px)] md:px-7 md:pt-6 md:pb-6 space-y-1.5 flex-1 md:min-w-0 md:overflow-y-auto md:flex md:flex-col"
        >
          {/* Mobile Compact Next-Prayer Summary Strip (Desktop displays header right below) */}
          <div className="md:hidden flex items-center justify-between gap-2 px-2 pb-1 text-[11.5px] text-[var(--nx-ink)] opacity-75 nx-tabular">
            <span className="font-medium">
              {isAr ? 'مواقيت الصلاة' : 'Jadwal Sholat'}
            </span>
            <span>
              {isAr ? prayerStatus.remainingTextAr : prayerStatus.remainingTextId}
            </span>
          </div>
          {/* Desktop Section Header + Primary Close Button */}
          <div className="hidden md:flex items-center justify-between gap-3 pb-4 mb-2 border-b border-[var(--nx-hairline)]">
            <div className="min-w-0">
              <h3 className="font-heading text-base font-bold text-[var(--nx-ink)] truncate">
                {isAr ? 'مواقيت الصلاة المفروضة والسنن' : 'Jadwal Sholat Hari Ini'}
              </h3>
              <p className="text-xs text-[var(--nx-ink)] mt-0.5 truncate nx-tabular">
                {isAr
                  ? `${prayerStatus.nextPrayer.labelAr} (${prayerStatus.nextPrayer.time}) • ${prayerStatus.remainingTextAr}`
                  : `Berikutnya: ${prayerStatus.nextPrayer.labelId} (${prayerStatus.nextPrayer.time} ${locationStore.timezoneLabel}) • ${prayerStatus.remainingTextId}`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق نافذة مواقيت الصلاة' : 'Tutup modal jadwal sholat'}
              className="w-10 h-10 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:opacity-80 inline-flex items-center justify-center shrink-0 active:scale-[0.98] transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {prayerStatus.schedule.mainPrayers.map((prayer) => {
            const isNext = prayer.id === prayerStatus.nextPrayer.id;
            const isAudioOn = Boolean(audioPrefs[prayer.id]);
            const prayerLabel = isAr ? prayer.labelAr : prayer.labelId;

            return (
              <div
                key={prayer.id}
                data-testid={isNext ? 'active-prayer-pill' : `prayer-row-${prayer.id}`}
                className={cn(
                  'grid grid-cols-[minmax(0,1fr)_2.5rem_5.5rem] sm:grid-cols-[minmax(0,1fr)_3rem_6rem] items-center px-4 sm:px-5 transition-all duration-160 text-[var(--nx-ink)]',
                  isNext
                    ? 'py-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] shadow-[0_6px_20px_rgba(18,16,12,0.06)] font-semibold'
                    : 'py-2.5 rounded-full font-normal hover:bg-[var(--nx-field)]/70'
                )}
              >
                <div className="flex items-center gap-1.5 text-start min-w-0">
                  <span className="text-[15px] whitespace-nowrap">{prayerLabel}</span>
                  {isNext && (
                    <span className="text-[11px] font-medium text-[var(--nx-ink)] opacity-75 shrink-0">
                      • {isAr ? 'القادمة' : 'Berikutnya'}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => togglePrayerAudio(prayer.id)}
                    aria-label={
                      isAr
                        ? `تبديل تنبيه ${prayerLabel}`
                        : `Pengingat suara ${prayerLabel}`
                    }
                    className="w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors text-[var(--nx-ink)] hover:bg-[var(--nx-field)]"
                  >
                    {isAudioOn ? (
                      <Volume2 className="w-4 h-4 stroke-[1.6]" />
                    ) : (
                      <VolumeX className="w-4 h-4 stroke-[1.6] opacity-55" />
                    )}
                  </button>
                </div>

                <div className="text-end text-[15px] nx-tabular whitespace-nowrap">
                  {prayer.time} <span className="text-[11px] text-[var(--nx-ink)] opacity-75">{locationStore.timezoneLabel}</span>
                </div>
              </div>
            );
          })}

          {/* Additional Sunnah Times Divider & Accordion */}
          <div className="pt-3">
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--nx-hairline)]" />
              <button
                type="button"
                data-testid="toggle-sunnah-times"
                aria-expanded={showAdditional}
                onClick={() => setShowAdditional((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--nx-ink)] opacity-85 hover:opacity-100 py-1.5 px-3 rounded-full cursor-pointer transition-opacity"
              >
                <span>{isAr ? 'أوقات إضافية للمعهد' : 'Waktu Sunnah Pondok'}</span>
                <ChevronDown
                  className={cn(
                    'w-3.5 h-3.5 transition-transform duration-200',
                    showAdditional && 'rotate-180'
                  )}
                />
              </button>
              <div className="h-px flex-1 bg-[var(--nx-hairline)]" />
            </div>

            {showAdditional && (
              <div
                data-testid="sunnah-times-panel"
                className="mt-2 space-y-1 pt-1.5 border-t border-[var(--nx-hairline)] animate-fadeIn"
              >
                {prayerStatus.schedule.sunnahPrayers.map((sunnah) => {
                  const isAudioOn = Boolean(audioPrefs[sunnah.id]);
                  const sunnahLabel = isAr ? sunnah.labelAr : sunnah.labelId;
                  return (
                    <div
                      key={sunnah.id}
                      className="grid grid-cols-[minmax(0,1fr)_2.5rem_5.5rem] sm:grid-cols-[minmax(0,1fr)_3rem_6rem] items-center px-4 sm:px-5 py-2 rounded-full text-sm text-[var(--nx-ink)]"
                    >
                      <span className="text-start font-medium text-[var(--nx-ink)] whitespace-nowrap">
                        {sunnahLabel}
                      </span>
                      <div className="flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => togglePrayerAudio(sunnah.id)}
                          aria-label={`Pengingat ${sunnahLabel}`}
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer text-[var(--nx-ink)] hover:bg-[var(--nx-field)]"
                        >
                          {isAudioOn ? (
                            <Volume2 className="w-3.5 h-3.5" />
                          ) : (
                            <VolumeX className="w-3.5 h-3.5 opacity-60" />
                          )}
                        </button>
                      </div>
                      <span className="text-end nx-tabular whitespace-nowrap">
                        {sunnah.time} <span className="text-[11px] opacity-75">{locationStore.timezoneLabel}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 5-Time Obligatory Prayer Push Control Bar (positioned cleanly below schedule to prevent text clipping) */}
          <div
            data-testid="prayer-push-control-bar"
            className="mt-3 px-4 py-3.5 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {masterPushEnabled ? (
                <Bell className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
              ) : (
                <BellOff className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--nx-ink)] leading-snug">
                  {isAr ? 'إشعارات الصلوات الخمس' : 'Push Notifikasi Sholat 5 Waktu'}
                </p>
                <p className="text-[11px] text-[var(--nx-ink)] opacity-75 leading-snug">
                  {!masterPushEnabled
                    ? isAr
                      ? 'متوقفة حالياً'
                      : 'Pengingat adzan 5 waktu dimatikan'
                    : isNativeApk || pushPermission === 'granted'
                      ? isAr
                        ? 'مفعّلة لجميع الأوقات المفروضة'
                        : 'Aktif otomatis setiap masuk waktu fardhu'
                      : pushPermission === 'denied'
                        ? isAr
                          ? 'إذن المتصفح محظور (تظهر في الجرس)'
                          : 'Izin OS diblokir (tetap masuk ke lonceng)'
                        : isAr
                          ? 'فعّل إذن الجهاز للظهور الفوري'
                          : 'Aktifkan izin browser agar muncul di layar'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(isNativeApk || pushPermission === 'granted') && masterPushEnabled && (
                <button
                  type="button"
                  data-testid="btn-test-prayer-push"
                  disabled={testSent}
                  onClick={handleSendTestPrayerPush}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] text-[var(--nx-ink)] text-[11px] font-medium hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer active:scale-[0.98]"
                >
                  <Send className="w-3 h-3" />
                  <span>{testSent ? (isAr ? 'أُرسل' : 'Terkirim') : (isAr ? 'اختبار' : 'Uji')}</span>
                </button>
              )}

              {!isNativeApk && pushPermission === 'default' && masterPushEnabled && (
                <button
                  type="button"
                  data-testid="btn-enable-prayer-os-push"
                  onClick={handleActivateOsPermission}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-[11px] font-medium hover:opacity-90 transition-opacity cursor-pointer active:scale-[0.98]"
                >
                  <span>{isAr ? 'تفعيل' : 'Izinkan'}</span>
                </button>
              )}

              <button
                type="button"
                role="switch"
                aria-checked={masterPushEnabled}
                aria-label={isAr ? 'تبديل إشعارات الصلوات الخمس' : 'Aktifkan notifikasi sholat 5 waktu'}
                data-testid="toggle-prayer-push-master"
                onClick={handleToggleMasterPrayerPush}
                className={cn(
                  'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]',
                  masterPushEnabled
                    ? 'bg-[var(--nx-ink)] border-[var(--nx-ink)]'
                    : 'bg-[var(--nx-field)] border-[var(--nx-hairline-strong)]'
                )}
              >
                <span
                  className={cn(
                    'inline-block h-4 w-4 rounded-full shadow-sm transition-transform',
                    masterPushEnabled
                      ? isAr
                        ? 'bg-[var(--nx-on-ink)] -translate-x-5'
                        : 'bg-[var(--nx-on-ink)] translate-x-5'
                      : isAr
                        ? 'bg-[var(--nx-ink)] -translate-x-1'
                        : 'bg-[var(--nx-ink)] translate-x-1'
                  )}
                />
              </button>
            </div>
          </div>
        </div>
      </div>

        {isLocationModalOpen && (
          <Suspense fallback={null}>
            <PrayerLocationModal
              isOpen={isLocationModalOpen}
              onClose={() => setIsLocationModalOpen(false)}
            />
          </Suspense>
        )}
      </div>
    </ModalPortal>
  );
}
