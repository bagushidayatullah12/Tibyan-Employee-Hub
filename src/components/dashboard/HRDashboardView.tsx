import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  AlertTriangle,
  FileCheck,
  FileBadge,
} from 'lucide-react';
import { hrMetricService } from '../../modules/dashboard/services/hrMetricService';
import type { HRDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

export function HRDashboardView() {
  const navigate = useNavigate();
  const { activeInstitution, institutions, isDemoSession } = useAuthStore();

  const [metrics, setMetrics] = useState<HRDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const currentInstId = activeInstitution?.id || institutions[0]?.id || '';

  const loadData = useCallback(async () => {
    if (!currentInstId) {
      setErrorMsg('Pilih cabang pesantren terlebih dahulu untuk melihat dashboard HR.');
      setLoading(false);
      return;
    }

    setErrorMsg(null);
    try {
      const envelope = await hrMetricService.getMetrics(currentInstId, isDemoSession);
      setMetrics(envelope.data);
      setIsRealData(envelope.isRealData);
      setLastUpdated(envelope.lastUpdated);
      setPartialErrors(envelope.partialErrors || {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik Admin HR.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentInstId, isDemoSession]);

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

  if (!metrics || metrics.totalEmployees === 0) {
    return (
      <div className="space-y-4" data-testid="hr-dashboard">
        <DashboardMetaHeader
          lastUpdated={lastUpdated}
          isRealData={isRealData}
          onRefresh={handleRefresh}
          isRefreshing={refreshing}
        />
        <DashboardEmptyState
          title="Belum Ada Pegawai Terdaftar"
          description={`Cabang ${activeInstitution?.name || 'ini'} belum memiliki pegawai aktif.`}
          actionLabel="Tambah Pegawai Baru"
          onAction={() => navigate('/employees')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="hr-dashboard">
      {/* Meta Header */}
      <DashboardMetaHeader
        lastUpdated={lastUpdated}
        isRealData={isRealData}
        onRefresh={handleRefresh}
        isRefreshing={refreshing}
      />

      {/* Partial Errors Banner if any sub-query failed */}
      <DashboardPartialErrorAlert partialErrors={partialErrors} onRetry={loadData} />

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
              Telah resign tahun ini: {metrics.resignedThisYear}
            </div>
          </div>
        </div>

        {/* Incomplete Data Alert */}
        <div
          onClick={() => navigate('/employees')}
          className={`neu-card p-4 flex flex-col justify-between cursor-pointer hover:border-feedback-warning transition-all ${
            metrics.incompleteDataCount > 0 ? 'border border-feedback-warning/40' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-feedback-warning">Data Incomplete</span>
            <div className="p-2.5 rounded-xl bg-feedback-warning/10 text-feedback-warning">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-feedback-warning">
              {metrics.incompleteDataCount} Pegawai
            </div>
            <div className="text-[11px] text-appText-muted mt-0.5">
              Belum melengkapi NIK / Rekening Bank
            </div>
          </div>
        </div>

        {/* Pending Document Verifications */}
        <div
          onClick={() => navigate('/documents')}
          className="neu-card p-4 flex flex-col justify-between cursor-pointer hover:border-blue-500/40 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-appText-muted">Verifikasi Dokumen</span>
            <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600">
              <FileCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            {partialErrors.documents ? (
              <div className="text-xs text-feedback-danger">Gagal memuat</div>
            ) : (
              <>
                <div className="text-2xl font-bold text-blue-600">
                  {metrics.pendingDocumentVerifications}
                </div>
                <div className="text-[11px] text-feedback-danger font-medium mt-0.5">
                  {metrics.expiredDocumentsCount} dokumen kadaluarsa
                </div>
              </>
            )}
          </div>
        </div>

        {/* Pending Leave Approvals */}
        <div
          onClick={() => navigate('/leave')}
          className="neu-card p-4 flex flex-col justify-between cursor-pointer hover:border-amber-500/40 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-appText-muted">Antrean Cuti HR</span>
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
              <CalendarClock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            {partialErrors.leaves ? (
              <div className="text-xs text-feedback-danger">Gagal memuat</div>
            ) : (
              <>
                <div className="text-2xl font-bold text-amber-600">
                  {metrics.pendingLeaveApprovals}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Menunggu final approval dari HR
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Contract Expiration Radar (3, 2, 1 month buckets) */}
      <div className="neu-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-appText dark:text-appText-dark flex items-center gap-1.5">
            <FileBadge className="w-4 h-4 text-primary" />
            <span>Radar Jatuh Tempo Kontrak Kerja</span>
          </h3>
          <button
            onClick={() => navigate('/contracts')}
            className="text-xs font-semibold text-primary hover:underline"
          >
            Lihat Semua Kontrak
          </button>
        </div>

        {partialErrors.contracts ? (
          <div className="p-3 bg-feedback-danger/10 text-feedback-danger rounded-xl text-xs">
            Gagal memuat radar kontrak kerja: {partialErrors.contracts}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 bg-feedback-danger/10 border border-feedback-danger/20 rounded-xl">
              <div className="text-[10px] uppercase font-bold text-feedback-danger">Dalam 1 Bulan</div>
              <div className="text-xl font-bold text-feedback-danger mt-1">
                {metrics.expiringContracts1Month} Kontrak
              </div>
              <div className="text-[10px] text-appText-muted mt-0.5">Prioritas tinggi perpanjangan</div>
            </div>

            <div className="p-3.5 bg-feedback-warning/10 border border-feedback-warning/20 rounded-xl">
              <div className="text-[10px] uppercase font-bold text-feedback-warning">Dalam 2 Bulan</div>
              <div className="text-xl font-bold text-feedback-warning mt-1">
                {metrics.expiringContracts2Months} Kontrak
              </div>
              <div className="text-[10px] text-appText-muted mt-0.5">Perlu evaluasi kinerja</div>
            </div>

            <div className="p-3.5 bg-blue-500/10 border border-blue-500/20 rounded-xl">
              <div className="text-[10px] uppercase font-bold text-blue-600">Dalam 3 Bulan</div>
              <div className="text-xl font-bold text-blue-600 mt-1">
                {metrics.expiringContracts3Months} Kontrak
              </div>
              <div className="text-[10px] text-appText-muted mt-0.5">Monitoring persiapan</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
