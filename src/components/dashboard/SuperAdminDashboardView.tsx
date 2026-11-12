import { useState, useEffect, useCallback } from 'react';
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
import { HeroHeader } from '../layout/HeroHeader';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

export function SuperAdminDashboardView() {
  const navigate = useNavigate();
  const { institutions, isDemoSession } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<SuperAdminDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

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
      setLoading(false);
      setRefreshing(false);
    }
  }, [isDemoSession]);

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [loadData]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  if (loading) {
    return <DashboardSkeleton count={4} />;
  }

  if (errorMsg) {
    return <DashboardErrorState message={errorMsg} onRetry={loadData} />;
  }

  const systemHealthScore =
    metrics && metrics.totalDevicesCount > 0
      ? Math.round((metrics.onlineDevicesCount / metrics.totalDevicesCount) * 100)
      : 100;

  return (
    <div className="space-y-6 pb-6 sm:pb-8" data-testid="super-admin-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      <HeroHeader
        portalKind="super_admin"
        roleTitleId="Super Admin Hub"
        roleTitleAr="مركز مدير النظام"
        branchLabel={isAr ? 'جميع الفروع' : 'Seluruh Cabang Yayasan'}
        profileCompleteness={systemHealthScore}
        arcLabelId="Kesiapan Sistem"
        arcLabelAr="جاهزية النظام"
        customStatusPrimary={
          isAr ? (
            <>
              إجمالي <strong className="font-semibold nx-tabular">{metrics?.totalEmployees ?? 0} موظف</strong>
            </>
          ) : (
            <>
              Total <strong className="font-semibold nx-tabular">{metrics?.totalEmployees ?? 0} pegawai</strong>
            </>
          )
        }
        customStatusSub={
          isAr
            ? `${metrics?.onlineDevicesCount ?? 0}/${metrics?.totalDevicesCount ?? 0} أجهزة حضور متصلة • ${metrics?.totalInstitutions ?? 2} فروع`
            : `${metrics?.onlineDevicesCount ?? 0}/${metrics?.totalDevicesCount ?? 0} mesin presensi online • ${metrics?.totalInstitutions ?? 2} cabang`
        }
        customQuickActions={[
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
        ]}
      />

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
      <div className="bg-[var(--nx-surface)] p-5 sm:p-6 rounded-[20px] border border-[var(--nx-hairline)] space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center shrink-0 border border-[var(--nx-hairline)]">
              <ShieldCheck className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] uppercase font-medium tracking-wider bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                  System Administration
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-success)]" />
                  <span>Keamanan Cabang Aktif</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-surface)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                  <HardDrive className="w-3 h-3 text-[var(--nx-text-2)]" />
                  <span>Mesin Presensi Siap</span>
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-[var(--nx-text)] tracking-tight">
                {isAr ? 'لوحة تحكم مدير النظام الشاملة' : 'Kontrol Pusat Administrasi Sistem'}
              </h2>
              <p className="text-xs text-[var(--nx-text-2)] mt-1 max-w-2xl leading-relaxed">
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
              className="px-4 py-2 sm:py-2.5 text-xs font-medium rounded-full bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] hover:opacity-90 active:scale-[0.98] flex items-center justify-center gap-2 flex-1 sm:flex-none transition-all cursor-pointer"
              title="Lihat riwayat aktivitas sistem lengkap"
            >
              <Activity className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>Riwayat Aktivitas</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/migration')}
              className="px-4 py-2 sm:py-2.5 text-xs font-medium rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] flex items-center justify-center gap-2 flex-1 sm:flex-none transition-all cursor-pointer"
              title="Akses konsol impor data dan validasi pegawai"
            >
              <Database className="w-4 h-4" />
              <span>Impor Data</span>
            </button>
          </div>
        </div>

        {/* Hero Telemetry Quick Info */}
        <div className="pt-3.5 border-t border-[var(--nx-hairline)] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]">
            <span className="w-2 h-2 rounded-full bg-[var(--nx-brand)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--nx-text-3)] uppercase tracking-wider font-semibold">Cakupan Cabang</div>
              <div className="font-semibold text-[var(--nx-text)] truncate">2 Cabang Terdaftar</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]">
            <span className="w-2 h-2 rounded-full bg-[var(--nx-success)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--nx-text-3)] uppercase tracking-wider font-semibold">Keamanan Data</div>
              <div className="font-semibold text-[var(--nx-text)] truncate">Terlindungi & Aman</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]">
            <span className="w-2 h-2 rounded-full bg-[var(--nx-info)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--nx-text-3)] uppercase tracking-wider font-semibold">Mesin Presensi</div>
              <div className="font-semibold text-[var(--nx-text)] truncate">Mesin Presensi Online</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 p-2.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]">
            <span className="w-2 h-2 rounded-full bg-[var(--nx-warning)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--nx-text-3)] uppercase tracking-wider font-semibold">Integritas Riwayat</div>
              <div className="font-semibold text-[var(--nx-text)] truncate">Riwayat Permanen</div>
            </div>
          </div>
        </div>
      </div>

      {/* Main KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Cabang Terdaftar */}
        <div className="bg-[var(--nx-surface)] p-4 sm:p-5 flex flex-col justify-between rounded-[16px] border border-[var(--nx-hairline)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nx-text-2)]">Cabang Yayasan</span>
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-2xl sm:text-3xl font-semibold text-[var(--nx-text)] tracking-tight nx-tabular whitespace-nowrap">
                {metrics?.totalInstitutions ?? institutions.length}
              </span>
              <span className="text-xs font-medium text-[var(--nx-text-3)]">Cabang</span>
            </div>
            <div className="text-[11px] text-[var(--nx-text-2)] font-medium flex items-center gap-1.5 mt-2">
              <Building2 className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
              <span className="truncate">Data Cabang Terpisah & Aman</span>
            </div>
          </div>
        </div>

        {/* Akun Pengguna Aktif */}
        <div className="bg-[var(--nx-surface)] p-4 sm:p-5 flex flex-col justify-between rounded-[16px] border border-[var(--nx-hairline)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nx-text-2)]">Total Akun & Pegawai</span>
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] text-[var(--nx-info)] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-2xl sm:text-3xl font-semibold text-[var(--nx-text)] tracking-tight nx-tabular whitespace-nowrap">
                {metrics?.totalActiveUsers ?? 0}
              </span>
              <span className="text-xs font-medium text-[var(--nx-text-3)]">Pegawai</span>
            </div>
            <div className="text-[11px] text-[var(--nx-text-2)] font-medium flex items-center gap-1.5 mt-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--nx-success)] shrink-0" />
              <span className="truncate">Role Assignment Terverifikasi</span>
            </div>
          </div>
        </div>

        {/* Mesin Presensi Gateway */}
        <div className="bg-[var(--nx-surface)] p-4 sm:p-5 flex flex-col justify-between rounded-[16px] border border-[var(--nx-hairline)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nx-text-2)]">Koneksi Mesin Presensi</span>
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] text-[var(--nx-success)] flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-2xl sm:text-3xl font-semibold text-[var(--nx-text)] tracking-tight nx-tabular whitespace-nowrap">
                  {metrics?.onlineDevicesCount ?? 0} / {metrics?.totalDevicesCount ?? 0}
                </span>
                <span className="text-xs font-medium text-[var(--nx-text-3)]">Mesin</span>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shrink-0 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-success)]" />
                <span>{metrics?.deviceGatewayStatus?.toUpperCase() || 'ONLINE'}</span>
              </span>
            </div>
            <div className="text-[11px] text-[var(--nx-text-2)] font-medium flex items-center gap-1.5 mt-2">
              <Activity className="w-3.5 h-3.5 text-[var(--nx-success)] shrink-0" />
              <span className="truncate">Mesin Terhubung (Ikhwan & Akhwat)</span>
            </div>
          </div>
        </div>

        {/* Audit Log Volume */}
        <div className="bg-[var(--nx-surface)] p-4 sm:p-5 flex flex-col justify-between rounded-[16px] border border-[var(--nx-hairline)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nx-text-2)]">Riwayat Aktivitas 7 Hari</span>
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] text-[var(--nx-warning)] flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-2xl sm:text-3xl font-semibold text-[var(--nx-text)] tracking-tight nx-tabular whitespace-nowrap">
                {metrics?.recentAuditCount ?? 0}
              </span>
              <span className="text-xs font-medium text-[var(--nx-text-3)]">Aktivitas</span>
            </div>
            <div className="text-[11px] text-[var(--nx-text-2)] font-medium flex items-center gap-1.5 mt-2">
              <Lock className="w-3.5 h-3.5 text-[var(--nx-warning)] shrink-0" />
              <span className="truncate">Tersimpan Permanen</span>
            </div>
          </div>
        </div>
      </div>

      {/* System Administration Shortcuts & Security Integrity */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        {/* Quick Management Shortcuts */}
        <div className="bg-[var(--nx-surface)] p-5 sm:p-6 space-y-4 rounded-[20px] border border-[var(--nx-hairline)]">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text)] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>Manajemen Sistem & Otorisasi</span>
            </h3>
            <p className="text-xs text-[var(--nx-text-2)] mt-1">
              Akses cepat ke konfigurasi struktur yayasan, mutasi role pengguna, pemantauan gateway, dan audit keamanan.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('/organization')}
              className="p-3.5 rounded-[16px] bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-start transition-colors flex items-center justify-between group cursor-pointer border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-brand)] shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[var(--nx-text)]">Struktur Yayasan</div>
                  <div className="text-[10px] text-[var(--nx-text-3)]">Cabang, Divisi, & Unit</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--nx-text-3)] group-hover:text-[var(--nx-brand)] group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5 transition-all" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/employees')}
              className="p-3.5 rounded-[16px] bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-start transition-colors flex items-center justify-between group cursor-pointer border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-info)] shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[var(--nx-text)]">Data Pegawai</div>
                  <div className="text-[10px] text-[var(--nx-text-3)]">Kelola akun & hak akses</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--nx-text-3)] group-hover:text-[var(--nx-brand)] group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5 transition-all" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/attendance')}
              className="p-3.5 rounded-[16px] bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-start transition-colors flex items-center justify-between group cursor-pointer border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-success)] shrink-0">
                  <HardDrive className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[var(--nx-text)]">Presensi Pegawai</div>
                  <div className="text-[10px] text-[var(--nx-text-3)]">Status koneksi mesin presensi</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--nx-text-3)] group-hover:text-[var(--nx-brand)] group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5 transition-all" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/audit')}
              className="p-3.5 rounded-[16px] bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-start transition-colors flex items-center justify-between group cursor-pointer border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-warning)] shrink-0">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[var(--nx-text)]">Riwayat Aktivitas & Keamanan</div>
                  <div className="text-[10px] text-[var(--nx-text-3)]">Catatan riwayat & perubahan resmi</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--nx-text-3)] group-hover:text-[var(--nx-brand)] group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5 transition-all" />
            </button>
          </div>
        </div>

        {/* Multi-Tenant Branch Status Cards */}
        <div className="bg-[var(--nx-surface)] p-5 sm:p-6 space-y-4 rounded-[20px] border border-[var(--nx-hairline)] flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text)] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>Status Cabang Yayasan</span>
            </h3>
            <p className="text-xs text-[var(--nx-text-2)] mt-1">
              Pemantauan status cabang aktif dan keterhubungan mesin presensi.
            </p>

            <div className="space-y-2.5 mt-3.5">
              {institutions.map((inst) => (
                <div
                  key={inst.id}
                  className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                      <Building2 className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-[var(--nx-text)]">{inst.name}</div>
                      <div className="text-[10px] text-[var(--nx-text-3)] font-mono">{inst.slug}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-success)]" />
                      <span>Aktif</span>
                    </span>
                    <span className="text-[10px] font-mono text-[var(--nx-text-3)]">
                      Presensi: Terhubung
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-[16px] border border-[var(--nx-success)]/20 bg-[var(--nx-success-bg)] text-[var(--nx-text)] text-xs flex items-center gap-2.5 mt-2">
            <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--nx-success)]" />
            <span className="leading-relaxed">
              Seluruh data kepegawaian dikelola secara terpisah dan aman sesuai wewenang cabang masing-masing.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
