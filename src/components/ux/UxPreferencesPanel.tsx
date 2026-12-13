// [Prinsip: 05. User-Centered Design] - Panel kontrol preferensi aksesibilitas & kenyamanan pengguna (kontras tinggi, kurangi gerak, skala teks).
// [Prinsip: 10. Persona] - Pemilihan mode antarmuka terpandu ('guided') vs ringkas ('compact') sesuai tingkat keahlian/peran.

import React from 'react';
import { Contrast, SlidersHorizontal, LayoutGrid, Type, Fingerprint } from 'lucide-react';
import { useUIStore } from '@/stores/useUIStore';
import { uxTelemetryService } from '@/services/uxTelemetryService';
import { cn } from '@/utils/cn';

interface PreferenceRowConfig {
  testId: string;
  icon: typeof Contrast;
  label: string;
  hint?: string;
  valueLabel: string;
  isActive: boolean;
  isSwitch?: boolean;
  onToggle: () => void;
}

export interface UxPreferencesPanelProps {
  embedded?: boolean;
}

export const UxPreferencesPanel: React.FC<UxPreferencesPanelProps> = ({
  embedded = false,
}) => {
  const {
    locale,
    highContrast,
    reducedMotionPreference,
    interfaceDensity,
    fontScale,
    biometricLockEnabled,
    setHighContrast,
    setReducedMotionPreference,
    setInterfaceDensity,
    setFontScale,
    setBiometricLockEnabled,
  } = useUIStore();
  const isAr = locale === 'ar';
  const isReduced = reducedMotionPreference === 'reduce';

  const rows: PreferenceRowConfig[] = [
    {
      testId: 'toggle-high-contrast',
      icon: Contrast,
      label: isAr ? 'وضع التباين العالي' : 'Kontras Tinggi',
      valueLabel: highContrast ? (isAr ? 'مفعل' : 'Aktif') : isAr ? 'إيقاف' : 'Mati',
      isActive: highContrast,
      isSwitch: true,
      onToggle: () => {
        const next = !highContrast;
        setHighContrast(next);
        uxTelemetryService.trackEvent('pref_high_contrast', 'interaction', { enabled: next });
      },
    },
    {
      testId: 'toggle-reduced-motion',
      icon: SlidersHorizontal,
      label: isAr ? 'تقليل الحركة' : 'Kurangi Animasi',
      valueLabel: isReduced ? (isAr ? 'مفعل' : 'Aktif') : isAr ? 'النظام' : 'Otomatis',
      isActive: isReduced,
      isSwitch: true,
      onToggle: () => {
        const next = isReduced ? 'system' : 'reduce';
        setReducedMotionPreference(next);
        uxTelemetryService.trackEvent('pref_reduced_motion', 'interaction', { pref: next });
      },
    },
    {
      testId: 'toggle-interface-density',
      icon: LayoutGrid,
      label: isAr ? 'كثافة الواجهة' : 'Gaya Tampilan',
      valueLabel:
        interfaceDensity === 'compact'
          ? isAr
            ? 'مضغوط'
            : 'Ringkas'
          : isAr
          ? 'موجه'
          : 'Terpandu',
      isActive: false,
      onToggle: () => {
        const next = interfaceDensity === 'guided' ? 'compact' : 'guided';
        setInterfaceDensity(next);
        uxTelemetryService.trackEvent('pref_density', 'interaction', { density: next });
      },
    },
    {
      testId: 'toggle-font-scale',
      icon: Type,
      label: isAr ? 'حجم النص' : 'Ukuran Teks',
      valueLabel:
        fontScale === 'large' ? (isAr ? 'كبير' : 'Besar') : isAr ? 'قياسي' : 'Normal',
      isActive: false,
      onToggle: () => {
        const next = fontScale === 'normal' ? 'large' : 'normal';
        setFontScale(next);
        uxTelemetryService.trackEvent('pref_font_scale', 'interaction', { fontScale: next });
      },
    },
    {
      testId: 'toggle-biometric-lock',
      icon: Fingerprint,
      label: isAr ? 'قفل قسيمة الراتب بالبصمة' : 'Kunci Biometrik Slip Gaji',
      hint: isAr ? 'بصمة أو رمز PIN في أندرويد' : 'Sidik jari atau PIN di aplikasi Android',
      valueLabel: biometricLockEnabled ? (isAr ? 'مفعل' : 'Aktif') : isAr ? 'إيقاف' : 'Mati',
      isActive: biometricLockEnabled,
      isSwitch: true,
      onToggle: () => {
        const next = !biometricLockEnabled;
        setBiometricLockEnabled(next);
        uxTelemetryService.trackEvent('pref_biometric_lock', 'interaction', { enabled: next });
      },
    },
  ];

  return (
    <section
      aria-label={isAr ? 'تفضيلات سهولة الاستخدام' : 'Preferensi Aksesibilitas & Kenyamanan'}
      data-testid="ux-preferences-panel"
      className={cn(
        'divide-y divide-[var(--nx-hairline)] text-[var(--nx-ink)]',
        !embedded && 'rounded-[18px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden'
      )}
    >
      {!embedded && (
        <div className="px-4 py-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-[0.06em] opacity-65">
            {isAr ? 'تفضيلات الوصول وتجربة الاستخدام' : 'Aksesibilitas & Mode Kerja'}
          </h3>
        </div>
      )}

      {rows.map((row) => {
        const Icon = row.icon;
        return (
          <div
            key={row.testId}
            className={cn(
              'py-2.5 min-h-[50px] flex items-center justify-between gap-3',
              embedded ? 'px-4 sm:px-5' : 'px-4'
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Icon aria-hidden="true" className="w-4 h-4 opacity-70 shrink-0" />
              <div className="min-w-0">
                <p className="text-[13px] font-medium truncate">{row.label}</p>
                {row.hint && (
                  <p className="text-[11px] opacity-60 truncate">{row.hint}</p>
                )}
              </div>
            </div>

            <button
              type="button"
              role={row.isSwitch ? 'switch' : undefined}
              aria-checked={row.isSwitch ? row.isActive : undefined}
              data-testid={row.testId}
              onClick={row.onToggle}
              className={cn(
                'min-h-[36px] min-w-[72px] px-3 rounded-full text-xs font-medium border transition-colors cursor-pointer shrink-0 active:scale-[0.98]',
                row.isActive
                  ? 'bg-[var(--nx-ink)] text-[var(--nx-text-inverse)] border-[var(--nx-ink)]'
                  : 'bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]'
              )}
            >
              {row.valueLabel}
            </button>
          </div>
        );
      })}
    </section>
  );
};
