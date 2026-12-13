import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Building2,
  Users,
  HardDrive,
  Activity,
  Lock,
  ArrowRight,
  Database,
  CheckCircle2,
} from 'lucide-react';
import { superAdminMetricService } from '../../modules/dashboard/services/superAdminMetricService';
import type { SuperAdminDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { HeroHeader, type HeroQuickActionItem } from '../layout/HeroHeader';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

const SUPER_ADMIN_QUICK_ACTIONS: HeroQuickActionItem[] = [
  {
    id: 'users',
    path: '/users',
    labelId: 'Manajemen Akun',
    labelAr: 'إدارة الحسابات',
    icon: Lock,
  },
  {
    id: 'employees',
    path: '/employees',
    labelId: 'Master Pegawai',
    labelAr: 'بيانات الموظفين',
    icon: Users,
  },
  {
    id: 'attendance',
    path: '/attendance',
    labelId: 'Mesin Presensi',
    labelAr: 'أجهزة الحضور',
    icon: HardDrive,
  },
  {
    id: 'audit',
    path: '/audit',
    labelId: 'Audit Trail',
    labelAr: 'سجل المراجعة',
    icon: Activity,
  },
];

export function SuperAdminDashboardView() {
  const navigate = useNavigate();
  const institutions = useAuthStore((s) => s.institutions);
  const isDemoSession = useAuthStore((s) => s.isDemoSession);
  const locale = useUIStore((s) => s.locale);
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<SuperAdminDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const hasLoadedOnceRef = useRef(false);

  const loadData = useCallback(async () => {
    setErrorMsg(null);
    try {
      const envelope = await superAdminMetricService.getMetrics(isDemoSession);
      setMetrics(envelope.data);
      setIsRealData(envelope.isRealData);
      setLastUpdated(envelope.lastUpdated);
      setPartialErrors(envelope.partialErrors || {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik Super Admin.');
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [isDemoSession]);

  useEffect(() => {
    if (hasLoadedOnceRef.current) {
      setLoading(true);
    }
    loadData();
  }, [loadData]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const systemHealthScore =
    metrics && metrics.totalDevicesCount > 0
      ? Math.round((metrics.onlineDevicesCount / metrics.totalDevicesCount) * 100)
      : 0;

  const totalEmployees = metrics?.totalEmployees ?? 0;
  const onlineDevicesCount = metrics?.onlineDevicesCount ?? 0;
  const totalDevicesCount = metrics?.totalDevicesCount ?? 0;
  const totalInstitutions = metrics?.totalInstitutions ?? 2;

  const heroStatusPrimary = useMemo(
    () =>
      isAr ? (
        <>
          إجمالي <strong className="font-semibold nx-tabular">{totalEmployees} موظف</strong>
        </>
      ) : (
        <>
          Total <strong className="font-semibold nx-tabular">{totalEmployees} pegawai</strong>
        </>
      ),
    [isAr, totalEmployees]
  );

  const heroStatusSub = useMemo(
    () =>
      isAr
        ? `${onlineDevicesCount}/${totalDevicesCount} أجهزة حضور متصلة • ${totalInstitutions} فروع`
        : `${onlineDevicesCount}/${totalDevicesCount} mesin presensi online • ${totalInstitutions} cabang`,
    [isAr, onlineDevicesCount, totalDevicesCount, totalInstitutions]
  );

  const heroBranchLabel = isAr ? 'جميع الفروع' : 'Seluruh Cabang Yayasan';

  const superAdminHeroNode = (
    <HeroHeader
      portalKind="super_admin"
      roleTitleId="Super Admin Hub"
      roleTitleAr="مركز مدير النظام"
      branchLabel={heroBranchLabel}
      arcValue={systemHealthScore}
      arcLabelId="Kesiapan Sistem"
      arcLabelAr="جاهزية النظام"
      customStatusPrimary={heroStatusPrimary}
      customStatusSub={heroStatusSub}
      customQuickActions={SUPER_ADMIN_QUICK_ACTIONS}
    />
  );

  if (loading) {
    return (
      <div className="space-y-6 pb-6 sm:pb-8" data-testid="super-admin-dashboard">
        {superAdminHeroNode}
        <DashboardSkeleton count={4} />
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="space-y-6 pb-6 sm:pb-8" data-testid="super-admin-dashboard">
        {superAdminHeroNode}
        <DashboardErrorState message={errorMsg} onRetry={loadData} />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-6 sm:pb-8" data-testid="super-admin-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      {superAdminHeroNode}

      {/* Meta Header */}
      <DashboardMetaHeader
        lastUpdated={lastUpdated}
        isRealData={isRealData}
        onRefresh={handleRefresh}
        isRefreshing={refreshing}
      />

      {/* Partial Errors Banner */}
      <DashboardPartialErrorAlert partialErrors={partialErrors} onRetry={loadData} />

      {/* Executive Overview Summary Card */}
      <div className="bg-[var(--nx-surface)] p-5 sm:p-6 rounded-[22px] border border-[var(--nx-hairline)] space-y-4 text-[var(--nx-ink)]">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <ShieldCheck className="w-7 h-7 sm:w-8 sm:h-8 text-[var(--nx-ink)] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap mb-1.5 text-[11px]">
                <span className="uppercase font-bold tracking-wider text-[var(--nx-ink)]">
                  System Administration
                </span>
                <span className="text-[var(--nx-ink)]">•</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--nx-ink)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)]" />
                  <span>Keamanan Cabang Aktif</span>
                </span>
                <span className="text-[var(--nx-ink)]">•</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--nx-ink)]">
                  <HardDrive className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>Mesin Presensi Siap</span>
                </span>
              </div>
              <h2 className="nx-section-title text-[var(--nx-ink)]">
                {isAr ? 'لوحة تحكم مدير النظام الشاملة' : 'Kontrol Pusat Administrasi Sistem'}
              </h2>
              <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] mt-1 max-w-2xl leading-relaxed">
                {isAr
                  ? 'مركز العمليات الموحد لإدارة الفروع وسجلات النشاطات الرسمية'
                  : 'Pusat kendali komprehensif untuk tata kelola cabang Ikhwan & Akhwat, pemantauan mesin presensi, dan riwayat aktivitas yayasan.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto shrink-0 self-start xl:self-center">
            <button
              type="button"
              onClick={() => navigate('/audit')}
              className="h-9 px-4 text-xs sm:text-[13px] font-medium rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] active:scale-[0.98] inline-flex items-center justify-center gap-2 flex-1 sm:flex-none transition-all cursor-pointer"
              title="Lihat riwayat aktivitas sistem lengkap"
            >
              <Activity className="w-4 h-4 text-[var(--nx-ink)]" />
              <span>Riwayat Aktivitas</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/migration')}
              className="h-9 px-4 text-xs sm:text-[13px] font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] inline-flex items-center justify-center gap-2 flex-1 sm:flex-none transition-all cursor-pointer"
              title="Akses konsol impor data dan validasi pegawai"
            >
              <Database className="w-4 h-4" />
              <span>Impor Data</span>
            </button>
          </div>
        </div>

        {/* Hero Telemetry Quick Info */}
        <div className="pt-3.5 border-t border-[var(--nx-hairline)] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)]">
            <span className="w-2 h-2 rounded-full bg-[var(--nx-ink)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--nx-ink)] uppercase tracking-wider font-semibold">Cakupan Cabang</div>
              <div className="font-semibold text-[var(--nx-ink)] truncate">2 Cabang Terdaftar</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)]">
            <span className="w-2 h-2 rounded-full bg-[var(--nx-ink)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--nx-ink)] uppercase tracking-wider font-semibold">Keamanan Data</div>
              <div className="font-semibold text-[var(--nx-ink)] truncate">Terlindungi & Aman</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)]">
            <span className="w-2 h-2 rounded-full bg-[var(--nx-ink)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--nx-ink)] uppercase tracking-wider font-semibold">Mesin Presensi</div>
              <div className="font-semibold text-[var(--nx-ink)] truncate">Mesin Presensi Online</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)]">
            <span className="w-2 h-2 rounded-full bg-[var(--nx-ink)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--nx-ink)] uppercase tracking-wider font-semibold">Integritas Riwayat</div>
              <div className="font-semibold text-[var(--nx-ink)] truncate">Riwayat Permanen</div>
            </div>
          </div>
        </div>
      </div>

      {/* Main KPI Grid (Monochrome Black & White) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Cabang Terdaftar */}
        <div className="bg-[var(--nx-surface)] p-4 sm:p-5 flex flex-col justify-between rounded-[22px] border border-[var(--nx-hairline)] shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--nx-ink)]">Cabang Yayasan</span>
            <Building2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="mt-4">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] tracking-tight nx-tabular whitespace-nowrap">
                {metrics?.totalInstitutions ?? institutions.length}
              </span>
              <span className="text-xs font-medium text-[var(--nx-ink)]">Cabang</span>
            </div>
            <div className="text-[11px] text-[var(--nx-ink)] font-medium flex items-center gap-1.5 mt-2">
              <Building2 className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
              <span className="truncate">Data Cabang Terpisah & Aman</span>
            </div>
          </div>
        </div>

        {/* Akun Pengguna Aktif */}
        <div className="bg-[var(--nx-surface)] p-4 sm:p-5 flex flex-col justify-between rounded-[22px] border border-[var(--nx-hairline)] shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--nx-ink)]">Total Akun & Pegawai</span>
            <Users className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="mt-4">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] tracking-tight nx-tabular whitespace-nowrap">
                {metrics?.totalActiveUsers ?? 0}
              </span>
              <span className="text-xs font-medium text-[var(--nx-ink)]">Pegawai</span>
            </div>
            <div className="text-[11px] text-[var(--nx-ink)] font-medium flex items-center gap-1.5 mt-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
              <span className="truncate">Role Assignment Terverifikasi</span>
            </div>
          </div>
        </div>

        {/* Mesin Presensi Gateway */}
        <div className="bg-[var(--nx-surface)] p-4 sm:p-5 flex flex-col justify-between rounded-[22px] border border-[var(--nx-hairline)] shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--nx-ink)]">Koneksi Mesin Presensi</span>
            <HardDrive className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] tracking-tight nx-tabular whitespace-nowrap">
                  {metrics?.onlineDevicesCount ?? 0} / {metrics?.totalDevicesCount ?? 0}
                </span>
                <span className="text-xs font-medium text-[var(--nx-ink)]">Mesin</span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)] shrink-0 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)]" />
                <span>{metrics?.deviceGatewayStatus?.toUpperCase() || 'ONLINE'}</span>
              </span>
            </div>
            <div className="text-[11px] text-[var(--nx-ink)] font-medium flex items-center gap-1.5 mt-2">
              <Activity className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
              <span className="truncate">Mesin Terhubung (Ikhwan & Akhwat)</span>
            </div>
          </div>
        </div>

        {/* Audit Log Volume */}
        <div className="bg-[var(--nx-surface)] p-4 sm:p-5 flex flex-col justify-between rounded-[22px] border border-[var(--nx-hairline)] shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--nx-ink)]">Riwayat Aktivitas 7 Hari</span>
            <Activity className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="mt-4">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] tracking-tight nx-tabular whitespace-nowrap">
                {metrics?.recentAuditCount ?? 0}
              </span>
              <span className="text-xs font-medium text-[var(--nx-ink)]">Aktivitas</span>
            </div>
            <div className="text-[11px] text-[var(--nx-ink)] font-medium flex items-center gap-1.5 mt-2">
              <Lock className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
              <span className="truncate">Tersimpan Permanen</span>
            </div>
          </div>
        </div>
      </div>

      {/* System Administration Shortcuts & Security Integrity */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        {/* Quick Management Shortcuts */}
        <div className="bg-[var(--nx-surface)] p-5 sm:p-6 space-y-4 rounded-[22px] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
          <div>
            <h3 className="nx-card-title text-[13px] font-bold uppercase tracking-wider text-[var(--nx-ink)] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[var(--nx-ink)]" />
              <span>Manajemen Sistem & Otorisasi</span>
            </h3>
            <p className="text-xs text-[var(--nx-ink)] mt-1">
              Akses cepat ke konfigurasi struktur yayasan, mutasi role pengguna, pemantauan gateway, dan audit keamanan.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('/organization')}
              className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-start transition-colors flex items-center justify-between group cursor-pointer border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]"
            >
              <div className="flex items-center gap-3">
                <Building2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-[var(--nx-ink)]">Struktur Yayasan</div>
                  <div className="text-[11px] text-[var(--nx-ink)]">Cabang, Divisi, & Unit</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--nx-ink)] group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5 transition-all" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/employees')}
              className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-start transition-colors flex items-center justify-between group cursor-pointer border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]"
            >
              <div className="flex items-center gap-3">
                <Users className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-[var(--nx-ink)]">Data Pegawai</div>
                  <div className="text-[11px] text-[var(--nx-ink)]">Kelola akun & hak akses</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--nx-ink)] group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5 transition-all" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/attendance')}
              className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-start transition-colors flex items-center justify-between group cursor-pointer border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]"
            >
              <div className="flex items-center gap-3">
                <HardDrive className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-[var(--nx-ink)]">Presensi Pegawai</div>
                  <div className="text-[11px] text-[var(--nx-ink)]">Status koneksi mesin presensi</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--nx-ink)] group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5 transition-all" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/audit')}
              className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-start transition-colors flex items-center justify-between group cursor-pointer border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]"
            >
              <div className="flex items-center gap-3">
                <Activity className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-[var(--nx-ink)]">Riwayat Aktivitas & Keamanan</div>
                  <div className="text-[11px] text-[var(--nx-ink)]">Catatan riwayat & perubahan resmi</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--nx-ink)] group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5 transition-all" />
            </button>
          </div>
        </div>

        {/* Multi-Tenant Branch Status Cards */}
        <div className="bg-[var(--nx-surface)] p-5 sm:p-6 space-y-4 rounded-[22px] border border-[var(--nx-hairline)] flex flex-col justify-between text-[var(--nx-ink)]">
          <div>
            <h3 className="nx-card-title text-[13px] font-bold uppercase tracking-wider text-[var(--nx-ink)] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[var(--nx-ink)]" />
              <span>Status Cabang Yayasan</span>
            </h3>
            <p className="text-xs text-[var(--nx-ink)] mt-1">
              Pemantauan status cabang aktif dan keterhubungan mesin presensi.
            </p>

            <div className="space-y-2.5 mt-3.5">
              {institutions.map((inst) => (
                <div
                  key={inst.id}
                  className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <Building2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                    <div>
                      <div className="font-semibold text-[var(--nx-ink)]">{inst.name}</div>
                      <div className="text-[11px] text-[var(--nx-ink)] font-mono">{inst.slug}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--nx-ink)]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)]" />
                      <span>Aktif</span>
                    </span>
                    <span className="text-[11px] font-mono text-[var(--nx-ink)]">
                      Presensi: Terhubung
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-[16px] border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] text-[var(--nx-ink)] text-xs flex items-center gap-2.5 mt-2">
            <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--nx-ink)]" />
            <span className="leading-relaxed">
              Seluruh data kepegawaian dikelola secara terpisah dan aman sesuai wewenang cabang masing-masing.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
