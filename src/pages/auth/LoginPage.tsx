import { useState, type FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Lock,
  Mail,
  Shield,
  AlertCircle,
  ArrowRight,
  UserCheck,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { ThemeToggle } from '../../components/layout/ThemeToggle';
import { LocaleToggle } from '../../components/layout/LocaleToggle';
import { DEMO_USERS, type DemoUserFixture } from '../../modules/auth/demoUsers';
import {
  Card,
  CardHeader,
  CardDescription,
  CardContent,
  CardFooter,
  Input,
  Button,
  Badge,
} from '../../components/ui';
import { showNativeAlert } from '../../stores/useNativeModalStore';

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

  const isFormIncomplete = !email.trim() || !password;

  return (
    <div className="min-h-screen flex items-center justify-center nx-wash-gold p-4 md:p-8 relative overflow-x-hidden">
      {/* Top Controls on Mobile / Fallback */}
      <div className="fixed top-4 end-4 flex items-center gap-2 z-30 lg:hidden">
        <LocaleToggle />
        <ThemeToggle />
      </div>

      <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch relative z-10 my-auto">
        {/* Left Side: Hero Showcase (Desktop, >= 1024px) */}
        <div className="hidden lg:flex lg:col-span-6 flex-col justify-between nx-hero p-8 xl:p-10 rounded-[32px] relative overflow-hidden min-h-[580px] text-[var(--nx-hero-text)]">
          {/* Institution Badge */}
          <div className="relative z-10 flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--nx-hero-glass)] border border-[var(--nx-hero-divider)] flex items-center justify-center p-2 shrink-0">
              <img
                src="/tibyan-icon.svg"
                alt="Pesantren At-Tibyan"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <p className="text-[11px] font-medium tracking-widest uppercase text-white/85">
                {isAr ? 'معهد التبيان لتحفيظ القرآن' : 'PONDOK PESANTREN AT-TIBYAN'}
              </p>
              <p className="text-xs text-white/80 font-normal">
                {isAr ? 'فرع الإخوان وفرع الأخوات' : 'Cabang Ikhwan & Akhwat'}
              </p>
            </div>
          </div>

          {/* Core App Information */}
          <div className="relative z-10 space-y-4 my-auto py-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--nx-hero-glass)] border border-[var(--nx-hero-divider)] text-xs font-medium text-white">
              <Building2 className="w-3.5 h-3.5 text-white/85 shrink-0" />
              <span>{isAr ? 'البوابة المركزية لإدارة الموظفين' : 'Pusat Layanan Ketenagakerjaan'}</span>
            </div>

            <h2 className="text-[28px] xl:text-[32px] [font-weight:var(--nx-display-weight,300)] tracking-[-0.01em] text-white leading-[1.15]">
              {isAr ? 'نظام متكامل لإدارة الموارد البشرية والرواتب' : 'Pencatatan Presensi, Payroll, & Kinerja Pegawai'}
            </h2>

            <p className="text-[15px] text-white/85 leading-relaxed font-normal">
              {isAr
                ? 'منظومة إدارية موحدة لخدمة الكوادر التعليمية والإدارية بمعهد التبيان بأحدث معايير الأمان والتكامل'
                : 'Pusat terpadu manajemen pegawai, absensi fingerprint Solution P208, slip gaji kalender Hijriah, dan evaluasi kinerja.'}
            </p>

            {/* Feature Checklist */}
            <div className="pt-2 space-y-2.5 text-xs text-white/90">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--nx-gold-soft)] shrink-0" />
                <span>{isAr ? 'مزامنة فورية لأجهزة البصمة Solution P208' : 'Sinkronisasi presensi biometrik Solution P208'}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--nx-gold-soft)] shrink-0" />
                <span>{isAr ? 'كشوف رواتب دقيقة معتمدة على التقويم الهجري' : 'Kalkulasi payroll & slip gaji berbasis bulan Hijriah'}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--nx-gold-soft)] shrink-0" />
                <span>{isAr ? 'إجراءات الإجازات والمستندات وعقود العمل' : 'Manajemen izin cuti, kontrak, & arsip dokumen aman'}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--nx-gold-soft)] shrink-0" />
                <span>{isAr ? 'خصوصية وأمان البيانات بين فرعي البنين والبنات' : 'Keamanan dan privasi data terpisah antar cabang Ikhwan & Akhwat'}</span>
              </div>
            </div>
          </div>

          {/* Footer note */}
          <div className="relative z-10 pt-4 border-t border-[var(--nx-hero-divider)] flex items-center justify-between text-xs text-white/80">
            <span>PWA Tibyan Employee Hub • Tahun Ajaran 2026/2027</span>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--nx-gold)] animate-pulse" />
              <span>Sistem Siap Operasi</span>
            </div>
          </div>
        </div>

        {/* Right Side: Clean Flat Surface Login Card */}
        <div className="lg:col-span-6 w-full flex items-center justify-center">
          <Card className="w-full bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-[24px] border border-[var(--nx-hairline)] shadow-none">
            {/* Top Bar inside Card: Eyebrow, Title and Toggles */}
            <CardHeader className="p-6 pb-4 sm:p-8 sm:pb-4 space-y-0">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-brand)]" aria-hidden="true" />
                <span className="nx-eyebrow">
                  {isAr ? 'بوابة الموارد البشرية • معهد التبيان' : 'Portal SDM Terpadu • Ponpes At Tibyan'}
                </span>
              </div>
              <p className="font-arabic text-sm text-[var(--nx-brand)] mb-3 font-medium select-none" dir="rtl">
                بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحْمِ
              </p>

              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--nx-brand)] text-white flex items-center justify-center p-2 shrink-0 overflow-hidden">
                    <img
                      src="/tibyan-icon.svg"
                      alt="Tibyan Logo"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <h1 className="nx-display-title text-[26px] sm:text-[32px] leading-[1.15]">
                      {isAr ? 'بوابة موظفي معهد التبيان' : 'Tibyan Employee Hub'}
                    </h1>
                    <CardDescription className="text-[13px] text-[var(--nx-text-2)] font-normal mt-1">
                      {isAr
                        ? 'تسجيل الدخول للنظام الإداري'
                        : 'Pencatatan & Pengelolaan Pegawai Halaqoh'}
                    </CardDescription>
                  </div>
                </div>

                {/* Embedded Language & Theme toggles (Desktop fallback) */}
                <div className="hidden lg:flex items-center gap-1.5 shrink-0">
                  <LocaleToggle />
                  <ThemeToggle />
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-6 pt-2 sm:p-8 sm:pt-2 space-y-6">
              {/* Error Feedback Alert */}
              {displayError && (
                <div
                  role="alert"
                  className="p-4 rounded-[20px] bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] flex items-start gap-2.5 text-xs"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="font-semibold">{isAr ? 'فشل تسجيل الدخول' : 'Terjadi Kesalahan'}</span>
                    <p className="text-xs leading-relaxed">{displayError}</p>
                  </div>
                </div>
              )}

              {/* Login Form using Flat Block Inputs & Ink Pill CTA */}
              <form onSubmit={handleFormSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="login-email" className="text-[13px] font-medium text-[var(--nx-text)] block">
                    {isAr ? 'البريد الإلكتروني (الموظف / الإدارة)' : 'Email Akun (Pegawai / Admin)'}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute start-4 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
                    <Input
                      id="login-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@attibyan.sch.id"
                      required
                      className="bg-[var(--nx-field)] border-0 rounded-[20px] min-h-[52px] h-[52px] ps-11 pe-4 text-sm text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="login-password" className="text-[13px] font-medium text-[var(--nx-text)]">
                      {isAr ? 'كلمة المرور' : 'Kata Sandi'}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        showNativeAlert(
                          'Silakan hubungi Admin Kepegawaian Yayasan untuk bantuan pengaturan ulang kata sandi Anda.',
                          {
                            title: isAr ? 'إعادة تعيين كلمة المرور' : 'Bantuan Reset Kata Sandi',
                            type: 'info',
                          }
                        )
                      }
                      className="text-xs text-[var(--nx-text)] underline underline-offset-4 hover:opacity-80 font-medium cursor-pointer"
                    >
                      {isAr ? 'نسيت كلمة المرور؟' : 'Lupa kata sandi?'}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute start-4 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
                    <Input
                      id="login-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      className="bg-[var(--nx-field)] border-0 rounded-[20px] min-h-[52px] h-[52px] ps-11 pe-4 text-sm text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <Button
                    type="submit"
                    disabled={isLoading || isFormIncomplete}
                    className="w-full"
                  >
                    {isLoading ? (
                      <span>{isAr ? 'جار المعالجة...' : 'Memproses...'}</span>
                    ) : (
                      <>
                        <span>{isAr ? 'دخول التطبيق' : 'Masuk Aplikasi'}</span>
                        <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                      </>
                    )}
                  </Button>
                  {isFormIncomplete && !isLoading && (
                    <p className="text-xs text-[var(--nx-text-3)] text-center">
                      {isAr
                        ? 'أدخل البريد الإلكتروني وكلمة المرور لتفعيل زر الدخول.'
                        : 'Masukkan email dan kata sandi akun untuk mengaktifkan tombol masuk.'}
                    </p>
                  )}
                </div>
              </form>

              {/* Quick-Login Preset Matrix for Dev / Tests */}
              {(import.meta.env.DEV || import.meta.env.MODE === 'test') && (
                <div className="pt-4 border-t border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-medium text-[var(--nx-text-2)]">
                    <div className="flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-[var(--nx-brand)]" />
                      <span>{isAr ? `الدخول السريع التجريبي (${DEMO_USERS.length} أدوار)` : `Akses Cepat Peran (${DEMO_USERS.length} Peran)`}</span>
                    </div>
                    <Badge variant="warning" className="text-[10px] font-medium px-2.5 py-0.5">
                      SIMULASI
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 gap-2 max-h-52 overflow-y-auto pe-1">
                    {DEMO_USERS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleQuickLogin(preset)}
                        className="nx-row-card w-full text-start bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] rounded-[16px] min-h-[52px] border border-[var(--nx-hairline)] cursor-pointer"
                      >
                        <div className="truncate me-2">
                          <div className="text-[13px] font-semibold text-[var(--nx-text)] leading-tight">
                            {preset.label}
                          </div>
                          <div className="text-xs text-[var(--nx-text-2)] truncate mt-0.5">
                            {preset.profile.full_name} • {preset.description}
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px] uppercase shrink-0 font-semibold">
                          {preset.branch}
                        </Badge>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>

            <CardFooter className="px-6 pb-6 pt-0 sm:px-8 sm:pb-8 flex items-center justify-center text-xs text-[var(--nx-text-3)] gap-1.5 border-none">
              <Shield className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
              <span>Sistem Informasi Kepegawaian Yayasan Pondok Pesantren At Tibyan</span>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}
