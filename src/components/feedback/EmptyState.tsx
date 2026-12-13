// [Prinsip: 03. Usability] - Kondisi kosong selalu disertai keterangan jelas dan tombol aksi pemulihan agar alur tidak buntu.
// [Prinsip: 46. Microcopy] - Salinan teks singkat yang membimbing langkah lanjutan pengguna secara bersahabat.
// [Prinsip: 47. Responsive Design] - Kontainer fleksibel terpusat menyesuaikan layar seluler hingga desktop.
// [Prinsip: 50. Feedback] - Mengomunikasikan status data kosong dengan tegas agar pengguna tidak menduga layar mengalami gagal muat.

import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../../utils/cn';
import { Button } from '@/components/ui';
import {
  hasCompletedInitialAppPaint,
  NX_MOTION_SPRINGS,
  shouldReduceMotion,
} from '../../utils/motionEngine';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  const reduce = shouldReduceMotion();
  const shouldAnimate = !reduce && hasCompletedInitialAppPaint();
  const wrapperClass = cn(
    'rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-8 text-center flex flex-col items-center justify-center max-w-md mx-auto my-6',
    className
  );
  const innerContent = (
    <>
      <div className="w-28 h-28 rounded-full bg-[var(--nx-field)] border border-dashed border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-center justify-center mb-5 [&_svg]:w-9 [&_svg]:h-9 [&_svg]:stroke-[1.4]">
        {icon || <Inbox className="w-9 h-9 stroke-[1.4]" />}
      </div>
      <div className="space-y-1.5">
        <h3 className="text-base sm:text-[17px] leading-[1.3] [font-weight:var(--nx-display-weight,700)] tracking-[-0.005em] text-[var(--nx-ink)]">
          {title}
        </h3>
        {description && (
          <p className="text-[13px] sm:text-sm leading-relaxed text-[var(--nx-ink)] opacity-75 max-w-[34ch] mx-auto">
            {description}
          </p>
        )}
      </div>
      {action && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={action.onClick}
          className="mt-5"
        >
          {action.label}
        </Button>
      )}
    </>
  );

  if (!shouldAnimate) {
    return <div className={wrapperClass}>{innerContent}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0.9, scale: 0.97, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={NX_MOTION_SPRINGS.gentleSpring}
      className={wrapperClass}
    >
      {innerContent}
    </motion.div>
  );
}
