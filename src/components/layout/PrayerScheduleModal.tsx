import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronLeft, Volume2, VolumeX, Waves, X } from 'lucide-react';
import {
  getHijriDateInfo,
  getNextPrayerStatus,
  getTibyanQiblaInfo,
  type PrayerId,
} from '@/utils/prayerTimes';
import { useUIStore } from '@/stores/useUIStore';
import { cn } from '@/utils/cn';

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

/**
 * Kaaba / Mihrab geometric emblem SVG (monochrome line art)
 */
export function KaabaEmblemIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('w-5 h-5', className)}
    >
      <polygon points="12 3 20 7 12 11 4 7 12 3" />
      <polyline points="4 7 4 17 12 21 20 17 20 7" />
      <line x1="12" y1="11" x2="12" y2="21" />
      <polyline points="4 11 12 15 20 11" />
    </svg>
  );
}

export function PrayerScheduleModal({
  isOpen,
  onClose,
  referenceDate,
  branchLabel,
}: PrayerScheduleModalProps) {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [now, setNow] = useState<Date>(() => referenceDate || new Date());
  const [showAdditional, setShowAdditional] = useState(false);
  const [audioPrefs, setAudioPrefs] = useState<Record<string, boolean>>(() => loadAudioPrefs());

  useEffect(() => {
    if (referenceDate) {
      setNow(referenceDate);
      return;
    }
    if (!isOpen) return;
    setNow(new Date());
    const timer = setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => clearInterval(timer);
  }, [isOpen, referenceDate]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const prayerStatus = getNextPrayerStatus(now);
  const hijriInfo = getHijriDateInfo(now);
  const qiblaInfo = getTibyanQiblaInfo();

  const togglePrayerAudio = (id: PrayerId) => {
    setAudioPrefs((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(STORAGE_KEY_AUDIO, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'مواقيت الصلاة واتجاه القبلة' : 'Jadwal Sholat dan Arah Kiblat'}
      data-testid="prayer-schedule-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-0 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[440px] min-h-screen sm:min-h-0 sm:max-h-[92vh] overflow-y-auto sm:rounded-[32px] bg-[var(--nx-canvas)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] flex flex-col">
        {/* Top Ambient Gold Wash Section (Compass + Location + Dates) */}
        <div className="nx-wash-gold-strong px-5 pt-5 pb-6 flex flex-col items-center text-center relative">
          {/* Top Navigation Row */}
          <div className="w-full flex items-center justify-between gap-2 mb-2">
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق جدول الصلاة' : 'Tutup jadwal sholat'}
              data-testid="close-prayer-modal-btn"
              className="w-10 h-10 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] inline-flex items-center justify-center active:scale-[0.98] transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
            >
              <ChevronLeft className="w-5 h-5 rtl:rotate-180" />
            </button>

            <div className="min-w-0 flex-1 px-2">
              <h2 className="text-base font-medium text-[var(--nx-text)] truncate">
                {branchLabel || (isAr ? qiblaInfo.locationAr : qiblaInfo.locationId)}
              </h2>
              <p className="text-[11px] text-[var(--nx-text-2)] truncate">
                {isAr ? qiblaInfo.authorityAr : qiblaInfo.authorityId}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Tutup'}
              className="w-10 h-10 rounded-full bg-[var(--nx-surface)]/80 border border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] inline-flex items-center justify-center active:scale-[0.98] transition-transform cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Qibla Compass Gauge (Screenshot 3 style) */}
          <div
            data-testid="qibla-compass-gauge"
            className="relative my-3 flex items-center justify-center select-none"
            style={{ width: 236, height: 220 }}
          >
            <svg
              width={220}
              height={220}
              viewBox="0 0 220 220"
              aria-hidden="true"
              className="overflow-visible"
            >
              {/* Soft outer dial ring */}
              <circle
                cx="110"
                cy="114"
                r="82"
                fill="var(--nx-gold-wash)"
                stroke="var(--nx-hairline-strong)"
                strokeWidth="1.5"
              />
              {/* Active Qibla sector arc from West-Northwest (185°) to Top Apex Kaaba (270°) */}
              <path
                d="M 28.3 121.1 A 82 82 0 0 1 110 32"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              {/* Gold indicator dot on Qibla bearing */}
              <circle
                cx="28.5"
                cy="118"
                r="7"
                fill="var(--nx-gold-2)"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
            </svg>

            {/* Top Apex Kaaba Medallion */}
            <div className="absolute top-1 left-1/2 -translate-x-1/2 w-11 h-11 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-gold)] text-[var(--nx-text)] flex items-center justify-center">
              <KaabaEmblemIcon className="w-5 h-5" />
            </div>

            {/* Center Qibla Pointer Arrow & Direction Hint */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pt-5 pointer-events-none">
              <div className="w-12 h-12 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-center mb-2">
                <svg
                  viewBox="0 0 24 24"
                  className="w-6 h-6 text-[var(--nx-gold-ink)] -rotate-65"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12 2L19 21L12 17L5 21L12 2Z" />
                </svg>
              </div>
              <span className="text-xs font-medium text-[var(--nx-gold-ink)] tracking-tight">
                {isAr ? qiblaInfo.directionHintAr : qiblaInfo.directionHintId}
              </span>
              <span className="text-[11px] text-[var(--nx-text-2)] mt-0.5 nx-tabular">
                {isAr ? prayerStatus.remainingTextAr : prayerStatus.remainingTextId}
              </span>
            </div>

            {/* Left & Right Metadata Readouts (Distance to Kaaba & Elevation) */}
            <div className="absolute -bottom-1 inset-x-0 flex items-center justify-between px-2 text-[11px] text-[var(--nx-text-2)] nx-tabular">
              <span className="inline-flex items-center gap-1 bg-[var(--nx-surface)]/85 border border-[var(--nx-hairline)] px-2.5 py-1 rounded-full">
                <KaabaEmblemIcon className="w-3.5 h-3.5 text-[var(--nx-gold-ink)]" />
                <span>{isAr ? qiblaInfo.distanceLabelAr : qiblaInfo.distanceLabelId}</span>
              </span>
              <span className="inline-flex items-center gap-1 bg-[var(--nx-surface)]/85 border border-[var(--nx-hairline)] px-2.5 py-1 rounded-full">
                <Waves className="w-3.5 h-3.5 text-[var(--nx-gold-ink)]" />
                <span>{isAr ? qiblaInfo.elevationLabelAr : qiblaInfo.elevationLabelId}</span>
              </span>
            </div>
          </div>

          {/* Gregorian & Hijri Dual Date Readout */}
          <div className="mt-4 space-y-0.5" data-testid="modal-hijri-date-header">
            <p className="text-lg font-medium text-[var(--nx-text)] nx-tabular">
              {isAr ? hijriInfo.formattedGregorianAr : hijriInfo.formattedGregorianId}
            </p>
            <p className="text-xs font-normal text-[var(--nx-text-2)] nx-tabular">
              {isAr ? hijriInfo.formattedAr : hijriInfo.formattedId}
            </p>
          </div>
        </div>

        {/* Prayer Times List (Active prayer in elevated white pill capsule, others flat rows) */}
        <div className="px-5 pt-2 pb-6 space-y-1.5 flex-1">
          {prayerStatus.schedule.mainPrayers.map((prayer) => {
            const isNext = prayer.id === prayerStatus.nextPrayer.id;
            const isAudioOn = Boolean(audioPrefs[prayer.id]);
            const prayerLabel = isAr ? prayer.labelAr : prayer.labelId;

            return (
              <div
                key={prayer.id}
                data-testid={isNext ? 'active-prayer-pill' : `prayer-row-${prayer.id}`}
                className={cn(
                  'grid grid-cols-3 items-center px-5 transition-colors',
                  isNext
                    ? 'py-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-gold)] text-[var(--nx-text)] font-semibold'
                    : 'py-2.5 rounded-full text-[var(--nx-text)] font-normal hover:bg-[var(--nx-field)]/60'
                )}
              >
                <div className="flex items-center gap-2 text-start">
                  <span className="text-[15px]">{prayerLabel}</span>
                  {isNext && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-gold-wash)] text-[var(--nx-gold-ink)]">
                      {isAr ? 'القادمة' : 'Berikutnya'}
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
                    className={cn(
                      'w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors',
                      isAudioOn
                        ? 'text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
                        : 'text-[var(--nx-text-3)] hover:bg-[var(--nx-field)]'
                    )}
                  >
                    {isAudioOn ? (
                      <Volume2 className="w-4 h-4 stroke-[1.75]" />
                    ) : (
                      <VolumeX className="w-4 h-4 stroke-[1.75]" />
                    )}
                  </button>
                </div>

                <div className="text-end text-[15px] nx-tabular">
                  {prayer.time} <span className="text-[11px] text-[var(--nx-text-2)]">WIB</span>
                </div>
              </div>
            );
          })}

          {/* Additional Sunnah Times Divider & Accordion (Screenshot 3 bottom style) */}
          <div className="pt-4">
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--nx-hairline-strong)]" />
              <button
                type="button"
                data-testid="toggle-sunnah-times"
                aria-expanded={showAdditional}
                onClick={() => setShowAdditional((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--nx-text-2)] hover:text-[var(--nx-text)] py-1.5 px-3 rounded-full cursor-pointer transition-colors"
              >
                <span>{isAr ? 'أوقات إضافية للمعهد' : 'Waktu Sunnah Pondok'}</span>
                <ChevronDown
                  className={cn(
                    'w-3.5 h-3.5 transition-transform duration-200',
                    showAdditional && 'rotate-180'
                  )}
                />
              </button>
              <div className="h-px flex-1 bg-[var(--nx-hairline-strong)]" />
            </div>

            {showAdditional && (
              <div
                data-testid="sunnah-times-panel"
                className="mt-2 space-y-1 pt-1 border-t border-[var(--nx-hairline)]"
              >
                {prayerStatus.schedule.sunnahPrayers.map((sunnah) => {
                  const isAudioOn = Boolean(audioPrefs[sunnah.id]);
                  const sunnahLabel = isAr ? sunnah.labelAr : sunnah.labelId;
                  return (
                    <div
                      key={sunnah.id}
                      className="grid grid-cols-3 items-center px-5 py-2 rounded-full text-sm text-[var(--nx-text-2)]"
                    >
                      <span className="text-start font-medium text-[var(--nx-text)]">
                        {sunnahLabel}
                      </span>
                      <div className="flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => togglePrayerAudio(sunnah.id)}
                          aria-label={`Pengingat ${sunnahLabel}`}
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer text-[var(--nx-text-2)] hover:bg-[var(--nx-field)]"
                        >
                          {isAudioOn ? (
                            <Volume2 className="w-3.5 h-3.5" />
                          ) : (
                            <VolumeX className="w-3.5 h-3.5 opacity-60" />
                          )}
                        </button>
                      </div>
                      <span className="text-end nx-tabular">
                        {sunnah.time} <span className="text-[11px]">WIB</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
