import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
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
import { HeroHeader, type HeroQuickActionItem } from '../layout/HeroHeader';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

const PEMBINA_QUICK_ACTIONS: HeroQuickActionItem[] = [
  {
    id: 'organization',
    path: '/organization',
    labelId: 'Struktur',
    labelAr: 'الهيكل',
    requiredModule: 'organization',
    icon: Building,
  },
  {
    id: 'leave',
    path: '/leave',
    labelId: 'Approval Cuti',
    labelAr: 'اعتماد الإجازات',
    requiredModule: 'leave_approval',
    icon: CalendarClock,
  },
  {
    id: 'reports',
    path: '/reports',
    labelId: 'Pusat Laporan',
    labelAr: 'مركز التقارير',
    requiredModule: 'reports',
    icon: FileBadge,
  },
  {
    id: 'audit',
    path: '/audit',
    labelId: 'Audit Trail',
    labelAr: 'سجل المراجعة',
    requiredModule: 'audit_logs',
    icon: ShieldCheck,
  },
];

export function PembinaDashboardView() {
  const navigate = useNavigate();
  const institutions = useAuthStore((s) => s.institutions);
  const isDemoSession = useAuthStore((s) => s.isDemoSession);
  const locale = useUIStore((s) => s.locale);
  const isAr = locale === 'ar';

  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>('');
  const [metrics, setMetrics] = useState<PembinaDashboardMetrics | null>(null);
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
      hasLoadedOnceRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedInstitutionId, isDemoSession]);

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

  const contractComplianceRatio =
    metrics && metrics.totalEmployees > 0
      ? Math.min(100, Math.round((metrics.activeContractsCount / metrics.totalEmployees) * 100))
      : 0;

  const totalEmployees = metrics?.totalEmployees ?? 0;
  const ikhwanCount = metrics?.ikhwanCount ?? 0;
  const akhwatCount = metrics?.akhwatCount ?? 0;
  const pendingLeaveApprovals = metrics?.pendingLeaveApprovals ?? 0;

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
        ? `${ikhwanCount} بنين • ${akhwatCount} بنات • ${pendingLeaveApprovals} إجازات معلقة`
        : `${ikhwanCount} Ikhwan • ${akhwatCount} Akhwat • ${pendingLeaveApprovals} cuti menunggu`,
    [isAr, ikhwanCount, akhwatCount, pendingLeaveApprovals]
  );

  const pembinaHeroNode = (
    <HeroHeader
      portalKind="pembina"
      roleTitleId="Pembina Yayasan Hub"
      roleTitleAr="مركز مجلس الأمناء"
      branchLabel={isAr ? 'مؤسسة التبيان (موحد)' : 'Konsolidasi Yayasan'}
      arcValue={contractComplianceRatio}
      arcLabelId="Kepatuhan Kontrak"
      arcLabelAr="الالتزام بالعقود"
      customStatusPrimary={heroStatusPrimary}
      customStatusSub={heroStatusSub}
      customQuickActions={PEMBINA_QUICK_ACTIONS}
    />
  );

  if (loading) {
    return (
      <div className="space-y-6" data-testid="pembina-dashboard">
        {pembinaHeroNode}
        <DashboardSkeleton count={4} />
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="space-y-6" data-testid="pembina-dashboard">
        {pembinaHeroNode}
        <DashboardErrorState message={errorMsg} onRetry={loadData} />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="pembina-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      {pembinaHeroNode}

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
      <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[16px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--nx-ink)]">
        <div className="flex items-center gap-2">
          <Building className="w-4 h-4 text-[var(--nx-ink)]" />
          <span className="font-semibold text-[var(--nx-ink)]">
            Lingkup Konsolidasi Yayasan:
          </span>
        </div>
        <div
          className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] w-full sm:w-fit max-w-full"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!selectedInstitutionId}
            onClick={() => setSelectedInstitutionId('')}
            className={`min-h-[36px] w-full sm:w-auto px-3.5 py-1.5 rounded-[14px] text-xs transition-colors cursor-pointer font-semibold inline-flex items-center justify-start whitespace-nowrap ${
              !selectedInstitutionId
                ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
            }`}
          >
            Seluruh Yayasan (Gabungan)
          </button>
          {institutions.map((inst) => (
            <button
              key={inst.id}
              type="button"
              role="tab"
              aria-selected={selectedInstitutionId === inst.id}
              onClick={() => setSelectedInstitutionId(inst.id)}
              className={`min-h-[36px] w-full sm:w-auto px-3.5 py-1.5 rounded-[14px] text-xs transition-colors cursor-pointer font-semibold inline-flex items-center justify-start whitespace-nowrap ${
                selectedInstitutionId === inst.id
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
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
          {/* Main KPI Cards (Monochrome Black & White) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Pegawai */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Total Pegawai Aktif</span>
                <Users className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.totalEmployees}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  Ikhwan: <span className="font-semibold nx-tabular text-[var(--nx-ink)]">{metrics.ikhwanCount}</span> • Akhwat:{' '}
                  <span className="font-semibold nx-tabular text-[var(--nx-ink)]">{metrics.akhwatCount}</span>
                </div>
              </div>
            </div>

            {/* Kontrak Kerja */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Kontrak Aktif</span>
                <FileBadge className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.activeContractsCount}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  <span className="nx-tabular font-semibold text-[var(--nx-ink)]">{metrics.expiringContractsCount}</span> mendekati jatuh tempo (≤ 60 hari)
                </div>
              </div>
            </div>

            {/* Antrean Approval Cuti */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Pengajuan Cuti Pending</span>
                <CalendarClock className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.pendingLeaveApprovals}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  Menunggu peninjauan pimpinan & HR
                </div>
              </div>
            </div>

            {/* Beban Payroll Terakhir (Solid Financial Card) */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Beban Gaji ({metrics.latestPayrollPeriod})</span>
                <Banknote className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  Rp {metrics.totalMonthlyPayrollNet.toLocaleString('id-ID')}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>Diterbitkan & Terkunci Resmi</span>
                </div>
              </div>
            </div>
          </div>

          {/* Secondary Overview Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Kepatuhan Dokumen */}
            <div className="bg-[var(--nx-surface)] rounded-[20px] border border-[var(--nx-hairline)] p-5 space-y-3 text-[var(--nx-ink)]">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-ink)] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span>Kepatuhan Dokumen Pegawai</span>
                </h3>
                <button
                  type="button"
                  className="text-[11px] text-[var(--nx-ink)] font-semibold cursor-pointer hover:underline"
                  onClick={() => navigate('/documents')}
                >
                  Kelola
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[12px]">
                  <div className="text-xl font-semibold text-[var(--nx-ink)] nx-tabular">
                    {metrics.verifiedDocumentsCount}
                  </div>
                  <div className="text-[11px] text-[var(--nx-ink)] font-semibold mt-0.5">Terverifikasi Sah</div>
                </div>
                <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[12px]">
                  <div className="text-xl font-semibold text-[var(--nx-ink)] nx-tabular">
                    {metrics.pendingDocumentsCount}
                  </div>
                  <div className="text-[11px] text-[var(--nx-ink)] font-semibold mt-0.5">Menunggu Verifikasi</div>
                </div>
              </div>
            </div>

            {/* Audit Log Security Quick Banner */}
            <div className="bg-[var(--nx-surface)] rounded-[20px] border border-[var(--nx-hairline-strong)] p-5 space-y-3 text-[var(--nx-ink)]">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-ink)] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span>Rekam Audit 7 Hari Terakhir</span>
                </h3>
                <button
                  type="button"
                  className="text-[11px] text-[var(--nx-ink)] font-semibold cursor-pointer hover:underline"
                  onClick={() => navigate('/audit')}
                >
                  Buka Audit Trail
                </button>
              </div>
              <p className="text-xs text-[var(--nx-ink)]">
                Terdapat <strong className="text-[var(--nx-ink)] font-semibold nx-tabular">{metrics.recentAuditCount} mutasi data</strong> tercatat
                pada sistem (termasuk penerbitan slip, approval cuti, mutasi role, dan unggah dokumen).
              </p>
              <div className="p-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[12px] text-[11px] text-[var(--nx-ink)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--nx-ink)]" />
                <span>Seluruh riwayat aktivitas tercatat secara permanen dan terlindungi oleh sistem keamanan yayasan.</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
