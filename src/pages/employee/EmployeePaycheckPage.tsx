import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Download,
  Printer,
  QrCode,
  Calendar,
  Eye,
  FileText,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import type { Paycheck } from '../../types/payroll';
import { payrollService } from '../../modules/payroll/payrollService';
import { PaycheckDetailModal } from '../../components/payroll/PaycheckDetailModal';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { Button } from '../../components/ui';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/feedback/EmptyState';
import { CardSkeleton } from '../../components/feedback/LoadingSkeleton';

export function EmployeePaycheckPage() {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [paychecks, setPaychecks] = useState<Paycheck[]>([]);
  const [selectedPaycheck, setSelectedPaycheck] = useState<Paycheck | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveEmployeeId = useMemo(() => {
    if (profile?.employee_id) return profile.employee_id;
    try {
      const list = getStoredEmployees();
      const found = list.find(
        (e) =>
          (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
          (profile?.full_name && e.full_name?.toLowerCase() === profile.full_name.toLowerCase())
      );
      return found?.id || null;
    } catch {
      return null;
    }
  }, [profile]);

  const loadPaychecks = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const empId = effectiveEmployeeId;
      if (!empId) {
        setPaychecks([]);
        return;
      }
      // Fetch employee's published/locked paychecks
      const list = await payrollService.getPaychecks({
        employeeId: empId,
      });

      // Filter out drafts that are not visible to employee
      const visible = list.filter(
        (p) => p.status === 'published' || p.status === 'locked' || p.status === 'reissued'
      );
      setPaychecks(visible);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat slip gaji.');
    } finally {
      setIsLoading(false);
    }
  }, [effectiveEmployeeId]);

  useEffect(() => {
    loadPaychecks();
  }, [loadPaychecks]);

  useEffect(() => {
    const handleUpdated = () => {
      loadPaychecks();
    };
    window.addEventListener('tibyan:notifications-updated', handleUpdated);
    return () => {
      window.removeEventListener('tibyan:notifications-updated', handleUpdated);
    };
  }, [loadPaychecks]);

  const latestPaycheck = paychecks[0];

  const handleOpenDetail = async (pc: Paycheck) => {
    try {
      const full = await payrollService.getPaycheckById(pc.id);
      setSelectedPaycheck(full || pc);
    } catch {
      setSelectedPaycheck(pc);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Warm Gold Wash Strong Band */}
      <div className="nx-wash-gold-strong -mx-5 px-5 pt-4 pb-6 rounded-b-[28px] md:mx-0 md:rounded-[24px] md:p-6 space-y-5">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <span className="nx-eyebrow block">
              {isAr ? 'قسائم الرواتب' : 'Paycheck & Slip Gaji'}
            </span>
            <h1 className="nx-display-title">
              {latestPaycheck
                ? `${latestPaycheck.period?.hijri_month_name || 'Hijriah'} ${latestPaycheck.period?.hijri_year || '1447'} H`
                : isAr
                ? 'قسائم الرواتب'
                : 'Slip Gaji Resmi'}
            </h1>
            <p className="text-sm text-[var(--nx-text-2)] leading-relaxed">
              {isAr
                ? 'الرواتب المحسوبة حسب الشهور الهجرية'
                : 'Penerbitan slip resmi berbasis bulan Hijriah'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => loadPaychecks()}
              className="w-11 h-11 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] hover:bg-[var(--nx-field)] flex items-center justify-center transition-colors cursor-pointer"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            {latestPaycheck && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handleOpenDetail(latestPaycheck)}
                  title="Cetak Format A4"
                  aria-label="Cetak Format A4"
                >
                  <Printer className="w-4 h-4" />
                  <span className="hidden sm:inline">Cetak A4</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleOpenDetail(latestPaycheck)}
                  aria-label="Detail dan PDF"
                >
                  <Download className="w-4 h-4" />
                  <span>Detail & PDF</span>
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Highlighted Pill / Card for Latest Take-Home Pay */}
        {latestPaycheck && (
          <div className="rounded-[28px] sm:rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-semibold text-[var(--nx-brand)] uppercase tracking-[0.06em]">
                  {latestPaycheck.institution?.name || 'Yayasan Ponpes At Tibyan'}
                </span>
                <StatusBadge
                  variant={latestPaycheck.status === 'locked' ? 'neutral' : 'success'}
                  label={latestPaycheck.status === 'locked' ? 'Terkunci (Final)' : 'Resmi Diterbitkan'}
                  size="sm"
                />
              </div>
              <p className="text-xs text-[var(--nx-text-2)] nx-tabular truncate">
                Nomor: {latestPaycheck.paycheck_no}
              </p>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
              <div className="sm:text-end">
                <span className="text-[11px] font-medium text-[var(--nx-text-2)] block">
                  Total Diterima (Take Home Pay)
                </span>
                <div className="text-[28px] sm:text-[32px] leading-none font-medium text-[var(--nx-text)] nx-tabular tracking-tight mt-1">
                  Rp {latestPaycheck.net.toLocaleString('id-ID')}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleOpenDetail(latestPaycheck)}
                className="w-12 h-12 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-gold-wash)] text-[var(--nx-brand)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Lihat Verifikasi QR & Slip Lengkap"
                aria-label="Lihat Verifikasi QR dan Slip Lengkap"
              >
                <QrCode className="w-6 h-6" />
              </button>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-4 rounded-[20px] bg-[var(--nx-danger-bg)] border border-[var(--nx-danger)]/20 text-[var(--nx-danger)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-semibold">{errorMsg}</span>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => loadPaychecks()}>
            Coba Lagi
          </Button>
        </div>
      )}

      {/* Breakdown Card / Loading / Empty State */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-3">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : latestPaycheck ? (
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--nx-hairline)]">
            <h2 className="text-sm font-semibold text-[var(--nx-text)] truncate">
              Slip Gaji — Periode {latestPaycheck.period?.hijri_month_name || 'Hijriah'}{' '}
              {latestPaycheck.period?.hijri_year || '1447'} H
            </h2>
            <span className="text-xs text-[var(--nx-text-2)] nx-tabular shrink-0">
              {new Date(latestPaycheck.published_at).toLocaleDateString('id-ID')}
            </span>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-[var(--nx-hairline)]">
              <span className="text-[var(--nx-text-2)]">Total Pendapatan Bruto</span>
              <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                Rp {latestPaycheck.gross.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[var(--nx-hairline)] text-[var(--nx-danger)]">
              <span>Total Potongan</span>
              <span className="font-semibold nx-tabular">
                - Rp {latestPaycheck.deductions.toLocaleString('id-ID')}
              </span>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => handleOpenDetail(latestPaycheck)}
              className="text-xs font-semibold text-[var(--nx-brand)] hover:underline flex items-center gap-1.5 cursor-pointer py-1"
            >
              <Eye className="w-4 h-4" />
              <span>Lihat Rincian Komponen Gaji & Slip Cetak A4</span>
            </button>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={<FileText className="w-6 h-6 text-[var(--nx-text-3)]" />}
          title="Belum ada slip gaji yang diterbitkan"
          description="Slip gaji resmi berbasis bulan Hijriah akan muncul di sini setelah dipublikasikan oleh bagian keuangan."
        />
      )}

      {/* Paycheck History Section */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[var(--nx-brand)]" />
          <h3 className="nx-section-title">
            {isAr ? 'سجل قسائم الرواتب السابقة' : 'Riwayat Slip Gaji'}
          </h3>
        </div>

        {!isLoading && (
          <div className="space-y-2.5">
            {paychecks.map((pc) => (
              <div
                key={pc.id}
                onClick={() => handleOpenDetail(pc)}
                className="nx-row-card justify-between cursor-pointer"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenDetail(pc);
                  }
                }}
                role="button"
                aria-label={`Slip Gaji ${pc.period?.hijri_month_name || 'Periode'} ${pc.period?.hijri_year || '1447'} H`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-sm text-[var(--nx-text)] truncate">
                    {pc.period?.hijri_month_name || 'Periode'} {pc.period?.hijri_year || '1447'} H
                  </div>
                  <div className="text-xs text-[var(--nx-text-2)] nx-tabular truncate">
                    {pc.paycheck_no} • {new Date(pc.published_at).toLocaleDateString('id-ID')}
                  </div>
                </div>

                <div className="text-end flex items-center gap-3 shrink-0">
                  <div>
                    <div className="font-semibold text-sm text-[var(--nx-text)] nx-tabular">
                      Rp {pc.net.toLocaleString('id-ID')}
                    </div>
                    <div className="text-[11px] text-[var(--nx-text-2)] font-medium">
                      {pc.status === 'locked' ? 'Final (Locked)' : 'Diterbitkan'}
                    </div>
                  </div>
                  <Eye className="w-4 h-4 text-[var(--nx-text-3)]" />
                </div>
              </div>
            ))}

            {paychecks.length === 0 && (
              <p className="p-4 text-center text-xs text-[var(--nx-text-3)]">
                Tidak ada arsip slip gaji.
              </p>
            )}
          </div>
        )}
      </div>

      <p className="text-[11px] text-center text-[var(--nx-text-3)] pt-1">
        * Dokumen slip gaji ini diterbitkan otomatis secara digital dan sah tanpa tanda tangan basah.
      </p>

      {/* Paycheck Detail & Printable Slip Modal */}
      <PaycheckDetailModal
        isOpen={!!selectedPaycheck}
        onClose={() => setSelectedPaycheck(null)}
        onSuccess={loadPaychecks}
        paycheck={selectedPaycheck}
        canManage={false}
      />
    </div>
  );
}
