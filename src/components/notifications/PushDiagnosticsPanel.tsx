// src/components/notifications/PushDiagnosticsPanel.tsx
// Comprehensive diagnostics modal & live server push tester for Mobile and Desktop

import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Smartphone,
  RefreshCw,
  Send,
  Sliders,
  X,
  Timer,
  Download,
} from 'lucide-react';
import { webPushService } from '@/services/webPushService';
import { capacitorPushBridge, type NativePushDiagnostics } from '@/services/capacitorPushBridge';
import { notificationService } from '@/services/notificationService';
import { HeadsUpGuide } from './HeadsUpGuide';
import type { PushDiagnostics } from '@/types/notification';
import { useUIStore } from '@/stores/useUIStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { ModalPortal } from '@/components/common';

interface PushDiagnosticsPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PushDiagnosticsPanel: React.FC<PushDiagnosticsPanelProps> = ({
  isOpen,
  onClose,
}) => {
  const { locale } = useUIStore();
  const { profile, assignedRoles, roles, activeInstitution } = useAuthStore();
  const isAr = locale === 'ar';

  const [diagnostics, setDiagnostics] = useState<PushDiagnostics | null>(null);
  const [loading, setLoading] = useState(false);
  const [testSending, setTestSending] = useState(false);
  const [testCountdown, setTestCountdown] = useState<number | null>(null);
  const [testStatus, setTestStatus] = useState<{ ok?: boolean; message?: string } | null>(null);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isReSubscribing, setIsReSubscribing] = useState(false);
  const isNativeApk = capacitorPushBridge.isNativeAndroidApk();
  const [ignoringBattery, setIgnoringBattery] = useState<boolean>(() =>
    isNativeApk ? capacitorPushBridge.isIgnoringBatteryOptimizations() : true
  );
  const [fullScreenAllowed, setFullScreenAllowed] = useState<boolean>(() =>
    isNativeApk ? capacitorPushBridge.canUseFullScreenIntent() : true
  );
  const [nativeDiag, setNativeDiag] = useState<NativePushDiagnostics | null>(() =>
    isNativeApk ? capacitorPushBridge.getNativePushDiagnostics() : null
  );

  const fetchDiagnostics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await webPushService.getDiagnostics();
      setDiagnostics(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchDiagnostics();
      setTestStatus(null);
      setTestCountdown(null);
      if (isNativeApk) {
        setIgnoringBattery(capacitorPushBridge.isIgnoringBatteryOptimizations());
        setFullScreenAllowed(capacitorPushBridge.canUseFullScreenIntent());
        setNativeDiag(capacitorPushBridge.getNativePushDiagnostics());
      }
    }
  }, [isOpen, isNativeApk, fetchDiagnostics]);

  useEffect(() => {
    if (!isOpen || !isNativeApk || typeof window === 'undefined') return;
    const refreshBatteryState = () => {
      setIgnoringBattery(capacitorPushBridge.isIgnoringBatteryOptimizations());
      setFullScreenAllowed(capacitorPushBridge.canUseFullScreenIntent());
      setNativeDiag(capacitorPushBridge.getNativePushDiagnostics());
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshBatteryState();
      }
    };
    window.addEventListener('focus', refreshBatteryState);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('focus', refreshBatteryState);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isOpen, isNativeApk]);

  const handleTriggerNativePollNow = () => {
    capacitorPushBridge.triggerNativeImmediatePoll();
    window.setTimeout(() => {
      setIgnoringBattery(capacitorPushBridge.isIgnoringBatteryOptimizations());
      setFullScreenAllowed(capacitorPushBridge.canUseFullScreenIntent());
      setNativeDiag(capacitorPushBridge.getNativePushDiagnostics());
    }, 1500);
  };

  const handleStartDelayedTest = async (delaySeconds = 10) => {
    setTestSending(true);
    setTestStatus(null);
    setTestCountdown(delaySeconds);

    // Start local visual countdown
    const interval = setInterval(() => {
      setTestCountdown((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    let nativeAlarmArmed = false;
    if (isNativeApk) {
      nativeAlarmArmed = capacitorPushBridge.scheduleNativeDelayedTestPush(
        delaySeconds,
        'Uji Pop-up Push: Tibyan Employee Hub',
        `Alhamdulillah! Notifikasi latar belakang Android APK berhasil muncul ke perangkat ${profile?.full_name || 'Pegawai'} saat aplikasi ditutup atau layar terkunci.`
      );
    }

    try {
      const result = await webPushService.sendServerTest(delaySeconds, {
        includeNativeNotification: true,
      });
      if (result.ok) {
        setTestStatus({
          ok: true,
          message:
            result.message ||
            `Uji push sedang dikirim dari server dengan jeda ${delaySeconds} detik. Segera tutup aplikasi atau kunci layar sekarang!`,
        });
      } else if (isNativeApk && nativeAlarmArmed) {
        setTestStatus({
          ok: true,
          message: `Uji push latar belakang Android APK dijadwalkan di tingkat OS (${delaySeconds} detik). Segera hapus aplikasi dari Recent Apps atau kunci layar sekarang!`,
        });
      } else if (isNativeApk && profile?.id) {
        window.setTimeout(() => {
          void notificationService
            .dispatchNotification({
              recipient_id: profile.id,
              employee_id: profile.employee_id || undefined,
              institution_id: profile.institution_id || undefined,
              target_scope: 'user',
              event_type: 'announcement.published',
              title: 'Uji Push Latar Belakang Android APK',
              body: `Alhamdulillah! Notifikasi real-time berhasil masuk ke perangkat ${profile.full_name || 'Pegawai'} saat di latar belakang.`,
              priority: 'high',
              action_url: '/notifications',
              channel: 'both',
              deduplication_key: `native.bg.test:${profile.id}:${Date.now()}`,
            })
            .catch(() => {});
        }, delaySeconds * 1000);
        setTestStatus({
          ok: true,
          message: `Uji push latar belakang Android APK dijadwalkan (${delaySeconds} detik). Segera pindah ke Recent Apps atau kunci layar sekarang!`,
        });
      } else {
        setTestStatus({
          ok: false,
          message: result.error || 'Gagal mengirim uji push dari server.',
        });
        clearInterval(interval);
        setTestCountdown(null);
      }
    } catch {
      if (isNativeApk && nativeAlarmArmed) {
        setTestStatus({
          ok: true,
          message: `Uji push latar belakang Android APK tetap aktif di tingkat OS (${delaySeconds} detik).`,
        });
      } else {
        setTestStatus({
          ok: false,
          message: 'Terjadi kesalahan jaringan saat meminta uji push.',
        });
        clearInterval(interval);
        setTestCountdown(null);
      }
    } finally {
      setTestSending(false);
    }
  };

  const handleReSubscribe = async () => {
    setIsReSubscribing(true);
    try {
      if (isNativeApk && profile?.id) {
        const effectiveRoles = (assignedRoles && assignedRoles.length > 0 ? assignedRoles : roles || [])
          .map((r) => r.role_code)
          .filter(Boolean);
        await capacitorPushBridge.syncNativeUserContext({
          userId: profile.id,
          profileId: profile.id,
          authUserId: profile.auth_user_id,
          email: profile.email,
          employeeId: profile.employee_id,
          institutionId: profile.institution_id || activeInstitution?.id || null,
          roleCodes: effectiveRoles,
        });
        capacitorPushBridge.triggerNativeImmediatePoll();
        setNativeDiag(capacitorPushBridge.getNativePushDiagnostics());
        await fetchDiagnostics();
        setTestStatus({
          ok: true,
          message: 'Alhamdulillah, sesi & token perangkat Android APK berhasil disinkronkan ulang ke server!',
        });
        return;
      }

      const res = await webPushService.subscribeCurrentDevice(profile?.id);
      if (res.ok) {
        setTestStatus({
          ok: true,
          message: 'Alhamdulillah, perangkat berhasil didaftarkan ulang ke server push!',
        });
        await fetchDiagnostics();
      } else {
        setTestStatus({
          ok: false,
          message: `Gagal mendaftarkan perangkat: ${res.reason || res.errorMessage || 'Unknown error'}`,
        });
      }
    } finally {
      setIsReSubscribing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <ModalPortal>
        <div
          className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/45 animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-labelledby="diagnostics-title"
        >
          <div className="w-full max-w-xl bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[32px] md:rounded-[28px] p-5 sm:p-6 shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] border border-[var(--nx-hairline)] max-h-[92dvh] flex flex-col">
            {/* Mobile sheet drag handle */}
            <div className="w-10 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mb-3 md:hidden shrink-0" />

            {/* Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--nx-hairline)]">
              <div className="flex items-center gap-3">
                <Activity className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <h2 id="diagnostics-title" className="text-base sm:text-lg font-bold text-[var(--nx-ink)]">
                    {isAr ? 'فحص تشخيصي للإشعارات الفورية' : 'Diagnostik & Uji Push Notification'}
                  </h2>
                  <p className="text-xs text-[var(--nx-ink)]">
                    {isAr
                      ? 'التحقق من جاهزية الخدمة والتسجيل في الخادم وهبوط الإشعارات'
                      : 'Cek kesiapan Web Push, registrasi server, dan uji notifikasi turun dari atas'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] hover:opacity-80 hover:bg-[var(--nx-field)] transition-colors cursor-pointer shrink-0"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Diagnostic status list */}
            <div className="flex-1 overflow-y-auto py-3 space-y-3 text-xs">
              {loading && !diagnostics ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-[var(--nx-ink)]">
                  <RefreshCw className="w-5 h-5 animate-spin" />
                  <span className="text-xs">Memeriksa status perangkat & server...</span>
                </div>
              ) : (
                diagnostics && (
                  <div className="space-y-2">
                    {/* Status tiles */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {/* 1. Dukungan Web Push / Layanan Push Perangkat */}
                      <div className="p-3 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-between">
                        <div>
                          <p className="text-[10px] text-[var(--nx-ink)]">
                            {isNativeApk ? 'Layanan Push Perangkat' : 'Browser Web Push'}
                          </p>
                          <p className="font-semibold text-[var(--nx-ink)]">
                            {isNativeApk
                              ? 'Aktif (Native APK)'
                              : diagnostics.isPushSupported
                                ? 'Didukung'
                                : 'Tidak Didukung'}
                          </p>
                        </div>
                        {diagnostics.isPushSupported ? (
                          <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)]" />
                        ) : (
                          <XCircle className="w-4 h-4 text-[var(--nx-ink)]" />
                        )}
                      </div>

                      {/* 2. Izin Notifikasi */}
                      <div className="p-3 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-between">
                        <div>
                          <p className="text-[10px] text-[var(--nx-ink)]">Izin Notifikasi HP</p>
                          <p className="font-semibold text-[var(--nx-ink)] capitalize">
                            {diagnostics.permissionStatus === 'granted'
                              ? 'Diizinkan (Aktif)'
                              : diagnostics.permissionStatus === 'denied'
                              ? 'Diblokir / Ditolak'
                              : 'Belum Diminta'}
                          </p>
                        </div>
                        {diagnostics.permissionStatus === 'granted' ? (
                          <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)]" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-[var(--nx-ink)]" />
                        )}
                      </div>

                      {/* 3. Registrasi Server */}
                      <div className="p-3 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-between">
                        <div>
                          <p className="text-[10px] text-[var(--nx-ink)]">Registrasi Server Push</p>
                          <p className="font-semibold text-[var(--nx-ink)]">
                            {diagnostics.isSubscribedOnServer ? 'Terdaftar Aktif' : 'Belum Terdaftar'}
                          </p>
                        </div>
                        {diagnostics.isSubscribedOnServer ? (
                          <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)]" />
                        ) : (
                          <XCircle className="w-4 h-4 text-[var(--nx-ink)]" />
                        )}
                      </div>

                      {/* 4. Tipe Perangkat & Tampilan */}
                      <div className="p-3 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-between">
                        <div>
                          <p className="text-[10px] text-[var(--nx-ink)]">Perangkat & Tampilan</p>
                          <p className="font-semibold text-[var(--nx-ink)] capitalize">
                            {diagnostics.platform} {diagnostics.oemBrand ? `(${diagnostics.oemBrand})` : ''} ·{' '}
                            {diagnostics.isStandalone ? 'PWA Terinstal' : 'Tab Browser'}
                          </p>
                        </div>
                        <Smartphone className="w-4 h-4 text-[var(--nx-ink)]" />
                      </div>
                    </div>

                    {/* Native Android APK Card */}
                    <div className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[var(--nx-ink)] flex items-center gap-1.5">
                          <Smartphone className="w-4 h-4" />
                          <span>
                            {capacitorPushBridge.isNativeAndroidApk()
                              ? 'Aplikasi Android Native (.APK) Aktif'
                              : 'Solusi 100% Pop-Up & Latar Belakang Android (.APK)'}
                          </span>
                        </p>
                        <p className="text-[11px] text-[var(--nx-ink)] leading-relaxed">
                          {capacitorPushBridge.isNativeAndroidApk()
                            ? 'Foreground Service Real-Time (remoteMessaging) & Channel IMPORTANCE_HIGH siap menerima notifikasi di latar belakang, Recent Apps, dan saat layar terkunci.'
                            : 'Instal aplikasi Android resmi (.APK) agar notifikasi selalu turun dari atas layar (Heads-Up) walau aplikasi ditutup penuh.'}
                        </p>
                        {isNativeApk && nativeDiag && (
                          <div className="flex flex-wrap gap-1.5 pt-1.5 text-[10px]">
                            <span className="px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                              FGS Real-Time: {nativeDiag.foregroundServiceRunning ? `Aktif (${nativeDiag.fgsType})` : 'Siaga Job'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                              Realtime WSS: {nativeDiag.realtimeSocketConnected ? 'Terhubung' : 'Polling Adaptif'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                              Token Perangkat: {nativeDiag.hasDevicePollToken ? 'Terdaftar' : nativeDiag.hasUserAccessToken ? 'Mode Sesi' : 'Menyinkronkan'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                              Baterai: {ignoringBattery ? 'Tidak Dibatasi' : 'Dioptimalkan'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                              Layar Kunci: {fullScreenAllowed ? 'Aktif' : 'Mati (Perlu Izin)'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                              Auto-Boot: {nativeDiag.directBootReady ? 'Siaga Pasca-Restart' : 'Menyinkronkan'}
                            </span>
                            {nativeDiag.lastPollAtMs > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular">
                                Poll Terakhir:{' '}
                                {nativeDiag.lastPollOk
                                  ? `OK (${nativeDiag.lastPollTier})`
                                  : `Ulang (${nativeDiag.lastPollStatusCode}${nativeDiag.lastPollError ? ` · ${nativeDiag.lastPollError}` : ''})`}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      {isNativeApk ? (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {!ignoringBattery && (
                            <>
                              <button
                                type="button"
                                onClick={() => capacitorPushBridge.requestIgnoreBatteryOptimizations()}
                                className="px-3.5 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-medium hover:opacity-90 active:scale-[0.98] transition-all shrink-0 cursor-pointer"
                              >
                                {isAr ? 'السماح بالخلفية' : 'Izinkan Latar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => capacitorPushBridge.openIgnoreBatteryOptimizationList()}
                                className="px-3.5 py-2 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] transition-all shrink-0 cursor-pointer"
                              >
                                {isAr ? 'عدم تحسين البطارية' : 'Jangan Optimalkan'}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => capacitorPushBridge.openOemAutoStartSettings()}
                            className="px-3.5 py-2 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] transition-all shrink-0 cursor-pointer"
                          >
                            {isAr ? 'بدء تلقائي' : 'Mulai Otomatis'}
                          </button>
                          {!fullScreenAllowed && (
                            <button
                              type="button"
                              onClick={() => capacitorPushBridge.openFullScreenIntentSettings()}
                              className="px-3.5 py-2 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] transition-all shrink-0 cursor-pointer"
                            >
                              {isAr ? 'شاشة القفل الكاملة' : 'Layar Kunci Penuh'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => capacitorPushBridge.openLockscreenWakeSettings()}
                            className="px-3.5 py-2 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] transition-all shrink-0 cursor-pointer"
                          >
                            {isAr ? 'إيقاظ شاشة القفل' : 'Bangunkan Layar OS'}
                          </button>
                          <button
                            type="button"
                            onClick={handleTriggerNativePollNow}
                            className="px-3.5 py-2 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] transition-all shrink-0 cursor-pointer"
                          >
                            Cek Poll
                          </button>
                          <button
                            type="button"
                            onClick={() => capacitorPushBridge.openNativeNotificationSettings()}
                            className="px-3.5 py-2 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] transition-all shrink-0 cursor-pointer"
                          >
                            Pengaturan Channel OS
                          </button>
                        </div>
                      ) : (
                        <a
                          href="/tibyan-employee-hub.apk"
                          download="Tibyan-Employee-Hub.apk"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-medium hover:opacity-90 active:scale-[0.98] transition-all shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh Aplikasi (.APK)</span>
                        </a>
                      )}
                    </div>

                    {/* Kunci VAPID status banner */}
                    {!diagnostics.hasVapidConfigured && (
                      <div className="p-3 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-[11px] flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-[var(--nx-ink)] flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold">Layanan Notifikasi Perangkat Belum Terhubung</p>
                          <p className="mt-0.5 leading-relaxed text-[var(--nx-ink)]">
                            Pengaturan push notifikasi perangkat sedang dipersiapkan. Notifikasi dalam aplikasi tetap berjalan normal.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Live test results or countdown */}
                    {testCountdown !== null && (
                      <div className="p-4 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] space-y-2 animate-pulse">
                        <div className="flex items-center gap-2 font-bold text-sm">
                          <Timer className="w-5 h-5 animate-spin" />
                          <span className="nx-tabular">Hitungan Mundur: {testCountdown} Detik</span>
                        </div>
                        <p className="text-xs text-[var(--nx-ink)] leading-relaxed font-medium">
                          👉 <strong>SEGERA TUTUP APLIKASI</strong> atau kunci layar HP Anda sekarang! Dalam <span className="nx-tabular">{testCountdown}</span> detik, server akan mengirim notifikasi untuk membuktikan notifikasi dapat turun dari atas layar HP.
                        </p>
                      </div>
                    )}

                    {testStatus && testCountdown === null && (
                      <div
                        className="p-3.5 rounded-[16px] border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] text-[var(--nx-ink)] text-xs"
                      >
                        <div className="flex items-start gap-2">
                          {testStatus.ok ? (
                            <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)] flex-shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 text-[var(--nx-ink)] flex-shrink-0 mt-0.5" />
                          )}
                          <p className="leading-relaxed">{testStatus.message}</p>
                        </div>
                      </div>
                    )}
                  </div>
                )
              )}
            </div>

            {/* Action buttons footer */}
            <div className="pt-3 border-t border-[var(--nx-hairline)] flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                className="w-full sm:w-auto px-4 py-2 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium hover:bg-[var(--nx-field)] active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <Sliders className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                <span>Panduan Pop-up Layar HP</span>
              </button>

              <div className="w-full sm:w-auto flex items-center gap-2 justify-end">
                {!diagnostics?.isSubscribedOnServer && (
                  <button
                    type="button"
                    disabled={isReSubscribing}
                    onClick={handleReSubscribe}
                    className="px-4 py-2 rounded-full bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] text-xs font-semibold hover:bg-[var(--nx-field)] active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isReSubscribing ? 'animate-spin' : ''}`} />
                    <span>Daftarkan Perangkat</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={testSending || testCountdown !== null}
                  onClick={() => handleStartDelayedTest(10)}
                  className="w-full sm:w-auto px-4 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-medium hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Uji Server Push (Jeda 10 Detik)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* Heads-up guide modal */}
      <HeadsUpGuide
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        onOpenTest={() => handleStartDelayedTest(10)}
      />
    </>
  );
};
