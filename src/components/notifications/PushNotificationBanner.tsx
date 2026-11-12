// src/components/notifications/PushNotificationBanner.tsx
// Permission-safe prompt banner to subscribe to PWA Web Push notifications

import React, { useState, useEffect } from 'react';
import { Bell, Check, X, Smartphone } from 'lucide-react';
import { getPushPermissionStatus, isPushSupported } from '@/utils/notificationEngine';
import { isIosDevice, isStandaloneDisplay } from '@/utils/pushPlatform';
import { notificationService } from '@/services/notificationService';
import { webPushService } from '@/services/webPushService';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';

export const PushNotificationBanner: React.FC = () => {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [showPrompt, setShowPrompt] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [activatedSuccess, setActivatedSuccess] = useState(false);
  const [isIosBrowserTab, setIsIosBrowserTab] = useState(false);

  const userId = profile?.id || 'emp-uuid-ikhwan-a';

  useEffect(() => {
    const isIos = isIosDevice();
    const isStandalone = isStandaloneDisplay();

    // On iOS Safari tab, inform user to Add to Home Screen to enable Web Push
    if (isIos && !isStandalone) {
      const dismissed = sessionStorage.getItem('pwa_ios_install_prompt_dismissed');
      if (!dismissed) {
        setIsIosBrowserTab(true);
        setShowPrompt(true);
      }
      return;
    }

    // Only prompt if browser supports push and permission is 'default' (not yet asked)
    // OR if permission is granted but server push is not yet registered on this device
    const perm = getPushPermissionStatus();
    const needsServerPush =
      perm === 'granted' &&
      webPushService.isConfigured() &&
      !webPushService.isServerPushActiveOnDevice();

    if ((isPushSupported() && perm === 'default') || needsServerPush) {
      const dismissed = sessionStorage.getItem('pwa_push_prompt_dismissed');
      if (!dismissed) {
        setShowPrompt(true);
      }
    }

    const handlePermissionChange = (event: Event) => {
      const customEvent = event as CustomEvent<{ status: string }>;
      if (customEvent.detail?.status !== 'default' && !webPushService.isConfigured()) {
        setShowPrompt(false);
      }
    };

    window.addEventListener('tibyan:push-permission-changed', handlePermissionChange);
    return () => {
      window.removeEventListener('tibyan:push-permission-changed', handlePermissionChange);
    };
  }, []);

  const handleRequestPush = async () => {
    setSubscribing(true);
    try {
      const res = await notificationService.requestPushPermissionAndSubscribe({
        userId,
        employeeId: profile?.employee_id || undefined,
        institutionId: profile?.institution_id || undefined,
      });

      if (res.status === 'granted') {
        setActivatedSuccess(true);
        setTimeout(() => setShowPrompt(false), 2500);
      } else {
        setShowPrompt(false);
      }
    } catch {
      setShowPrompt(false);
    } finally {
      setSubscribing(false);
    }
  };

  const handleDismiss = () => {
    if (isIosBrowserTab) {
      sessionStorage.setItem('pwa_ios_install_prompt_dismissed', 'true');
    } else {
      sessionStorage.setItem('pwa_push_prompt_dismissed', 'true');
    }
    setShowPrompt(false);
  };

  if (!showPrompt) return null;

  return (
    <div className="bg-[#0B3E22] text-white px-4 py-3 relative z-30 border-b border-white/15">
      <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
            {isIosBrowserTab ? (
              <Smartphone className="w-4 h-4 text-white" />
            ) : (
              <Bell className="w-4 h-4 text-white" />
            )}
          </div>
          <div>
            <p className="font-semibold text-white">
              {isIosBrowserTab
                ? isAr ? 'تثبيت التطبيق على آيفون' : 'Pasang ke Layar Utama iPhone (iOS)'
                : activatedSuccess
                ? isAr ? 'تم تفعيل إشعارات PWA بنجاح!' : 'Notifikasi PWA Aktif!'
                : isAr ? 'تفعيل الإشعارات الفورية (PWA Push)' : 'Aktifkan Notifikasi Langsung (PWA Push)'}
            </p>
            <p className="text-white/85 text-[11px]">
              {isIosBrowserTab
                ? isAr
                  ? 'اضغط زر المشاركة ⎋ في متصفح Safari ثم اختر "إضافة إلى الشاشة الرئيسية" لتلقي التنبيهات.'
                  : 'Ketuk tombol Bagikan ⎋ di Safari, lalu pilih "Tambah ke Layar Utama" agar notifikasi dapat muncul di iPhone.'
                : activatedSuccess
                ? isAr
                  ? 'ستتلقى تنبيهات هامة بخصوص الإجازات والرواتب والإعلانات.'
                  : 'Anda akan menerima pemberitahuan penting terkait cuti, izin, slip gaji, dan pengumuman.'
                : isAr
                  ? 'احصل على إشعارات فورية عند الموافقة على الإجازات وإصدار قسائم الرواتب.'
                  : 'Dapatkan pemberitahuan cepat untuk status cuti, izin, slip gaji, dan pengumuman resmi.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {isIosBrowserTab ? (
            <button
              type="button"
              onClick={handleDismiss}
              className="px-4 py-1.5 bg-white text-[#0A0A0A] font-medium rounded-full hover:bg-white/90 transition-colors cursor-pointer text-[11px]"
            >
              {isAr ? 'حسناً، فهمت' : 'Saya Mengerti'}
            </button>
          ) : !activatedSuccess ? (
            <>
              <button
                type="button"
                onClick={handleDismiss}
                className="px-3 py-1.5 text-[11px] font-medium text-white/85 hover:text-white cursor-pointer"
              >
                {isAr ? 'لاحقاً' : 'Nanti Saja'}
              </button>
              <button
                type="button"
                disabled={subscribing}
                onClick={handleRequestPush}
                className="px-4 py-1.5 bg-white text-[#0A0A0A] font-medium rounded-full hover:bg-white/90 transition-colors cursor-pointer text-[11px]"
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
          <button
            type="button"
            onClick={handleDismiss}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
            title={isAr ? 'إغلاق' : 'Tutup'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
