import { useState, useEffect } from 'react';
import {
  Download,
  Printer,
  QrCode,
  CheckCircle2,
  Lock,
  Calendar,
  Eye,
  FileText,
  AlertCircle,
} from 'lucide-react';
import type { Paycheck } from '../../types/payroll';
import { payrollService } from '../../modules/payroll/payrollService';
import { PaycheckDetailModal } from '../../components/payroll/PaycheckDetailModal';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

export function EmployeePaycheckPage() {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [paychecks, setPaychecks] = useState<Paycheck[]>([]);
  const [selectedPaycheck, setSelectedPaycheck] = useState<Paycheck | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPaychecks = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const empId = profile?.employee_id;
      // Fetch employee's published/locked paychecks
      const list = await payrollService.getPaychecks({
        employeeId: empId || undefined,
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
  };

  useEffect(() => {
    loadPaychecks();
  }, [profile?.employee_id]);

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
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-appText dark:text-appText-dark">
            {isAr ? 'قسائم الرواتب' : 'Paycheck & Slip Gaji'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr
              ? 'الرواتب المحسوبة حسب الشهور الهجرية'
              : 'Penerbitan slip resmi berbasis bulan Hijriah'}
          </p>
        </div>

        {latestPaycheck && (
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => handleOpenDetail(latestPaycheck)}
              className="btn-secondary text-xs px-2.5 py-1.5 flex items-center gap-1"
              title="Cetak Format A4"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cetak A4</span>
            </button>
            <button
              onClick={() => handleOpenDetail(latestPaycheck)}
              className="btn-primary text-xs px-2.5 py-1.5 flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Detail & PDF</span>
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2 text-xs">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {/* Featured Latest Paycheck Card (Neumorphic) */}
      {latestPaycheck ? (
        <div className="neu-surface p-5 space-y-4 border border-primary/20">
          {/* Header Slip */}
          <div className="flex items-start justify-between border-b border-gray-200/70 dark:border-surface-darkElevated/70 pb-3">
            <div>
              <span className="text-[10px] font-bold text-primary uppercase">
                {latestPaycheck.institution?.name || 'Yayasan Ponpes At Tibyan'}
              </span>
              <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
                Slip Gaji — Periode {latestPaycheck.period?.hijri_month_name || 'Hijriah'}{' '}
                {latestPaycheck.period?.hijri_year || '1447'} H
              </h2>
              <p className="text-[10px] text-appText-muted dark:text-appText-darkMuted font-mono">
                Nomor: {latestPaycheck.paycheck_no}
              </p>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-semibold text-feedback-success bg-feedback-success/10 px-2 py-0.5 rounded-full">
              {latestPaycheck.status === 'locked' ? (
                <>
                  <Lock className="w-3 h-3 text-blue-600" />
                  <span className="text-blue-600">Terkunci (Final)</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Resmi Diterbitkan</span>
                </>
              )}
            </div>
          </div>

          {/* Quick Summary Breakdown */}
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-black/5 dark:border-white/5">
              <span className="text-appText-muted">Total Pendapatan Bruto</span>
              <span className="font-semibold font-mono">
                Rp {latestPaycheck.gross.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-black/5 dark:border-white/5 text-feedback-danger">
              <span>Total Potongan</span>
              <span className="font-semibold font-mono">
                - Rp {latestPaycheck.deductions.toLocaleString('id-ID')}
              </span>
            </div>

            {/* Net Pay Total */}
            <div className="pt-3 border-t-2 border-primary/20 flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold text-appText-muted dark:text-appText-darkMuted">
                  Total Diterima (Take Home Pay)
                </span>
                <div className="text-2xl font-black text-primary dark:text-primary-light">
                  Rp {latestPaycheck.net.toLocaleString('id-ID')}
                </div>
              </div>
              <div
                onClick={() => handleOpenDetail(latestPaycheck)}
                className="p-2 bg-white dark:bg-black/30 rounded-xl border border-gray-200/80 dark:border-surface-darkElevated cursor-pointer hover:border-primary transition-colors"
                title="Lihat Verifikasi QR & Slip Lengkap"
              >
                <QrCode className="w-9 h-9 text-primary" />
              </div>
            </div>
          </div>

          <div className="pt-1 flex justify-end">
            <button
              onClick={() => handleOpenDetail(latestPaycheck)}
              className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Lihat Rincian Komponen Gaji & Slip Cetak A4</span>
            </button>
          </div>
        </div>
      ) : (
        !isLoading && (
          <div className="neu-surface p-8 text-center space-y-2 text-xs text-appText-muted">
            <FileText className="w-10 h-10 mx-auto text-appText-muted/60" />
            <p className="font-medium text-sm text-appText dark:text-appText-dark">
              Belum ada slip gaji yang diterbitkan
            </p>
            <p className="text-[11px]">
              Slip gaji resmi berbasis bulan Hijriah akan muncul di sini setelah dipublikasikan oleh bagian keuangan.
            </p>
          </div>
        )
      )}

      {/* Paycheck History Section */}
      <div className="space-y-3 pt-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-appText-muted dark:text-appText-darkMuted flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5" />
          <span>{isAr ? 'سجل قسائم الرواتب السابقة' : 'Riwayat Slip Gaji'}</span>
        </h3>

        <div className="space-y-2">
          {paychecks.map((pc) => (
            <div
              key={pc.id}
              onClick={() => handleOpenDetail(pc)}
              className="neu-surface p-3.5 flex items-center justify-between cursor-pointer hover:border-primary/40 transition-colors"
            >
              <div className="space-y-0.5">
                <div className="font-bold text-xs text-appText dark:text-appText-dark">
                  {pc.period?.hijri_month_name || 'Periode'} {pc.period?.hijri_year || '1447'} H
                </div>
                <div className="text-[10px] text-appText-muted font-mono">
                  {pc.paycheck_no} • {new Date(pc.published_at).toLocaleDateString('id-ID')}
                </div>
              </div>

              <div className="text-right flex items-center gap-3">
                <div>
                  <div className="font-mono font-bold text-xs text-primary dark:text-primary-light">
                    Rp {pc.net.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[10px] text-feedback-success font-medium">
                    {pc.status === 'locked' ? 'Final (Locked)' : 'Diterbitkan'}
                  </div>
                </div>
                <Eye className="w-4 h-4 text-appText-muted" />
              </div>
            </div>
          ))}

          {paychecks.length === 0 && !isLoading && (
            <div className="p-4 text-center text-[11px] text-appText-muted">
              Tidak ada arsip slip gaji.
            </div>
          )}
        </div>
      </div>

      <div className="text-[10px] text-center text-appText-muted dark:text-appText-darkMuted pt-2">
        * Dokumen slip gaji ini diterbitkan otomatis secara digital dan sah tanpa tanda tangan basah.
      </div>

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
