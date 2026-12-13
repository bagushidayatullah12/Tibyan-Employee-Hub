// [Prinsip: 31. Navigation] - Tautan skip-to-content untuk pengguna keyboard dan pembaca layar agar dapat melompati menu navigasi.
// [Prinsip: 56. Fitts's Law] - Area sentuh & fokus minimal 44px dan kontras tinggi saat aktif.

import React from 'react';
import { useUIStore } from '@/stores/useUIStore';

interface SkipToContentLinkProps {
  targetId?: string;
}

export const SkipToContentLink: React.FC<SkipToContentLinkProps> = ({
  targetId = 'main-content',
}) => {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const handleSkip = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(targetId);
    if (!target) return;
    e.preventDefault();
    if (!target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
    }
    target.focus({ preventScroll: false });
    target.scrollIntoView?.({ block: 'start' });
  };

  return (
    <a
      href={`#${targetId}`}
      onClick={handleSkip}
      data-testid="skip-to-content-link"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-[200] focus:inline-flex focus:items-center focus:justify-center focus:min-h-[44px] focus:px-5 focus:rounded-full focus:bg-[var(--nx-ink)] focus:text-[var(--nx-text-inverse)] focus:text-sm focus:font-semibold focus:border focus:border-[var(--nx-hairline-strong)] focus:outline-none"
    >
      {isAr ? 'تخطي إلى المحتوى الرئيسي' : 'Lewati ke Konten Utama'}
    </a>
  );
};
