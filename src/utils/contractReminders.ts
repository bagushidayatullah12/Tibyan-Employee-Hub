import type { ContractExpiryUrgency, ContractStatus } from '../types/contract';

export interface ContractExpiryEvaluation {
  urgency: ContractExpiryUrgency;
  daysRemaining: number | null;
  milestone?: '3mo' | '2mo' | '1mo' | 'expired';
  isExpiringSoon: boolean;
  isExpired: boolean;
}

/**
 * Calculates contract expiry urgency and triggers 3, 2, 1 month reminders
 * 3 Months: <= 90 days
 * 2 Months: <= 60 days
 * 1 Month:  <= 30 days
 * Expired:  < 0 days
 */
export function calculateContractExpiry(
  endDate: string | null | undefined,
  referenceDate: Date = new Date()
): ContractExpiryEvaluation {
  // Permanent contracts (PKWTT) have no end date
  if (!endDate) {
    return {
      urgency: 'safe',
      daysRemaining: null,
      isExpiringSoon: false,
      isExpired: false,
    };
  }

  // Parse end date (at midnight UTC to compare consistently with reference date)
  const end = new Date(endDate);
  if (isNaN(end.getTime())) {
    return {
      urgency: 'safe',
      daysRemaining: null,
      isExpiringSoon: false,
      isExpired: false,
    };
  }

  // Calculate day difference
  const diffTime = end.getTime() - referenceDate.getTime();
  const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) {
    return {
      urgency: 'expired',
      daysRemaining,
      milestone: 'expired',
      isExpiringSoon: true,
      isExpired: true,
    };
  }

  if (daysRemaining <= 30) {
    return {
      urgency: 'urgent_1mo',
      daysRemaining,
      milestone: '1mo',
      isExpiringSoon: true,
      isExpired: false,
    };
  }

  if (daysRemaining <= 60) {
    return {
      urgency: 'warning_2mo',
      daysRemaining,
      milestone: '2mo',
      isExpiringSoon: true,
      isExpired: false,
    };
  }

  if (daysRemaining <= 90) {
    return {
      urgency: 'warning_3mo',
      daysRemaining,
      milestone: '3mo',
      isExpiringSoon: true,
      isExpired: false,
    };
  }

  return {
    urgency: 'safe',
    daysRemaining,
    isExpiringSoon: false,
    isExpired: false,
  };
}

/**
 * Provides badges, localization, and CSS styles for contract statuses and urgency
 */
export function formatContractStatus(
  status: ContractStatus,
  urgency?: ContractExpiryUrgency
): {
  labelId: string;
  labelAr: string;
  badgeClass: string;
} {
  if (status === 'expired' || urgency === 'expired') {
    return {
      labelId: 'Kedaluwarsa',
      labelAr: 'منتهي الصلاحية',
      badgeClass: 'bg-transparent text-rose-700 dark:text-rose-400 border border-rose-500/30',
    };
  }

  if (urgency === 'urgent_1mo') {
    return {
      labelId: 'Segera Berakhir (1 Bulan)',
      labelAr: 'ينتهي قريباً (شهر واحد)',
      badgeClass: 'bg-transparent text-rose-700 dark:text-rose-400 border border-rose-500/30 animate-pulse',
    };
  }

  if (urgency === 'warning_2mo') {
    return {
      labelId: 'Pengingat (2 Bulan)',
      labelAr: 'تنبيه (شهران)',
      badgeClass: 'bg-transparent text-amber-700 dark:text-amber-400 border border-amber-500/30',
    };
  }

  if (urgency === 'warning_3mo') {
    return {
      labelId: 'Pengingat (3 Bulan)',
      labelAr: 'تنبيه (3 أشهر)',
      badgeClass: 'bg-transparent text-sky-700 dark:text-sky-400 border border-sky-500/30',
    };
  }

  switch (status) {
    case 'active':
      return {
        labelId: 'Aktif',
        labelAr: 'نشط',
        badgeClass: 'bg-transparent text-emerald-700 dark:text-emerald-400 border border-emerald-500/30',
      };
    case 'draft':
      return {
        labelId: 'Draft',
        labelAr: 'مسودة',
        badgeClass: 'bg-transparent text-appText-muted dark:text-appText-darkMuted border border-[var(--neuo-border)]',
      };
    case 'renewed':
      return {
        labelId: 'Diperpanjang',
        labelAr: 'تم التجديد',
        badgeClass: 'bg-transparent text-primary border border-primary/30',
      };
    case 'terminated':
      return {
        labelId: 'Dihentikan',
        labelAr: 'مفسوخ',
        badgeClass: 'bg-transparent text-rose-700 dark:text-rose-400 border border-rose-500/30',
      };
    default:
      return {
        labelId: status,
        labelAr: status,
        badgeClass: 'bg-gray-100 text-gray-700',
      };
  }
}
