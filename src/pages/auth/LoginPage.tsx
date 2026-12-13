import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type AnimationEvent,
  type FormEvent,
} from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Lock,
  User,
  AlertCircle,
  ArrowRight,
  UserCheck,
  Check,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Eye,
  EyeOff,
  KeyRound,
  Trash2,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { ThemeToggle } from '../../components/layout/ThemeToggle';
import { LocaleToggle } from '../../components/layout/LocaleToggle';
import { SidebarOrnamentLayer } from '../../components/layout/SidebarOrnamentLayer';
import { AppAuthLoader } from '../../components/feedback/LoadingSkeleton';
import { useActivePrayerTheme } from '../../hooks/useActivePrayerTheme';
import { FieldValidationHint, SkipToContentLink, NetworkStatusBanner } from '../../components/ux';
import { DEMO_USERS, type DemoUserFixture } from '../../modules/auth/demoUsers';
import {
  clearAllRememberedCredentials,
  formatRememberedRoleLabel,
  listRememberedCredentials,
  removeRememberedCredential,
  saveRememberedCredential,
  type RememberedCredential,
} from '../../utils/rememberedCredentials';
import {
  analyzeLoginIdentifier,
  sanitizeLoginIdentifier,
} from '../../utils/loginIdentifier';
import {
  Input,
  Button,
  Badge,
} from '../../components/ui';
import { showNativeAlert } from '../../stores/useNativeModalStore';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, setMockSession, error, clearError, isLoading, authTransition } = useAuthStore();
  const { locale } = useUIStore();
  const { heroDynamicStyle, visualTheme } = useActivePrayerTheme({ intervalMs: 60_000 });
  const isAr = locale === 'ar';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberCredentials, setRememberCredentials] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<RememberedCredential[]>([]);
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [savedStatusNotice, setSavedStatusNotice] = useState<string | null>(null);
  const [touchedEmail, setTouchedEmail] = useState(false);
  const [touchedPassword, setTouchedPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isBrowserAutofilled, setIsBrowserAutofilled] = useState(false);

  const hasUserEditedRef = useRef(false);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const syncAutofilledDomValues = useCallback(() => {
    const domEmail = emailInputRef.current?.value ?? '';
    const domPassword = passwordInputRef.current?.value ?? '';
    let autofillPseudoActive = false;

    try {
      autofillPseudoActive = Boolean(
        emailInputRef.current?.matches(':-webkit-autofill') ||
          passwordInputRef.current?.matches(':-webkit-autofill') ||
          emailInputRef.current?.matches(':autofill') ||
          passwordInputRef.current?.matches(':autofill')
      );
    } catch {
      // ignore selector unsupported errors in non-Chromium environments (e.g. jsdom)
    }

    if (domEmail) {
      setEmail((prev) => (domEmail !== prev ? domEmail : prev));
    }
    if (domPassword) {
      setPassword((prev) => (domPassword !== prev ? domPassword : prev));
    }
    if (autofillPseudoActive || (domEmail && domPassword && !hasUserEditedRef.current)) {
      setIsBrowserAutofilled(true);
    }
  }, []);

  const handleAutofillAnimationStart = (e: AnimationEvent<HTMLInputElement>) => {
    if (e.animationName === 'nx-autofill-start') {
      setIsBrowserAutofilled(true);
      syncAutofilledDomValues();
    } else if (e.animationName === 'nx-autofill-cancel') {
      syncAutofilledDomValues();
    }
  };

  // Sinkronkan nilai autofill Chrome/Android Password Manager yang masuk ke DOM tanpa memicu onChange React
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rafId = window.requestAnimationFrame(() => syncAutofilledDomValues());
    const t1 = window.setTimeout(syncAutofilledDomValues, 120);
    const t2 = window.setTimeout(syncAutofilledDomValues, 450);
    const handleFocusSync = () => syncAutofilledDomValues();
    window.addEventListener('focus', handleFocusSync);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('focus', handleFocusSync);
    };
  }, [syncAutofilledDomValues]);

  // Muat akun tersimpan terenkripsi untuk semua role saat halaman dibuka atau setelah logout
  useEffect(() => {
    let isCancelled = false;

    void listRememberedCredentials().then((entries) => {
      if (isCancelled) return;
      setSavedAccounts(entries);
      const domAlreadyHasEmail = Boolean(emailInputRef.current?.value?.trim());
      const domAlreadyHasPassword = Boolean(passwordInputRef.current?.value);
      if (
        !hasUserEditedRef.current &&
        !domAlreadyHasEmail &&
        !domAlreadyHasPassword &&
        entries.length > 0
      ) {
        const latest = entries[0];
        setEmail(latest.identifier);
        setPassword(latest.password);
        setRememberCredentials(true);
        setSelectedSavedId(latest.id);
        setTouchedEmail(false);
        setTouchedPassword(false);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, []);

  // [Prinsip: 51. Error Prevention] - Validasi username / email & kata sandi seketika saat mengetik/berpindah kolom
  const identifierAnalysis = analyzeLoginIdentifier(email);
  const trimmedEmail = identifierAnalysis.cleaned;
  const containsAt = identifierAnalysis.hasAt;
  const containsWhitespace = /\s/.test(email.trim());
  const emailFormatValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);
  const usernameValid = !containsWhitespace && trimmedEmail.length >= 2;
  const emailInlineError = touchedEmail
    ? !trimmedEmail
      ? isAr
        ? 'يرجى إدخال اسم المستخدم أو البريد الإلكتروني.'
        : 'Mohon isi username atau email akun Anda terlebih dahulu.'
      : containsWhitespace
      ? isAr
        ? 'يجب ألا يحتوي اسم المستخدم أو البريد على مسافات.'
        : 'Username atau email tidak boleh mengandung spasi.'
      : containsAt
      ? !emailFormatValid
        ? isAr
          ? 'تأكد من كتابة صيغة البريد بشكل صحيح (مثال: name@attibyan.sch.id).'
          : 'Format email belum lengkap (contoh: nama@attibyan.sch.id).'
        : null
      : !usernameValid
      ? isAr
        ? 'يجب أن يتكون اسم المستخدم من حرفين على الأقل.'
        : 'Username minimal 2 karakter.'
      : null
    : null;
  const passwordInlineError =
    touchedPassword && !password
      ? isAr
        ? 'يرجى إدخال كلمة المرور للمتابعة.'
        : 'Kata sandi belum diisi.'
      : null;

  const locationState = location.state as { from?: { pathname?: string } } | null;
  const redirectPath = locationState?.from?.pathname || '/';

  const handleIdentifierChange = (nextValue: string) => {
    hasUserEditedRef.current = true;
    setIsBrowserAutofilled(false);
    setEmail(nextValue);
    setSavedStatusNotice(null);
    setConfirmClearAll(false);
    const normalized = nextValue.trim().toLowerCase();
    const match = savedAccounts.find(
      (item) =>
        item.id === normalized ||
        item.identifier.trim().toLowerCase() === normalized ||
        (item.resolvedEmail && item.resolvedEmail.trim().toLowerCase() === normalized)
    );
    setSelectedSavedId(match ? match.id : null);
    if (localError) setLocalError(null);
    if (error) clearError();
  };

  const handlePasswordChange = (nextValue: string) => {
    hasUserEditedRef.current = true;
    setPassword(nextValue);
    setSavedStatusNotice(null);
    setConfirmClearAll(false);
    if (localError) setLocalError(null);
    if (error) clearError();
  };

  const handleSelectSavedAccount = (entry: RememberedCredential) => {
    hasUserEditedRef.current = true;
    setIsBrowserAutofilled(false);
    clearError();
    setLocalError(null);
    setConfirmClearAll(false);
    setEmail(entry.identifier);
    setPassword(entry.password);
    setRememberCredentials(true);
    setSelectedSavedId(entry.id);
    setTouchedEmail(false);
    setTouchedPassword(false);
    const label = entry.displayName || entry.identifier;
    setSavedStatusNotice(
      isAr
        ? `تمت تعبئة اسم المستخدم وكلمة المرور لحساب ${label}.`
        : `Username dan kata sandi ${label} terisi otomatis.`
    );
  };

  const handleRemoveSavedAccount = async (entry: RememberedCredential) => {
    hasUserEditedRef.current = true;
    setConfirmClearAll(false);
    const updated = await removeRememberedCredential(entry.id);
    setSavedAccounts(updated);

    const normalizedCurrent = email.trim().toLowerCase();
    const matchesCurrent =
      selectedSavedId === entry.id ||
      normalizedCurrent === entry.identifier.trim().toLowerCase() ||
      (entry.resolvedEmail && normalizedCurrent === entry.resolvedEmail.trim().toLowerCase());

    if (matchesCurrent) {
      setEmail('');
      setPassword('');
      setSelectedSavedId(null);
      setRememberCredentials(false);
    }

    const label = entry.displayName || entry.identifier;
    setSavedStatusNotice(
      isAr
        ? `تمت إزالة بيانات الدخول المحفوظة لحساب ${label}.`
        : `Kredensial tersimpan untuk ${label} telah dihapus dari perangkat.`
    );
  };

  const handleClearAllSavedAccounts = async () => {
    hasUserEditedRef.current = true;
    await clearAllRememberedCredentials();
    setSavedAccounts([]);
    setSelectedSavedId(null);
    setConfirmClearAll(false);
    setEmail('');
    setPassword('');
    setRememberCredentials(false);
    setSavedStatusNotice(
      isAr
        ? 'تم مسح جميع حسابات الدخول المحفوظة من هذا الجهاز.'
        : 'Semua username dan kata sandi tersimpan telah dihapus dari perangkat.'
    );
  };

  const handleApplySuggestedEmail = () => {
    if (!identifierAnalysis.suggestedEmail) return;
    hasUserEditedRef.current = true;
    setIsBrowserAutofilled(false);
    setEmail(identifierAnalysis.suggestedEmail);
    setTouchedEmail(false);
    setLocalError(null);
    if (error) clearError();
    emailInputRef.current?.focus();
  };

  const handleClearEmail = () => {
    hasUserEditedRef.current = true;
    setIsBrowserAutofilled(false);
    setEmail('');
    setSelectedSavedId(null);
    setTouchedEmail(false);
    setLocalError(null);
    if (error) clearError();
    emailInputRef.current?.focus();
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearError();
    setLocalError(null);
    setSavedStatusNotice(null);

    const domEmail = emailInputRef.current?.value ?? '';
    const domPassword = passwordInputRef.current?.value ?? '';
    const rawIdentifier = domEmail || email;
    const effectivePassword = domPassword || password;
    const cleanIdentifier = sanitizeLoginIdentifier(rawIdentifier);

    if (cleanIdentifier && cleanIdentifier !== email) {
      setEmail(cleanIdentifier);
    }
    if (effectivePassword && effectivePassword !== password) {
      setPassword(effectivePassword);
    }

    if (!cleanIdentifier || !effectivePassword) {
      setTouchedEmail(true);
      setTouchedPassword(true);
      if (!cleanIdentifier) {
        emailInputRef.current?.focus();
      } else {
        passwordInputRef.current?.focus();
      }
      setLocalError(
        isAr
          ? 'يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة المرور'
          : 'Username atau email dan kata sandi wajib diisi.'
      );
      return;
    }

    try {
      await login(cleanIdentifier, effectivePassword);
      const authState = useAuthStore.getState();

      if (rememberCredentials) {
        const roleCodes = Array.from(
          new Set([
            ...(authState.activeRoleCode ? [authState.activeRoleCode] : []),
            ...authState.assignedRoles.map((r) => r.role_code),
            ...authState.roles.map((r) => r.role_code),
          ])
        );

        await saveRememberedCredential({
          identifier: cleanIdentifier,
          resolvedEmail: authState.profile?.email ?? null,
          password: effectivePassword,
          displayName: authState.profile?.full_name ?? null,
          roleCode: authState.activeRoleCode ?? authState.roles[0]?.role_code ?? null,
          roleCodes,
          roleName: authState.roles[0]?.role_name ?? null,
          branchName: authState.activeInstitution?.name ?? null,
        });
      } else {
        await removeRememberedCredential(cleanIdentifier);
        if (
          authState.profile?.email &&
          authState.profile.email.trim().toLowerCase() !== cleanIdentifier.toLowerCase()
        ) {
          await removeRememberedCredential(authState.profile.email);
        }
      }

      navigate(redirectPath, { replace: true });
    } catch {
      // Error is stored in authStore.error; never overwrite remembered credentials on failure
    }
  };

  const handleQuickLogin = (preset: DemoUserFixture) => {
    setMockSession(preset.profile, preset.roles, preset.targetInstitution);
    navigate(redirectPath, { replace: true });
  };

  const displayError = localError || error;

  const showAuthLoader = isLoading || authTransition === 'logging_in';

  return (
    <div className="min-h-screen flex items-center justify-center nx-wash-gold px-4 py-4 sm:p-5 lg:py-4 lg:px-8 relative overflow-x-hidden">
      {showAuthLoader && (
        <AppAuthLoader
          overlay
          label={
            isAr
              ? 'جاري تسجيل الدخول إلى بوابة التبيان للموظفين'
              : 'Sedang masuk ke Tibyan Employee Hub'
          }
        />
      )}
      <div
        data-testid="login-desktop-grid"
        className="w-full max-w-[440px] lg:max-w-[940px] rounded-[24px] lg:rounded-[28px] border border-[var(--nx-hairline)] bg-[var(--nx-surface)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch relative z-10 my-auto"
      >
        {/* Left Pane: Integrated Editorial Showcase (Desktop, >= 1024px) */}
        <div
          data-testid="login-hero-panel"
          data-prayer-phase={visualTheme.phaseId}
          data-has-noise-layer="true"
          style={heroDynamicStyle}
          className="hidden lg:flex lg:col-span-5 flex-col justify-between nx-hero p-6 relative overflow-hidden text-[var(--nx-hero-text)] lg:border-e lg:border-[var(--nx-hairline)]"
        >
          <SidebarOrnamentLayer glowClassName="hidden" />
          <div className="relative z-10 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white/95 border border-white/25 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                <img
                  src="/tibyan-icon.svg"
                  alt="Pesantren At-Tibyan"
                  className="w-full h-full object-contain"
                />
              </div>
              <span className="text-xs font-medium tracking-wider uppercase text-white/85 truncate">
                {isAr ? 'معهد التبيان' : 'Ponpes At Tibyan'}
              </span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-medium text-white/90 shrink-0">
              {isAr ? 'الخدمة الذاتية' : 'HRIS & Self-Service'}
            </span>
          </div>

          <div className="relative z-10 space-y-4 my-auto py-3">
            <div className="space-y-1.5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--nx-gold-soft)]">
                {isAr ? 'النظام الإداري الموحد' : 'Portal SDM Terpadu'}
              </p>
              <h2 className="text-[25px] xl:text-[27px] [font-weight:var(--nx-display-weight,700)] tracking-[-0.02em] text-white leading-[1.15]">
                {isAr ? 'إدارة شؤون الموظفين بسهولة' : 'Portal Kepegawaian Terpadu'}
              </h2>
              <p className="text-[13px] text-white/80 leading-relaxed font-normal">
                {isAr
                  ? 'الحضور والرواتب والإجازات والوثائق في منصة واحدة موثوقة.'
                  : 'Presensi, payroll Hijriah, izin cuti, dan dokumen kepegawaian dalam satu portal.'}
              </p>
            </div>

            <div className="rounded-[16px] bg-white/10 border border-white/15 p-3 space-y-2">
              <div className="flex items-start gap-2.5">
                <Clock className="w-3.5 h-3.5 text-white/90 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11.5px] font-semibold text-white leading-snug">
                    {isAr ? 'الحضور والإجازات المتسلسلة' : 'Presensi & Cuti Berjenjang'}
                  </p>
                  <p className="text-[10.5px] text-white/75 leading-snug">
                    {isAr
                      ? 'متابعة الاعتماد التلقائي حسب التسلسل الإداري'
                      : 'Alur persetujuan terstruktur dari unit hingga pimpinan'}
                  </p>
                </div>
              </div>
              <div className="h-[1px] bg-white/10" aria-hidden="true" />
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-white/90 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11.5px] font-semibold text-white leading-snug">
                    {isAr ? 'كشوف الرواتب الهجرية' : 'Payroll Hijriah & Slip Digital'}
                  </p>
                  <p className="text-[10.5px] text-white/75 leading-snug">
                    {isAr
                      ? 'احتساب المستحقات الشهري بدقة وشفافية'
                      : 'Rekap kompensasi bulanan dan riwayat pembayaran resmi'}
                  </p>
                </div>
              </div>
              <div className="h-[1px] bg-white/10" aria-hidden="true" />
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-3.5 h-3.5 text-white/90 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11.5px] font-semibold text-white leading-snug">
                    {isAr ? 'أرشيف العقود والوثائق' : 'Arsip Kontrak & Legalitas'}
                  </p>
                  <p className="text-[10.5px] text-white/75 leading-snug">
                    {isAr
                      ? 'حماية الخصوصية وتنبيهات الصلاحية التلقائية'
                      : 'Penyimpanan aman dengan pengingat masa berlaku berkas'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] text-white/75 pt-3 border-t border-[var(--nx-hero-divider)]">
            <span>{isAr ? 'فرع الإخوان وفرع الأخوات' : 'Cabang Ikhwan & Akhwat'}</span>
            <span className="text-white/65">{isAr ? 'وصول مشفر' : 'Akses Terenkripsi'}</span>
          </div>
        </div>

        {/* Right Pane: Compact Integrated Login Form */}
        <div
          data-testid="login-form-card"
          className="lg:col-span-7 bg-[var(--nx-surface)] text-[var(--nx-ink)] p-5 lg:p-6 flex flex-col justify-between gap-3"
        >
          <div className="space-y-3">
            {/* Compact Header Bar (shows inline logo only on < lg where hero pane is hidden) */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="lg:hidden w-9 h-9 rounded-xl bg-white border border-[var(--nx-hairline)] flex items-center justify-center p-1 shrink-0 overflow-hidden">
                  <img
                    src="/tibyan-icon.svg"
                    alt="Tibyan Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="text-xl sm:text-[22px] font-bold tracking-[-0.02em] text-[var(--nx-ink)] leading-tight truncate">
                    {isAr ? 'بوابة موظفي معهد التبيان' : 'Tibyan Employee Hub'}
                  </h1>
                  <p className="text-xs text-[var(--nx-ink)] opacity-75 leading-snug">
                    {isAr ? 'تسجيل الدخول إلى النظام الإداري' : 'Masuk ke portal kepegawaian'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <LocaleToggle />
                <ThemeToggle />
              </div>
            </div>

            {/* Error Feedback Alert */}
            {displayError && (
              <div
                role="alert"
                className="p-2.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-start gap-2 text-xs"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--nx-ink)]" aria-hidden="true" />
                <div className="space-y-0.5 min-w-0">
                  <span className="font-semibold block">{isAr ? 'فشل تسجيل الدخول' : 'Gagal Masuk'}</span>
                  <p className="text-[11px] leading-snug opacity-85">{displayError}</p>
                </div>
              </div>
            )}

            <SkipToContentLink targetId="login-email" />
            <NetworkStatusBanner />

            {/* Saved Credentials Switcher (Compact 2-Column Grid for Desktop Fit) */}
            {savedAccounts.length > 0 && (
              <section
                data-testid="saved-credentials-panel"
                aria-label={isAr ? 'حسابات الدخول المحفوظة' : 'Akun tersimpan untuk masuk cepat'}
                className="rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-2.5 space-y-1.5 text-[var(--nx-ink)]"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <KeyRound className="w-3.5 h-3.5 text-[var(--nx-ink)] opacity-75 shrink-0" aria-hidden="true" />
                    <span className="text-[11.5px] font-semibold text-[var(--nx-ink)] truncate">
                      {isAr ? 'بيانات الدخول المحفوظة' : 'Akun Tersimpan'}
                    </span>
                    <Badge
                      variant="outline"
                      className="text-[9.5px] font-semibold text-[var(--nx-ink)] nx-tabular shrink-0 px-1.5 py-0"
                    >
                      {savedAccounts.length}
                    </Badge>
                  </div>

                  {savedAccounts.length > 1 && (
                    <div className="flex items-center gap-1">
                      {confirmClearAll ? (
                        <>
                          <button
                            type="button"
                            data-testid="confirm-clear-all-credentials"
                            onClick={() => void handleClearAllSavedAccounts()}
                            className="min-h-[28px] px-2.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-[10.5px] font-semibold cursor-pointer active:scale-[0.98] transition-transform"
                          >
                            {isAr ? 'تأكيد المسح' : 'Ya, Hapus Semua'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearAll(false)}
                            className="min-h-[28px] px-2 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[10.5px] font-medium text-[var(--nx-ink)] cursor-pointer hover:bg-[var(--nx-surface-pressed)]"
                          >
                            {isAr ? 'إلغاء' : 'Batal'}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          data-testid="clear-all-credentials-btn"
                          onClick={() => setConfirmClearAll(true)}
                          className="min-h-[28px] px-2 rounded-full inline-flex items-center gap-1 text-[10.5px] font-medium text-[var(--nx-ink)] opacity-75 hover:opacity-100 hover:bg-[var(--nx-surface-pressed)] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>{isAr ? 'مسح الكل' : 'Hapus Semua'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[112px] overflow-y-auto pe-0.5">
                  {savedAccounts.map((entry) => {
                    const isActive =
                      selectedSavedId === entry.id &&
                      email.trim().toLowerCase() === entry.identifier.trim().toLowerCase();
                    const roleLabel = formatRememberedRoleLabel(entry, locale);
                    const titleText = entry.displayName || entry.identifier;

                    return (
                      <div
                        key={entry.id}
                        data-testid={`saved-credential-item-${entry.id}`}
                        className={`flex items-center gap-0.5 rounded-[10px] border p-0.5 transition-colors ${
                          isActive
                            ? 'bg-[var(--nx-surface)] border-[var(--nx-ink)]'
                            : 'bg-[var(--nx-surface)] border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]'
                        }`}
                      >
                        <button
                          type="button"
                          data-testid={`select-saved-credential-${entry.id}`}
                          onClick={() => handleSelectSavedAccount(entry)}
                          aria-pressed={isActive}
                          className="flex-1 min-w-0 min-h-[40px] px-2 py-1 rounded-[8px] text-start hover:bg-[var(--nx-surface-pressed)] flex flex-col items-stretch justify-center gap-0.5 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center justify-between gap-1.5 w-full min-w-0">
                            <span className="text-[11px] font-semibold text-[var(--nx-ink)] truncate leading-tight">
                              {titleText}
                            </span>
                            {isActive && (
                              <Check className="w-3 h-3 text-[var(--nx-ink)] shrink-0" aria-hidden="true" />
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1.5 w-full min-w-0">
                            <span className="text-[10px] text-[var(--nx-ink)] opacity-70 truncate min-w-0">
                              {entry.identifier}
                            </span>
                            <Badge
                              variant="outline"
                              className="text-[9px] px-1.5 py-0 font-semibold text-[var(--nx-ink)] shrink-0 max-w-[110px] truncate"
                            >
                              {roleLabel}
                            </Badge>
                          </div>
                        </button>

                        <button
                          type="button"
                          data-testid={`remove-saved-credential-${entry.id}`}
                          onClick={() => void handleRemoveSavedAccount(entry)}
                          aria-label={
                            isAr
                              ? `إزالة بيانات الدخول المحفوظة لـ ${titleText}`
                              : `Lupakan akun tersimpan ${titleText}`
                          }
                          title={isAr ? 'إزالة الحساب المحفوظ' : 'Hapus dari akun tersimpan'}
                          className="min-w-[32px] min-h-[36px] rounded-[8px] inline-flex items-center justify-center text-[var(--nx-ink)] opacity-60 hover:opacity-100 hover:bg-[var(--nx-surface-pressed)] cursor-pointer shrink-0 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {savedStatusNotice && (
              <p
                role="status"
                aria-live="polite"
                data-testid="saved-credentials-status"
                className="text-[11px] text-[var(--nx-ink)] px-2.5 py-1.5 rounded-[10px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]"
              >
                {savedStatusNotice}
              </p>
            )}

            {/* Minimalist Login Form */}
            <form onSubmit={handleFormSubmit} autoComplete="on" noValidate className="space-y-2.5">
              <div className="space-y-1">
                <label htmlFor="login-email" className="text-xs font-medium text-[var(--nx-ink)] block">
                  {isAr ? 'اسم المستخدم أو البريد الإلكتروني' : 'Username atau Email Akun'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] opacity-60 pointer-events-none" aria-hidden="true" />
                  <Input
                    ref={emailInputRef}
                    id="login-email"
                    name="username"
                    type="text"
                    inputMode="email"
                    enterKeyHint="next"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => handleIdentifierChange(e.target.value)}
                    onAnimationStart={handleAutofillAnimationStart}
                    onBlur={() => {
                      syncAutofilledDomValues();
                      setTouchedEmail(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
                        const currentPw = passwordInputRef.current?.value ?? password;
                        if (!currentPw) {
                          e.preventDefault();
                          passwordInputRef.current?.focus();
                        }
                      }
                    }}
                    aria-invalid={Boolean(emailInlineError)}
                    aria-describedby={emailInlineError ? 'login-email-hint' : undefined}
                    placeholder={isAr ? 'name@attibyan.sch.id' : 'nama@attibyan.sch.id'}
                    required
                    className="nx-autofill-input bg-[var(--nx-field)] border-0 rounded-[12px] min-h-[44px] h-[44px] ps-10 pe-11 text-sm text-[var(--nx-ink)] placeholder:text-[var(--nx-text-3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                  />
                  {email.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearEmail}
                      data-testid="clear-login-email-btn"
                      aria-label={isAr ? 'مسح البريد الإلكتروني' : 'Hapus email'}
                      className="absolute end-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] opacity-65 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <FieldValidationHint
                  id="login-email-hint"
                  error={emailInlineError}
                />
                {identifierAnalysis.incompleteDomainIssue === 'incomplete_institute_domain' &&
                  identifierAnalysis.suggestedEmail && (
                    <div
                      data-testid="incomplete-domain-helper"
                      className="rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] p-2.5 flex flex-col gap-1.5 text-xs text-[var(--nx-ink)]"
                    >
                      <p className="leading-snug">
                        {isAr
                          ? `نطاق البريد (@${identifierAnalysis.domainPart}) يبدو غير مكتمل. قد يكون محفوظًا بشكل مبتور في تعبئة Chrome التلقائية.`
                          : `Akhiran domain "@${identifierAnalysis.domainPart}" tampak belum lengkap (sering berasal dari Autofill Chrome lama).`}
                      </p>
                      <button
                        type="button"
                        data-testid="fix-incomplete-domain-btn"
                        onClick={handleApplySuggestedEmail}
                        className="self-start min-h-[32px] px-3 py-1 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-[11px] font-semibold cursor-pointer active:scale-[0.98] transition-transform break-all text-start"
                      >
                        {isAr
                          ? `إصلاح إلى ${identifierAnalysis.suggestedEmail}`
                          : `Perbaiki ke ${identifierAnalysis.suggestedEmail}`}
                      </button>
                    </div>
                  )}
                {(identifierAnalysis.incompleteDomainIssue !== null ||
                  (Boolean(displayError) && trimmedEmail.length > 0)) && (
                  <div
                    data-testid="login-identifier-preview"
                    className="rounded-[10px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] px-2.5 py-1.5 text-[11px] text-[var(--nx-ink)] space-y-0.5"
                  >
                    <p className="break-all leading-snug">
                      <span className="font-semibold">
                        {isAr ? 'البريد المقروء: ' : 'Email terbaca: '}
                      </span>
                      <span>{trimmedEmail || email}</span>
                    </p>
                    {isBrowserAutofilled && (
                      <p className="opacity-75 leading-snug">
                        {isAr
                          ? 'تمت التعبئة عبر Autofill المتصفح — تأكد من النطاق الصحيح (@attibyan.sch.id).'
                          : 'Diisi oleh Autofill browser — pastikan ejaan dan domain @attibyan.sch.id lengkap.'}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="login-password" className="text-xs font-medium text-[var(--nx-ink)]">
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
                    className="min-h-[28px] px-1 inline-flex items-center text-[11.5px] text-[var(--nx-ink)] opacity-75 hover:opacity-100 underline underline-offset-4 font-medium cursor-pointer"
                  >
                    {isAr ? 'نسيت كلمة المرور؟' : 'Lupa kata sandi?'}
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] opacity-60 pointer-events-none" aria-hidden="true" />
                  <Input
                    ref={passwordInputRef}
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    enterKeyHint="done"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={password}
                    onChange={(e) => handlePasswordChange(e.target.value)}
                    onAnimationStart={handleAutofillAnimationStart}
                    onBlur={() => {
                      syncAutofilledDomValues();
                      setTouchedPassword(true);
                    }}
                    aria-invalid={Boolean(passwordInlineError)}
                    aria-describedby={passwordInlineError ? 'login-password-hint' : undefined}
                    placeholder="••••••••"
                    required
                    className="nx-autofill-input bg-[var(--nx-field)] border-0 rounded-[12px] min-h-[44px] h-[44px] ps-10 pe-11 text-sm text-[var(--nx-ink)] placeholder:text-[var(--nx-text-3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                  />
                  {/* [Prinsip: 18. Competitive Analysis] & [Prinsip: 56. Fitts's Law] - Tombol lihat/sembunyikan kata sandi berukuran sentuh 44x44px */}
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? isAr
                          ? 'إخفاء كلمة المرور'
                          : 'Sembunyikan kata sandi'
                        : isAr
                        ? 'إظهار كلمة المرور'
                        : 'Tampilkan kata sandi'
                    }
                    className="absolute end-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] opacity-65 hover:opacity-100 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <FieldValidationHint
                  id="login-password-hint"
                  error={passwordInlineError}
                />
              </div>

              {/* Combined Remember Checkbox + Primary Submit Row (fits desktop cleanly without scrolling) */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-0.5">
                <label
                  htmlFor="login-remember-credentials"
                  className="flex items-center gap-2 min-h-[40px] cursor-pointer select-none"
                >
                  <input
                    id="login-remember-credentials"
                    data-testid="remember-credentials-checkbox"
                    type="checkbox"
                    checked={rememberCredentials}
                    onChange={(e) => {
                      hasUserEditedRef.current = true;
                      setRememberCredentials(e.target.checked);
                      setSavedStatusNotice(null);
                    }}
                    className="sr-only peer"
                  />
                  <span
                    aria-hidden="true"
                    className={`w-[18px] h-[18px] rounded-[5px] border shrink-0 inline-flex items-center justify-center transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--nx-focus)] ${
                      rememberCredentials
                        ? 'bg-[var(--nx-ink)] border-[var(--nx-ink)] text-[var(--nx-on-ink)]'
                        : 'bg-[var(--nx-surface)] border-[var(--nx-hairline-strong)] text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3 stroke-[2.5]" />
                  </span>
                  <span className="text-xs font-medium text-[var(--nx-ink)]">
                    {isAr ? 'تذكر اسم المستخدم وكلمة المرور' : 'Ingat username dan kata sandi'}
                  </span>
                </label>

                <Button
                  type="submit"
                  size="lg"
                  disabled={isLoading}
                  onPointerDown={syncAutofilledDomValues}
                  className="w-full sm:w-auto sm:px-6 min-h-[44px]"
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
              </div>
            </form>
          </div>

          <div className="space-y-2.5">
            {/* Compact Quick-Login Preset Matrix for Dev / Tests */}
            {(import.meta.env.DEV || import.meta.env.MODE === 'test') && (
              <div className="pt-2.5 border-t border-[var(--nx-hairline)] space-y-1.5 text-[var(--nx-ink)]">
                <div className="flex items-center justify-between text-[11px] font-medium text-[var(--nx-ink)]">
                  <div className="flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[var(--nx-ink)] opacity-75" />
                    <span>{isAr ? `الدخول السريع التجريبي (${DEMO_USERS.length} أدوار)` : `Akses Cepat Peran (${DEMO_USERS.length} Peran)`}</span>
                  </div>
                  <Badge variant="outline" className="text-[9.5px] font-medium px-2 py-0 text-[var(--nx-ink)]">
                    SIMULASI
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[82px] overflow-y-auto pe-0.5">
                  {DEMO_USERS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleQuickLogin(preset)}
                      className="w-full text-start bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] rounded-[10px] min-h-[36px] px-2.5 py-1 border border-[var(--nx-hairline)] cursor-pointer text-[var(--nx-ink)] flex items-center justify-between gap-1.5 transition-colors"
                    >
                      <span className="text-[11.5px] font-semibold text-[var(--nx-ink)] truncate">
                        {preset.label}
                      </span>
                      <Badge variant="outline" className="text-[9px] uppercase shrink-0 font-semibold text-[var(--nx-ink)] px-1.5 py-0">
                        {preset.branch}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[var(--nx-hairline)] flex items-center justify-between gap-2 text-[11px] text-[var(--nx-ink)] opacity-60">
              <span>{isAr ? 'مؤسسة معهد التبيان' : 'Yayasan Ponpes At Tibyan'}</span>
              <span>{isAr ? 'بوابة الموظفين' : 'Tibyan HRIS'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
