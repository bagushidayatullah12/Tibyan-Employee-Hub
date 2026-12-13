import type { ReactNode } from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { hasRole, canAccessModule, type AppModule } from '../modules/auth/scopeResolver';
import type { RoleCode } from '../types/auth';
import { uxTelemetryService } from '../services/uxTelemetryService';

interface ScopeGuardProps {
  requiredRole?: RoleCode;
  requiredModule?: AppModule;
  fallbackRoute?: string;
  children: ReactNode;
}

export function ScopeGuard({ requiredRole, requiredModule, fallbackRoute = '/', children }: ScopeGuardProps) {
  const navigate = useNavigate();
  const { roles, activeInstitution } = useAuthStore();

  let isAllowed = true;

  if (requiredRole && !hasRole(roles, requiredRole, activeInstitution?.id)) {
    isAllowed = false;
  }

  if (requiredModule && !canAccessModule(roles, requiredModule, activeInstitution?.id)) {
    isAllowed = false;
  }

  if (!isAllowed) {
    uxTelemetryService.validateUxAssumption(
      'scope_guard_protection',
      'Pengguna di luar kewenangan modul dialihkan ke layar penjelas aman tanpa kebocoran data.',
      `Akses modul ditahan pada ${typeof window !== 'undefined' ? window.location.pathname : '/'}`,
      true
    );
    return (
      <div className="min-h-[50vh] flex items-center justify-center p-6" data-testid="scope-guard-denied">
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] p-6 sm:p-8 max-w-md w-full text-center text-[var(--nx-ink)] space-y-4">
          <div className="w-12 h-12 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] mx-auto flex items-center justify-center">
            <ShieldAlert className="w-6 h-6 text-[var(--nx-ink)]" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-[var(--nx-ink)]">
              Akses Dibatasi
            </h2>
            <p className="text-xs text-[var(--nx-ink)] opacity-80 leading-relaxed">
              Jangan khawatir — akun dan sesi Anda tetap aman. Peran Anda saat ini tidak memiliki kewenangan untuk membuka modul ({requiredModule || requiredRole || 'unauthorized'}) sesuai Matriks Hak Akses Yayasan At Tibyan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(fallbackRoute)}
            className="min-h-[44px] rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-semibold px-5 py-2.5 w-full flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform cursor-pointer"
            data-testid="return-home-button"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" aria-hidden="true" />
            <span>Kembali ke Dashboard Utama</span>
          </button>
        </div>
      </div>
    );
  }


  return <>{children}</>;
}
