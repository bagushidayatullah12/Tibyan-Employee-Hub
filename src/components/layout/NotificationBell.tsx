// src/components/layout/NotificationBell.tsx
// Universal Header Bell Widget: syncs live unread count and navigates directly to the full Notifications page across all portals.

import React from 'react';
import { Bell } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUIStore } from '@/stores/useUIStore';
import { useNotificationsFeed } from '@/hooks/useNotificationsFeed';
import { cn } from '@/utils/cn';

export interface NotificationBellProps {
  variant?: 'default' | 'on-hero';
  className?: string;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  variant = 'default',
  className,
}) => {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const navigate = useNavigate();
  const location = useLocation();

  const { unreadCount } = useNotificationsFeed({
    limit: 50,
    enableBackgroundSync: true,
  });

  const isActive = location.pathname === '/notifications';

  return (
    <button
      type="button"
      data-testid="notification-bell-trigger"
      onClick={() => navigate('/notifications')}
      aria-current={isActive ? 'page' : undefined}
      aria-label={isAr ? 'الإشعارات' : 'Notifikasi'}
      title={isAr ? 'مركز الإشعارات' : 'Buka Halaman Notifikasi'}
      className={cn(
        'relative w-11 h-11 rounded-full inline-flex items-center justify-center transition-[transform,background-color,border-color] duration-160 ease-nx active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer shrink-0',
        variant === 'on-hero'
          ? cn(
              'bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] text-[var(--nx-hero-text)] focus-visible:outline-white',
              isActive && 'ring-2 ring-white/75'
            )
          : cn(
              'bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-ink)]',
              isActive && 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)]'
            ),
        className
      )}
    >
      <Bell className="w-5 h-5" />
      {unreadCount > 0 && (
        <span
          data-testid="notification-bell-badge"
          className={cn(
            'absolute top-1.5 end-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--nx-danger)] px-1 text-[10px] font-semibold nx-tabular text-white ring-2',
            variant === 'on-hero' ? 'ring-[#0F4C2A]' : 'ring-[var(--nx-surface)]'
          )}
        >
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </button>
  );
};
