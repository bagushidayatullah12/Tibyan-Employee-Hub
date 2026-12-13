// src/pages/shared/SettingsPage.tsx
// Simplified, clean single-layer Settings Center across Portal Pegawai and all Admin / Operational Portals

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRightLeft,
  Bell,
  CalendarClock,
  Check,
  Compass,
  Download,
  Globe,
  LogOut,
  MapPin,
  Monitor,
  Moon,
  RotateCcw,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  Smartphone,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui';
import { UxPreferencesPanel } from '@/components/ux';
import { RoleSwitcher } from '@/components/layout/RoleSwitcher';
import { PrayerScheduleModal } from '@/components/layout/PrayerScheduleModal';
import { PrayerLocationModal } from '@/components/layout/PrayerLocationModal';
import { PushDiagnosticsPanel } from '@/components/notifications/PushDiagnosticsPanel';
import { useNotificationsFeed } from '@/hooks/useNotificationsFeed';
import {
  canAccessModule,
  canSwitchRole,
  getDashboardsForRoles,
  getPrimaryRole,
  getRolePortalInfo,
  getShellForRoles,
  isSuperAdmin,
} from '@/modules/auth/scopeResolver';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { prayerNotificationService } from '@/services/prayerNotificationService';
import { useAuthStore } from '@/stores/useAuthStore';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { useUIStore } from '@/stores/useUIStore';
import type { RoleCode } from '@/types/auth';
import type { ThemeMode } from '@/types/common';
import { cn } from '@/utils/cn';
import {
  OBLIGATORY_PRAYER_IDS,
  loadPrayerPushPrefs,
  setPrayerPushEnabled,
  setSinglePrayerPushEnabled,
  type ObligatoryPrayerId,
  type PrayerPushPrefs,
} from '@/utils/prayerNotificationEngine';
import { getTibyanQiblaInfo } from '@/utils/prayerTimes';

type SettingsCategory = 'all' | 'appearance' | 'prayer' | 'notifications' | 'account';

const PRAYER_META: Record<ObligatoryPrayerId, { id: string; ar: string }> = {
  subuh: { id: 'Subuh', ar: 'الفجر' },
  dzuhur: { id: 'Dzuhur', ar: 'الظهر' },
  ashar: { id: 'Ashar', ar: 'العصر' },
  maghrib: { id: 'Maghrib', ar: 'المغرب' },
  isya: { id: 'Isya', ar: 'العشاء' },
};

