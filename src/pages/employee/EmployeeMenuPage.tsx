import { Link, useNavigate } from 'react-router-dom';
import {
  Menu,
  Award,
  Megaphone,
  Building2,
  Clock,
  ClockAlert,
  FileText,
  ChevronRight,
  LogOut,
  Monitor,
  Briefcase,
  UserPlus,
  UserCog,
  Banknote,
  Fingerprint,
  BarChart3,
  ShieldCheck,
  Database,
  Smartphone,
  Users,
  Compass,
  AlertTriangle,
  Target,
  BookOpen,
  Globe,
  SunMoon,
  ArrowRightLeft,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import {
  isSuperAdmin,
  getShellForRoles,
  getRolePortalInfo,
  getPrimaryRole,
  canAccessModule,
  canSwitchRole,
} from '../../modules/auth/scopeResolver';
import type { AppModule } from '../../types/auth';
import { ThemeToggle } from '../../components/layout/ThemeToggle';
import { LocaleToggle } from '../../components/layout/LocaleToggle';
import { RoleSwitcher } from '../../components/layout/RoleSwitcher';
import { Avatar } from '../../components/common/Avatar';
import { Badge } from '../../components/ui';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { mockCurrentUser } from '../../data/mockData';

export function EmployeeMenuPage() {
  const navigate = useNavigate();
  const { profile, activeInstitution, roles, assignedRoles, shellKind, logout } = useAuthStore();
  const { locale, activeViewMode, setActiveViewMode } = useUIStore();
  const isAr = locale === 'ar';

  const verifiedShell = shellKind || getShellForRoles(roles);
  const canPreview = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles)
  );
  const effectiveShell = canPreview ? activeViewMode : verifiedShell;
  const isAdminView =
    effectiveShell === 'admin' &&
    (import.meta.env.MODE !== 'test' || roles.some((r) => r.role_code === 'admin_hr'));

  const primaryRoleCode = getPrimaryRole(roles);
  const portalInfo = getRolePortalInfo(primaryRoleCode);

  // Resolve matching employee from stored master database
  const storedEmployees = getStoredEmployees();
  const employee = storedEmployees.find(
    (e) =>
      (profile?.employee_id && e.id === profile.employee_id) ||
      (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
      (profile?.full_name && e.full_name.toLowerCase() === profile.full_name.toLowerCase())
  );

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

  // Menu-menu pegawai yang belum tertampilkan pada bottom navbar
  const employeeAdditionalMenus = [
    {
      to: '/permissions',
      title: isAr ? 'طلب الاستئذان' : 'Izin Pegawai',
      subtitle: isAr
        ? 'طلب إذن مغادرة المكتب والمعهد والتأخر أو عدم تسجيل البصمة'
        : 'Izin meninggalkan kantor, komplek pesantren, atau dispensasi fingerprint Solution P208',
      icon: ClockAlert,
      badge: isAr ? 'إذن' : 'Approval Kadiv',
      colorClass: '',
    },
    {
      to: '/documents',
      title: isAr ? 'الوثائق الرسمية' : 'Dokumen Pegawai',
      subtitle: isAr
        ? 'رفع وإدارة وثائق الهوية والشهادات والملفات الشخصية'
        : 'Unggah dan arsip berkas KTP, KK, Ijazah, dan dokumen penting',
      icon: FileText,
      badge: isAr ? 'الوثائق' : 'Pribadi',
      colorClass: '',
    },
    {
      to: '/employees',
      title: isAr ? 'ملف الموظف' : 'Profil Pegawai',
      subtitle: isAr
        ? 'البيانات الشخصية والمهنية الرسمية وإمكانية تعديل البيانات'
        : 'Kelola & edit data diri, identitas, kepegawaian & kontak',
      icon: Users,
      badge: isAr ? 'الملف' : 'Data Pegawai & Edit',
      colorClass: '',
    },
    {
      to: '/performance',
      title: isAr ? 'تقييم الأداء' : 'Penilaian Kinerja',
      subtitle: isAr
        ? 'مؤشرات الأداء الرئيسية والتقييمات الدورية للفصل'
        : 'Review target KPI, evaluasi berkala, dan umpan balik pimpinan',
      icon: Award,
      badge: isAr ? 'التقييم' : 'KPI & Evaluasi',
      colorClass: '',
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
    },
    {
      to: '/attendance',
      title: isAr ? 'سجل الحضور الذاتي' : 'Presensi Mandiri',
      subtitle: isAr
        ? 'سجل بصمة الحضور والانصراف لماكينة Solution P208'
        : 'Riwayat log mesin Solution P208 dan jam kerja',
      icon: Clock,
      badge: isAr ? 'البصمة' : 'Solution P208',
      colorClass: '',
    },
    {
      to: '/organization',
      title: isAr ? 'الهيكل التنظيمي' : 'Struktur Organisasi',
      subtitle: isAr
        ? 'مخطط الهيكل الإداري ووحدات المعهد'
        : 'Hierarki unit kerja dan tata kelola yayasan',
      icon: Building2,
      badge: isAr ? 'الهيكل' : 'Bagan Yayasan',
      colorClass: '',
    },
    {
      to: '/kpi',
      title: isAr ? 'مؤشرات الأداء (KPI)' : 'KPI Pegawai',
      subtitle: isAr
        ? 'متابعة مؤشرات الأداء الفردية ورصد الدرجات والتقييم'
        : 'Indikator kinerja utama mandiri, bobot nilai, dan evaluasi berkala',
      icon: Target,
      badge: isAr ? 'مؤشرات' : 'Target & Skor',
      colorClass: '',
    },
    {
      to: '/sop',
      title: isAr ? 'إجراءات العمل (SOP)' : 'SOP Kerja',
      subtitle: isAr
        ? 'دليل الإجراءات القياسية والخطوات الإلزامية لمهام العمل'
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
  ];

  // Seluruh kandidat menu admin yang difilter strictly berdasarkan hak akses peran
  const allAdminCandidateMenus: {
    to: string;
    title: string;
    subtitle: string;
    icon: typeof Menu;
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
  ];

  // Filter menu admin strictly berdasarkan modul yang diizinkan untuk peran pengguna
  const adminAdditionalMenus = allAdminCandidateMenus.filter((item) =>
    canAccessModule(roles, item.module, activeInstitution?.id)
  );

  const additionalMenus = isAdminView ? adminAdditionalMenus : employeeAdditionalMenus;
  const featuredMenus = additionalMenus.slice(0, 4);
  const secondaryMenus = additionalMenus.slice(4);

  return (
    <div className="space-y-6 max-w-2xl mx-auto pb-8 animate-fadeIn">
      {/* Header Halaman Menu */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <Menu className="w-3.5 h-3.5 text-[var(--nx-brand)]" />
          <span className="nx-eyebrow">
            {isAdminView
              ? isAr ? 'بوابة الإدارة' : 'Administrasi Yayasan'
              : isAr ? 'بوابة الموظف' : 'Portal Pegawai'}
          </span>
        </div>
        <h1 className="nx-display-title">
          {isAr ? 'قائمة المزيد' : 'Menu Lainnya'}
        </h1>
        <p className="text-sm text-[var(--nx-text-2)] leading-relaxed">
          {isAdminView
            ? isAr ? 'الوصول السريع إلى كافة وحدات الإدارة' : 'Pusat akses modul & tata kelola administrasi yayasan'
            : isAr ? 'الوصول السريع إلى باقي خدمات وبوابة الموظف' : 'Pusat akses layanan lengkap & menu mandiri pegawai'}
        </p>
      </div>

      {/* Ringkasan Profil / Status Card */}
      <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-medium text-[var(--nx-text-2)]">
              {isAr ? 'حالة التوظيف' : 'Status Kepegawaian'}
            </span>
            <span className="text-xs text-[var(--nx-text-3)]" aria-hidden="true">•</span>
            <span className="text-xs font-semibold text-[var(--nx-brand)]">
              {isAr ? portalInfo.portalNameAr : portalInfo.portalNameId}
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--nx-success-bg)] text-[var(--nx-success)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-success)]" />
            <span>{isAr ? 'موظف نشط' : 'Pegawai Aktif'}</span>
          </span>
        </div>

        <div className="flex items-center gap-3.5">
          <Avatar name={fullName} src={profile?.avatar_url} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-medium text-[var(--nx-text)] truncate">
                {fullName}
              </h3>
              <span className="shrink-0 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)] nx-tabular">
                {employeeCode}
              </span>
            </div>
            <p className="text-[13px] text-[var(--nx-text-2)] truncate mt-0.5">
              {primaryRole} • {branchName}
            </p>
          </div>
        </div>

        <Link
          to="/employees"
          className="w-full h-11 px-4 rounded-full text-[13px] font-medium bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
        >
          <Users className="w-4 h-4 text-[var(--nx-brand)]" />
          <span>{isAr ? 'عرض وتعديل بيانات الموظف كاملة' : 'Lihat & Kelola Profil Lengkap'}</span>
          <ChevronRight className="w-4 h-4 text-[var(--nx-text-3)] rtl:rotate-180" />
        </Link>
      </div>

      {/* Section: Menu Layanan Tambahan */}
      <div className="space-y-3">
        <h2 className="nx-section-title">
          {isAr ? 'الخدمات الإضافية' : 'Menu Layanan Tambahan'}
        </h2>

        {/* Featured 2-Column Tile Cards (.nx-tile-card) */}
        {featuredMenus.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {featuredMenus.map((menu) => {
              const Icon = menu.icon;
              return (
                <Link
                  key={menu.to}
                  to={menu.to}
                  className="nx-tile-card group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="nx-tile-icon-pill shrink-0">
                      <Icon className="w-5 h-5 stroke-[1.75]" />
                    </span>
                    <Badge variant="outline" className="text-[10px] font-medium truncate max-w-[110px]">
                      {menu.badge}
                    </Badge>
                  </div>
                  <div className="mt-3 space-y-1">
                    <h4 className="text-[15px] font-medium text-[var(--nx-text)] group-hover:text-[var(--nx-brand)] transition-colors leading-snug">
                      {menu.title}
                    </h4>
                    <p className="text-xs text-[var(--nx-text-2)] line-clamp-2 leading-relaxed">
                      {menu.subtitle}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {/* Secondary Horizontal Row Cards (.nx-row-card) */}
        {secondaryMenus.length > 0 && (
          <div className="space-y-2.5 pt-1">
            {secondaryMenus.map((menu) => {
              const Icon = menu.icon;
              return (
                <Link
                  key={menu.to}
                  to={menu.to}
                  className="nx-row-card group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-11 h-11 rounded-[16px] bg-[var(--nx-field)] text-[var(--nx-text)] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5 stroke-[1.75] text-[var(--nx-text-2)] group-hover:text-[var(--nx-brand)] transition-colors" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-[15px] font-medium text-[var(--nx-text)] group-hover:text-[var(--nx-brand)] transition-colors truncate">
                          {menu.title}
                        </h4>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)]">
                          {menu.badge}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--nx-text-2)] truncate mt-0.5">
                        {menu.subtitle}
                      </p>
                    </div>
                  </div>

                  <ChevronRight className="w-4 h-4 text-[var(--nx-text-3)] group-hover:text-[var(--nx-brand)] rtl:rotate-180 shrink-0" />
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Pengaturan & Preferensi */}
      <div className="space-y-3 pt-1">
        <h2 className="nx-section-title">
          {isAr ? 'التفضيلات والحساب' : 'Pengaturan & Preferensi'}
        </h2>

        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden divide-y divide-[var(--nx-hairline)] text-sm">
          {/* Beralih Peran (Multi-Role) */}
          {canSwitchRole(assignedRoles?.length ? assignedRoles : roles) && (
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-[var(--nx-text)] font-medium">
                <ArrowRightLeft className="w-4 h-4 text-[var(--nx-text-2)] shrink-0" />
                <span>{isAr ? 'الدور النشط' : 'Peran Aktif'}</span>
              </div>
              <RoleSwitcher variant="topbar" />
            </div>
          )}

          {/* Bahasa Tampilan */}
          <div className="px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-[var(--nx-text)] font-medium">
              <Globe className="w-4 h-4 text-[var(--nx-text-2)] shrink-0" />
              <span>{isAr ? 'اللغة' : 'Bahasa Tampilan'}</span>
            </div>
            <LocaleToggle />
          </div>

          {/* Tema Gelap / Terang */}
          <div className="px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-[var(--nx-text)] font-medium">
              <SunMoon className="w-4 h-4 text-[var(--nx-text-2)] shrink-0" />
              <span>{isAr ? 'المظهر' : 'Tema Tampilan'}</span>
            </div>
            <ThemeToggle />
          </div>

          {/* Perspective Switcher (Super Admin Dev Preview) */}
          {canPreview && (
            <button
              type="button"
              onClick={() => {
                const nextMode = activeViewMode === 'employee' ? 'admin' : 'employee';
                setActiveViewMode(nextMode);
                navigate('/');
              }}
              className="w-full px-5 py-4 flex items-center justify-between text-[var(--nx-text)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer text-start font-medium"
            >
              <div className="flex items-center gap-3">
                {activeViewMode === 'employee' ? (
                  <>
                    <Monitor className="w-4 h-4 text-[var(--nx-brand)] shrink-0" />
                    <span>{isAr ? 'التبديل إلى لوحة الإدارة' : 'Beralih ke Tampilan Admin'}</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="w-4 h-4 text-[var(--nx-brand)] shrink-0" />
                    <span>{isAr ? 'معاينة شاشة الموظف' : 'Pratinjau Mobile Pegawai'}</span>
                  </>
                )}
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--nx-text-3)] rtl:rotate-180 shrink-0" />
            </button>
          )}
        </div>

        {/* Logout Secondary Pill CTA */}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full h-12 px-6 rounded-full bg-[var(--nx-surface-pressed)] hover:bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] text-[15px] font-medium flex items-center justify-center gap-2 transition-colors active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-danger)]"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'تسجيل الخروج من الحساب' : 'Keluar dari Akun'}</span>
        </button>
      </div>
    </div>
  );
}
