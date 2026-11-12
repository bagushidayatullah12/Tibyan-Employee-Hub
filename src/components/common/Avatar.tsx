import { useState } from 'react';
import { cn } from '@/utils/cn';

export interface AvatarProps {
  name?: string | null;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'default' | 'on-hero';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-[15px]',
  lg: 'w-16 h-16 text-xl',
};

export function getAvatarInitials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
}

export function Avatar({
  name,
  src,
  size = 'md',
  variant = 'default',
  className,
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const showImage = Boolean(src && !imgError);
  const initials = getAvatarInitials(name);

  return (
    <span
      role="img"
      aria-label={name ? `Foto profil ${name}` : 'Foto profil pegawai'}
      className={cn(
        'nx-avatar shrink-0 select-none font-medium',
        variant === 'on-hero' &&
          'bg-[var(--nx-hero-glass)] text-[var(--nx-hero-text)] border border-white/25',
        SIZE_CLASSES[size],
        className
      )}
    >
      {showImage ? (
        <img
          src={src ?? undefined}
          alt={name || 'Avatar pegawai'}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
