import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  AlertTriangle,
  FileCheck,
  FileBadge,
  Loader2,
} from 'lucide-react';
import { dashboardService } from '../../modules/dashboard/dashboardService';
import type { HRDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';

export function HRDashboardView() {
  const navigate = useNavigate();
  const { activeInstitution, institutions } = useAuthStore();


  const [metrics, setMetrics] = useState<HRDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentInstId = activeInstitution?.id || institutions[0]?.id || '';

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    dashboardService
      .getHRDashboardMetrics(currentInstId)
      .then((data) => {
        if (mounted) {
          setMetrics(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik Admin HR.');
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [currentInstId]);

  if (loading) {
    return (
      <div className="neu-surface p-12 text-center text-xs text-appText-muted flex flex-col items-center gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span>Memuat data operasional HR...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="hr-dashboard">
      {errorMsg && (
        <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2 text-xs">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {metrics && (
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
                <div className="text-2xl font-bold text-blue-600">
                  {metrics.pendingDocumentVerifications}
                </div>
                <div className="text-[11px] text-feedback-danger font-medium mt-0.5">
                  {metrics.expiredDocumentsCount} dokumen kadaluarsa
                </div>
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
                <div className="text-2xl font-bold text-amber-600">
                  {metrics.pendingLeaveApprovals}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Menunggu final approval dari HR
                </div>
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
                className="text-xs text-primary font-semibold hover:underline"
              >
                Buka Manajemen Kontrak
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-4 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-rose-700 dark:text-rose-400">
                  Mendesak (≤ 1 Bulan)
                </span>
                <div className="text-2xl font-black text-rose-700 dark:text-rose-400">
                  {metrics.expiringContracts1Month} Kontrak
                </div>
                <p className="text-[11px] text-rose-600/80">Segera siapkan evaluasi & memo perpanjangan</p>
              </div>

              <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-400">
                  Siaga (1 s.d. 2 Bulan)
                </span>
                <div className="text-2xl font-black text-amber-700 dark:text-amber-400">
                  {metrics.expiringContracts2Months} Kontrak
                </div>
                <p className="text-[11px] text-amber-600/80">Kirim reminder ke Kepala Unit terkait</p>
              </div>

              <div className="p-4 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-400">
                  Rencana (2 s.d. 3 Bulan)
                </span>
                <div className="text-2xl font-black text-blue-700 dark:text-blue-400">
                  {metrics.expiringContracts3Months} Kontrak
                </div>
                <p className="text-[11px] text-blue-600/80">Penjadwalan review kinerja tahunan</p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
