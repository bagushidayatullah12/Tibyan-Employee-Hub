// src/components/notifications/PushNotificationBanner.tsx
// Permission-safe prompt banner to subscribe to PWA Web Push notifications

import React, { useState, useEffect } from 'react';
import { Bell, Check, X, Smartphone } from 'lucide-react';
import { getPushPermissionStatus, isPushSupported } from '@/utils/notificationEngine';
import { isIosDevice, isStandaloneDisplay } from '@/utils/pushPlatform';
import { notificationService } from '@/services/notificationService';
import { webPushService } from '@/services/webPushService';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';

const LS_NATIVE_READINESS_DISMISSED = 'tibyan_native_readiness_dismissed_v1';
const LS_NATIVE_FSI_ACK = 'tibyan_native_fsi_ack_v1';
const LS_PWA_PUSH_DISMISSED = 'tibyan_pwa_push_prompt_dismissed_v1';
const LS_PWA_IOS_DISMISSED = 'tibyan_pwa_ios_install_dismissed_v1';

export const PushNotificationBanner: React.FC = () => {
  const { profile, assignedRoles, roles, isAuthenticated } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const isNativeApk = capacitorPushBridge.isNativeAndroidApk();
  const [showPrompt, setShowPrompt] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [activatedSuccess, setActivatedSuccess] = useState(false);
  const [isIosBrowserTab, setIsIosBrowserTab] = useState(false);
  const [nativeNeedsNotif, setNativeNeedsNotif] = useState(false);
  const [nativeNeedsBattery, setNativeNeedsBattery] = useState(false);
  const [nativeNeedsFullScreen, setNativeNeedsFullScreen] = useState(false);

  const userId = profile?.id || 'emp-uuid-ikhwan-a';
  const roleCodes = Array.from(
    new Set(
      [...(assignedRoles || []), ...(roles || [])]
        .map((r) => String(r?.role_code || '').trim())
        .filter(Boolean)
    )
  );

  const safeLocalGet = (key: string): string | null => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  };

  const safeLocalSet = (key: string, value: string): void => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const evaluateReadiness = () => {
      if (isNativeApk) {
        if (!isAuthenticated || !profile?.id) {
          setShowPrompt(false);
          return;
        }
        const needNotif = !capacitorPushBridge.areNativeNotificationsEnabled();
        const needBattery =
          !capacitorPushBridge.isIgnoringBatteryOptimizations() &&
          !capacitorPushBridge.isBackgroundSetupAcknowledged();
        const needFullScreen =
          !capacitorPushBridge.canUseFullScreenIntent() &&
          safeLocalGet(LS_NATIVE_FSI_ACK) !== '1';
        setNativeNeedsNotif(needNotif);
        setNativeNeedsBattery(needBattery);
        setNativeNeedsFullScreen(needFullScreen);

        if (needNotif || needBattery || needFullScreen) {
          const dismissed = safeLocalGet(LS_NATIVE_READINESS_DISMISSED) === '1';
          setShowPrompt(!dismissed);
        } else {
          setShowPrompt(false);
        }
        return;
      }

      const isIos = isIosDevice();
      const isStandalone = isStandaloneDisplay();

      // On iOS Safari tab, inform user to Add to Home Screen to enable Web Push
      if (isIos && !isStandalone) {
        const dismissed = safeLocalGet(LS_PWA_IOS_DISMISSED) === '1';
        if (!dismissed) {
          setIsIosBrowserTab(true);
          setShowPrompt(true);
        }
        return;
      }

      setIsIosBrowserTab(false);

      // Only prompt if browser supports push and permission is 'default' (not yet asked)
      // OR if permission is granted but server push is not yet registered on this device
      const perm = getPushPermissionStatus();
      const needsServerPush =
        perm === 'granted' &&
        webPushService.isConfigured() &&
        !webPushService.isServerPushActiveOnDevice();

      if ((isPushSupported() && perm === 'default') || needsServerPush) {
        const dismissed = safeLocalGet(LS_PWA_PUSH_DISMISSED) === '1';
        if (!dismissed) {
          setShowPrompt(true);
        }
      } else {
        setShowPrompt(false);
      }
    };

    evaluateReadiness();

    const handlePermissionChange = (event: Event) => {
      const customEvent = event as CustomEvent<{ status: string }>;
      if (customEvent.detail?.status !== 'default' && !webPushService.isConfigured()) {
        setShowPrompt(false);
        return;
      }
      evaluateReadiness();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        evaluateReadiness();
      }
    };

    window.addEventListener('tibyan:push-permission-changed', handlePermissionChange);
    window.addEventListener('focus', evaluateReadiness);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('tibyan:push-permission-changed', handlePermissionChange);
      window.removeEventListener('focus', evaluateReadiness);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isNativeApk, isAuthenticated, profile?.id]);

  const handleRequestPush = async () => {
    setSubscribing(true);
    try {
      const res = await notificationService.requestPushPermissionAndSubscribe({
        userId,
        profileId: profile?.id || undefined,
        employeeId: profile?.employee_id || undefined,
        institutionId: profile?.institution_id || undefined,
        roleCodes,
      });

      if (res.status === 'granted') {
        if (isNativeApk) {
          const needNotif = !capacitorPushBridge.areNativeNotificationsEnabled();
          const needBattery =
            !capacitorPushBridge.isIgnoringBatteryOptimizations() &&
            !capacitorPushBridge.isBackgroundSetupAcknowledged();
          const needFullScreen =
            !capacitorPushBridge.canUseFullScreenIntent() &&
            safeLocalGet(LS_NATIVE_FSI_ACK) !== '1';
          setNativeNeedsNotif(needNotif);
          setNativeNeedsBattery(needBattery);
          setNativeNeedsFullScreen(needFullScreen);
          if (!needNotif && !needBattery && !needFullScreen) {
            setActivatedSuccess(true);
            setTimeout(() => setShowPrompt(false), 2500);
          }
        } else {
          setActivatedSuccess(true);
          setTimeout(() => setShowPrompt(false), 2500);
        }
      } else {
        setShowPrompt(false);
      }
    } catch {
      setShowPrompt(false);
    } finally {
      setSubscribing(false);
    }
  };

  const handleAllowBackground = () => {
    capacitorPushBridge.markBackgroundSetupAcknowledged(true);
    capacitorPushBridge.requestIgnoreBatteryOptimizations();
    setNativeNeedsBattery(false);
    if (!nativeNeedsNotif && !nativeNeedsFullScreen) {
      setShowPrompt(false);
    }
  };

  const handleOpenAutoStart = () => {
    capacitorPushBridge.markBackgroundSetupAcknowledged(true);
    capacitorPushBridge.openOemAutoStartSettings();
    setNativeNeedsBattery(false);
    if (!nativeNeedsNotif && !nativeNeedsFullScreen) {
      setShowPrompt(false);
    }
  };

  const handleOpenFullScreen = () => {
    safeLocalSet(LS_NATIVE_FSI_ACK, '1');
    capacitorPushBridge.openFullScreenIntentSettings();
    setNativeNeedsFullScreen(false);
    if (!nativeNeedsNotif && !nativeNeedsBattery) {
      setShowPrompt(false);
    }
  };

  const handleDismiss = () => {
    if (isNativeApk) {
      safeLocalSet(LS_NATIVE_READINESS_DISMISSED, '1');
    } else if (isIosBrowserTab) {
      safeLocalSet(LS_PWA_IOS_DISMISSED, '1');
    } else {
      safeLocalSet(LS_PWA_PUSH_DISMISSED, '1');
    }
    setShowPrompt(false);
  };

  if (!showPrompt) return null;

  return (
    <div
      role="region"
      aria-label={isAr ? 'تنبيه إعداد الإشعارات' : 'Kesiapan Notifikasi'}
      data-testid="push-notification-banner"
      className="fixed inset-x-3 top-[calc(var(--safe-top,0px)+10px)] z-50 mx-auto max-w-lg rounded-[20px] bg-[#0B3E22] text-white px-4 py-3.5 shadow-xl border border-white/15 print:hidden"
    >
      <div className="w-full text-xs">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            {isIosBrowserTab || isNativeApk ? (
              <Smartphone className="w-5 h-5 mt-0.5 text-white shrink-0" />
            ) : (
              <Bell className="w-5 h-5 mt-0.5 text-white shrink-0" />
            )}
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-white leading-snug">
                {isNativeApk
                  ? activatedSuccess
                    ? isAr
                      ? 'تم تفعيل جاهزية إشعارات الخلفية بنجاح!'
                      : 'Notifikasi Latar & Layar Kunci Siap!'
                    : isAr
                    ? 'أكمل أذونات الخلفية لضمان وصول الإشعارات والهاتف مغلق'
                    : 'Lengkapi Izin Latar & Layar Kunci (APK)'
                  : isIosBrowserTab
                  ? isAr ? 'تثبيت التطبيق على آيفون' : 'Pasang ke Layar Utama iPhone (iOS)'
                  : activatedSuccess
                  ? isAr ? 'تم تفعيل إشعارات PWA بنجاح!' : 'Notifikasi PWA Aktif!'
                  : isAr ? 'تفعيل الإشعارات الفورية (PWA Push)' : 'Aktifkan Notifikasi Langsung (PWA Push)'}
              </p>
              <p className="text-white/85 text-[11px] leading-relaxed">
                {isNativeApk
                  ? activatedSuccess
                    ? isAr
                      ? 'ستصلك التنبيهات الفورية حتى عند إغلاق التطبيق أو قفل الشاشة.'
                      : 'Notifikasi kini siap masuk meski aplikasi ditutup dari Recent Apps dan layar terkunci.'
                    : isAr
                    ? 'فعّل التشغيل في الخلفية بلا قيود وملء شاشة القفل حتى تصل التنبيهات دون فتح التطبيق.'
                    : 'Aktifkan izin latar belakang Tidak Dibatasi, Mulai Otomatis, dan Layar Kunci Penuh agar notifikasi tetap masuk saat HP tidur.'
                  : isIosBrowserTab
                  ? isAr
                    ? 'اضغط زر المشاركة ⎋ في متصفح Safari ثم اختر "إضافة إلى الشاشة الرئيسية" لتلقي التنبيهات.'
                    : 'Ketuk tombol Bagikan ⎋ di Safari, lalu pilih "Tambah ke Layar Utama" agar notifikasi dapat muncul di iPhone.'
                  : activatedSuccess
                  ? isAr
                    ? 'ستتلقى تنبيهات هامة بخصوص الإجازات والرواتب والإعلانات ومواقيت الصلاة الخمس.'
                    : 'Anda akan menerima pemberitahuan cuti, izin, slip gaji, pengumuman, dan waktu sholat 5 waktu.'
                  : isAr
                    ? 'احصل على إشعارات فورية للموافقات والرواتب ودخول أوقات الصلوات الخمس.'
                    : 'Dapatkan pemberitahuan cepat status cuti, slip gaji, pengumuman, dan masuk waktu sholat 5 waktu.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 cursor-pointer transition-colors shrink-0 -me-1 -mt-1"
            title={isAr ? 'إغلاق' : 'Tutup'}
            aria-label={isAr ? 'إغلاق' : 'Tutup'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 sm:ps-7">
          {isNativeApk ? (
            !activatedSuccess ? (
              <>
                {nativeNeedsNotif && (
                  <button
                    type="button"
                    disabled={subscribing}
                    onClick={handleRequestPush}
                    className="h-8 px-3.5 bg-white text-[#0A0A0A] font-medium rounded-full hover:bg-white/90 active:scale-[0.98] transition-all cursor-pointer text-[11px] inline-flex items-center"
                  >
                    {subscribing ? 'Mengaktifkan...' : 'Aktifkan Notifikasi'}
                  </button>
                )}
                {nativeNeedsBattery && (
                  <>
                    <button
                      type="button"
                      onClick={handleAllowBackground}
                      className="h-8 px-3.5 bg-white text-[#0A0A0A] font-medium rounded-full hover:bg-white/90 active:scale-[0.98] transition-all cursor-pointer text-[11px] inline-flex items-center"
                    >
                      Izinkan Latar
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenAutoStart}
                      className="h-8 px-3.5 bg-white/15 text-white border border-white/25 font-medium rounded-full hover:bg-white/25 active:scale-[0.98] transition-all cursor-pointer text-[11px] inline-flex items-center"
                    >
                      Mulai Otomatis
                    </button>
                  </>
                )}
                {nativeNeedsFullScreen && (
                  <button
                    type="button"
                    onClick={handleOpenFullScreen}
                    className="h-8 px-3.5 bg-white/15 text-white border border-white/25 font-medium rounded-full hover:bg-white/25 active:scale-[0.98] transition-all cursor-pointer text-[11px] inline-flex items-center"
                  >
                    Layar Kunci Penuh
                  </button>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-white">
                <Check className="w-4 h-4" />
                <span>{isAr ? 'جاهز' : 'Siap'}</span>
              </span>
            )
          ) : isIosBrowserTab ? (
            <button
              type="button"
              onClick={handleDismiss}
              className="h-8 px-4 bg-white text-[#0A0A0A] font-medium rounded-full hover:bg-white/90 active:scale-[0.98] transition-all cursor-pointer text-[11px] inline-flex items-center"
            >
              {isAr ? 'حسناً، فهمت' : 'Saya Mengerti'}
            </button>
          ) : !activatedSuccess ? (
            <>
              <button
                type="button"
                onClick={handleDismiss}
                className="h-8 px-3 text-[11px] font-medium text-white/85 hover:text-white cursor-pointer"
              >
                {isAr ? 'لاحقاً' : 'Nanti Saja'}
              </button>
              <button
                type="button"
                disabled={subscribing}
                onClick={handleRequestPush}
                className="h-8 px-4 bg-white text-[#0A0A0A] font-medium rounded-full hover:bg-white/90 active:scale-[0.98] transition-all cursor-pointer text-[11px] inline-flex items-center"
              >
                {subscribing
                  ? isAr ? 'جارٍ التفعيل...' : 'Mengaktifkan...'
                  : isAr ? 'تفعيل الإشعارات' : 'Aktifkan Notifikasi'}
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 font-semibold text-white">
              <Check className="w-4 h-4" />
              <span>{isAr ? 'متصل' : 'Terhubung'}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
