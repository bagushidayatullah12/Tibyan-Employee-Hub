import type { ReactNode } from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { hasRole, canAccessModule, type AppModule } from '../modules/auth/scopeResolver';
import type { RoleCode } from '../types/auth';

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
    return (
      <div className="min-h-[50vh] flex items-center justify-center p-6" data-testid="scope-guard-denied">
        <div className="min-elevated rounded-lg p-8 max-w-md w-full text-center space-y-4">
          <div className="w-14 h-14 rounded-lg bg-feedback-danger/10 text-feedback-danger flex items-center justify-center mx-auto">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-appText dark:text-appText-dark">
              Akses Dibatasi
            </h2>
            <p className="text-xs text-appText-muted dark:text-appText-darkMuted leading-relaxed">
              Role akun Anda tidak memiliki kewenangan untuk mengakses modul ini ({requiredModule || requiredRole || 'unauthorized'}).
              Otorisasi dikendalikan secara ketat oleh Matriks Hak Akses Yayasan At Tibyan.
            </p>
          </div>
          <button
            onClick={() => navigate(fallbackRoute)}
            className="min-button-primary text-xs px-4 py-2 w-full flex items-center justify-center gap-1.5"
            data-testid="return-home-button"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Dashboard Utama</span>
          </button>
        </div>
      </div>
    );
  }


  return <>{children}</>;
}
