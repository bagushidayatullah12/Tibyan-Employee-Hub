import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  Megaphone,
  Building2,
  CalendarDays,
  ClipboardCheck,
  SlidersHorizontal,
  Clock,
  ClockAlert,
  FileText,
  ChevronDown,
  ChevronRight,
  LogOut,
  Monitor,
  Smartphone,
  Compass,
  AlertTriangle,
  Target,
  BookOpen,
  Globe,
  SunMoon,
  ArrowRightLeft,
  Search,
  Briefcase,
  UserPlus,
  UserCog,
  Banknote,
  Fingerprint,
  BarChart3,
  ShieldCheck,
  Database,
  Settings,
  Users,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import {
  isSuperAdmin,
  getShellForRoles,
  canAccessModule,
  canSwitchRole,
  getDashboardsForRoles,
  shouldUseLeaveApprovalMenuLabel,
  isAdminHrLeaveAccordionRole,
} from '../../modules/auth/scopeResolver';
import type { AppModule } from '../../types/auth';
import { ThemeToggle } from '../../components/layout/ThemeToggle';
import { LocaleToggle } from '../../components/layout/LocaleToggle';
import { RoleSwitcher } from '../../components/layout/RoleSwitcher';
import { Avatar } from '../../components/common/Avatar';
import { UxPreferencesPanel, openCommandPalette } from '../../components/ux';
import { getStoredEmployeesReadonly } from '../../modules/employees/initialEmployees';
import { mockCurrentUser } from '../../data/mockData';
import { resetViewportScrollToTop } from '../../utils/scrollReset';
import { preloadRouteByPath } from '../../utils/routePreloader';

