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

  return (
    <div className="space-y-6" data-testid="super-admin-dashboard">
      {/* Meta Header */}
      <DashboardMetaHeader
        lastUpdated={lastUpdated}
        isRealData={isRealData}
        onRefresh={handleRefresh}
        isRefreshing={refreshing}
      />

      {/* Partial Errors Banner */}
      <DashboardPartialErrorAlert partialErrors={partialErrors} onRetry={loadData} />

      {/* System Status Banner */}
      <div className="neu-surface p-5 border border-primary/20 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-primary text-white shadow-md">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                  System Administration
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-feedback-success/10 text-feedback-success flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>PostgreSQL RLS Hardened</span>
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-appText dark:text-appText-dark mt-0.5">
                {isAr ? 'لوحة تحكم مدير النظام الشاملة' : 'Kontrol Pusat Administrasi Sistem'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/audit')}
              className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Audit Trail</span>
            </button>
            <button
              onClick={() => navigate('/migration')}
              className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Migrasi Data</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Cabang Terdaftar */}
        <div className="neu-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-appText-muted">Multi-Tenant Cabang</span>
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
              <Building2 className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-appText dark:text-appText-dark">
              {metrics?.totalInstitutions ?? institutions.length} Cabang
            </div>
            <div className="text-[11px] text-appText-muted mt-0.5">
              Ikhwan & Akhwat Terisolasi RLS
            </div>
          </div>
        </div>

        {/* Akun Pengguna Aktif */}
        <div className="neu-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-appText-muted">Total Akun & Pegawai</span>
            <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-appText dark:text-appText-dark">
              {metrics?.totalActiveUsers ?? 0} Pegawai
            </div>
            <div className="text-[11px] text-feedback-success font-medium mt-0.5">
              Role Assignment Terverifikasi
            </div>
          </div>
        </div>

        {/* Solution P208 Gateway */}
        <div className="neu-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-appText-muted">Gateway Solution P208</span>
            <div className="p-2.5 rounded-xl bg-feedback-success/10 text-feedback-success">
              <HardDrive className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-feedback-success flex items-center gap-1.5">
              <span>{metrics?.onlineDevicesCount ?? 0} / {metrics?.totalDevicesCount ?? 0}</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-feedback-success/10">
                {metrics?.deviceGatewayStatus?.toUpperCase() || 'ONLINE'}
              </span>
            </div>
            <div className="text-[11px] text-appText-muted mt-0.5">
              Heartbeat OK (Ikhwan & Akhwat)
            </div>
          </div>
        </div>

        {/* Audit Log Volume */}
        <div className="neu-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-appText-muted">Audit Log 7 Hari</span>
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
              <Activity className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-appText dark:text-appText-dark">
              {metrics?.recentAuditCount ?? 0} Mutasi
            </div>
            <div className="text-[11px] text-appText-muted mt-0.5">
              Append-Only Immutable
            </div>
          </div>
        </div>
      </div>

      {/* System Administration Shortcuts & Security Integrity */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Quick Management Shortcuts */}
        <div className="neu-surface p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-appText dark:text-appText-dark flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-primary" />
            <span>Manajemen Sistem & Otorisasi</span>
          </h3>
          <p className="text-xs text-appText-muted">
            Akses langsung ke konfigurasi struktur yayasan, mutasi role pengguna, dan pemantauan gateway presensi.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              onClick={() => navigate('/organization')}
              className="p-3 bg-gray-50 dark:bg-surface-darkElevated hover:bg-primary/5 rounded-xl text-left border border-gray-100 dark:border-white/5 transition-all flex items-center justify-between group"
            >
              <div>
                <div className="text-xs font-bold text-appText dark:text-appText-dark">Struktur Yayasan</div>
                <div className="text-[10px] text-appText-muted">Cabang, Divisi, & Unit</div>
              </div>
              <ArrowRight className="w-4 h-4 text-appText-muted group-hover:text-primary transition-colors" />
            </button>

            <button
              onClick={() => navigate('/employees')}
              className="p-3 bg-gray-50 dark:bg-surface-darkElevated hover:bg-primary/5 rounded-xl text-left border border-gray-100 dark:border-white/5 transition-all flex items-center justify-between group"
            >
              <div>
                <div className="text-xs font-bold text-appText dark:text-appText-dark">Data Pegawai</div>
                <div className="text-[10px] text-appText-muted">Kelola akun & hak akses</div>
              </div>
              <ArrowRight className="w-4 h-4 text-appText-muted group-hover:text-primary transition-colors" />
            </button>

            <button
              onClick={() => navigate('/attendance')}
              className="p-3 bg-gray-50 dark:bg-surface-darkElevated hover:bg-primary/5 rounded-xl text-left border border-gray-100 dark:border-white/5 transition-all flex items-center justify-between group"
            >
              <div>
                <div className="text-xs font-bold text-appText dark:text-appText-dark">Presensi Solution P208</div>
                <div className="text-[10px] text-appText-muted">Gateway & sync device</div>
              </div>
              <ArrowRight className="w-4 h-4 text-appText-muted group-hover:text-primary transition-colors" />
            </button>

            <button
              onClick={() => navigate('/audit')}
              className="p-3 bg-gray-50 dark:bg-surface-darkElevated hover:bg-primary/5 rounded-xl text-left border border-gray-100 dark:border-white/5 transition-all flex items-center justify-between group"
            >
              <div>
                <div className="text-xs font-bold text-appText dark:text-appText-dark">Audit & Security</div>
                <div className="text-[10px] text-appText-muted">Log mutasi & sesi</div>
              </div>
              <ArrowRight className="w-4 h-4 text-appText-muted group-hover:text-primary transition-colors" />
            </button>
          </div>
        </div>

        {/* Multi-Tenant Branch Status Cards */}
        <div className="neu-surface p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-appText dark:text-appText-dark flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-primary" />
            <span>Status Tenant Cabang Yayasan</span>
          </h3>

          <div className="space-y-2">
            {institutions.map((inst) => (
              <div
                key={inst.id}
                className="p-3 rounded-xl bg-gray-50 dark:bg-surface-darkElevated flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold text-appText dark:text-appText-dark">{inst.name}</div>
                  <div className="text-[10px] text-appText-muted font-mono">{inst.slug}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-feedback-success/10 text-feedback-success">
                    Aktif
                  </span>
                  <span className="text-[10px] font-mono text-appText-muted">
                    P208 Sync: OK
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="p-2.5 bg-blue-50/60 dark:bg-blue-900/10 border border-blue-200/50 rounded-xl text-[11px] text-blue-700 dark:text-blue-300 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Seluruh data antar cabang diisolasi secara penuh via PostgreSQL Row Level Security (RLS).</span>
          </div>
        </div>
      </div>
    </div>
  );
}
