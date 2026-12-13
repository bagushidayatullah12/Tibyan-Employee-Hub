import { MapPin } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { isSuperAdmin, isPembinaYayasan } from '../../modules/auth/scopeResolver';
import { NativeSelect } from '../ui/NativeSelect';
import { cn } from '../../utils/cn';
import { formatInstitutionDisplayName } from '../../utils/institutionFormat';

export interface ScopeSelectorProps {
  className?: string;
  showIconOnlyOnMobile?: boolean;
}

export function ScopeSelector({ className }: ScopeSelectorProps) {
  const { locale } = useUIStore();
  const { roles, activeInstitution, institutions, switchInstitution } = useAuthStore();
  const isAr = locale === 'ar';
  const canSwitchBranch = isSuperAdmin(roles) || isPembinaYayasan(roles);

  const activeBranchLabel =
    formatInstitutionDisplayName(activeInstitution?.name) ||
    (isAr ? 'فرع الإخوان' : 'Ponpes At Tibyan Ikhwan');

  if (!canSwitchBranch) {
    return (
      <span
        data-testid="scope-branch-label"
        className={cn(
          'inline-block max-w-full truncate font-heading text-[13px] sm:text-sm md:text-[15px] font-semibold leading-snug tracking-tight rtl:tracking-normal text-[var(--nx-ink)] select-none',
          className
        )}
        title={activeBranchLabel}
      >
        {activeBranchLabel}
      </span>
    );
  }

  const branchOptions = institutions.map((inst) => ({
    value: inst.id,
    label: formatInstitutionDisplayName(inst.name) || inst.name,
    icon: <MapPin className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />,
  }));

  return (
    <NativeSelect
      value={activeInstitution?.id}
      onValueChange={(val) => switchInstitution(val)}
      options={branchOptions}
      variant="ghost"
      size="sm"
      aria-label={isAr ? 'اختر الفرع' : 'Pilih Cabang Institusi'}
      className={cn('max-w-full shrink min-w-0', className)}
      triggerClassName="h-auto py-1 px-1.5 -ms-1.5 rounded-full gap-1 border-0 bg-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
      labelClassName="font-heading text-[13px] sm:text-sm md:text-[15px] font-semibold leading-snug tracking-tight rtl:tracking-normal text-[var(--nx-ink)]"
      menuClassName="min-w-[14rem]"
    />
  );
}
