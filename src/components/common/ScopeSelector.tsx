import { MapPin } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { isSuperAdmin, isPembinaYayasan } from '../../modules/auth/scopeResolver';
import { NativeSelect } from '../ui/NativeSelect';
import { cn } from '../../utils/cn';

export interface ScopeSelectorProps {
  className?: string;
  showIconOnlyOnMobile?: boolean;
}

export function ScopeSelector({ className, showIconOnlyOnMobile = true }: ScopeSelectorProps) {
  const { locale } = useUIStore();
  const { roles, activeInstitution, institutions, switchInstitution } = useAuthStore();
  const isAr = locale === 'ar';
  const canSwitchBranch = isSuperAdmin(roles) || isPembinaYayasan(roles);

  if (!canSwitchBranch) {
    return (
      <div
        className={cn(
          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-brand)] text-xs font-medium select-none border border-[var(--nx-hairline)]',
          showIconOnlyOnMobile && 'hidden sm:inline-flex',
          className
        )}
        title={isAr ? 'الفرع النشط' : 'Cabang Aktif'}
      >
        <MapPin className="w-3.5 h-3.5 shrink-0 text-[var(--nx-brand)]" />
        <span className="truncate max-w-[140px]">
          {activeInstitution?.name || (isAr ? 'فرع الإخوان' : 'Cabang Ikhwan')}
        </span>
      </div>
    );
  }

  const branchOptions = institutions.map((inst) => ({
    value: inst.id,
    label: inst.name,
    icon: <MapPin className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />,
  }));

  return (
    <NativeSelect
      value={activeInstitution?.id}
      onValueChange={(val) => switchInstitution(val)}
      options={branchOptions}
      variant="well"
      size="sm"
      icon={<MapPin className="w-3.5 h-3.5 shrink-0 text-[var(--nx-brand)]" />}
      aria-label={isAr ? 'اختر الفرع' : 'Pilih Cabang Institusi'}
      className={cn('max-w-full shrink min-w-0', className)}
      triggerClassName="text-xs font-medium text-[var(--nx-brand)] rounded-full max-w-[140px] xs:max-w-[170px] sm:max-w-[210px] truncate"
      menuClassName="min-w-[14rem]"
    />
  );
}
