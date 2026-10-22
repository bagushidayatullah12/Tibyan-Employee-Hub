import type { ReactNode } from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { hasRole, canAccessModule, type AppModule } from '../modules/auth/scopeResolver';
import type { RoleCode } from '../types/auth';

interface ScopeGuardProps {
  requiredRole?: RoleCode;
  requiredModule?: AppModule;
  children: ReactNode;
}

export function ScopeGuard({ requiredRole, requiredModule, children }: ScopeGuardProps) {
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
      <div className="min-h-[50vh] flex items-center justify-center p-6">
        <div className="neu-surface p-8 max-w-md w-full text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-feedback-danger/10 text-feedback-danger flex items-center justify-center mx-auto shadow-inner">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-appText dark:text-appText-dark">
              Akses Dibatasi
            </h2>
            <p className="text-xs text-appText-muted dark:text-appText-darkMuted leading-relaxed">
              Role akun Anda tidak memiliki kewenangan untuk mengakses halaman atau tindakan ini.
              Otorisasi dikendalikan oleh Matriks Hak Akses Yayasan.
            </p>
          </div>
          <button
            onClick={() => navigate(-1)}
            className="btn-secondary text-xs px-4 py-2 w-full"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Kembali ke Halaman Sebelumnya
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
