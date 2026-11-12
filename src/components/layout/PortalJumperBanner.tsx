import { useNavigate } from 'react-router-dom';
import { Compass, RotateCcw, UserCheck } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

export function PortalJumperBanner() {
  const navigate = useNavigate();
  const { isImpersonating, impersonatedAccount, revertToAdmin, originalAdminSession } =
    useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  if (!isImpersonating) {
    return null;
  }

  const handleRevert = () => {
    const success = revertToAdmin();
    if (success) {
      navigate('/', { replace: true });
    }
  };

  const handleOpenJumper = () => {
    navigate('/portal-jumper');
  };

  const accountName = impersonatedAccount?.fullName || 'Akun Target';
  const roleName = impersonatedAccount?.roleName || 'Pegawai';
  const branch = impersonatedAccount?.branchName || 'Ponpes At Tibyan';
  const superAdminName = originalAdminSession?.profile.full_name || 'Super Admin';

  return (
    <div
      role="banner"
      aria-label="Portal Jumper Active Status"
      data-testid="portal-jumper-banner"
      className="sticky top-0 z-50 w-full bg-[#0B3E22] text-white border-b border-white/15 px-3 sm:px-5 py-2.5 transition-colors select-none print:hidden"
    >
      <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        {/* Left: Indicator & Context info */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-white/15 text-white flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4" />
          </div>

          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-[var(--nx-gold)] text-[#0A0A0A]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0A0A0A]" />
                {isAr ? 'مبادل البوابات نشط' : 'Portal Jumper Aktif'}
              </span>
              <span className="text-[11px] font-medium text-white/90 truncate">
                {isAr ? 'الدخول كـ:' : 'Mengakses sebagai:'}{' '}
                <strong className="text-white font-semibold">{accountName}</strong>
              </span>
            </div>
            <p className="text-[11px] text-white/80 truncate mt-0.5">
              {roleName} • {branch}
            </p>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <button
            type="button"
            onClick={handleOpenJumper}
            data-testid="portal-jumper-switch-btn"
            className="h-9 px-3.5 rounded-full text-xs font-medium bg-white/15 hover:bg-white/25 text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            title="Ganti ke akun pegawai lain"
          >
            <UserCheck className="w-3.5 h-3.5 text-white" />
            <span className="hidden xs:inline">
              {isAr ? 'تبديل الحساب' : 'Ganti Akun'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleRevert}
            data-testid="portal-jumper-revert-btn"
            className="h-9 px-4 rounded-full text-xs font-medium bg-white text-[#0A0A0A] hover:bg-white/90 active:scale-[0.98] transition-[transform,background-color] duration-[160ms] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            title={`Kembali ke akun Super Admin (${superAdminName})`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              {isAr ? 'العودة للمدير العام' : 'Kembali ke Super Admin'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
