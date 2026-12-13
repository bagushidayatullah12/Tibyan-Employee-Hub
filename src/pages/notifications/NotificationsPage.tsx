// src/pages/notifications/NotificationsPage.tsx
// Full-Page Notification Center across all portals (Web, PWA, Mobile & Android APK)

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Banknote,
  Bell,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  ClockAlert,
  Compass,
  Download,
  ExternalLink,
  Megaphone,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { AppNotification, NotificationCategory } from '@/types/notification';
import { resolveNotificationCategory } from '@/utils/notificationEngine';
import { useUIStore } from '@/stores/useUIStore';
import { useNotificationsFeed } from '@/hooks/useNotificationsFeed';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { PageHeader } from '@/components/common';
import { Button } from '@/components/ui';
import { EmptyState } from '@/components/feedback/EmptyState';
import { CardSkeleton } from '@/components/feedback/LoadingSkeleton';
import { PushDiagnosticsPanel } from '@/components/notifications/PushDiagnosticsPanel';
import { PrayerScheduleModal } from '@/components/layout/PrayerScheduleModal';
import { cn } from '@/utils/cn';

type ReadFilter = 'all' | 'unread' | 'read';
type CategoryTabFilter = 'all' | NotificationCategory;

function formatNotificationTimestamp(isoDate: string, isAr: boolean): string {
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString(isAr ? 'ar-SA' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const NotificationsPage: React.FC = () => {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const navigate = useNavigate();

  const {
    notifications,
    unreadCount,
    isLoading,
    isRefreshing,
    error,
    pushStatus,
    isActivatingPush,
    testPushSent,
    refresh,
    activatePush,
    sendTestPush,
    markAsRead,
    markAllAsRead,
  } = useNotificationsFeed({ limit: 100, enableBackgroundSync: false });

  const [activeCategory, setActiveCategory] = useState<CategoryTabFilter>('all');
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState<boolean>(false);
  const [isPrayerModalOpen, setIsPrayerModalOpen] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const isNativeApk = capacitorPushBridge.isNativeAndroidApk();
  const [ignoringBattery, setIgnoringBattery] = useState<boolean>(() =>
    isNativeApk ? capacitorPushBridge.isIgnoringBatteryOptimizations() : true
  );
  const [bgSetupAcknowledged, setBgSetupAcknowledged] = useState<boolean>(() =>
    isNativeApk ? capacitorPushBridge.isBackgroundSetupAcknowledged() : true
  );
  const [fullScreenAllowed, setFullScreenAllowed] = useState<boolean>(() =>
    isNativeApk ? capacitorPushBridge.canUseFullScreenIntent() : true
  );
  const prevIgnoringBatteryRef = useRef<boolean>(ignoringBattery);
  const prevFullScreenAllowedRef = useRef<boolean>(fullScreenAllowed);

  useEffect(() => {
    if (!isNativeApk || typeof window === 'undefined') return;

    const refreshBatteryExemption = () => {
      const next = capacitorPushBridge.isIgnoringBatteryOptimizations();
      const nextBgAck = capacitorPushBridge.isBackgroundSetupAcknowledged();
      const nextFullScreen = capacitorPushBridge.canUseFullScreenIntent();
      setIgnoringBattery(next);
      setBgSetupAcknowledged(nextBgAck);
      setFullScreenAllowed(nextFullScreen);
      if (next && !prevIgnoringBatteryRef.current) {
        setFeedbackMsg(
          isAr
            ? 'تم تفعيل التشغيل في الخلفية بلا قيود بنجاح. ستصلك الإشعارات الفورية حتى عند إغلاق التطبيق أو قفل الشاشة.'
            : 'Izin latar belakang Tidak Dibatasi telah aktif. Notifikasi push kini siap masuk walau aplikasi ditutup atau HP terkunci.'
        );
        void activatePush();
      } else if (nextFullScreen && !prevFullScreenAllowedRef.current) {
        setFeedbackMsg(
          isAr
            ? 'تم تفعيل إشعارات ملء الشاشة عند قفل الهاتف بنجاح.'
            : 'Izin notifikasi layar kunci penuh telah aktif. Pengingat penting kini dapat menyalakan layar saat HP terkunci.'
        );
      }
      prevIgnoringBatteryRef.current = next;
      prevFullScreenAllowedRef.current = nextFullScreen;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshBatteryExemption();
      }
    };

    window.addEventListener('focus', refreshBatteryExemption);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('focus', refreshBatteryExemption);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isNativeApk, isAr, activatePush]);

  const readCount = Math.max(0, notifications.length - unreadCount);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryTabFilter, number> = {
      all: notifications.length,
      leave: 0,
      permission: 0,
      payroll: 0,
      announcement: 0,
      prayer: 0,
      attendance: 0,
      system: 0,
    };
    for (const notif of notifications) {
      const cat = resolveNotificationCategory(notif.event_type).category;
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [notifications]);

  const displayedNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((notif) => {
      if (activeCategory !== 'all') {
        const cat = resolveNotificationCategory(notif.event_type).category;
        if (cat !== activeCategory) return false;
      }
      if (readFilter === 'unread' && notif.read_at) return false;
      if (readFilter === 'read' && !notif.read_at) return false;
      if (q) {
        const haystack = `${notif.title} ${notif.body}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, activeCategory, readFilter, searchQuery]);

  const handleOpenNotification = async (notif: AppNotification) => {
    await markAsRead(notif);

    if (notif.event_type === 'prayer.time_entered') {
      setIsPrayerModalOpen(true);
      return;
    }

    if (notif.action_url && notif.action_url !== '/notifications') {
      navigate(notif.action_url);
    }
  };

  const handleMarkSingleOnly = async (
    e: React.MouseEvent<HTMLButtonElement>,
    notif: AppNotification
  ) => {
    e.stopPropagation();
    await markAsRead(notif);
    setFeedbackMsg(isAr ? 'تم تحديد الإشعار كمقروء' : 'Notifikasi ditandai telah dibaca.');
  };

  const handleMarkAll = async () => {
    await markAllAsRead();
    setFeedbackMsg(
      isAr ? 'تم تحديد جميع الإشعارات كمقروءة' : 'Seluruh notifikasi telah ditandai dibaca.'
    );
  };

  const handleResetFilters = () => {
    setActiveCategory('all');
    setReadFilter('all');
    setSearchQuery('');
  };

  const categoryTabs: {
    id: CategoryTabFilter;
    label: string;
    icon?: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'all', label: isAr ? 'الكل' : 'Semua' },
    { id: 'leave', label: isAr ? 'الإجازة' : 'Cuti', icon: Calendar },
    { id: 'permission', label: isAr ? 'الاستئذان' : 'Izin', icon: ClockAlert },
    { id: 'payroll', label: isAr ? 'الراتب' : 'Slip Gaji', icon: Banknote },
    { id: 'announcement', label: isAr ? 'الإعلانات' : 'Pengumuman', icon: Megaphone },
    { id: 'prayer', label: isAr ? 'الصلاة' : 'Sholat', icon: Compass },
    { id: 'system', label: isAr ? 'النظام' : 'Sistem', icon: Settings },
  ];

  const effectivePushStatus =
    isNativeApk && pushStatus === 'unsupported' ? 'granted' : pushStatus;

  const pushLabel = isNativeApk
    ? effectivePushStatus === 'denied'
      ? isAr
        ? 'إذن أندرويد متوقف'
        : 'Izin OS Nonaktif'
      : isAr
        ? 'التنبيهات الأصلية نشطة'
        : 'Native Android Aktif'
    : effectivePushStatus === 'granted'
      ? isAr
        ? 'مفعّلة'
        : 'Aktif'
      : effectivePushStatus === 'denied'
        ? isAr
          ? 'محظورة'
          : 'Diblokir'
        : isAr
          ? 'غير مفعّلة'
          : 'Belum Aktif';

  return (
    <div data-testid="notifications-full-page" className="w-full space-y-5 sm:space-y-6 pb-8">
      <PageHeader
        eyebrow={isAr ? 'مركز التنبيهات والتحديثات' : 'Pusat Pemberitahuan'}
        icon={Bell}
        title={isAr ? 'مركز الإشعارات' : 'Notifikasi'}
        badge={
          <span
            data-testid="notifications-unread-summary-pill"
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border nx-tabular',
              unreadCount > 0
                ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] border-[var(--nx-ink)]'
                : 'bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline)]'
            )}
          >
            {unreadCount > 0
              ? isAr
                ? `${unreadCount} غير مقروء`
                : `${unreadCount} Belum Dibaca`
              : isAr
                ? 'مقروءة بالكامل'
                : 'Semua Dibaca'}
          </span>
        }
        description={
          isAr
            ? 'متابعة جميع التنبيهات الفورية للإجازات، الاستئذان، مسيرات الرواتب، تعميمات المعهد، ومواقيت الصلاة.'
            : 'Pantau seluruh pembaruan status Cuti, Izin, Slip Gaji, Pengumuman yayasan, dan pengingat waktu sholat secara terpusat.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate(-1)}
            >
              <ArrowLeft className="rtl:rotate-180" />
              <span>{isAr ? 'رجوع' : 'Kembali'}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void refresh(false)}
              disabled={isRefreshing}
            >
              <RefreshCw className={cn(isRefreshing && 'animate-spin')} />
              <span>{isAr ? 'تحديث' : 'Muat Ulang'}</span>
            </Button>
            {unreadCount > 0 && (
              <Button
                type="button"
                variant="default"
                size="sm"
                data-testid="btn-mark-all-notifications-read"
                onClick={() => void handleMarkAll()}
              >
                <CheckCheck />
                <span>{isAr ? 'تحديد الكل كمقروء' : 'Tandai Semua Dibaca'}</span>
              </Button>
            )}
          </div>
        }
      />

      {/* Feedback Banner */}
      {feedbackMsg && (
        <div
          role="status"
          className="rounded-[18px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[var(--nx-ink)]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Check className="w-4 h-4 shrink-0" />
            <span>{feedbackMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="text-[11px] font-semibold underline underline-offset-4 cursor-pointer"
          >
            {isAr ? 'إغلاق' : 'Tutup'}
          </button>
        </div>
      )}

      {/* Monochrome Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--nx-ink)] opacity-70">
            {isAr ? 'إجمالي الإشعارات' : 'Total Notifikasi'}
          </p>
          <p className="text-2xl font-bold text-[var(--nx-ink)] mt-1 nx-tabular">
            {notifications.length}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--nx-ink)] opacity-70">
            {isAr ? 'غير مقروء' : 'Belum Dibaca'}
          </p>
          <p className="text-2xl font-bold text-[var(--nx-ink)] mt-1 nx-tabular">
            {unreadCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--nx-ink)] opacity-70">
            {isAr ? 'مقروء' : 'Sudah Dibaca'}
          </p>
          <p className="text-2xl font-bold text-[var(--nx-ink)] mt-1 nx-tabular">
            {readCount}
          </p>
        </div>
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--nx-ink)] opacity-70">
            {isAr ? 'حالة الإشعارات الفورية' : 'Status Push'}
          </p>
          <p className="text-base sm:text-lg font-bold text-[var(--nx-ink)] mt-1.5 truncate">
            {pushLabel}
          </p>
        </div>
      </div>

      {/* Push Notification & Native Android Control Panel */}
      <div
        data-testid="notifications-push-control-panel"
        className="rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4 text-[var(--nx-ink)]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold text-[var(--nx-ink)]">
                  {effectivePushStatus === 'granted'
                    ? isAr
                      ? isNativeApk
                        ? 'إشعارات أندرويد الفورية مفعّلة'
                        : 'إشعارات PWA مفعّلة'
                      : 'Push Notification Aktif'
                    : effectivePushStatus === 'denied'
                      ? isAr
                        ? isNativeApk
                          ? 'إذن إشعارات أندرويد متوقف'
                          : 'الإشعارات محظورة في المتصفح'
                        : isNativeApk
                          ? 'Notifikasi Android Dinonaktifkan'
                          : 'Push Diblokir di Browser'
                      : isAr
                        ? 'تفعيل إشعارات PWA الفورية'
                        : 'Aktifkan Push Notifikasi'}
                </span>
                {effectivePushStatus === 'granted' && (
                  <span className="w-2 h-2 rounded-full bg-[var(--nx-ink)] shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-[var(--nx-ink)] opacity-75">
                {effectivePushStatus === 'denied'
                  ? isAr
                    ? isNativeApk
                      ? 'افتح إعدادات إشعارات أندرويد للسماح للتطبيق بعرض التنبيهات الفورية.'
                      : 'افتح إعدادات المتصفح لمنح إذن الإشعارات.'
                    : isNativeApk
                      ? 'Buka Pengaturan Notifikasi Android untuk mengaktifkan kembali izin notifikasi.'
                      : 'Buka pengaturan browser Anda untuk mengizinkan notifikasi.'
                  : isAr
                    ? 'تصل التنبيهات الفورية تلقائياً عند وجود موافقات أو تعميمات أو دخول وقت الصلاة.'
                    : 'Menerima notifikasi langsung untuk persetujuan, slip gaji, pengumuman, dan jadwal sholat.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {effectivePushStatus === 'default' && (
              <button
                type="button"
                disabled={isActivatingPush}
                onClick={() => void activatePush()}
                className="px-4 py-2 text-xs font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
              >
                {isActivatingPush
                  ? isAr
                    ? 'جارٍ التفعيل...'
                    : 'Mengaktifkan...'
                  : isAr
                    ? 'تفعيل'
                    : 'Aktifkan'}
              </button>
            )}
            {effectivePushStatus === 'granted' && (
              <>
                <button
                  type="button"
                  data-testid="btn-open-push-diagnostics"
                  onClick={() => setIsDiagnosticsOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] transition-all cursor-pointer"
                >
                  <span>{isAr ? 'تشخيص' : 'Diagnostik'}</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-send-test-push"
                  disabled={testPushSent}
                  onClick={() => void sendTestPush()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {testPushSent
                      ? isAr
                        ? 'تم الإرسال!'
                        : 'Terkirim!'
                      : isAr
                        ? 'اختبار'
                        : 'Uji'}
                  </span>
                </button>
              </>
            )}
            {effectivePushStatus === 'denied' && (
              isNativeApk ? (
                <button
                  type="button"
                  onClick={() => capacitorPushBridge.openNativeNotificationSettings()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{isAr ? 'فتح إذن الإشعارات' : 'Buka Izin Notifikasi'}</span>
                </button>
              ) : (
                <span className="text-xs text-[var(--nx-ink)] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)]">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{isAr ? 'افتح إعدادات المتصفح' : 'Buka Pengaturan Browser'}</span>
                </span>
              )
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--nx-hairline)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          {isNativeApk ? (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <Smartphone className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                <span className="text-xs font-semibold text-[var(--nx-ink)] truncate">
                  {isAr
                    ? 'تطبيق أندرويد الأصلي نشط (تنبيهات منبثقة فورية)'
                    : 'Aplikasi Android Native Aktif (Pop-Up Penuh)'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!ignoringBattery && !bgSetupAcknowledged && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        capacitorPushBridge.markBackgroundSetupAcknowledged(true);
                        setBgSetupAcknowledged(true);
                        capacitorPushBridge.requestIgnoreBatteryOptimizations();
                      }}
                      className="h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] inline-flex items-center justify-center hover:opacity-90 cursor-pointer"
                    >
                      {isAr ? 'السماح بالعمل في الخلفية' : 'Izinkan Latar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        capacitorPushBridge.markBackgroundSetupAcknowledged(true);
                        setBgSetupAcknowledged(true);
                        capacitorPushBridge.openOemAutoStartSettings();
                      }}
                      className="h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center hover:bg-[var(--nx-surface-pressed)] cursor-pointer"
                    >
                      {isAr ? 'بدء تلقائي' : 'Mulai Otomatis'}
                    </button>
                  </>
                )}
                {!ignoringBattery && (
                  <button
                    type="button"
                    onClick={() => {
                      capacitorPushBridge.markBackgroundSetupAcknowledged(true);
                      setBgSetupAcknowledged(true);
                      capacitorPushBridge.openIgnoreBatteryOptimizationList();
                    }}
                    className="h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center hover:bg-[var(--nx-surface-pressed)] cursor-pointer"
                  >
                    {isAr ? 'عدم تحسين البطارية' : 'Jangan Optimalkan'}
                  </button>
                )}
                {!fullScreenAllowed && (
                  <button
                    type="button"
                    onClick={() => capacitorPushBridge.openFullScreenIntentSettings()}
                    className="h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center hover:bg-[var(--nx-surface-pressed)] cursor-pointer"
                  >
                    {isAr ? 'شاشة القفل الكاملة' : 'Layar Kunci Penuh'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => capacitorPushBridge.openNativeNotificationSettings()}
                  className="h-8 px-3.5 text-xs font-medium rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center hover:bg-[var(--nx-surface-pressed)] cursor-pointer"
                >
                  {isAr ? 'إعدادات القناة' : 'Channel OS'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <Smartphone className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                <span className="text-xs font-medium text-[var(--nx-ink)]">
                  {isAr
                    ? 'لضمان ظهور الإشعارات المنبثقة حتى عند إغلاق التطبيق على الهاتف:'
                    : 'Agar Pop-Up HP tetap muncul walau browser ditutup, instal aplikasi Android resmi:'}
                </span>
              </div>
              <a
                href="/tibyan-employee-hub.apk"
                download="Tibyan-Employee-Hub.apk"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs sm:text-[13px] font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحميل APK' : 'Unduh APK'}</span>
              </a>
            </>
          )}
        </div>
      </div>

      {/* Filters & Search Card */}
      <div className="rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-[var(--nx-ink)] opacity-60 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              data-testid="notifications-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAr ? 'ابحث في عنوان الإشعار أو نصه...' : 'Cari judul atau isi notifikasi...'
              }
              aria-label={isAr ? 'بحث الإشعارات' : 'Cari notifikasi'}
              className="w-full h-10 ps-10 pe-4 text-xs rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)] placeholder:opacity-55 focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
            />
          </div>

          {/* Read Status Pills */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] w-full sm:w-fit max-w-full" role="group">
            {(
              [
                { id: 'all', label: isAr ? 'جميع الحالات' : 'Semua Status' },
                { id: 'unread', label: isAr ? 'غير مقروء' : 'Belum Dibaca' },
                { id: 'read', label: isAr ? 'مقروء' : 'Sudah Dibaca' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={readFilter === opt.id}
                onClick={() => setReadFilter(opt.id)}
                className={cn(
                  'min-h-[36px] px-3.5 py-1.5 rounded-[14px] text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer',
                  readFilter === opt.id
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="group"
          aria-label={isAr ? 'تصنيف الإشعارات' : 'Kategori Notifikasi'}
          className="flex items-center gap-1.5 p-1.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-x-auto no-scrollbar w-fit max-w-full"
        >
          {categoryTabs.map((tab) => {
            const Icon = tab.icon;
            const count = categoryCounts[tab.id] || 0;
            const isTabActive = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={isTabActive}
                aria-label={tab.label}
                onClick={() => setActiveCategory(tab.id)}
                className={cn(
                  'px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1.5 min-h-[38px]',
                  isTabActive
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                )}
              >
                {Icon && <Icon className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{tab.label}</span>
                {count > 0 && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'text-[11px] nx-tabular font-semibold',
                      isTabActive
                        ? 'text-white'
                        : 'text-[var(--nx-ink)]'
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content States: Loading / Error / Empty / Full List */}
      {isLoading ? (
        <div className="space-y-3" data-testid="notifications-loading-state">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : error ? (
        <div
          data-testid="notifications-error-state"
          className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-8 text-center space-y-3 max-w-lg mx-auto"
        >
          <ShieldAlert className="w-8 h-8 mx-auto text-[var(--nx-ink)]" />
          <h3 className="text-base font-bold text-[var(--nx-ink)]">
            {isAr ? 'تعذر تحميل الإشعارات' : 'Gagal Memuat Notifikasi'}
          </h3>
          <p className="text-xs text-[var(--nx-ink)] opacity-80">{error}</p>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => void refresh(false)}
            className="rounded-full"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{isAr ? 'إعادة المحاولة' : 'Coba Lagi'}</span>
          </Button>
        </div>
      ) : displayedNotifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-10 h-10 stroke-[1.5]" />}
          title={
            notifications.length === 0
              ? isAr
                ? 'لا توجد إشعارات حالياً'
                : 'Belum Ada Notifikasi'
              : isAr
                ? 'لا توجد نتائج مطابقة'
                : 'Tidak Ada Notifikasi yang Sesuai'
          }
          description={
            notifications.length === 0
              ? isAr
                ? 'ستظهر جميع التنبيهات الجديدة للرواتب والإجازات والإعلانات هنا تلقائياً.'
                : 'Notifikasi terbaru untuk cuti, izin, slip gaji, pengumuman, dan jadwal sholat akan muncul di halaman ini.'
              : isAr
                ? 'جرّب تغيير الفلتر أو مسح نص البحث لعرض جميع الإشعارات.'
                : 'Ubah filter kategori, status baca, atau kata kunci pencarian untuk melihat notifikasi lainnya.'
          }
          action={
            activeCategory !== 'all' || readFilter !== 'all' || searchQuery.trim() !== ''
              ? {
                  label: isAr ? 'إعادة تعيين الفلتر' : 'Reset Filter',
                  onClick: handleResetFilters,
                }
              : undefined
          }
        />
      ) : (
        <div
          role="list"
          data-testid="notifications-list"
          className="space-y-2.5 sm:space-y-3"
        >
          {displayedNotifications.map((notif) => {
            const isUnread = !notif.read_at;
            const cat = resolveNotificationCategory(notif.event_type);
            const isHighPriority = notif.priority === 'high' || notif.priority === 'urgent';

            return (
              <div
                key={notif.id}
                role="listitem"
                data-testid={`notification-item-${notif.id}`}
                onClick={() => void handleOpenNotification(notif)}
                className={cn(
                  'rounded-[20px] border p-4 sm:p-5 transition-[background-color,border-color,transform] duration-160 cursor-pointer flex items-start gap-3.5 active:scale-[0.995]',
                  isUnread
                    ? 'bg-[var(--nx-surface)] border-[var(--nx-hairline-strong)]'
                    : 'bg-[var(--nx-surface)]/80 border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]'
                )}
              >
                {/* Unread Indicator Dot */}
                <div
                  aria-label={
                    isUnread
                      ? isAr
                        ? 'غير مقروء'
                        : 'Belum dibaca'
                      : isAr
                        ? 'مقروء'
                        : 'Sudah dibaca'
                  }
                  className={cn(
                    'w-2.5 h-2.5 rounded-full mt-1.5 shrink-0',
                    isUnread
                      ? 'bg-[var(--nx-ink)]'
                      : 'border border-[var(--nx-ink)] opacity-40 bg-transparent'
                  )}
                />

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                        {isAr ? cat.labelAr : cat.labelId}
                      </span>
                      {isHighPriority && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)]">
                          {isAr ? 'مهم' : 'Prioritas'}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--nx-ink)] opacity-70 nx-tabular">
                        <Clock className="w-3 h-3" />
                        <span>{formatNotificationTimestamp(notif.created_at, isAr)}</span>
                      </span>
                    </div>

                    {isUnread && (
                      <button
                        type="button"
                        onClick={(e) => void handleMarkSingleOnly(e, notif)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:border-[var(--nx-hairline-strong)] cursor-pointer shrink-0"
                      >
                        <Check className="w-3 h-3" />
                        <span>{isAr ? 'تحديد كمقروء' : 'Tandai Dibaca'}</span>
                      </button>
                    )}
                  </div>

                  <h3
                    className={cn(
                      'text-sm sm:text-[15px] text-[var(--nx-ink)] leading-snug',
                      isUnread ? 'font-bold' : 'font-medium'
                    )}
                  >
                    {notif.title}
                  </h3>

                  <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-85 leading-relaxed whitespace-pre-line">
                    {notif.body}
                  </p>

                  {(notif.action_url || notif.event_type === 'prayer.time_entered') && (
                    <div className="pt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--nx-ink)]">
                      <span>
                        {notif.event_type === 'prayer.time_entered'
                          ? isAr
                            ? 'عرض جدول الصلاة والقبلة'
                            : 'Buka Jadwal Sholat & Kiblat'
                          : isAr
                            ? 'فتح التفاصيل'
                            : 'Buka rincian'}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Diagnostics Modal & Prayer Modal */}
      <PushDiagnosticsPanel
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />
      <PrayerScheduleModal
        isOpen={isPrayerModalOpen}
        onClose={() => setIsPrayerModalOpen(false)}
      />
    </div>
  );
};
