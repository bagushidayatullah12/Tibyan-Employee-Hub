import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  Banknote,
  CheckCircle2,
  Building,
  FileBadge,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { pembinaMetricService } from '../../modules/dashboard/services/pembinaMetricService';
import type { PembinaDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { HeroHeader } from '../layout/HeroHeader';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

export function PembinaDashboardView() {
  const navigate = useNavigate();
  const { institutions, isDemoSession } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>('');
  const [metrics, setMetrics] = useState<PembinaDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const loadData = useCallback(async () => {
    setErrorMsg(null);
    try {
      const envelope = await pembinaMetricService.getMetrics(
        selectedInstitutionId || undefined,
        isDemoSession
      );
      setMetrics(envelope.data);
      setIsRealData(envelope.isRealData);
      setLastUpdated(envelope.lastUpdated);
      setPartialErrors(envelope.partialErrors || {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik Pembina Yayasan.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedInstitutionId, isDemoSession]);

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

  const contractComplianceRatio =
    metrics && metrics.totalEmployees > 0
      ? Math.min(100, Math.round((metrics.activeContractsCount / metrics.totalEmployees) * 100))
      : 100;

  return (
    <div className="space-y-6" data-testid="pembina-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      <HeroHeader
        portalKind="pembina"
        roleTitleId="Pembina Yayasan Hub"
        roleTitleAr="مركز مجلس الأمناء"
        branchLabel={isAr ? 'مؤسسة التبيان (موحد)' : 'Konsolidasi Yayasan'}
        profileCompleteness={contractComplianceRatio}
        arcLabelId="Kepatuhan Kontrak"
        arcLabelAr="الالتزام بالعقود"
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
            ? `${metrics?.ikhwanCount ?? 0} بنين • ${metrics?.akhwatCount ?? 0} بنات • ${metrics?.pendingLeaveApprovals ?? 0} إجازات معلقة`
            : `${metrics?.ikhwanCount ?? 0} Ikhwan • ${metrics?.akhwatCount ?? 0} Akhwat • ${metrics?.pendingLeaveApprovals ?? 0} cuti menunggu`
        }
        customQuickActions={[
          {
            id: 'employees',
            path: '/employees',
            labelId: 'Master Pegawai',
            labelAr: 'بيانات الموظفين',
            icon: Users,
          },
          {
            id: 'leave',
            path: '/leave',
            labelId: 'Approval Cuti',
            labelAr: 'اعتماد الإجازات',
            icon: CalendarClock,
          },
          {
            id: 'reports',
            path: '/reports',
            labelId: 'Pusat Laporan',
            labelAr: 'مركز التقارير',
            icon: FileBadge,
          },
          {
            id: 'audit',
            path: '/audit',
            labelId: 'Audit Trail',
            labelAr: 'سجل المراجعة',
            icon: ShieldCheck,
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

      {/* Scope Selector */}
      <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[16px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <Building className="w-4 h-4 text-[var(--nx-brand)]" />
          <span className="font-semibold text-[var(--nx-text)]">
            Lingkup Konsolidasi Yayasan:
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setSelectedInstitutionId('')}
            className={`px-3.5 py-1.5 rounded-full text-xs transition-colors cursor-pointer ${
              !selectedInstitutionId
                ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold'
                : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] font-medium'
            }`}
          >
            Seluruh Yayasan (Gabungan)
          </button>
          {institutions.map((inst) => (
            <button
              key={inst.id}
              onClick={() => setSelectedInstitutionId(inst.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs transition-colors cursor-pointer ${
                selectedInstitutionId === inst.id
                  ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold'
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] font-medium'
              }`}
            >
              {inst.name}
            </button>
          ))}
        </div>
      </div>

      {!metrics || metrics.totalEmployees === 0 ? (
        <DashboardEmptyState
          title="Tidak Ada Pegawai dalam Lingkup Ini"
          description="Belum ada data pegawai atau transaksi pada cabang yang dipilih."
        />
      ) : (
        <>
          {/* Main KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Pegawai */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">Total Pegawai Aktif</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
                  {metrics.totalEmployees}
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                  Ikhwan: <span className="font-semibold nx-tabular text-[var(--nx-brand)]">{metrics.ikhwanCount}</span> • Akhwat:{' '}
                  <span className="font-semibold nx-tabular text-[var(--nx-gold-ink)]">{metrics.akhwatCount}</span>
                </div>
              </div>
            </div>

            {/* Kontrak Kerja */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">Kontrak Aktif</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-success-bg)] text-[var(--nx-success)] flex items-center justify-center">
                  <FileBadge className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
                  {metrics.activeContractsCount}
                </div>
                <div className="text-[11px] text-[var(--nx-warning)] font-medium mt-0.5">
                  <span className="nx-tabular font-semibold">{metrics.expiringContractsCount}</span> mendekati jatuh tempo (≤ 60 hari)
                </div>
              </div>
            </div>

            {/* Antrean Approval Cuti */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">Pengajuan Cuti Pending</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] flex items-center justify-center">
                  <CalendarClock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
                  {metrics.pendingLeaveApprovals}
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                  Menunggu peninjauan pimpinan & HR
                </div>
              </div>
            </div>

            {/* Beban Payroll Terakhir (Solid Financial Card) */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline-strong)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--nx-brand)]">Beban Gaji ({metrics.latestPayrollPeriod})</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center">
                  <Banknote className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-brand)] nx-tabular">
                  Rp {metrics.totalMonthlyPayrollNet.toLocaleString('id-ID')}
                </div>
                <div className="text-[11px] text-[var(--nx-success)] font-medium mt-0.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Diterbitkan & Terkunci Resmi</span>
                </div>
              </div>
            </div>
          </div>

          {/* Secondary Overview Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Kepatuhan Dokumen */}
            <div className="bg-[var(--nx-surface)] rounded-[20px] border border-[var(--nx-hairline)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text)] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--nx-success)]" />
                  <span>Kepatuhan Dokumen Pegawai</span>
                </h3>
                <button
                  type="button"
                  className="text-[11px] text-[var(--nx-brand)] font-semibold cursor-pointer hover:underline"
                  onClick={() => navigate('/documents')}
                >
                  Kelola
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="p-3.5 bg-[var(--nx-success-bg)] border border-[var(--nx-success)]/20 rounded-[12px]">
                  <div className="text-xl font-semibold text-[var(--nx-success)] nx-tabular">
                    {metrics.verifiedDocumentsCount}
                  </div>
                  <div className="text-[11px] text-[var(--nx-success)] font-semibold mt-0.5">Terverifikasi Sah</div>
                </div>
                <div className="p-3.5 bg-[var(--nx-warning-bg)] border border-[var(--nx-warning)]/20 rounded-[12px]">
                  <div className="text-xl font-semibold text-[var(--nx-warning)] nx-tabular">
                    {metrics.pendingDocumentsCount}
                  </div>
                  <div className="text-[11px] text-[var(--nx-warning)] font-semibold mt-0.5">Menunggu Verifikasi</div>
                </div>
              </div>
            </div>

            {/* Audit Log Security Quick Banner */}
            <div className="bg-[var(--nx-surface)] rounded-[20px] border border-[var(--nx-hairline-strong)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text)] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[var(--nx-info)]" />
                  <span>Rekam Audit 7 Hari Terakhir</span>
                </h3>
                <button
                  type="button"
                  className="text-[11px] text-[var(--nx-brand)] font-semibold cursor-pointer hover:underline"
                  onClick={() => navigate('/audit')}
                >
                  Buka Audit Trail
                </button>
              </div>
              <p className="text-xs text-[var(--nx-text-2)]">
                Terdapat <strong className="text-[var(--nx-text)] font-semibold nx-tabular">{metrics.recentAuditCount} mutasi data</strong> tercatat
                pada sistem (termasuk penerbitan slip, approval cuti, mutasi role, dan unggah dokumen).
              </p>
              <div className="p-3 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[12px] text-[11px] text-[var(--nx-text)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--nx-brand)]" />
                <span>Seluruh riwayat aktivitas tercatat secara permanen dan terlindungi oleh sistem keamanan yayasan.</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