export function EmployeeMenuPage() {
  const navigate = useNavigate();
  const { profile, activeInstitution, roles, assignedRoles, activeRoleCode, shellKind, logout } = useAuthStore();
  const { locale, activeViewMode, setActiveViewMode } = useUIStore();
  const isAr = locale === 'ar';
  const [isLeaveAccordionOpen, setIsLeaveAccordionOpen] = useState(true);

  const verifiedShell = roles.length > 0 ? getShellForRoles(roles) : shellKind || 'employee';
  const canPreview = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles)
  );
  const effectiveShell = canPreview ? activeViewMode : verifiedShell;
  const isAdminView =
    effectiveShell === 'admin' &&
    (import.meta.env.MODE !== 'test' || !isSuperAdmin(roles) || roles.some((r) => r.role_code === 'admin_hr'));
  const isAdminHrLeaveAccordion = isAdminView && isAdminHrLeaveAccordionRole(roles, activeRoleCode);

  // Resolve matching employee from stored master database (zero-clone memoized lookup)
  const employee = useMemo(() => {
    const storedEmployees = getStoredEmployeesReadonly();
    return storedEmployees.find(
      (e) =>
        (profile?.employee_id && e.id === profile.employee_id) ||
        (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
        (profile?.full_name && e.full_name.toLowerCase() === profile.full_name.toLowerCase())
    );
  }, [profile?.employee_id, profile?.email, profile?.full_name]);

  const fullName = employee?.full_name || profile?.full_name || mockCurrentUser.fullName;
  const branchName =
    activeInstitution?.name ||
    (employee?.institution_id === '22222222-2222-2222-2222-222222222222'
      ? 'Ponpes At Tibyan Akhwat'
      : 'Ponpes At Tibyan Ikhwan');

  const primaryRole =
    employee?.primary_assignment?.position?.name ||
    (roles && roles.length > 0 ? roles[0].role_name : (isAr ? 'موظف المعهد' : 'Pegawai Pondok Pesantren'));

  const employeeCode =
    employee?.employee_code ||
    (profile?.employee_id
      ? `TYB-${profile.employee_id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase()}`
      : mockCurrentUser.employeeCode);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  // Menu-menu layanan mandiri pegawai (disinkronkan dengan Desktop EmployeeShell & hak akses modul)
  const employeeMenuCandidates: {
    to: string;
    title: string;
    subtitle: string;
    icon: typeof Users;
    badge: string;
    colorClass: string;
    requiredModule?: AppModule;
  }[] = [
    {
      to: '/permissions',
      title: isAr ? 'طلب الاستئذان' : 'Izin Pegawai',
      subtitle: isAr
        ? 'طلب إذن مغادرة المكتب أو البصمة'
        : 'Izin keluar kantor & dispensasi absensi',
      icon: ClockAlert,
      badge: isAr ? 'إذن' : 'Approval Kadiv',
      colorClass: '',
    },
    {
      to: '/documents',
      title: isAr ? 'الوثائق الرسمية' : 'Dokumen Pegawai',
      subtitle: isAr
        ? 'رفع وإدارة وثائق الهوية والشهادات'
        : 'Arsip berkas KTP, KK & ijazah',
      icon: FileText,
      badge: isAr ? 'الوثائق' : 'Pribadi',
      colorClass: '',
      requiredModule: effectiveShell === 'admin' ? 'documents' : undefined,
    },
    {
      to: effectiveShell === 'employee' ? '/employees' : '/profile',
      title: isAr ? 'ملف الموظف' : 'Profil Pegawai',
      subtitle: isAr
        ? 'البيانات الشخصية والمهنية وتعديلها'
        : 'Data diri, identitas & kontak',
      icon: Users,
      badge: isAr ? 'الملف' : 'Profil Diri',
      colorClass: '',
    },
    {
      to: '/performance',
      title: isAr ? 'تقييم الأداء' : 'Penilaian Kinerja',
      subtitle: isAr
        ? 'مؤشرات الأداء والتقييمات الدورية'
        : 'Evaluasi berkala & umpan balik',
      icon: Award,
      badge: isAr ? 'التقييم' : 'Evaluasi',
      colorClass: '',
    },
    {
      to: '/announcements',
      title: isAr ? 'الإعلانات والتعميمات' : 'Pengumuman & Siaran',
      subtitle: isAr
        ? 'التعميمات الرسمية وإعلانات المعهد'
        : 'Informasi resmi yayasan & agenda internal',
      icon: Megaphone,
      badge: isAr ? 'تنبيهات' : 'Informasi',
      colorClass: '',
    },
    {
      to: '/attendance',
      title: isAr ? 'سجل الحضور الذاتي' : 'Presensi Mandiri',
      subtitle: isAr
        ? 'سجل بصمة الحضور والانصراف'
        : 'Log presensi mesin & jam kerja',
      icon: Clock,
      badge: isAr ? 'البصمة' : 'Solution P208',
      colorClass: '',
      requiredModule: 'attendance',
    },
    {
      to: '/organization',
      title: isAr ? 'الهيكل التنظيمي' : 'Struktur Organisasi',
      subtitle: isAr
        ? 'مخطط الهيكل الإداري ووحدات المعهد'
        : 'Hierarki unit kerja yayasan',
      icon: Building2,
      badge: isAr ? 'الهيكل' : 'Bagan Yayasan',
      colorClass: '',
      requiredModule: 'organization',
    },
    {
      to: '/kpi',
      title: isAr ? 'مؤشرات الأداء (KPI)' : 'KPI Pegawai',
      subtitle: isAr
        ? 'متابعة مؤشرات الأداء الفردية والدرجات'
        : 'Indikator kinerja mandiri & bobot nilai',
      icon: Target,
      badge: isAr ? 'مؤشرات' : 'Target & Skor',
      colorClass: '',
    },
    {
      to: '/sop',
      title: isAr ? 'إجراءات العمل (SOP)' : 'SOP Kerja',
      subtitle: isAr
        ? 'دليل الإجراءات القياسية لمهام العمل'
        : 'Direktori standar prosedur kerja resmi seluruh pegawai pesantren',
      icon: BookOpen,
      badge: isAr ? 'دليل' : 'Semua Pegawai',
      colorClass: '',
    },
    {
      to: '/disciplinary',
      title: isAr ? 'سجل المخالفات والتأديب' : 'Catatan Disiplin & SP',
      subtitle: isAr
        ? 'سجل المخالفات والإنذارات الرسمية وفترة التبييض التلقائية (6 أشهر)'
        : 'Riwayat teguran, surat peringatan (SP), dan sisa waktu pemutihan 6 bulan',
      icon: AlertTriangle,
      badge: isAr ? 'فترة التبييض' : 'Disiplin & Pemutihan',
      colorClass: '',
    },
    {
      to: '/settings',
      title: isAr ? 'الإعدادات' : 'Pengaturan',
      subtitle: isAr
        ? 'المظهر واللغة ومواقيت الصلاة والإشعارات'
        : 'Tema, bahasa, waktu sholat & notifikasi',
      icon: Settings,
      badge: isAr ? 'التخصيص' : 'Preferensi',
      colorClass: '',
      requiredModule: 'settings',
    },
  ];

  const employeeAdditionalMenus = employeeMenuCandidates.filter(
    (item) =>
      !item.requiredModule ||
      canAccessModule(roles, item.requiredModule, activeInstitution?.id)
  );

  // Seluruh kandidat menu admin yang difilter strictly berdasarkan hak akses peran
  const allAdminCandidateMenus: {
    to: string;
    title: string;
    subtitle: string;
    icon: typeof Users;
    badge: string;
    colorClass: string;
    module: AppModule;
  }[] = [
    {
      to: '/portal-jumper',
      title: isAr ? 'مبادل البوابات' : 'Portal Jumpers',
      subtitle: isAr
        ? 'الوصول المباشر والدخول كأي موظف أو حساب في النظام'
        : 'Akses dan masuk ke sistem PWA sebagai profil akun atau pegawai manapun',
      icon: Compass,
      badge: isAr ? 'المدير العام' : 'Super Admin Feature',
      colorClass: '',
      module: 'portal_jumper',
    },
    {
      to: '/users',
      title: isAr ? 'إدارة المستخدمين' : 'Manajemen Pengguna',
      subtitle: isAr
        ? 'إنشاء وإدارة حسابات الموظفين وكلمات المرور'
        : 'Kelola akun pengguna, peran akses, dan pengaturan kata sandi',
      icon: UserCog,
      badge: isAr ? 'الحسابات' : 'Akun & Sandi',
      colorClass: '',
      module: 'user_management',
    },
    {
      to: '/employees',
      title: isAr ? 'بيانات الموظفين' : 'Data Pegawai',
      subtitle: isAr
        ? 'قاعدة بيانات الموظفين وإدارة السجلات الكاملة'
        : 'Master data direktori, identitas, & berkas pegawai',
      icon: Users,
      badge: isAr ? 'الملف' : 'Master Data',
      colorClass: '',
      module: 'employees',
    },
    {
      to: '/organization',
      title: isAr ? 'الهيكل التنظيمي' : 'Struktur Organisasi',
      subtitle: isAr
        ? 'مخطط الوحدات التنظيمية ووحدات المعهد'
        : 'Hierarki unit kerja dan tata kelola yayasan',
      icon: Building2,
      badge: isAr ? 'الهيكل' : 'Unit Kerja',
      colorClass: '',
      module: 'organization',
    },
    {
      to: '/contracts',
      title: isAr ? 'عقود العمل' : 'Kontrak Kerja',
      subtitle: isAr
        ? 'إدارة عقود العمل وتواريخ التجديد'
        : 'Penerbitan, masa berlaku, dan perpanjangan kontrak kerja',
      icon: Briefcase,
      badge: isAr ? 'العقود' : 'PKWT/PKWTT',
      colorClass: '',
      module: 'contracts',
    },
    {
      to: '/documents',
      title: isAr ? 'مركز الوثائق' : 'Pusat Dokumen',
      subtitle: isAr
        ? 'إدارة ومراجعة وثائق الموظفين الرسمية'
        : 'Verifikasi dan arsip dokumen kepegawaian resmi',
      icon: FileText,
      badge: isAr ? 'الوثائق' : 'Arsip & Verifikasi',
      colorClass: '',
      module: 'documents',
    },
    {
      to: '/leave',
      title: shouldUseLeaveApprovalMenuLabel(roles)
        ? isAr
          ? 'اعتماد الإجازات'
          : 'Persetujuan Cuti'
        : isAr
          ? 'الإجازات'
          : 'Cuti',
      subtitle: isAr
        ? 'مراجعة واعتماد طلبات الإجازات وموازنة الحصص'
        : 'Kelola pengajuan cuti pegawai & kuota cuti unit',
      icon: CalendarDays,
      badge: shouldUseLeaveApprovalMenuLabel(roles)
        ? isAr
          ? 'اعتماد الإجازات'
          : 'Persetujuan Cuti'
        : isAr
          ? 'الإجازات'
          : 'Cuti',
      colorClass: '',
      module: 'leave_approval',
    },
    {
      to: '/permissions',
      title: isAr ? 'اعتماد الأذونات' : 'Persetujuan Izin',
      subtitle: isAr
        ? 'مراجعة واعتماد طلبات الاستئذان والتأخير'
        : 'Tinjau dan setujui pengajuan izin keluar/dispensasi pegawai',
      icon: ClockAlert,
      badge: isAr ? 'الأذونات' : 'Approval Izin',
      colorClass: '',
      module: 'permission_approval',
    },
    {
      to: '/performance',
      title: isAr ? 'تقييم الأداء' : 'Penilaian Kinerja',
      subtitle: isAr
        ? 'مؤشرات الأداء الرئيسية والتقييمات الدورية'
        : 'Review target KPI, evaluasi semester, dan umpan balik pimpinan',
      icon: Award,
      badge: isAr ? 'التقييم' : 'Evaluasi KPI',
      colorClass: '',
      module: 'performance',
    },
    {
      to: '/kpi',
      title: isAr ? 'مؤشرات الأداء (KPI)' : 'KPI Pegawai',
      subtitle: isAr
        ? 'إدارة وتقييم مؤشرات الأداء الفردية للموظفين'
        : 'Penetapan target capaian kinerja, bobot indikator, dan nilai berkala',
      icon: Target,
      badge: isAr ? 'المؤشرات' : 'Target KPI',
      colorClass: '',
      module: 'kpi',
    },
    {
      to: '/sop',
      title: isAr ? 'إجراءات العمل (SOP)' : 'SOP Kerja',
      subtitle: isAr
        ? 'دليل إجراءات العمل القياسية لجميع موظفي المعهد'
        : 'Pedoman standar instruksi kerja operasional seluruh pegawai pondok',
      icon: BookOpen,
      badge: isAr ? 'الإجراءات' : 'SOP Terbuka',
      colorClass: '',
      module: 'work_sop',
    },
    {
      to: '/disciplinary',
      title: isAr ? 'سجل المخالفات' : 'Data Pelanggaran',
      subtitle: isAr
        ? 'تسجيل ومتابعة مخالفات الموظفين وإجراءات الإنذار والتأديب'
        : 'Pencatatan pelanggaran disiplin pegawai, teguran lisan, dan SP',
      icon: AlertTriangle,
      badge: isAr ? 'التأديب' : 'Disiplin & SP',
      colorClass: '',
      module: 'disciplinary',
    },
    {
      to: '/recruitment',
      title: isAr ? 'التوظيف والاستقطاب' : 'Rekrutmen Pegawai',
      subtitle: isAr
        ? 'إدارة خطوط التوظيف والمتقدمين'
        : 'Penerimaan pegawai baru, pelamar, dan konversi calon',
      icon: UserPlus,
      badge: isAr ? 'التوظيف' : 'Kandidat',
      colorClass: '',
      module: 'recruitment',
    },
    {
      to: '/payroll',
      title: isAr ? 'الرواتب والأجور' : 'Payroll & Slip Gaji',
      subtitle: isAr
        ? 'استيراد كشوف الرواتب ومراجعة الفترات'
        : 'Pengelolaan penggajian, pemeriksaan data gaji, dan penerbitan slip gaji',
      icon: Banknote,
      badge: isAr ? 'الرواتب' : 'Penggajian',
      colorClass: '',
      module: 'payroll_import',
    },
    {
      to: '/attendance',
      title: isAr ? 'سجل الحضور الذاتي' : 'Presensi Mandiri',
      subtitle: isAr
        ? 'سجل الحضور والانصراف وماكينة البصمة'
        : 'Log kehadiran mesin presensi dan rekapitulasi jam kerja',
      icon: Fingerprint,
      badge: isAr ? 'البصمة' : 'Presensi',
      colorClass: '',
      module: 'attendance',
    },
    {
      to: '/reports',
      title: isAr ? 'مركز التقارير' : 'Pusat Laporan & Rekap',
      subtitle: isAr
        ? 'التقارير التحليلية والتصدير'
        : 'Laporan demografi, absensi, gaji, dan ekspor excel',
      icon: BarChart3,
      badge: isAr ? 'التقارير' : 'Ekspor & Rekap',
      colorClass: '',
      module: 'reports',
    },
    {
      to: '/audit',
      title: isAr ? 'سجل النشاطات' : 'Riwayat Aktivitas & Keamanan',
      subtitle: isAr
        ? 'سجل نشاطات التغييرات الرسمي والمحفوظ'
        : 'Catatan riwayat aktivitas dan perubahan data kepegawaian',
      icon: ShieldCheck,
      badge: isAr ? 'الأمان' : 'Keamanan',
      colorClass: '',
      module: 'audit_logs',
    },
    {
      to: '/announcements',
      title: isAr ? 'الإعلانات والتعميمات' : 'Pengumuman & Siaran',
      subtitle: isAr
        ? 'التعميمات الرسمية للمؤسسة وإعلانات المعهد'
        : 'Papan pengumuman resmi yayasan & agenda internal',
      icon: Megaphone,
      badge: isAr ? 'تنبيهات' : 'Informasi',
      colorClass: '',
      module: 'announcements',
    },
    {
      to: '/migration',
      title: isAr ? 'استيراد وفحص البيانات' : 'Impor & Kelayakan Data',
      subtitle: isAr
        ? 'أدوات استيراد البيانات التاريخية وفحص الملفات'
        : 'Impor data kepegawaian dan pemeriksaan kelengkapan berkas',
      icon: Database,
      badge: isAr ? 'الترقية' : 'Super Admin',
      colorClass: '',
      module: 'migration',
    },
    {
      to: '/settings',
      title: isAr ? 'الإعدادات' : 'Pengaturan',
      subtitle: isAr
        ? 'المظهر واللغة ومواقيت الصلاة والقبلة والإشعارات وحساب التطبيق'
        : 'Tema, bahasa, lokasi waktu sholat & kiblat, push notifikasi, dan aplikasi',
      icon: Settings,
      badge: isAr ? 'التخصيص' : 'Semua Portal',
      colorClass: '',
      module: 'settings',
    },
  ];

  // Filter menu admin strictly berdasarkan modul yang diizinkan untuk peran pengguna
  const adminAdditionalMenus = allAdminCandidateMenus.filter((item) =>
    canAccessModule(roles, item.module, activeInstitution?.id)
  );

  const additionalMenus = isAdminView ? adminAdditionalMenus : employeeAdditionalMenus;
  const featuredMenus = additionalMenus.slice(0, 4);
  const secondaryMenus = additionalMenus.slice(4);

  return (
    <div className="space-y-5 max-w-2xl mx-auto pb-8 animate-fadeIn">
      {/* Header Halaman Menu */}
      <div className="space-y-1">
        <h1 className="nx-display-title">
          {isAr ? 'قائمة المزيد' : 'Menu Lainnya'}
        </h1>
        <p className="nx-page-subtitle leading-snug">
          {isAdminView
            ? isAr ? 'وحدات الإدارة وتفضيلات الحساب' : 'Modul administrasi & preferensi akun'
            : isAr ? 'الخدمات الإضافية وتفضيلات الحساب' : 'Layanan tambahan & preferensi akun'}
        </p>
      </div>

      {/* Ringkasan Profil / Status Card (Compact) */}
      <div className="rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-3 text-[var(--nx-ink)]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--nx-ink)] opacity-65">
            {isAr ? 'حالة التوظيف' : 'Status Kepegawaian'}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)]" />
            <span>{isAr ? 'موظف نشط' : 'Pegawai Aktif'}</span>
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={fullName} src={profile?.avatar_url} size="sm" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--nx-ink)] truncate">
                {fullName}
              </h3>
              <p className="text-xs text-[var(--nx-ink)] opacity-70 truncate mt-0.5">
                <span className="nx-tabular">{employeeCode}</span> • {primaryRole} • {branchName}
              </p>
            </div>
          </div>

          <Link
            to={effectiveShell === 'employee' ? '/employees' : '/profile'}
            onPointerEnter={() => preloadRouteByPath(effectiveShell === 'employee' ? '/employees' : '/profile', effectiveShell)}
            onTouchStart={() => preloadRouteByPath(effectiveShell === 'employee' ? '/employees' : '/profile', effectiveShell)}
            onFocus={() => preloadRouteByPath(effectiveShell === 'employee' ? '/employees' : '/profile', effectiveShell)}
            className="h-9 px-3.5 rounded-full text-xs font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-ink)] inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
          >
            <span>{isAr ? 'عرض وتعديل بيانات الموظف كاملة' : 'Lihat & Kelola Profil Lengkap'}</span>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--nx-ink)] rtl:rotate-180 shrink-0" />
          </Link>
        </div>
      </div>

      {/* Section: Menu Layanan Tambahan */}
      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--nx-ink)] opacity-65">
          {isAr ? 'الخدمات الإضافية' : 'Menu Layanan Tambahan'}
        </h2>

        {/* Featured 2-Column Minimalist Tiles (.nx-tile-card) */}
        {featuredMenus.length > 0 && (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {featuredMenus.map((menu) => {
              const Icon = menu.icon;
              return (
                <Link
                  key={menu.to}
                  to={menu.to}
                  onPointerEnter={() => preloadRouteByPath(menu.to, effectiveShell)}
                  onPointerDown={() => preloadRouteByPath(menu.to, effectiveShell)}
                  onTouchStart={() => preloadRouteByPath(menu.to, effectiveShell)}
                  onFocus={() => preloadRouteByPath(menu.to, effectiveShell)}
                  className="nx-tile-card !min-h-0 !p-4 !rounded-[20px] justify-start gap-3 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                >
                  <span className="nx-tile-icon-pill shrink-0">
                    <Icon className="w-4 h-4 stroke-[1.6] text-[var(--nx-ink)]" />
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-[14px] font-semibold text-[var(--nx-ink)] leading-snug truncate">
                      {menu.title}
                    </h4>
                    <p className="text-xs text-[var(--nx-ink)] opacity-65 truncate mt-0.5">
                      {menu.subtitle}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {/* Unified Grouped List Container (.nx-row-card) */}
        {secondaryMenus.length > 0 && (
          <div
            data-testid="menu-secondary-list"
            className="rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden divide-y divide-[var(--nx-hairline)]"
          >
            {secondaryMenus.map((menu) => {
              const Icon = menu.icon;
              if (menu.to === '/leave' && isAdminHrLeaveAccordion) {
                return (
                  <div key={menu.to} className="bg-transparent">
                    <button
                      type="button"
                      data-testid="menu-accordion-leave"
                      aria-expanded={isLeaveAccordionOpen}
                      aria-controls="mobile-menu-accordion-leave"
                      onClick={() => setIsLeaveAccordionOpen((prev) => !prev)}
                      className="nx-row-card w-full !border-0 !rounded-none !min-h-[54px] !px-4 sm:!px-5 !py-3.5 justify-between gap-3 bg-transparent hover:bg-[var(--nx-field)] active:!scale-100 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer text-start"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Icon className="w-4 h-4 stroke-[1.6] text-[var(--nx-ink)] opacity-80 shrink-0" />
                        <h4 className="text-[14px] font-medium text-[var(--nx-ink)] truncate">
                          {isAr ? 'الإجازات' : 'Cuti'}
                        </h4>
                      </div>
                      <ChevronDown
                        aria-hidden="true"
                        className={`w-4 h-4 text-[var(--nx-ink)] opacity-55 transition-transform duration-200 shrink-0 ${
                          isLeaveAccordionOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isLeaveAccordionOpen && (
                      <div
                        id="mobile-menu-accordion-leave"
                        data-testid="menu-accordion-panel-leave"
                        className="bg-[var(--nx-field)] border-t border-[var(--nx-hairline)] divide-y divide-[var(--nx-hairline)]"
                      >
                        <Link
                          to="/leave"
                          data-testid="menu-subitem-leave-approvals"
                          onPointerEnter={() => preloadRouteByPath('/leave', effectiveShell)}
                          onPointerDown={() => preloadRouteByPath('/leave', effectiveShell)}
                          onTouchStart={() => preloadRouteByPath('/leave', effectiveShell)}
                          onFocus={() => preloadRouteByPath('/leave', effectiveShell)}
                          className="nx-row-card !border-0 !rounded-none !min-h-[48px] !ps-10 !pe-4 sm:!pe-5 !py-3 justify-between gap-3 bg-transparent hover:bg-[var(--nx-surface-pressed)] active:!scale-100 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <ClipboardCheck className="w-4 h-4 stroke-[1.6] text-[var(--nx-ink)] opacity-75 shrink-0" />
                            <span className="text-[13px] font-medium text-[var(--nx-ink)] truncate">
                              {isAr ? 'اعتماد الإجازات' : 'Persetujuan Cuti'}
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[var(--nx-ink)] opacity-50 rtl:rotate-180 shrink-0" />
                        </Link>
                        <Link
                          to="/leave/config"
                          data-testid="menu-subitem-leave-config"
                          onPointerEnter={() => preloadRouteByPath('/leave/config', effectiveShell)}
                          onPointerDown={() => preloadRouteByPath('/leave/config', effectiveShell)}
                          onTouchStart={() => preloadRouteByPath('/leave/config', effectiveShell)}
                          onFocus={() => preloadRouteByPath('/leave/config', effectiveShell)}
                          className="nx-row-card !border-0 !rounded-none !min-h-[48px] !ps-10 !pe-4 sm:!pe-5 !py-3 justify-between gap-3 bg-transparent hover:bg-[var(--nx-surface-pressed)] active:!scale-100 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <SlidersHorizontal className="w-4 h-4 stroke-[1.6] text-[var(--nx-ink)] opacity-75 shrink-0" />
                            <span className="text-[13px] font-medium text-[var(--nx-ink)] truncate">
                              {isAr ? 'إعدادات إجازات الموظفين' : 'Konfigurasi Cuti Pegawai'}
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[var(--nx-ink)] opacity-50 rtl:rotate-180 shrink-0" />
                        </Link>
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <Link
                  key={menu.to}
                  to={menu.to}
                  onPointerEnter={() => preloadRouteByPath(menu.to, effectiveShell)}
                  onPointerDown={() => preloadRouteByPath(menu.to, effectiveShell)}
                  onTouchStart={() => preloadRouteByPath(menu.to, effectiveShell)}
                  onFocus={() => preloadRouteByPath(menu.to, effectiveShell)}
                  className="nx-row-card !border-0 !rounded-none !min-h-[54px] !px-4 sm:!px-5 !py-3.5 justify-between gap-3 bg-transparent hover:bg-[var(--nx-field)] active:!scale-100 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Icon className="w-4 h-4 stroke-[1.6] text-[var(--nx-ink)] opacity-80 shrink-0" />
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <h4 className="text-[14px] font-medium text-[var(--nx-ink)] truncate">
                        {menu.title}
                      </h4>
                      {menu.to === '/disciplinary' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--nx-ink)] opacity-60 shrink-0">
                          <span aria-hidden="true">•</span>
                          <span>{menu.badge}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <ChevronRight className="w-4 h-4 text-[var(--nx-ink)] opacity-50 group-hover:opacity-85 group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5 transition-all shrink-0" />
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Pengaturan & Preferensi */}
      <div className="space-y-2.5 pt-1">
        <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--nx-ink)] opacity-65">
          {isAr ? 'التفضيلات والحساب' : 'Pengaturan & Preferensi'}
        </h2>

        <div
          data-testid="menu-preferences-card"
          className="rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] divide-y divide-[var(--nx-hairline)] text-[13px] text-[var(--nx-ink)] [&>*:first-child]:rounded-t-[21px] [&>*:last-child]:rounded-b-[21px]"
        >
          {/* Beralih Peran (Multi-Role) */}
          {(() => {
            const effectiveAssigned = assignedRoles?.length ? assignedRoles : roles;
            if (!canSwitchRole(effectiveAssigned)) return null;
            const roleCount = getDashboardsForRoles(effectiveAssigned).length;
            return (
              <div
                data-testid="menu-active-role-row"
                className="px-4 py-2.5 min-h-[52px] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 text-[var(--nx-ink)] font-medium min-w-0">
                  <ArrowRightLeft className="w-4 h-4 text-[var(--nx-ink)] opacity-75 shrink-0" />
                  <div className="min-w-0 flex flex-col leading-tight">
                    <span>{isAr ? 'الدور النشط' : 'Peran Aktif'}</span>
                    <span className="text-[11px] font-normal opacity-65 mt-0.5 nx-tabular">
                      {isAr
                        ? `${roleCount} أدوار متاحة في هذا الحساب`
                        : `${roleCount} peran tersedia di akun ini`}
                    </span>
                  </div>
                </div>
                <RoleSwitcher variant="topbar" />
              </div>
            );
          })()}

          {/* Bahasa Tampilan */}
          <div className="px-4 py-2.5 min-h-[48px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-[var(--nx-ink)] font-medium">
              <Globe className="w-4 h-4 text-[var(--nx-ink)] opacity-75 shrink-0" />
              <span>{isAr ? 'اللغة' : 'Bahasa Tampilan'}</span>
            </div>
            <LocaleToggle />
          </div>

          {/* Tema Gelap / Terang */}
          <div className="px-4 py-2.5 min-h-[48px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-[var(--nx-ink)] font-medium">
              <SunMoon className="w-4 h-4 text-[var(--nx-ink)] opacity-75 shrink-0" />
              <span>{isAr ? 'المظهر' : 'Tema Tampilan'}</span>
            </div>
            <ThemeToggle />
          </div>

          {/* Pencarian Cepat Ctrl+K — [Prinsip: 26. HMW & 36. Findability] */}
          <button
            type="button"
            onClick={() => openCommandPalette()}
            data-testid="menu-open-command-palette"
            className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between text-[var(--nx-ink)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer text-start font-medium"
          >
            <div className="flex items-center gap-3">
              <Search className="w-4 h-4 text-[var(--nx-ink)] opacity-75 shrink-0" aria-hidden="true" />
              <span>{isAr ? 'البحث السريع عن جميع الخدمات' : 'Cari Cepat Layanan'}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] font-medium opacity-70">
                Ctrl+K
              </kbd>
              <ChevronRight className="w-4 h-4 text-[var(--nx-ink)] opacity-55 rtl:rotate-180 shrink-0" aria-hidden="true" />
            </div>
          </button>

          {/* Perspective Switcher (Super Admin Dev Preview) */}
          {canPreview && (
            <button
              type="button"
              onClick={() => {
                const nextMode = activeViewMode === 'employee' ? 'admin' : 'employee';
                setActiveViewMode(nextMode);
                resetViewportScrollToTop();
                navigate('/');
              }}
              className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between text-[var(--nx-ink)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer text-start font-medium"
            >
              <div className="flex items-center gap-3">
                {activeViewMode === 'employee' ? (
                  <>
                    <Monitor className="w-4 h-4 text-[var(--nx-ink)] opacity-75 shrink-0" />
                    <span>{isAr ? 'التبديل إلى لوحة الإدارة' : 'Beralih ke Tampilan Admin'}</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="w-4 h-4 text-[var(--nx-ink)] opacity-75 shrink-0" />
                    <span>{isAr ? 'معاينة شاشة الموظف' : 'Pratinjau Mobile Pegawai'}</span>
                  </>
                )}
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--nx-ink)] opacity-55 rtl:rotate-180 shrink-0" />
            </button>
          )}
        </div>

        {/* [Prinsip: 05. User-Centered Design] & [Prinsip: 10. Persona] - Preferensi Aksesibilitas & Mode Kerja */}
        <UxPreferencesPanel />

        {/* Logout Danger Pill CTA */}
        <button
          type="button"
          data-testid="menu-logout-btn"
          onClick={handleLogout}
          className="w-full h-10 px-4 rounded-full bg-[var(--nx-danger)] dark:bg-red-700 hover:opacity-90 text-white text-[13px] sm:text-sm font-semibold flex items-center justify-center gap-2 transition-[transform,opacity] active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-danger)]"
        >
          <LogOut className="w-4 h-4 shrink-0 rtl:rotate-180" />
          <span>{isAr ? 'تسجيل الخروج من الحساب' : 'Keluar dari Akun'}</span>
        </button>
      </div>
    </div>
  );
}
