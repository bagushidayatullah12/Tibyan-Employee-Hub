import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  Banknote,
  CheckCircle2,
  AlertTriangle,
  Building,
  FileBadge,
  FileCheck,
  ShieldCheck,
  Clock,
  FileText,
  Loader2,
} from 'lucide-react';
import { dashboardService } from '../../modules/dashboard/dashboardService';
import type {
  PembinaDashboardMetrics,
  HRDashboardMetrics,
  PayrollDashboardMetrics,
  LeaderDashboardMetrics,
} from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const { profile, activeInstitution, institutions, roles } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  // Role dashboard view mode
  type DashboardRoleView = 'pembina' | 'hr' | 'payroll' | 'leader';
  const [activeRoleView, setActiveRoleView] = useState<DashboardRoleView>('pembina');

  // Selected branch for Pembina view
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>(
    activeInstitution?.id || ''
  );

  // Metrics states
  const [pembinaMetrics, setPembinaMetrics] = useState<PembinaDashboardMetrics | null>(null);
  const [hrMetrics, setHrMetrics] = useState<HRDashboardMetrics | null>(null);
  const [payrollMetrics, setPayrollMetrics] = useState<PayrollDashboardMetrics | null>(null);
  const [leaderMetrics, setLeaderMetrics] = useState<LeaderDashboardMetrics | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Auto-detect default view based on user roles
  useEffect(() => {
    const hasRoleCode = (code: string) => roles.some((r) => r.role_code === code);
    if (hasRoleCode('super_admin') || hasRoleCode('pembina_yayasan')) {
      setActiveRoleView('pembina');
    } else if (hasRoleCode('admin_hr') || hasRoleCode('kepala_cabang')) {
      setActiveRoleView('hr');
    } else if (hasRoleCode('admin_payroll')) {
      setActiveRoleView('payroll');
    } else if (hasRoleCode('kepala_divisi') || hasRoleCode('kepala_unit')) {
      setActiveRoleView('leader');
    }
  }, [roles]);

  const loadMetrics = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const currentInstId = selectedInstitutionId || activeInstitution?.id || institutions[0]?.id;

      if (activeRoleView === 'pembina') {
        const m = await dashboardService.getPembinaDashboardMetrics(selectedInstitutionId || undefined);
        setPembinaMetrics(m);
      } else if (activeRoleView === 'hr') {
        const m = await dashboardService.getHRDashboardMetrics(currentInstId);
        setHrMetrics(m);
      } else if (activeRoleView === 'payroll') {
        const m = await dashboardService.getPayrollDashboardMetrics(currentInstId);
        setPayrollMetrics(m);
      } else if (activeRoleView === 'leader') {
        const m = await dashboardService.getLeaderDashboardMetrics(profile?.id || '');
        setLeaderMetrics(m);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat indikator dashboard.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, [activeRoleView, selectedInstitutionId]);

  return (
    <div className="space-y-6">
      {/* Top Header & Role Perspective Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark tracking-tight">
            {activeRoleView === 'pembina' && (isAr ? 'لوحة القيادة الموحدة للمؤسسة' : 'Dashboard Gabungan Yayasan')}
            {activeRoleView === 'hr' && (isAr ? 'لوحة قيادة الموارد البشرية' : 'Dashboard Operasional HR')}
            {activeRoleView === 'payroll' && (isAr ? 'لوحة قيادة كشف الرواتب' : 'Dashboard Payroll & Paycheck')}
            {activeRoleView === 'leader' && (isAr ? 'لوحة قيادة رئيس القسم' : 'Dashboard Pimpinan Unit / Divisi')}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted mt-0.5">
            {isAr
              ? 'مؤسسة معهد التبيان الإسلامي — فرع الإخوان والأخوات'
              : 'Yayasan Pondok Pesantren At Tibyan — Indikator Kinerja & Monitoring Terpadu'}
          </p>
        </div>

        {/* View Switcher & Quick Navigation */}
        <div className="flex items-center flex-wrap gap-2">
          {/* Role Perspective Selector */}
          <div className="flex items-center gap-1 p-1 bg-gray-100 dark:bg-surface-darkElevated rounded-xl text-xs font-semibold">
            <button
              onClick={() => setActiveRoleView('pembina')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                activeRoleView === 'pembina'
                  ? 'bg-white dark:bg-surface-dark text-primary shadow-sm'
                  : 'text-appText-muted hover:text-appText'
              }`}
            >
              Yayasan
            </button>
            <button
              onClick={() => setActiveRoleView('hr')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                activeRoleView === 'hr'
                  ? 'bg-white dark:bg-surface-dark text-primary shadow-sm'
                  : 'text-appText-muted hover:text-appText'
              }`}
            >
              HR
            </button>
            <button
              onClick={() => setActiveRoleView('payroll')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                activeRoleView === 'payroll'
                  ? 'bg-white dark:bg-surface-dark text-primary shadow-sm'
                  : 'text-appText-muted hover:text-appText'
              }`}
            >
              Payroll
            </button>
            <button
              onClick={() => setActiveRoleView('leader')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                activeRoleView === 'leader'
                  ? 'bg-white dark:bg-surface-dark text-primary shadow-sm'
                  : 'text-appText-muted hover:text-appText'
              }`}
            >
              Unit
            </button>
          </div>

          <button
            onClick={() => navigate('/reports')}
            className="btn-secondary text-xs px-2.5 py-1.5 flex items-center gap-1.5"
            title="Buka Laporan Lengkap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Pusat Laporan</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2 text-xs">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {isLoading && (
        <div className="neu-surface p-12 text-center text-xs text-appText-muted flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <span>Memuat metrik dashboard...</span>
        </div>
      )}

      {/* ============================================================== */}
      {/* 1. PEMBINA YAYASAN / SUPER ADMIN CONSOLIDATED DASHBOARD VIEW   */}
      {/* ============================================================== */}
      {!isLoading && activeRoleView === 'pembina' && pembinaMetrics && (
        <div className="space-y-6">
          {/* Branch Filter Switcher */}
          <div className="neu-surface p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <Building className="w-4 h-4 text-primary" />
              <span className="font-semibold text-appText dark:text-appText-dark">
                Lingkup Konsolidasi:
              </span>
            </div>
            <div className="flex items-center gap-2">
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

          {/* Consolidated KPI Grid */}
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
                  {pembinaMetrics.totalEmployees}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Ikhwan: <span className="font-bold text-primary">{pembinaMetrics.ikhwanCount}</span> • Akhwat:{' '}
                  <span className="font-bold text-pink-600">{pembinaMetrics.akhwatCount}</span>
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
                  {pembinaMetrics.activeContractsCount}
                </div>
                <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-0.5">
                  {pembinaMetrics.expiringContractsCount} mendekati jatuh tempo (≤ 60 hari)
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
                  {pembinaMetrics.pendingLeaveApprovals}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Menunggu peninjauan pimpinan & HR
                </div>
              </div>
            </div>

            {/* Beban Payroll Terakhir */}
            <div className="neu-card p-4 flex flex-col justify-between border border-primary/20">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-primary">Beban Gaji ({pembinaMetrics.latestPayrollPeriod})</span>
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <Banknote className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-primary dark:text-primary-light">
                  Rp {pembinaMetrics.totalMonthlyPayrollNet.toLocaleString('id-ID')}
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
                <span className="text-[11px] text-primary font-semibold cursor-pointer" onClick={() => navigate('/documents')}>
                  Kelola
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="p-3 bg-feedback-success/10 rounded-xl">
                  <div className="text-xl font-bold text-feedback-success">
                    {pembinaMetrics.verifiedDocumentsCount}
                  </div>
                  <div className="text-[11px] text-feedback-success font-medium">Terverifikasi Sah</div>
                </div>
                <div className="p-3 bg-amber-500/10 rounded-xl">
                  <div className="text-xl font-bold text-amber-600">
                    {pembinaMetrics.pendingDocumentsCount}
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
                <span className="text-[11px] text-primary font-semibold cursor-pointer" onClick={() => navigate('/audit')}>
                  Buka Audit Trail
                </span>
              </div>
              <p className="text-xs text-appText-muted">
                Terdapat <strong className="text-appText font-bold">{pembinaMetrics.recentAuditCount} mutasi data</strong> tercatat
                pada sistem (termasuk penerbitan slip, approval cuti, mutasi role, dan unggah dokumen).
              </p>
              <div className="p-2.5 bg-blue-50/60 dark:bg-blue-900/10 border border-blue-200/50 rounded-xl text-[11px] text-blue-700 dark:text-blue-300 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Seluruh mutasi bersifat append-only immutable dan terlindungi trigger PostgreSQL.</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. ADMIN HR DASHBOARD VIEW                                     */}
      {/* ============================================================== */}
      {activeRoleView === 'hr' && hrMetrics && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Total Pegawai Aktif</span>
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-appText dark:text-appText-dark">
                  {hrMetrics.totalEmployees}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Telah resign tahun ini: {hrMetrics.resignedThisYear}
                </div>
              </div>
            </div>

            {/* Incomplete Data Alert */}
            <div className={`neu-card p-4 flex flex-col justify-between ${hrMetrics.incompleteDataCount > 0 ? 'border border-feedback-warning/40' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-feedback-warning">Data Incomplete</span>
                <div className="p-2.5 rounded-xl bg-feedback-warning/10 text-feedback-warning">
                  <AlertTriangle className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-feedback-warning">
                  {hrMetrics.incompleteDataCount} Pegawai
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Belum melengkapi NIK / Rekening Bank
                </div>
              </div>
            </div>

            {/* Pending Document Verifications */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Verifikasi Dokumen</span>
                <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600">
                  <FileCheck className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-blue-600">
                  {hrMetrics.pendingDocumentVerifications}
                </div>
                <div className="text-[11px] text-feedback-danger font-medium mt-0.5">
                  {hrMetrics.expiredDocumentsCount} dokumen kadaluarsa
                </div>
              </div>
            </div>

            {/* Pending Leave Approvals */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Antrean Cuti HR</span>
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
                  <CalendarClock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-amber-600">
                  {hrMetrics.pendingLeaveApprovals}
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
              <button onClick={() => navigate('/contracts')} className="text-xs text-primary font-semibold hover:underline">
                Buka Manajemen Kontrak
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-4 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-rose-700 dark:text-rose-400">
                  Mendesak (≤ 1 Bulan)
                </span>
                <div className="text-2xl font-black text-rose-700 dark:text-rose-400">
                  {hrMetrics.expiringContracts1Month} Kontrak
                </div>
                <p className="text-[11px] text-rose-600/80">Segera siapkan evaluasi & memo perpanjangan</p>
              </div>

              <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-400">
                  Siaga (1 s.d. 2 Bulan)
                </span>
                <div className="text-2xl font-black text-amber-700 dark:text-amber-400">
                  {hrMetrics.expiringContracts2Months} Kontrak
                </div>
                <p className="text-[11px] text-amber-600/80">Kirim reminder ke Kepala Unit terkait</p>
              </div>

              <div className="p-4 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-400">
                  Rencana (2 s.d. 3 Bulan)
                </span>
                <div className="text-2xl font-black text-blue-700 dark:text-blue-400">
                  {hrMetrics.expiringContracts3Months} Kontrak
                </div>
                <p className="text-[11px] text-blue-600/80">Penjadwalan review kinerja tahunan</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 3. ADMIN PAYROLL DASHBOARD VIEW                                */}
      {/* ============================================================== */}
      {activeRoleView === 'payroll' && payrollMetrics && (
        <div className="space-y-6">
          {/* Active Period & Disbursement Cards */}
          <div className="neu-surface p-5 border border-primary/20 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 dark:border-surface-darkElevated pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase text-primary">Periode Aktif Penggajian</span>
                <h2 className="text-lg font-bold text-appText dark:text-appText-dark">
                  {payrollMetrics.activePeriodName} ({payrollMetrics.activePeriodCode})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                  Status: {payrollMetrics.periodStatus.toUpperCase()}
                </span>
                <button onClick={() => navigate('/payroll')} className="btn-primary text-xs px-3 py-1.5">
                  Buka Penggajian
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="p-3 bg-gray-50 dark:bg-surface-darkElevated rounded-xl">
                <span className="text-[10px] uppercase font-bold text-appText-muted">Total Bruto</span>
                <div className="text-xl font-bold font-mono text-appText dark:text-appText-dark">
                  Rp {payrollMetrics.totalGross.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-3 bg-gray-50 dark:bg-surface-darkElevated rounded-xl">
                <span className="text-[10px] uppercase font-bold text-feedback-danger">Total Potongan</span>
                <div className="text-xl font-bold font-mono text-feedback-danger">
                  - Rp {payrollMetrics.totalDeductions.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-3 bg-primary/5 border border-primary/20 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-primary">Total Net (Take Home)</span>
                <div className="text-xl font-bold font-mono text-primary dark:text-primary-light">
                  Rp {payrollMetrics.totalNet.toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="neu-surface p-4">
              <span className="text-[10px] uppercase font-bold text-appText-muted">Paychecks Diterbitkan</span>
              <div className="text-xl font-bold mt-1">{payrollMetrics.paychecksCount} Slip</div>
            </div>
            <div className="neu-surface p-4">
              <span className="text-[10px] uppercase font-bold text-blue-600">Terkunci (Final)</span>
              <div className="text-xl font-bold text-blue-600 mt-1">{payrollMetrics.lockedPaychecksCount} Slip</div>
            </div>
            <div className="neu-surface p-4">
              <span className="text-[10px] uppercase font-bold text-amber-600">Reissued (Koreksi)</span>
              <div className="text-xl font-bold text-amber-600 mt-1">{payrollMetrics.reissuedPaychecksCount} Slip</div>
            </div>
            <div className="neu-surface p-4">
              <span className="text-[10px] uppercase font-bold text-primary">Staged Imports</span>
              <div className="text-xl font-bold text-primary mt-1">{payrollMetrics.stagedImportsCount} Berkas</div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 4. KEPALA UNIT / DIVISI LEADER DASHBOARD VIEW                  */}
      {/* ============================================================== */}
      {activeRoleView === 'leader' && leaderMetrics && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Bawahan dalam Scope</span>
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-appText dark:text-appText-dark">
                  {leaderMetrics.subordinatesCount} Pegawai
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">Dalam unit / divisi Anda</div>
              </div>
            </div>

            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-600">Approval Cuti Menunggu</span>
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
                  <CalendarClock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-amber-600">
                  {leaderMetrics.pendingTeamApprovals}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">Memerlukan persetujuan Anda</div>
              </div>
            </div>

            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Cuti Hari Ini</span>
                <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600">
                  <Clock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-blue-600">
                  {leaderMetrics.onLeaveTodayCount} Orang
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">Anggota tim sedang izin/cuti</div>
              </div>
            </div>

            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Kontrak Tim Mendekati Akhir</span>
                <div className="p-2.5 rounded-xl bg-feedback-warning/10 text-feedback-warning">
                  <FileBadge className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-feedback-warning">
                  {leaderMetrics.expiringTeamContractsCount}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">≤ 30 hari ke depan</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
