// [Prinsip: 13. Survey] - Komponen survei mikro CSAT pasca penyelesaian aksi utama dengan pembatasan frekuensi (cooldown 7 hari).
// [Prinsip: 16. Qualitative Research] - Menyertakan kolom narasi singkat opsional agar pengguna bisa menjelaskan kendala.

import React, { useState, useEffect } from 'react';
import { X, MessageSquareHeart, Send } from 'lucide-react';
import { useUIStore } from '@/stores/useUIStore';
import { useUxFeatureFlagsStore } from '@/stores/useUxFeatureFlagsStore';
import { uxTelemetryService } from '@/services/uxTelemetryService';
import { cn } from '@/utils/cn';

const CSAT_LAST_SHOWN_KEY = 'tibyan_ux_csat_last_shown';
const CSAT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const CSAT_TRIGGER_EVENT = 'tibyan:ux-csat-trigger';

export function triggerPostActionSurvey(actionCategory: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(CSAT_TRIGGER_EVENT, { detail: { category: actionCategory } })
  );
}

export function canShowCsatNow(nowMs = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(CSAT_LAST_SHOWN_KEY);
    if (!raw) return true;
    const last = Number(raw);
    return !Number.isFinite(last) || nowMs - last >= CSAT_COOLDOWN_MS;
  } catch {
    return true;
  }
}

function markCsatShown(nowMs = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CSAT_LAST_SHOWN_KEY, String(nowMs));
  } catch {
    // Ignore
  }
}

export const MicroSurveyWidget: React.FC = () => {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const csatEnabled = useUxFeatureFlagsStore((s) => s.flags.csat_post_action_enabled.enabled);

  const [visible, setVisible] = useState(false);
  const [category, setCategory] = useState('general_workflow');
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const handleTrigger = (e: Event) => {
      if (!csatEnabled || !canShowCsatNow()) return;
      const custom = e as CustomEvent<{ category?: string }>;
      setCategory(custom.detail?.category || 'general_workflow');
      setRating(null);
      setComment('');
      setSubmitted(false);
      setVisible(true);
      markCsatShown();
    };

    window.addEventListener(CSAT_TRIGGER_EVENT, handleTrigger);
    return () => window.removeEventListener(CSAT_TRIGGER_EVENT, handleTrigger);
  }, [csatEnabled]);

  useEffect(() => {
    if (!visible) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        markCsatShown();
        setVisible(false);
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [visible]);

  if (!visible) return null;

  const handleDismiss = () => {
    markCsatShown();
    setVisible(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === null) return;
    uxTelemetryService.recordQualitativeFeedback({
      source: 'csat_survey',
      category,
      rating,
      narrative: comment || `Rating CSAT ${rating}/5`,
    });
    setSubmitted(true);
    setTimeout(() => setVisible(false), 1800);
  };

  return (
    <aside
      aria-label={isAr ? 'استطلاع رضا المستخدم' : 'Survei Kepuasan Singkat'}
      data-testid="micro-survey-widget"
      className="fixed bottom-24 md:bottom-6 start-4 end-4 sm:start-auto sm:end-6 sm:w-[360px] z-[95] rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] p-4"
    >
      {submitted ? (
        <div className="py-2 text-center space-y-1">
          <p className="text-sm font-bold">
            {isAr ? 'جزاكم الله خيراً على ملاحظاتكم' : 'Jazakumullahu khairan atas masukan Anda'}
          </p>
          <p className="text-xs opacity-75">
            {isAr
              ? 'ستساعدنا إجابتك في تحسين تجربة النظام.'
              : 'Penilaian Anda membantu kami menyempurnakan layanan pegawai.'}
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquareHeart aria-hidden="true" className="w-4 h-4 shrink-0" />
              <h3 className="text-xs font-bold">
                {isAr ? 'كيف كانت تجربتك مع هذه الخطوة؟' : 'Seberapa mudah proses barusan?'}
              </h3>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label={isAr ? 'إغلاق الاستطلاع' : 'Tutup survei'}
              className="min-w-[44px] min-h-[44px] -mt-2 -me-2 rounded-full inline-flex items-center justify-center hover:bg-[var(--nx-surface-soft)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Skor Kepuasan 1 sampai 5">
            {[1, 2, 3, 4, 5].map((score) => (
              <button
                key={score}
                type="button"
                role="radio"
                aria-checked={rating === score}
                onClick={() => setRating(score)}
                className={cn(
                  'min-h-[44px] rounded-[14px] border text-sm font-bold nx-tabular transition-colors cursor-pointer',
                  rating === score
                    ? 'bg-[var(--nx-ink)] text-[var(--nx-text-inverse)] border-[var(--nx-ink)]'
                    : 'bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline)] hover:border-[var(--nx-ink)]'
                )}
              >
                {score}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-[10px] opacity-70 px-0.5">
            <span>{isAr ? 'صعب جداً' : 'Kurang mudah'}</span>
            <span>{isAr ? 'سهل جداً' : 'Sangat mudah'}</span>
          </div>

          {rating !== null && (
            <div className="space-y-2 pt-1">
              <label className="block text-[11px] font-medium">
                {isAr ? 'ملاحظة إضافية (اختياري)' : 'Ada catatan singkat? (opsional)'}
              </label>
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  isAr ? 'شاركنا اقتراحك...' : 'Bagian mana yang terasa membingungkan atau membantu...'
                }
                className="w-full rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] px-3 py-2 text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/50"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-full bg-[var(--nx-ink)] text-[var(--nx-text-inverse)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isAr ? 'إرسال التقييم' : 'Kirim Penilaian'}</span>
              </button>
            </div>
          )}
        </form>
      )}
    </aside>
  );
};
