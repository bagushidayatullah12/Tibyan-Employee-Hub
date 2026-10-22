// src/components/notifications/PushNotificationBanner.tsx
// Permission-safe prompt banner to subscribe to PWA Web Push notifications

import React, { useState, useEffect } from 'react';
import { Bell, Check, X } from 'lucide-react';
import { getPushPermissionStatus, isPushSupported } from '@/utils/notificationEngine';
import { notificationService } from '@/services/notificationService';
import { useAuthStore } from '@/stores/useAuthStore';

export const PushNotificationBanner: React.FC = () => {
  const { profile } = useAuthStore();
  const [showPrompt, setShowPrompt] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [activatedSuccess, setActivatedSuccess] = useState(false);

  const userId = profile?.id || 'emp-uuid-ikhwan-a';

  useEffect(() => {
    // Only prompt if browser supports push and permission is 'default' (not yet asked)
    if (isPushSupported() && getPushPermissionStatus() === 'default') {
      const dismissed = sessionStorage.getItem('pwa_push_prompt_dismissed');
      if (!dismissed) {
        setShowPrompt(true);
      }
    }
  }, []);

  const handleRequestPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;

    setSubscribing(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        // Register push subscription record
        await notificationService.savePushSubscription(
          {
            endpoint: `https://fcm.googleapis.com/fcm/send/sub-${Date.now()}`,
            keys: {
              p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QT9h0qvqUKQD7ZWO8mn2o',
              auth: 'tBHItJI5svbpez7KI4CCXg',
            },
            userAgent: navigator.userAgent,
          },
          userId
        );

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
    sessionStorage.setItem('pwa_push_prompt_dismissed', 'true');
    setShowPrompt(false);
  };

  if (!showPrompt) return null;

  return (
    <div className="bg-gradient-to-r from-emerald-700 to-teal-800 text-white px-4 py-3 shadow-md relative z-30">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 bg-white/20 rounded-lg">
            <Bell className="w-4 h-4 text-emerald-200" />
          </div>
          <div>
            <p className="font-semibold text-white">
              {activatedSuccess
                ? 'Notifikasi PWA Aktif!'
                : 'Aktifkan Notifikasi Langsung (PWA Push)'}
            </p>
            <p className="text-emerald-100 text-[11px]">
              {activatedSuccess
                ? 'Anda akan menerima pemberitahuan penting terkait cuti, slip gaji, dan pengumuman.'
                : 'Dapatkan pemberitahuan cepat untuk status izin/cuti, slip gaji, pengumuman, dan jadwal.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {!activatedSuccess ? (
            <>
              <button
                type="button"
                onClick={handleDismiss}
                className="px-3 py-1.5 text-[11px] font-medium text-emerald-100 hover:text-white"
              >
                Nanti Saja
              </button>
              <button
                type="button"
                disabled={subscribing}
                onClick={handleRequestPush}
                className="px-3.5 py-1.5 bg-white text-emerald-800 font-bold rounded-lg shadow-sm hover:bg-emerald-50 transition-colors cursor-pointer text-[11px]"
              >
                {subscribing ? 'Mengaktifkan...' : 'Aktifkan Notifikasi'}
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 font-bold text-emerald-200">
              <Check className="w-4 h-4" />
              <span>Terhubung</span>
            </span>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            className="p-1 text-white/70 hover:text-white"
            title="Tutup"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
