import { useState, type FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Lock, Mail, Shield, AlertCircle, ArrowRight, UserCheck } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { ThemeToggle } from '../../components/layout/ThemeToggle';
import { LocaleToggle } from '../../components/layout/LocaleToggle';
import { DEMO_USERS, type DemoUserFixture } from '../../modules/auth/demoUsers';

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

  const handleQuickLogin = (preset: DemoUserFixture) => {
    setMockSession(preset.profile, preset.roles, preset.targetInstitution);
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

        {/* Demo Preset Quick-Login Buttons for Matrix Testing (Development & Test Only) */}
        {(import.meta.env.DEV || import.meta.env.MODE === 'test') && (
          <div className="pt-4 border-t border-gray-200/70 dark:border-surface-darkElevated/70 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-appText-muted dark:text-appText-darkMuted uppercase">
              <div className="flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-primary" />
                <span>{isAr ? 'الدخول السريع للتجربة (10 Roles)' : 'Uji Cepat Role & Tenant (10 Roles)'}</span>
              </div>
              <span className="text-[9px] text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded font-mono">
                DEV ONLY
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1.5 max-h-56 overflow-y-auto pr-1">
              {DEMO_USERS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleQuickLogin(preset)}
                  className="w-full text-left p-2 rounded-xl bg-black/5 dark:bg-white/5 hover:bg-primary/10 hover:border-primary/30 border border-transparent transition-all flex items-center justify-between text-xs"
                >
                  <div className="truncate mr-2">
                    <div className="font-semibold text-appText dark:text-appText-dark leading-tight">
                      {preset.label}
                    </div>
                    <div className="text-[10px] text-appText-muted dark:text-appText-darkMuted truncate">
                      {preset.profile.full_name} • {preset.description}
                    </div>
                  </div>
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full font-bold bg-primary/10 text-primary uppercase shrink-0">
                    {preset.branch}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Security Notice */}
        <div className="text-[10px] text-center text-appText-muted dark:text-appText-darkMuted flex items-center justify-center gap-1">
          <Shield className="w-3.5 h-3.5 text-feedback-success" />
          <span>Keamanan dijamin oleh PostgreSQL Row Level Security (RLS)</span>
        </div>
      </div>
    </div>
  );
}
