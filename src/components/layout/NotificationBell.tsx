// src/components/layout/NotificationBell.tsx
// Notification Bell with Multi-ID Resolution, PWA Push Control, Category Badges, and Real-time Sync

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Bell,
  CheckCheck,
  ExternalLink,
  ShieldAlert,
  Send,
  Calendar,
  ClockAlert,
  Banknote,
  Megaphone,
  Smartphone,
  Download,
} from 'lucide-react';
import { AppNotification, NotificationRecipientContext, NotificationCategory } from '@/types/notification';
import { notificationService } from '@/services/notificationService';
import {
  getPushPermissionStatus,
  PushPermissionStatus,
  resolveNotificationCategory,
} from '@/utils/notificationEngine';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { useNavigate } from 'react-router-dom';
import { getStoredEmployees } from '@/modules/employees/initialEmployees';
import { startBackgroundTicker } from '@/utils/backgroundPushWorker';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { webPushService } from '@/services/webPushService';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { PushDiagnosticsPanel } from '../notifications/PushDiagnosticsPanel';
import { cn } from '@/utils/cn';

export interface NotificationBellProps {
  variant?: 'default' | 'on-hero';
  className?: string;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  variant = 'default',
  className,
}) => {
  const { profile, roles, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [activeCategory, setActiveCategory] = useState<'all' | NotificationCategory>('all');
  const [pushStatus, setPushStatus] = useState<PushPermissionStatus>(() => getPushPermissionStatus());
  const [isActivatingPush, setIsActivatingPush] = useState<boolean>(false);
  const [testPushSent, setTestPushSent] = useState<boolean>(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isLoadingRef = useRef<boolean>(false);

  // Multi-ID Resolution
  const matchedEmployee = useMemo(() => {
    try {
      const list = getStoredEmployees();
      return (
        list.find(
          (e) =>
            (profile?.employee_id && e.id === profile.employee_id) ||
            (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
            (profile?.full_name && e.full_name?.toLowerCase() === profile.full_name.toLowerCase())
        ) || null
      );
    } catch {
      return null;
    }
  }, [profile]);

  const recipientContext: NotificationRecipientContext = useMemo(
    () => ({
      userId: profile?.id || 'emp-uuid-ikhwan-a',
      employeeId: profile?.employee_id || matchedEmployee?.id || undefined,
      institutionId: activeInstitution?.id || profile?.institution_id || undefined,
      divisionId: matchedEmployee?.primary_assignment?.division?.id || undefined,
      unitId: matchedEmployee?.primary_assignment?.unit?.id || undefined,
      positionId: matchedEmployee?.primary_assignment?.position?.id || undefined,
      roleCodes: roles.map((r) => r.role_code),
    }),
    [profile, matchedEmployee, activeInstitution, roles]
  );

  const loadNotifications = useCallback(async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    try {
      const list = await notificationService.getNotifications(recipientContext, { limit: 25 });
      const unread = list.filter((n) => !n.read_at).length;
      setNotifications(list);
      setUnreadCount(unread);

      // Auto-trigger push / in-app notification on mobile for recent unread notifications
      await notificationService.syncAndTriggerUnreadPush(recipientContext);
    } catch {
      // Fallback
    } finally {
      isLoadingRef.current = false;
    }
  }, [recipientContext]);

  useEffect(() => {
    capacitorPushBridge.syncNativeUserContext({
      userId: recipientContext.userId,
      profileId: profile?.id,
      employeeId: recipientContext.employeeId,
      employeeCode: matchedEmployee?.employee_code,
      institutionId: recipientContext.institutionId,
      roleCodes: recipientContext.roleCodes,
    });
  }, [recipientContext, profile?.id, matchedEmployee?.employee_code]);

  useEffect(() => {
    loadNotifications();
    // Unthrottled background ticker: prevents Chromium/Edge Window Occlusion from freezing checks when minimized
    const ticker = startBackgroundTicker(loadNotifications, 10000);
    return () => ticker.stop();
  }, [loadNotifications]);

  // Listen to local, storage, BroadcastChannel, and Supabase cloud notification events
  useEffect(() => {
    const handleUpdated = () => {
      loadNotifications();
      setPushStatus(getPushPermissionStatus());
    };

    window.addEventListener('tibyan:notifications-updated', handleUpdated);
    window.addEventListener('tibyan:push-permission-changed', handleUpdated);

    // 1. Cross-Window / Cross-Tab Storage Listener (Zero-latency wakeup when another tab dispatches)
    const handleStorageEvent = (event: StorageEvent) => {
      if (
        event.key === 'tibyan_last_notif_ping' ||
        event.key === 'tibyan_notifications_store_v1' ||
        event.key === 'tibyan_os_pushed_ids_v1'
      ) {
        handleUpdated();
      }
    };
    window.addEventListener('storage', handleStorageEvent);

    // 2. BroadcastChannel Listener (Instant message across browser tabs and workers)
    let broadcastChannel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        broadcastChannel = new BroadcastChannel('tibyan_push_channel_v1');
        broadcastChannel.onmessage = () => {
          handleUpdated();
        };
      } catch {
        broadcastChannel = null;
      }
    }

    // 3. Visibility Change Listener (Instant sync when user un-minimizes or switches tab)
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        webPushService
          .resyncOnAppStart({
            profileId: recipientContext.userId || recipientContext.profileId || undefined,
            roleCodes: recipientContext.roleCodes,
            institutionId: recipientContext.institutionId || undefined,
          })
          .catch(() => {});
        handleUpdated();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // 4. Supabase Realtime Subscription with Auto-Reconnect & Resubscribe on Error/Timeout
    let isSubscribed = true;
    let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
    let retryTimeout: NodeJS.Timeout | null = null;
    let backoffMs = 2000;

    const setupRealtime = () => {
      if (!isSubscribed || !isSupabaseConfigured() || !supabase) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        if (realtimeChannel) {
          try {
            supabase.removeChannel(realtimeChannel);
          } catch {
            // ignore
          }
          realtimeChannel = null;
        }

        realtimeChannel = supabase
          .channel('public:notifications-realtime')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'notifications' },
            () => {
              handleUpdated();
            }
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              backoffMs = 2000;
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              if (isSubscribed && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
                if (retryTimeout) clearTimeout(retryTimeout);
                retryTimeout = setTimeout(() => {
                  setupRealtime();
                }, backoffMs);
                backoffMs = Math.min(backoffMs * 1.5, 30000);
              }
            }
          });
      } catch {
        realtimeChannel = null;
      }
    };

    setupRealtime();

    // 5. Network Online/Offline Event Listener (Instant refresh and WebSocket reconnect when returning online)
    const handleOnline = () => {
      handleUpdated();
      setupRealtime();
    };
    const handleOffline = () => {
      if (retryTimeout) {
        clearTimeout(retryTimeout);
        retryTimeout = null;
      }
      if (realtimeChannel) {
        try {
          supabase.removeChannel(realtimeChannel);
        } catch {
          // ignore
        }
        realtimeChannel = null;
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // 6. Listen to Service Worker messages (clicks, push receipt, subscription changes)
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'TIBYAN_NOTIFICATION_CLICK' && event.data.url) {
        setIsOpen(false);
        navigate(event.data.url);
      }
      if (event.data?.type === 'TIBYAN_PUSH_RECEIVED') {
        webPushService.recordPushReceived(event.data.receivedAt);
        loadNotifications();
      }
      if (event.data?.type === 'TIBYAN_SUBSCRIPTION_CHANGED') {
        webPushService.resyncOnAppStart().catch(() => {});
      }
    };

    if ('serviceWorker' in navigator && typeof navigator.serviceWorker?.addEventListener === 'function') {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      isSubscribed = false;
      if (retryTimeout) clearTimeout(retryTimeout);
      window.removeEventListener('tibyan:notifications-updated', handleUpdated);
      window.removeEventListener('tibyan:push-permission-changed', handleUpdated);
      window.removeEventListener('storage', handleStorageEvent);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (broadcastChannel) {
        broadcastChannel.close();
      }
      if (realtimeChannel && supabase) {
        supabase.removeChannel(realtimeChannel).catch(() => {});
      }
      if ('serviceWorker' in navigator && typeof navigator.serviceWorker?.removeEventListener === 'function') {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [loadNotifications, navigate]);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleActivatePush = async () => {
    setIsActivatingPush(true);
    try {
      const res = await notificationService.requestPushPermissionAndSubscribe(recipientContext);
      setPushStatus(res.status);
    } finally {
      setIsActivatingPush(false);
    }
  };

  const handleTestPush = async () => {
    setTestPushSent(true);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsOpen(false);
    }
    await notificationService.triggerOsNotification(
      {
        id: `test-push-${Date.now()}`,
        recipient_id: recipientContext.userId || 'user-current',
        event_type: 'announcement.published',
        title: 'Uji Push Notifikasi Berhasil! 🔔',
        body: 'Integrasi push notification PWA Ponpes At Tibyan berjalan dengan sempurna.',
        priority: 'high',
        delivery_channel: 'both',
        delivery_status: 'delivered',
        retry_count: 0,
        created_at: new Date().toISOString(),
        action_url: '/',
      },
      { force: true }
    );
    setTimeout(() => setTestPushSent(false), 3000);
  };

  const handleMarkAsRead = async (notif: AppNotification) => {
    const currentId = recipientContext.userId || recipientContext.employeeId || 'user-current';
    if (!notif.read_at) {
      await notificationService.markAsRead(notif.id, currentId);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read_at: new Date().toISOString() } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }

    if (notif.action_url) {
      setIsOpen(false);
      navigate(notif.action_url);
    }
  };

  const handleMarkAllAsRead = async () => {
    await notificationService.markAllAsRead(recipientContext);
    setNotifications((prev) => prev.map((n) => ({ ...n, read_at: new Date().toISOString() })));
    setUnreadCount(0);
  };

  // Filtered notifications
  const displayedNotifications = useMemo(() => {
    if (activeCategory === 'all') return notifications;
    return notifications.filter((n) => {
      const meta = resolveNotificationCategory(n.event_type);
      return meta.category === activeCategory;
    });
  }, [notifications, activeCategory]);

  return (
    <div className={cn('relative', className)} ref={dropdownRef}>
      {/* Bell Trigger Button (44px touch target) */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'relative w-11 h-11 rounded-full inline-flex items-center justify-center transition-[transform,background-color] duration-[160ms] ease-[var(--nx-ease)] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer shrink-0',
          variant === 'on-hero'
            ? 'bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] text-[var(--nx-hero-text)] focus-visible:outline-white'
            : 'bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text)]'
        )}
        aria-label={isAr ? 'الإشعارات' : 'Notifikasi'}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span
            className={cn(
              'absolute top-1.5 end-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--nx-danger)] px-1 text-[10px] font-semibold nx-tabular text-white ring-2',
              variant === 'on-hero' ? 'ring-[#0F4C2A]' : 'ring-[var(--nx-surface)]'
            )}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div className="absolute end-0 mt-2 w-[min(20rem,calc(100vw-4.5rem))] sm:w-96 z-50 overflow-hidden bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] rounded-[20px] animate-in fade-in slide-in-from-top-2 duration-150 p-0">
          {/* Header */}
          <div className="p-4 border-b border-[var(--nx-hairline)] flex items-center justify-between bg-[var(--nx-field)] rounded-t-[20px]">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[var(--nx-text)]">
                {isAr ? 'مركز الإشعارات' : 'Notifikasi'}
              </span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] text-[10px] font-semibold nx-tabular">
                  {unreadCount} {isAr ? 'جديد' : 'Baru'}
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--nx-brand)] hover:underline cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحديد الكل كمقروء' : 'Tandai Semua Dibaca'}</span>
              </button>
            )}
          </div>

          {/* Push Notification Bar */}
          <div className="px-3.5 py-2.5 bg-[var(--nx-surface)] border-b border-[var(--nx-hairline)] flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-medium text-[var(--nx-text-2)] truncate">
                {pushStatus === 'granted'
                  ? isAr ? 'إشعارات PWA مفعّلة' : 'Push Notification Aktif'
                  : pushStatus === 'denied'
                    ? isAr ? 'الإشعارات محظورة' : 'Push Diblokir di Browser'
                    : isAr ? 'تفعيل إشعارات PWA' : 'Aktifkan Push Notifikasi'}
              </span>
              {pushStatus === 'granted' && (
                <span className="w-2 h-2 rounded-full bg-[var(--nx-success)] shrink-0" />
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {pushStatus === 'default' && (
                <button
                  type="button"
                  disabled={isActivatingPush}
                  onClick={handleActivatePush}
                  className="px-3 py-1 text-[11px] font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {isActivatingPush ? (isAr ? 'جارٍ التفعيل...' : 'Mengaktifkan...') : (isAr ? 'تفعيل' : 'Aktifkan')}
                </button>
              )}
              {pushStatus === 'granted' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      setIsDiagnosticsOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-medium rounded-full bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] hover:opacity-90 transition-opacity cursor-pointer"
                    title={isAr ? 'فحص تشخيصي واختبار الخادم' : 'Diagnostik Web Push & Uji Server'}
                  >
                    <span>{isAr ? 'تشخيص' : 'Diagnostik'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={testPushSent}
                    onClick={handleTestPush}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-medium rounded-full bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] hover:opacity-90 transition-opacity cursor-pointer"
                    title={isAr ? 'اختبار الإشعار' : 'Kirim Uji Coba Push ke Layar'}
                  >
                    <Send className="w-2.5 h-2.5" />
                    <span>{testPushSent ? (isAr ? 'تم الإرسال!' : 'Terkirim!') : (isAr ? 'اختبار' : 'Uji')}</span>
                  </button>
                </>
              )}
              {pushStatus === 'denied' && (
                <span className="text-[10px] text-[var(--nx-danger)] inline-flex items-center gap-0.5" title="Buka Pengaturan Browser untuk mengizinkan notifikasi">
                  <ShieldAlert className="w-3 h-3" />
                  <span>{isAr ? 'افتح إعدادات المتصفح' : 'Buka Pengaturan'}</span>
                </span>
              )}
            </div>
          </div>

          {/* Native Android APK Banner / Download Link */}
          <div className="px-3.5 py-2.5 bg-[var(--nx-surface)] border-b border-[var(--nx-hairline)] flex items-center justify-between gap-2">
            {capacitorPushBridge.isNativeAndroidApk() ? (
              <>
                <div className="flex items-center gap-1.5 min-w-0">
                  <Smartphone className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
                  <span className="text-[10px] font-semibold text-[var(--nx-text)] truncate">
                    {isAr ? 'تطبيق أندرويد الأصلي نشط' : 'Aplikasi Android Native Aktif (Pop-Up Penuh)'}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!capacitorPushBridge.isIgnoringBatteryOptimizations() && (
                    <button
                      type="button"
                      onClick={() => capacitorPushBridge.requestIgnoreBatteryOptimizations()}
                      className="px-2.5 py-1 text-[10px] font-medium rounded-full bg-[var(--nx-warning)] text-white hover:opacity-90 transition-opacity cursor-pointer"
                      title={isAr ? 'السماح بالعمل في الخلفية' : 'Izinkan berjalan di latar belakang agar notifikasi masuk saat aplikasi ditutup'}
                    >
                      {isAr ? 'الخلفية' : 'Izinkan Latar'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => capacitorPushBridge.openNativeNotificationSettings()}
                    className="px-2.5 py-1 text-[10px] font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    {isAr ? 'إعدادات القناة' : 'Channel OS'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-1.5 min-w-0">
                  <Smartphone className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
                  <span className="text-[10px] font-medium text-[var(--nx-text-2)] truncate">
                    {isAr ? 'لإشعارات منبثقة فورية على الهاتف:' : 'Agar Pop-Up HP muncul walau ditutup:'}
                  </span>
                </div>
                <a
                  href="/tibyan-employee-hub.apk"
                  download="Tibyan-Employee-Hub.apk"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 transition-opacity shrink-0"
                >
                  <Download className="w-3 h-3" />
                  <span>{isAr ? 'تحميل APK' : 'Unduh APK'}</span>
                </a>
              </>
            )}
          </div>

          {/* Category Filter Pills */}
          <div className="px-3 py-2 border-b border-[var(--nx-hairline)] flex items-center gap-1.5 overflow-x-auto text-[10px] font-medium bg-[var(--nx-canvas)]">
            <button
              onClick={() => setActiveCategory('all')}
              className={cn(
                'px-2.5 py-1 rounded-full transition-colors cursor-pointer shrink-0 border',
                activeCategory === 'all'
                  ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] border-[var(--nx-ink)]'
                  : 'bg-transparent text-[var(--nx-text-2)] border-transparent hover:bg-[var(--nx-field)]'
              )}
            >
              {isAr ? 'الكل' : 'Semua'}
            </button>
            <button
              onClick={() => setActiveCategory('leave')}
              className={cn(
                'px-2.5 py-1 rounded-full transition-colors cursor-pointer shrink-0 flex items-center gap-1 border',
                activeCategory === 'leave'
                  ? 'bg-[var(--nx-success)] text-white border-[var(--nx-success)]'
                  : 'bg-transparent text-[var(--nx-text-2)] border-transparent hover:bg-[var(--nx-field)]'
              )}
            >
              <Calendar className="w-3 h-3" />
              <span>{isAr ? 'الإجازة' : 'Cuti'}</span>
            </button>
            <button
              onClick={() => setActiveCategory('permission')}
              className={cn(
                'px-2.5 py-1 rounded-full transition-colors cursor-pointer shrink-0 flex items-center gap-1 border',
                activeCategory === 'permission'
                  ? 'bg-[var(--nx-warning)] text-white border-[var(--nx-warning)]'
                  : 'bg-transparent text-[var(--nx-text-2)] border-transparent hover:bg-[var(--nx-field)]'
              )}
            >
              <ClockAlert className="w-3 h-3" />
              <span>{isAr ? 'الاستئذان' : 'Izin'}</span>
            </button>
            <button
              onClick={() => setActiveCategory('payroll')}
              className={cn(
                'px-2.5 py-1 rounded-full transition-colors cursor-pointer shrink-0 flex items-center gap-1 border',
                activeCategory === 'payroll'
                  ? 'bg-[var(--nx-info)] text-white border-[var(--nx-info)]'
                  : 'bg-transparent text-[var(--nx-text-2)] border-transparent hover:bg-[var(--nx-field)]'
              )}
            >
              <Banknote className="w-3 h-3" />
              <span>{isAr ? 'الراتب' : 'Slip Gaji'}</span>
            </button>
            <button
              onClick={() => setActiveCategory('announcement')}
              className={cn(
                'px-2.5 py-1 rounded-full transition-colors cursor-pointer shrink-0 flex items-center gap-1 border',
                activeCategory === 'announcement'
                  ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] border-[var(--nx-ink)]'
                  : 'bg-transparent text-[var(--nx-text-2)] border-transparent hover:bg-[var(--nx-field)]'
              )}
            >
              <Megaphone className="w-3 h-3" />
              <span>{isAr ? 'الإعلانات' : 'Pengumuman'}</span>
            </button>
          </div>

          {/* List of Notifications */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-[var(--nx-hairline)]">
            {displayedNotifications.length === 0 ? (
              <div className="p-8 text-center text-[var(--nx-text-3)]">
                <Bell className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-xs">{isAr ? 'لا توجد إشعارات حالياً' : 'Tidak ada notifikasi saat ini.'}</p>
              </div>
            ) : (
              displayedNotifications.map((notif) => {
                const isUnread = !notif.read_at;
                const cat = resolveNotificationCategory(notif.event_type);

                return (
                  <div
                    key={notif.id}
                    onClick={() => handleMarkAsRead(notif)}
                    className={cn(
                      'p-3.5 hover:bg-[var(--nx-field)] transition-colors cursor-pointer flex items-start gap-3',
                      isUnread ? 'bg-[var(--nx-field)]/50' : 'opacity-80'
                    )}
                  >
                    {/* Priority Dot */}
                    <div
                      className={cn(
                        'w-2 h-2 rounded-full mt-1.5 flex-shrink-0',
                        isUnread
                          ? notif.priority === 'urgent' || notif.priority === 'high'
                            ? 'bg-[var(--nx-danger)]'
                            : 'bg-[var(--nx-brand)]'
                          : 'bg-[var(--nx-hairline-strong)]'
                      )}
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold border ${cat.badgeBg} ${cat.colorClass}`}>
                            {isAr ? cat.labelAr : cat.labelId}
                          </span>
                          <p
                            className={cn(
                              'text-xs truncate text-[var(--nx-text)]',
                              isUnread ? 'font-semibold' : 'font-normal text-[var(--nx-text-2)]'
                            )}
                          >
                            {notif.title}
                          </p>
                        </div>
                        <span className="text-[10px] text-[var(--nx-text-3)] nx-tabular whitespace-nowrap shrink-0">
                          {new Date(notif.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      <p className="text-[11px] text-[var(--nx-text-2)] line-clamp-2 mt-1 leading-relaxed">
                        {notif.body}
                      </p>

                      {notif.action_url && (
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-[var(--nx-brand)] font-medium">
                          <span>{isAr ? 'فتح التفاصيل' : 'Buka rincian'}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Web Push Diagnostics & Server Test Modal */}
      <PushDiagnosticsPanel
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />
    </div>
  );
};
