import { useState, type FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Lock, Mail, Shield, AlertCircle, ArrowRight, UserCheck } from 'lucide-react';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { ThemeToggle } from '../../components/layout/ThemeToggle';
import { LocaleToggle } from '../../components/layout/LocaleToggle';
import type { Profile, RoleAssignment } from '../../types/auth';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, setMockSession, error, clearError, isLoading } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const locationState = location.state as { from?: { pathname?: string } } | null;
  const redirectPath = locationState?.from?.pathname || '/';

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearError();
    setLocalError(null);

    if (!email || !password) {
      setLocalError(isAr ? 'يرجى إدخال البريد الإلكتروني وكلمة المرور' : 'Email dan kata sandi wajib diisi.');
      return;
    }

    try {
      await login(email, password);
      navigate(redirectPath, { replace: true });
    } catch {
      // Error is stored in authStore.error
    }
  };

  // Demo Presets for Quick Testing & Role Matrix Evaluation
  const demoUsers: {
    label: string;
    role: string;
    branch: 'ikhwan' | 'akhwat';
    profile: Profile;
    roles: RoleAssignment[];
  }[] = [
    {
      label: 'Super Admin (Lintas Cabang)',
      role: 'super_admin',
      branch: 'ikhwan',
      profile: {
        id: 'usr-super-admin-01',
        auth_user_id: 'auth-super-admin',
        institution_id: DEFAULT_INSTITUTIONS[0].id,
        full_name: 'Dr. H. Muhammad Ilyas, M.A.',
        email: 'superadmin@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'ra-super-01',
          profile_id: 'usr-super-admin-01',
          role_id: 'role-super-admin',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: null,
          scope_type: 'global',
          created_at: new Date().toISOString(),
        },
      ],
    },
    {
      label: 'Admin HR — Cabang Ikhwan',
      role: 'admin_hr',
      branch: 'ikhwan',
      profile: {
        id: 'usr-admin-hr-ikhwan',
        auth_user_id: 'auth-admin-hr-ikhwan',
        institution_id: DEFAULT_INSTITUTIONS[0].id,
        full_name: 'Ustadz Ahmad Fauzi, M.Pd.',
        email: 'ahmad.fauzi@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'ra-hr-ikhwan-01',
          profile_id: 'usr-admin-hr-ikhwan',
          role_id: 'role-admin-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: DEFAULT_INSTITUTIONS[0].id,
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ],
    },
    {
      label: 'Admin HR — Cabang Akhwat',
      role: 'admin_hr',
      branch: 'akhwat',
      profile: {
        id: 'usr-admin-hr-akhwat',
        auth_user_id: 'auth-admin-hr-akhwat',
        institution_id: DEFAULT_INSTITUTIONS[1].id,
        full_name: 'Ustadzah Siti Maryam, S.Pd.I',
        email: 'siti.maryam@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'ra-hr-akhwat-01',
          profile_id: 'usr-admin-hr-akhwat',
          role_id: 'role-admin-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: DEFAULT_INSTITUTIONS[1].id,
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ],
    },
    {
      label: 'Pegawai Biasa (Guru Ikhwan)',
      role: 'pegawai',
      branch: 'ikhwan',
      profile: {
        id: 'usr-pegawai-01',
        auth_user_id: 'auth-pegawai-01',
        institution_id: DEFAULT_INSTITUTIONS[0].id,
        full_name: 'Ustadz Abdullah Halim, S.Ag.',
        email: 'abdullah.halim@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'ra-pegawai-01',
          profile_id: 'usr-pegawai-01',
          role_id: 'role-pegawai',
          role_code: 'pegawai',
          role_name: 'Pegawai',
          institution_id: DEFAULT_INSTITUTIONS[0].id,
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ],
    },
  ];

  const handleQuickLogin = (preset: (typeof demoUsers)[0]) => {
    const targetInst =
      DEFAULT_INSTITUTIONS.find((i) => i.branch_type === preset.branch) || DEFAULT_INSTITUTIONS[0];
    setMockSession(preset.profile, preset.roles, targetInst);
    navigate(redirectPath, { replace: true });
  };

  const displayError = localError || error;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background dark:bg-background-dark p-4 md:p-8">
      {/* Top right language & theme toggle */}
      <div className="fixed top-4 right-4 flex items-center gap-2 z-20">
        <LocaleToggle />
        <ThemeToggle />
      </div>

      <div className="max-w-md w-full neu-surface p-6 md:p-8 space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-primary text-white text-2xl font-bold flex items-center justify-center mx-auto shadow-md">
            T
          </div>
          <div>
            <h1 className="text-xl font-bold text-appText dark:text-appText-dark tracking-tight">
              {isAr ? 'بوابة موظفي معهد التبيان' : 'Tibyan Employee Hub'}
            </h1>
            <p className="text-xs text-appText-muted dark:text-appText-darkMuted font-medium">
              {isAr
                ? 'نظام إدارة الموارد البشرية — فرع الإخوان والأخوات'
                : 'PWA HRM/HRIS Ponpes At Tibyan (Ikhwan & Akhwat)'}
            </p>
          </div>
        </div>

        {/* Error Feedback Alert */}
        {displayError && (
          <div className="p-3.5 rounded-xl bg-feedback-danger/10 border border-feedback-danger/20 flex items-start gap-2.5 text-xs text-feedback-danger">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span className="font-semibold">{isAr ? 'فشل تسجيل الدخول' : 'Terjadi Kesalahan'}</span>
              <p className="text-[11px] leading-relaxed">{displayError}</p>
            </div>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-appText dark:text-appText-dark">
              {isAr ? 'البريد الإلكتروني' : 'Email Resmi Pegawai'}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-appText-muted" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@tibyan.sch.id"
                required
                className="w-full pl-9 pr-4 py-2.5 rounded-xl text-xs bg-black/5 dark:bg-white/5 border border-transparent focus:border-primary focus:bg-white dark:focus:bg-surface-darkElevated outline-none text-appText dark:text-appText-dark transition-all"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'كلمة المرور' : 'Kata Sandi'}
              </label>
              <button
                type="button"
                onClick={() => alert('Fitur reset password Supabase akan aktif saat email SMTP dikonfigurasi.')}
                className="text-[11px] text-primary hover:underline"
              >
                {isAr ? 'نسيت كلمة المرور؟' : 'Lupa kata sandi?'}
              </button>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-appText-muted" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full pl-9 pr-4 py-2.5 rounded-xl text-xs bg-black/5 dark:bg-white/5 border border-transparent focus:border-primary focus:bg-white dark:focus:bg-surface-darkElevated outline-none text-appText dark:text-appText-dark transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="btn-primary w-full text-xs py-2.5"
          >
            {isLoading ? (
              <span>Memproses...</span>
            ) : (
              <>
                <span>{isAr ? 'تسجيل الدخول' : 'Masuk ke Aplikasi'}</span>
                <ArrowRight className="w-4 h-4 ml-1" />
              </>
            )}
          </button>
        </form>

        {/* Demo Preset Quick-Login Buttons for Matrix Testing */}
        <div className="pt-4 border-t border-gray-200/70 dark:border-surface-darkElevated/70 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-appText-muted dark:text-appText-darkMuted uppercase">
            <UserCheck className="w-3.5 h-3.5 text-primary" />
            <span>{isAr ? 'الدخول السريع للتجربة (Fase 1B)' : 'Uji Cepat Role & Tenant (Fase 1B)'}</span>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {demoUsers.map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleQuickLogin(preset)}
                className="w-full text-left p-2.5 rounded-xl bg-black/5 dark:bg-white/5 hover:bg-primary/10 hover:border-primary/30 border border-transparent transition-all flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-semibold text-appText dark:text-appText-dark">
                    {preset.label}
                  </div>
                  <div className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
                    {preset.profile.full_name}
                  </div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-primary/10 text-primary uppercase">
                  {preset.branch}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Security Notice */}
        <div className="text-[10px] text-center text-appText-muted dark:text-appText-darkMuted flex items-center justify-center gap-1">
          <Shield className="w-3.5 h-3.5 text-feedback-success" />
          <span>Keamanan dijamin oleh PostgreSQL Row Level Security (RLS)</span>
        </div>
      </div>
    </div>
  );
}