const THEME_OPTIONS: {
  value: ThemeMode;
  labelId: string;
  labelAr: string;
  icon: typeof Sun;
}[] = [
  { value: 'light', labelId: 'Terang', labelAr: 'فاتح', icon: Sun },
  { value: 'dark', labelId: 'Gelap', labelAr: 'داكن', icon: Moon },
  { value: 'system', labelId: 'Sistem', labelAr: 'تلقائي', icon: Monitor },
];

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    theme,
    setTheme,
    locale,
    setLocale,
    activeViewMode,
    setActiveViewMode,
  } = useUIStore();
  const {
    profile,
    roles,
    assignedRoles,
    activeRoleCode,
    activeInstitution,
    switchActiveRole,
    logout,
  } = useAuthStore();

  const locationStore = usePrayerLocationStore();
  const {
    pushStatus,
    isActivatingPush,
    testPushSent,
    activatePush,
    sendTestPush,
  } = useNotificationsFeed({ limit: 10, enableBackgroundSync: false });

  const isAr = locale === 'ar';

  const [activeCategory, setActiveCategory] = useState<SettingsCategory>('all');
  const [prayerPrefs, setPrayerPrefs] = useState<PrayerPushPrefs>(() =>
    loadPrayerPushPrefs()
  );
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [confirmResetLocation, setConfirmResetLocation] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    const syncPrefs = () => {
      setPrayerPrefs(loadPrayerPushPrefs());
    };
    window.addEventListener('tibyan:prayer-push-prefs-changed', syncPrefs);
    return () => {
      window.removeEventListener('tibyan:prayer-push-prefs-changed', syncPrefs);
    };
  }, []);

  const coords = locationStore.getActiveCoordinates();
  const qiblaInfo = useMemo(
    () =>
      getTibyanQiblaInfo(
        coords,
        locationStore.displayNameId,
        locationStore.displayNameAr
      ),
    [coords, locationStore.displayNameId, locationStore.displayNameAr]
  );

  const effectiveAssigned = useMemo(
    () => (assignedRoles && assignedRoles.length > 0 ? assignedRoles : roles),
    [assignedRoles, roles]
  );
  const availableRoleConfigs = useMemo(
    () => getDashboardsForRoles(effectiveAssigned),
    [effectiveAssigned]
  );
  const currentActiveRoleCode =
    activeRoleCode || roles[0]?.role_code || effectiveAssigned[0]?.role_code || 'pegawai';
  const primaryRoleCode = getPrimaryRole(roles);
  const portalInfo = getRolePortalInfo(primaryRoleCode);
  const verifiedShell = getShellForRoles(roles);
  const isMultiRole = canSwitchRole(effectiveAssigned);

  const handleSettingsRoleSwitch = (targetRoleCode: RoleCode) => {
    if (targetRoleCode === currentActiveRoleCode) {
      return;
    }
    const switched = switchActiveRole(targetRoleCode);
    if (switched) {
      navigate('/', { replace: true });
    }
  };
  const canPreviewMode = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') &&
      (isSuperAdmin(roles) || isSuperAdmin(effectiveAssigned))
  );

  const isNativeApk = capacitorPushBridge.isNativeAndroidApk();
  const apkInfo = capacitorPushBridge.getApkVersionInfo();
  const ignoringBattery = isNativeApk
    ? capacitorPushBridge.isIgnoringBatteryOptimizations()
    : true;

  const categoryTabs: {
    id: SettingsCategory;
    label: string;
    icon: typeof Settings;
  }[] = [
    { id: 'all', label: isAr ? 'الكل' : 'Semua', icon: Settings },
    { id: 'appearance', label: isAr ? 'المظهر' : 'Tampilan', icon: Sun },
    { id: 'prayer', label: isAr ? 'الصلاة والقبلة' : 'Sholat & Kiblat', icon: Compass },
    { id: 'notifications', label: isAr ? 'الإشعارات' : 'Notifikasi', icon: Bell },
    { id: 'account', label: isAr ? 'الحساب' : 'Akun & APK', icon: Shield },
  ];

  const showSection = (section: Exclude<SettingsCategory, 'all'>) =>
    activeCategory === 'all' || activeCategory === section;

  const handleThemeSelect = (next: ThemeMode) => {
    setTheme(next);
    const labelMap: Record<ThemeMode, { id: string; ar: string }> = {
      light: { id: 'Terang', ar: 'الفاتح' },
      dark: { id: 'Gelap', ar: 'الداكن' },
      system: { id: 'Sistem', ar: 'التلقائي' },
    };
    setFeedbackMsg(
      isAr
        ? `تم تحديث المظهر إلى: ${labelMap[next].ar}`
        : `Tema diubah ke ${labelMap[next].id}.`
    );
  };

  const handleLocaleSelect = (next: 'id' | 'ar') => {
    setLocale(next);
    setFeedbackMsg(
      next === 'ar'
        ? 'تم تحويل اللغة والاتجاه إلى العربية (RTL).'
        : 'Bahasa diubah ke Bahasa Indonesia (LTR).'
    );
  };

  const handleMasterPrayerToggle = () => {
    const nextEnabled = !prayerPrefs.enabled;
    const updated = setPrayerPushEnabled(nextEnabled);
    setPrayerPrefs(updated);
    prayerNotificationService.syncNativePrayerBridge();
    setFeedbackMsg(
      isAr
        ? nextEnabled
          ? 'تم تفعيل تنبيهات الصلوات الخمس.'
          : 'تم إيقاف تنبيهات الصلوات الخمس.'
        : nextEnabled
          ? 'Pengingat sholat 5 waktu diaktifkan.'
          : 'Pengingat sholat 5 waktu dinonaktifkan.'
    );
  };

  const handleSinglePrayerToggle = (id: ObligatoryPrayerId) => {
    const nextVal = !prayerPrefs.prayers[id];
    const updated = setSinglePrayerPushEnabled(id, nextVal);
    setPrayerPrefs(updated);
    prayerNotificationService.syncNativePrayerBridge();
    const label = isAr ? PRAYER_META[id].ar : PRAYER_META[id].id;
    setFeedbackMsg(
      isAr
        ? `${nextVal ? 'تم تفعيل' : 'تم إيقاف'} تنبيه ${label}.`
        : `Pengingat ${label} ${nextVal ? 'diaktifkan' : 'dinonaktifkan'}.`
    );
  };

  const handleConfirmResetLocation = () => {
    locationStore.resetToTibyanDefault();
    prayerNotificationService.syncNativePrayerBridge();
    setConfirmResetLocation(false);
    setFeedbackMsg(
      isAr
        ? 'تمت استعادة الموقع الافتراضي لمؤسسة التبيان.'
        : 'Lokasi dikembalikan ke default Ponpes At Tibyan.'
    );
  };

  const handleConfirmLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const pushStatusLabel = isNativeApk
    ? isAr
      ? 'تطبيق أندرويد'
      : 'Native Android'
    : pushStatus === 'granted'
      ? isAr
        ? 'مفعّلة'
        : 'Aktif'
      : pushStatus === 'denied'
        ? isAr
          ? 'محظورة'
          : 'Diblokir'
        : isAr
          ? 'غير مفعّلة'
          : 'Belum Aktif';

  const canManageEmployees = canAccessModule(
    roles,
    'employees',
    activeInstitution?.id
  );

  return (
    <div data-testid="settings-page" className="w-full max-w-5xl space-y-4 sm:space-y-5 pb-8">
      {/* Compact Inline Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          <Settings className="w-5 h-5 sm:w-6 sm:h-6 text-[var(--nx-ink)] shrink-0" />
          <h1 className="nx-display-title text-[var(--nx-ink)]">
            {isAr ? 'الإعدادات' : 'Pengaturan'}
          </h1>
          <span
            data-testid="settings-portal-badge"
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-ink)] border border-[var(--nx-hairline)]"
          >
            <Shield className="w-3 h-3 shrink-0" />
            <span>{isAr ? portalInfo.portalNameAr : portalInfo.portalNameId}</span>
          </span>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => navigate(-1)}
          className="shrink-0"
        >
          <ArrowLeft className="rtl:rotate-180" />
          <span>{isAr ? 'رجوع' : 'Kembali'}</span>
        </Button>
      </header>

      {/* Inline Status Feedback */}
      {feedbackMsg && (
        <div
          role="status"
          data-testid="settings-feedback-banner"
          className="rounded-[14px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-[var(--nx-ink)]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{feedbackMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="text-[11px] font-semibold underline underline-offset-4 cursor-pointer text-[var(--nx-ink)]"
          >
            {isAr ? 'إغلاق' : 'Tutup'}
          </button>
        </div>
      )}

      {/* Clean Filter Tabs */}
      <div
        role="tablist"
        aria-label={isAr ? 'أقسام الإعدادات' : 'Kategori Pengaturan'}
        className="flex flex-wrap items-center gap-1.5"
      >
        {categoryTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`settings-tab-${tab.id}`}
              onClick={() => setActiveCategory(tab.id)}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border transition-[transform,background-color] duration-160 ease-nx active:scale-[0.98] cursor-pointer',
                isActive
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white border-[#064e3b] dark:border-emerald-600'
                  : 'bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline)]'
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Section 1: Tampilan, Bahasa & Aksesibilitas (Single Flat Grouped Surface) */}
      {showSection('appearance') && (
        <section
          data-testid="settings-section-appearance"
          className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden divide-y divide-[var(--nx-hairline)]"
        >
          <div className="px-4 sm:px-5 py-2.5">
            <h2 className="nx-eyebrow text-[var(--nx-ink)] opacity-75">
              {isAr ? 'المظهر واللغة وإمكانية الوصول' : 'Tampilan, Bahasa & Aksesibilitas'}
            </h2>
          </div>

          {/* Theme Row */}
          <div className="px-4 sm:px-5 py-3 min-h-[54px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <Sun className="w-4 h-4 text-[var(--nx-ink)] opacity-70 shrink-0" />
              <span className="text-[13px] font-medium text-[var(--nx-ink)]">
                {isAr ? 'مظهر التطبيق' : 'Tema Tampilan'}
              </span>
            </div>

            <div className="inline-flex items-center p-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] self-start sm:self-center">
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = theme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`settings-theme-${opt.value}`}
                    aria-pressed={active}
                    onClick={() => handleThemeSelect(opt.value)}
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 h-7 px-3 rounded-full text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                        : 'text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)]'
                    )}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? opt.labelAr : opt.labelId}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Language Row */}
          <div className="px-4 sm:px-5 py-3 min-h-[54px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <Globe className="w-4 h-4 text-[var(--nx-ink)] opacity-70 shrink-0" />
              <span className="text-[13px] font-medium text-[var(--nx-ink)]">
                {isAr ? 'لغة الواجهة' : 'Bahasa'}
              </span>
            </div>

            <div className="inline-flex items-center p-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] self-start sm:self-center">
              <button
                type="button"
                data-testid="settings-locale-id"
                aria-pressed={locale === 'id'}
                onClick={() => handleLocaleSelect('id')}
                className={cn(
                  'h-7 px-3 rounded-full text-xs font-medium transition-colors cursor-pointer inline-flex items-center justify-center',
                  locale === 'id'
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)]'
                )}
              >
                Indonesia
              </button>
              <button
                type="button"
                data-testid="settings-locale-ar"
                aria-pressed={locale === 'ar'}
                onClick={() => handleLocaleSelect('ar')}
                className={cn(
                  'h-7 px-3 rounded-full text-xs font-medium transition-colors cursor-pointer inline-flex items-center justify-center',
                  locale === 'ar'
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)]'
                )}
              >
                العربية (RTL)
              </button>
            </div>
          </div>

          {/* Embedded Accessibility Rows (no nested card border) */}
          <UxPreferencesPanel embedded />
        </section>
      )}

      {/* Section 2: Sholat & Kiblat (Single Compact Summary Row) */}
      {showSection('prayer') && (
        <section
          data-testid="settings-section-prayer"
          className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden divide-y divide-[var(--nx-hairline)]"
        >
          <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-2">
            <h2 className="nx-eyebrow text-[var(--nx-ink)] opacity-75">
              {isAr ? 'مواقيت الصلاة والقبلة' : 'Sholat & Arah Kiblat'}
            </h2>
            <span className="text-[11px] font-medium text-[var(--nx-ink)] opacity-65">
              {locationStore.isCustom
                ? isAr
                  ? 'موقع مخصص'
                  : 'Lokasi Kustom'
                : isAr
                  ? 'افتراضي التبيان'
                  : 'Default Ponpes'}
            </span>
          </div>

          <div className="px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <MapPin className="w-4 h-4 text-[var(--nx-ink)] opacity-70 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p
                  data-testid="settings-active-location-name"
                  className="text-[13px] font-semibold text-[var(--nx-ink)]"
                >
                  {isAr ? locationStore.displayNameAr : locationStore.displayNameId}
                </p>
                <p className="text-xs text-[var(--nx-ink)] opacity-70 mt-0.5 nx-tabular">
                  {locationStore.latitude.toFixed(4)}°, {locationStore.longitude.toFixed(4)}° ·{' '}
                  {locationStore.timezoneLabel} ·{' '}
                  {isAr ? qiblaInfo.directionHintAr : qiblaInfo.directionHintId} ·{' '}
                  {isAr ? qiblaInfo.distanceLabelAr : qiblaInfo.distanceLabelId}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="settings-open-location-modal"
                onClick={() => locationStore.setModalOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 text-xs font-medium rounded-full bg-[#064e3b] dark:bg-emerald-600 text-white hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'تحديد الموقع' : 'Ubah Lokasi'}</span>
              </button>

              <button
                type="button"
                data-testid="settings-open-schedule-modal"
                onClick={() => setIsScheduleOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] transition-all cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'الجدول والبوصلة' : 'Jadwal & Kompas'}</span>
              </button>

              {locationStore.isCustom && !confirmResetLocation && (
                <button
                  type="button"
                  data-testid="settings-reset-location"
                  onClick={() => setConfirmResetLocation(true)}
                  className="inline-flex items-center justify-center gap-1 h-8 px-3 text-xs font-medium rounded-full border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'استعادة' : 'Reset'}</span>
                </button>
              )}

              {confirmResetLocation && (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="settings-confirm-reset-location"
                    onClick={handleConfirmResetLocation}
                    className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] inline-flex items-center justify-center cursor-pointer"
                  >
                    {isAr ? 'تأكيد الاستعادة' : 'Ya, Reset'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetLocation(false)}
                    className="h-8 px-3 rounded-full text-xs font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] inline-flex items-center justify-center cursor-pointer"
                  >
                    {isAr ? 'إلغاء' : 'Batal'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Section 3: Notifikasi & Sholat 5 Waktu (Clean 2-Row Flat Surface) */}
      {showSection('notifications') && (
        <section
          data-testid="settings-section-notifications"
          className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden divide-y divide-[var(--nx-hairline)]"
        >
          <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-2">
            <h2 className="nx-eyebrow text-[var(--nx-ink)] opacity-75">
              {isAr ? 'الإشعارات وأذان الصلوات' : 'Notifikasi & Pengingat Sholat'}
            </h2>
            <Link
              to="/notifications"
              className="text-[11px] font-semibold text-[var(--nx-ink)] hover:underline underline-offset-4"
            >
              {isAr ? 'مركز الإشعارات' : 'Pusat Notifikasi'} →
            </Link>
          </div>

          {/* Push Device Status Row */}
          <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap min-w-0">
              <Bell className="w-4 h-4 text-[var(--nx-ink)] opacity-70 shrink-0" />
              <span className="text-[13px] font-medium text-[var(--nx-ink)]">
                {isAr ? 'حالة الإشعارات الفورية' : 'Status Push Perangkat'}
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                {pushStatusLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {pushStatus === 'default' && (
                <button
                  type="button"
                  data-testid="settings-activate-push"
                  disabled={isActivatingPush}
                  onClick={() => void activatePush()}
                  className="inline-flex items-center justify-center h-8 px-3.5 text-xs font-medium rounded-full bg-[#064e3b] dark:bg-emerald-600 text-white hover:opacity-90 active:scale-[0.98] cursor-pointer"
                >
                  {isActivatingPush
                    ? isAr
                      ? 'جارٍ التفعيل...'
                      : 'Mengaktifkan...'
                    : isAr
                      ? 'تفعيل'
                      : 'Aktifkan Push'}
                </button>
              )}
              {pushStatus === 'granted' && (
                <>
                  <button
                    type="button"
                    data-testid="settings-open-diagnostics"
                    onClick={() => setIsDiagnosticsOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] cursor-pointer"
                  >
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? 'تشخيص' : 'Diagnostik'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="settings-send-test-push"
                    disabled={testPushSent}
                    onClick={() => void sendTestPush()}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 text-xs font-medium rounded-full bg-[#064e3b] dark:bg-emerald-600 text-white hover:opacity-90 active:scale-[0.98] cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {testPushSent
                        ? isAr
                          ? 'تم الإرسال'
                          : 'Terkirim'
                        : isAr
                          ? 'اختبار'
                          : 'Uji Push'}
                    </span>
                  </button>
                </>
              )}
              {pushStatus === 'denied' && (
                <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[11px] font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'محظور في المتصفح' : 'Diblokir Browser'}</span>
                </span>
              )}
              {isNativeApk && (
                <>
                  {!ignoringBattery && (
                    <button
                      type="button"
                      onClick={() => capacitorPushBridge.requestIgnoreBatteryOptimizations()}
                      className="inline-flex items-center justify-center h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] cursor-pointer"
                    >
                      {isAr ? 'السماح بالخلفية' : 'Izinkan Latar'}
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="settings-native-channel-btn"
                    onClick={() => capacitorPushBridge.openNativeNotificationSettings()}
                    className="inline-flex items-center justify-center h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] cursor-pointer"
                  >
                    {isAr ? 'إعدادات القناة' : 'Channel OS'}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 5 Obligatory Prayers Row */}
          <div className="px-4 sm:px-5 py-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-[var(--nx-ink)]">
                  {isAr ? 'تذكير الصلوات الخمس المفروضة' : 'Pengingat Masuk Waktu Sholat 5 Waktu'}
                </p>
                <p className="text-[11px] text-[var(--nx-ink)] opacity-65">
                  {isAr
                    ? 'متزامن بين الويب وتطبيق أندرويد.'
                    : 'Sinkron antara web PWA dan alarm APK Android.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prayerPrefs.enabled}
                aria-label={isAr ? 'تفعيل تذكير الصلوات الخمس' : 'Aktifkan pengingat sholat 5 waktu'}
                data-testid="settings-prayer-master-toggle"
                onClick={handleMasterPrayerToggle}
                className={cn(
                  'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)]',
                  prayerPrefs.enabled
                    ? 'bg-[#064e3b] dark:bg-emerald-600 border-[#064e3b] dark:border-emerald-600'
                    : 'bg-[var(--nx-field)] border-[var(--nx-hairline-strong)]'
                )}
              >
                <span
                  className={cn(
                    'inline-block h-4 w-4 rounded-full transition-transform',
                    prayerPrefs.enabled
                      ? 'translate-x-5 rtl:-translate-x-5 bg-white'
                      : 'translate-x-1 rtl:-translate-x-1 bg-[var(--nx-ink)]'
                  )}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {OBLIGATORY_PRAYER_IDS.map((prayerId) => {
                const isOn = prayerPrefs.prayers[prayerId] && prayerPrefs.enabled;
                const label = isAr ? PRAYER_META[prayerId].ar : PRAYER_META[prayerId].id;
                return (
                  <button
                    key={prayerId}
                    type="button"
                    role="switch"
                    aria-checked={isOn}
                    disabled={!prayerPrefs.enabled}
                    data-testid={`settings-prayer-toggle-${prayerId}`}
                    onClick={() => handleSinglePrayerToggle(prayerId)}
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                      isOn
                        ? 'bg-[#064e3b] dark:bg-emerald-600 text-white border-[#064e3b] dark:border-emerald-600'
                        : 'bg-[var(--nx-field)] border-[var(--nx-hairline)] text-[var(--nx-ink)] opacity-75 hover:opacity-100'
                    )}
                  >
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Section 4: Akun, Aplikasi Android & Sesi (Crisp Grouped Surface with Full Multi-Role Selector) */}
      {showSection('account') && (
        <section
          data-testid="settings-section-account"
          className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] divide-y divide-[var(--nx-hairline)] [&>*:first-child]:rounded-t-[19px] [&>*:last-child]:rounded-b-[19px]"
        >
          <div className="px-4 sm:px-5 py-2.5">
            <h2 className="nx-eyebrow text-[var(--nx-ink)] opacity-75">
              {isAr ? 'الحساب والتطبيق والجلسة' : 'Akun, Aplikasi & Sesi'}
            </h2>
          </div>

          {/* Account & Role Row */}
          <div className="px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[var(--nx-ink)]">
                {profile?.full_name || (isAr ? 'موظف التبيان' : 'Pengguna Tibyan Employee Hub')}
              </p>
              <p className="text-xs text-[var(--nx-ink)] opacity-70 mt-0.5 break-all">
                {profile?.email || '-'} · {activeInstitution?.name || 'Ponpes At Tibyan'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isMultiRole ? (
                <RoleSwitcher variant="employee" />
              ) : (
                <span className="inline-flex items-center h-8 px-3.5 rounded-full text-xs font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                  {isAr ? portalInfo.portalNameAr : portalInfo.portalNameId}
                </span>
              )}

              {verifiedShell === 'employee' ? (
                <Link
                  to="/employees"
                  data-testid="settings-self-profile-link"
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] transition-colors"
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'ملفي' : 'Profil Saya'}</span>
                </Link>
              ) : (
                canManageEmployees && (
                  <Link
                    to="/employees"
                    data-testid="settings-admin-employees-link"
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] transition-colors"
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? 'بيانات الموظفين' : 'Data Pegawai'}</span>
                  </Link>
                )
              )}

              {canPreviewMode && (
                <div
                  data-testid="settings-preview-switcher"
                  className="inline-flex items-center p-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)]"
                >
                  <button
                    type="button"
                    data-testid="settings-preview-employee"
                    onClick={() => setActiveViewMode('employee')}
                    className={cn(
                      'h-7 px-3 rounded-full text-xs font-medium inline-flex items-center justify-center cursor-pointer transition-colors',
                      activeViewMode === 'employee'
                        ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                        : 'text-[var(--nx-ink)]'
                    )}
                  >
                    {isAr ? 'موظف' : 'Pegawai'}
                  </button>
                  <button
                    type="button"
                    data-testid="settings-preview-admin"
                    onClick={() => setActiveViewMode('admin')}
                    className={cn(
                      'h-7 px-3 rounded-full text-xs font-medium inline-flex items-center justify-center cursor-pointer transition-colors',
                      activeViewMode === 'admin'
                        ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                        : 'text-[var(--nx-ink)]'
                    )}
                  >
                    {isAr ? 'مشرف' : 'Admin'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Dedicated Multi-Role Direct Selector Row (all roles immediately visible without dropdown clipping) */}
          {isMultiRole && (
            <div
              data-testid="settings-multi-role-switcher"
              className="px-4 sm:px-5 py-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ArrowRightLeft className="w-4 h-4 text-[var(--nx-ink)] opacity-70 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[var(--nx-ink)]">
                      {isAr ? 'تبديل دور الحساب' : 'Beralih Peran Akun'}
                    </p>
                    <p className="text-[11px] text-[var(--nx-ink)] opacity-65">
                      {isAr
                        ? `اختر دورًا من ${availableRoleConfigs.length} أدوار مسندة لهذا الحساب.`
                        : `Pilih 1 dari ${availableRoleConfigs.length} peran yang dipegang akun ini.`}
                    </p>
                  </div>
                </div>
                <span
                  data-testid="settings-multi-role-count"
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] shrink-0 nx-tabular"
                >
                  {availableRoleConfigs.length} {isAr ? 'أدوار' : 'Peran'}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label={isAr ? 'اختيار دور الحساب النشط' : 'Pilih peran aktif akun'}
                className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              >
                {availableRoleConfigs.map((cfg) => {
                  const isActive = cfg.roleCode === currentActiveRoleCode;
                  return (
                    <button
                      key={cfg.roleCode}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`settings-role-option-${cfg.roleCode}`}
                      onClick={() => handleSettingsRoleSwitch(cfg.roleCode)}
                      className={cn(
                        'w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-[14px] border text-start transition-[transform,background-color,border-color] duration-160 ease-nx active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)]',
                        isActive
                          ? 'bg-[#064e3b] dark:bg-emerald-600 text-white border-[#064e3b] dark:border-emerald-600'
                          : 'bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-ink)] border-[var(--nx-hairline)]'
                      )}
                    >
                      <div className="min-w-0">
                        <p
                          className={cn(
                            'text-xs font-semibold truncate',
                            isActive ? 'text-white' : 'text-[var(--nx-ink)]'
                          )}
                        >
                          {isAr ? cfg.shortLabelAr : cfg.shortLabelId}
                        </p>
                        <p
                          className={cn(
                            'text-[11px] truncate mt-0.5',
                            isActive ? 'text-white/85' : 'text-[var(--nx-ink)] opacity-65'
                          )}
                        >
                          {isAr ? cfg.titleAr : cfg.titleId}
                        </p>
                      </div>
                      {isActive ? (
                        <span
                          data-testid={`settings-role-active-badge-${cfg.roleCode}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-white/40 bg-transparent text-white shrink-0"
                        >
                          <Check className="w-3 h-3 shrink-0" />
                          <span>{isAr ? 'نشط' : 'Aktif'}</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-[var(--nx-ink)] opacity-80 shrink-0">
                          {isAr ? 'تفعيل' : 'Pilih'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Android APK Row */}
          <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Smartphone className="w-4 h-4 text-[var(--nx-ink)] opacity-70 shrink-0" />
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-[var(--nx-ink)]">
                  {isAr ? 'تطبيق أندرويد (APK)' : 'Aplikasi Android (APK)'}
                </p>
                <p className="text-[11px] text-[var(--nx-ink)] opacity-65">
                  {apkInfo.isNative
                    ? isAr
                      ? `مثبت: ${apkInfo.versionName || 'Native'}`
                      : `Terpasang: ${apkInfo.versionName || 'Native APK'}`
                    : 'Tibyan-Employee-Hub.apk'}
                </p>
              </div>
            </div>

            {apkInfo.isNative ? (
              <button
                type="button"
                data-testid="settings-apk-update-btn"
                onClick={() =>
                  capacitorPushBridge.openExternalApkUpdate('/tibyan-employee-hub.apk')
                }
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'تحديث APK' : 'Perbarui APK'}</span>
              </button>
            ) : (
              <a
                href="/tibyan-employee-hub.apk"
                download="Tibyan-Employee-Hub.apk"
                data-testid="settings-apk-download-link"
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] transition-colors shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'تحميل APK' : 'Unduh APK'}</span>
              </a>
            )}
          </div>

          {/* Logout Row */}
          <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <LogOut className="w-4 h-4 text-[var(--nx-ink)] opacity-70 shrink-0 rtl:rotate-180" />
              <span className="text-[13px] font-medium text-[var(--nx-ink)]">
                {isAr ? 'جلسة الحساب' : 'Keluar dari Sesi'}
              </span>
            </div>

            {!confirmLogout ? (
              <button
                type="button"
                data-testid="settings-logout-btn"
                onClick={() => setConfirmLogout(true)}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 text-xs font-semibold rounded-full bg-[var(--nx-danger)] dark:bg-red-700 text-white hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] cursor-pointer shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-danger)]"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0 rtl:rotate-180" />
                <span>{isAr ? 'تسجيل الخروج' : 'Keluar Akun'}</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="settings-confirm-logout-btn"
                  onClick={() => void handleConfirmLogout()}
                  className="inline-flex items-center justify-center h-8 px-3.5 rounded-full text-xs font-semibold bg-[var(--nx-danger)] dark:bg-red-700 text-white hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-danger)]"
                >
                  {isAr ? 'تأكيد الخروج' : 'Ya, Keluar'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  className="inline-flex items-center justify-center h-8 px-3 rounded-full text-xs font-medium bg-[var(--nx-field)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Batal'}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Modals */}
      <PrayerScheduleModal
        isOpen={isScheduleOpen}
        onClose={() => setIsScheduleOpen(false)}
      />
      <PrayerLocationModal
        isOpen={locationStore.isModalOpen}
        onClose={() => locationStore.setModalOpen(false)}
      />
      <PushDiagnosticsPanel
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />
    </div>
  );
};
