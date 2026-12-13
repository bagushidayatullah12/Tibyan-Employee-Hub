// [Prinsip: 12. User Interview] - Komponen modal intersep non-intrusif berbasis feature flag jarak jauh untuk mengundang kelompok pengguna ke sesi wawancara riset.

import React, { useState, useRef } from 'react';
import { CalendarClock, X, CheckCircle2 } from 'lucide-react';
import { useUIStore } from '@/stores/useUIStore';
import { useUxFeatureFlagsStore } from '@/stores/useUxFeatureFlagsStore';
import { uxTelemetryService } from '@/services/uxTelemetryService';
import { useDialogAccessibility } from '@/hooks/useDialogAccessibility';
import { ModalPortal } from '@/components/common/ModalPortal';

const INTERVIEW_OPT_KEY = 'tibyan_ux_interview_responded';

function hasRespondedInterview(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return Boolean(window.localStorage.getItem(INTERVIEW_OPT_KEY));
  } catch {
    return false;
  }
}

export const UserInterviewInterceptModal: React.FC = () => {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const enabled = useUxFeatureFlagsStore((s) => s.flags.interview_intercept_enabled.enabled);

  const [dismissed, setDismissed] = useState(() => hasRespondedInterview());
  const [availabilityNote, setAvailabilityNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const isOpen = enabled && !dismissed;

  const handleClose = () => {
    try {
      window.localStorage.setItem(INTERVIEW_OPT_KEY, 'dismissed');
    } catch {
      // Ignore
    }
    setDismissed(true);
  };

  useDialogAccessibility({
    isOpen,
    onClose: handleClose,
    containerRef: dialogRef,
  });

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    uxTelemetryService.recordQualitativeFeedback({
      source: 'interview_opt_in',
      category: 'user_interview',
      narrative: availabilityNote.trim() || 'Bersedia dihubungi tim produk untuk sesi wawancara 15 menit.',
    });
    try {
      window.localStorage.setItem(INTERVIEW_OPT_KEY, 'opted_in');
    } catch {
      // Ignore
    }
    setSubmitted(true);
    setTimeout(() => setDismissed(true), 1600);
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[125] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45">
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'دعوة لجلسة مقابلة قصيرة' : 'Undangan Wawancara Pengalaman Pengguna'}
          data-testid="user-interview-intercept-modal"
          className="w-full max-w-md rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] p-5 space-y-4"
        >
          {submitted ? (
            <div className="py-4 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold">
                {isAr ? 'شكراً لموافقتك!' : 'Terima kasih atas kesediaan Anda!'}
              </p>
              <p className="text-xs opacity-75">
                {isAr
                  ? 'سيتم التواصل معك في الوقت المناسب.'
                  : 'Tim pengembangan sistem akan menghubungi Anda pada jadwal yang disepakati.'}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <CalendarClock className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <div>
                    <h2 className="text-base font-bold leading-snug">
                      {isAr ? 'شاركنا رأيك في 10 دقائق' : 'Bantu Kami Menyempurnakan Portal'}
                    </h2>
                    <p className="text-xs opacity-75 mt-0.5">
                      {isAr
                        ? 'دعوة اختيارية غير إلزامية لفهم احتياجاتك اليومية.'
                        : 'Undangan sukarela wawancara singkat (10-15 menit) tentang alur kerja Anda.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label={isAr ? 'لاحقاً' : 'Tutup undangan'}
                  className="min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center hover:bg-[var(--nx-surface-soft)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label
                  htmlFor="interview-availability"
                  className="block text-xs font-semibold mb-1.5"
                >
                  {isAr ? 'الوقت المناسب أو الملاحظات' : 'Waktu yang nyaman atau topik utama Anda'}
                </label>
                <textarea
                  id="interview-availability"
                  rows={2}
                  value={availabilityNote}
                  onChange={(e) => setAvailabilityNote(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: بعد الظهر، بخصوص طلب الإجازات...'
                      : 'Mis. Senin pagi pukul 09.00, ingin membahas alur pengajuan cuti...'
                  }
                  className="w-full rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] px-3.5 py-2.5 text-sm text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/50"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 min-h-[44px] px-4 rounded-full border border-[var(--nx-hairline-strong)] text-xs font-semibold hover:bg-[var(--nx-surface-soft)] cursor-pointer"
                >
                  {isAr ? 'ليس الآن' : 'Lain Kali'}
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-text-inverse)] text-xs font-semibold cursor-pointer active:scale-[0.98] transition-transform"
                >
                  {isAr ? 'أوافق على المشاركة' : 'Saya Bersedia'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </ModalPortal>
  );
};
