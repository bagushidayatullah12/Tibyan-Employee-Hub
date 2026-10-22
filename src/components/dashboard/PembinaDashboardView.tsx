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

  return (
    <div className="space-y-6" data-testid="pembina-dashboard">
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
      <div className="neu-surface p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <Building className="w-4 h-4 text-primary" />
          <span className="font-semibold text-appText dark:text-appText-dark">
            Lingkup Konsolidasi Yayasan:
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setSelectedInstitutionId('')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
              !selectedInstitutionId
                ? 'bg-primary text-white shadow-sm'
                : 'bg-gray-100 dark:bg-surface-darkElevated text-appText-muted'
            }`}
          >
            Seluruh Yayasan (Gabungan)
          </button>
          {institutions.map((inst) => (
            <button
              key={inst.id}
              onClick={() => setSelectedInstitutionId(inst.id)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                selectedInstitutionId === inst.id
                  ? 'bg-primary text-white shadow-sm'
                  : 'bg-gray-100 dark:bg-surface-darkElevated text-appText-muted'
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
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Total Pegawai Aktif</span>
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-appText dark:text-appText-dark">
                  {metrics.totalEmployees}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Ikhwan: <span className="font-bold text-primary">{metrics.ikhwanCount}</span> • Akhwat:{' '}
                  <span className="font-bold text-pink-600">{metrics.akhwatCount}</span>
                </div>
              </div>
            </div>

            {/* Kontrak Kerja */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Kontrak Aktif</span>
                <div className="p-2.5 rounded-xl bg-feedback-success/10 text-feedback-success">
                  <FileBadge className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-appText dark:text-appText-dark">
                  {metrics.activeContractsCount}
                </div>
                <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-0.5">
                  {metrics.expiringContractsCount} mendekati jatuh tempo (≤ 60 hari)
                </div>
              </div>
            </div>

            {/* Antrean Approval Cuti */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Pengajuan Cuti Pending</span>
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
                  <CalendarClock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-appText dark:text-appText-dark">
                  {metrics.pendingLeaveApprovals}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Menunggu peninjauan pimpinan & HR
                </div>
              </div>
            </div>

            {/* Beban Payroll Terakhir */}
            <div className="neu-card p-4 flex flex-col justify-between border border-primary/20">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-primary">Beban Gaji ({metrics.latestPayrollPeriod})</span>
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <Banknote className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-primary dark:text-primary-light">
                  Rp {metrics.totalMonthlyPayrollNet.toLocaleString('id-ID')}
                </div>
                <div className="text-[11px] text-feedback-success font-medium mt-0.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Diterbitkan & Terkunci Resmi</span>
                </div>
              </div>
            </div>
          </div>

          {/* Secondary Overview Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Kepatuhan Dokumen */}
            <div className="neu-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-appText dark:text-appText-dark flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Kepatuhan Dokumen Pegawai</span>
                </h3>
                <span
                  className="text-[11px] text-primary font-semibold cursor-pointer"
                  onClick={() => navigate('/documents')}
                >
                  Kelola
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="p-3 bg-feedback-success/10 rounded-xl">
                  <div className="text-xl font-bold text-feedback-success">
                    {metrics.verifiedDocumentsCount}
                  </div>
                  <div className="text-[11px] text-feedback-success font-medium">Terverifikasi Sah</div>
                </div>
                <div className="p-3 bg-amber-500/10 rounded-xl">
                  <div className="text-xl font-bold text-amber-600">
                    {metrics.pendingDocumentsCount}
                  </div>
                  <div className="text-[11px] text-amber-600 font-medium">Menunggu Verifikasi</div>
                </div>
              </div>
            </div>

            {/* Audit Log Security Quick Banner */}
            <div className="neu-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-appText dark:text-appText-dark flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-blue-600" />
                  <span>Rekam Audit 7 Hari Terakhir</span>
                </h3>
                <span
                  className="text-[11px] text-primary font-semibold cursor-pointer"
                  onClick={() => navigate('/audit')}
                >
                  Buka Audit Trail
                </span>
              </div>
              <p className="text-xs text-appText-muted">
                Terdapat <strong className="text-appText font-bold">{metrics.recentAuditCount} mutasi data</strong> tercatat
                pada sistem (termasuk penerbitan slip, approval cuti, mutasi role, dan unggah dokumen).
              </p>
              <div className="p-2.5 bg-blue-50/60 dark:bg-blue-900/10 border border-blue-200/50 rounded-xl text-[11px] text-blue-700 dark:text-blue-300 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Seluruh mutasi bersifat append-only immutable dan terlindungi trigger PostgreSQL.</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
