import { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Search,
  Download,
  AlertTriangle,
  Eye,
  X,
  FileSpreadsheet,
  Clock,
  Activity,
  RefreshCw,
} from 'lucide-react';
import type { AuditLog } from '../../types/audit';
import { auditService } from '../../modules/audit/auditService';
import {
  exportToExcel,
  exportToCsv,
  triggerBrowserDownload,
} from '../../modules/reports/reportExporter';
import { useUIStore } from '../../stores/useUIStore';
import { PageHeader, ModalPortal } from '../../components/common';
import { NativeSelect } from '../../components/ui';

export function AuditPage() {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAuditLogs = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const data = await auditService.getAuditLogs({
        search: searchQuery || undefined,
        entityType: entityFilter || undefined,
        action: actionFilter || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        limit: 300,
      });
      setLogs(data);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : err instanceof Error
          ? err.message
          : 'Gagal memuat rekam jejak audit.';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAuditLogs();
  }, [entityFilter, actionFilter, startDate, endDate]);

  const handleExportExcel = () => {
    try {
      const headers = [
        'No',
        'Waktu Audit',
        'Aktor',
        'Aksi Sistem',
        'Tipe Entitas',
        'ID Entitas',
        'Alasan / Catatan',
        'Alamat IP',
      ];
      const dataRows = logs.map((l, idx) => [
        idx + 1,
        new Date(l.created_at).toLocaleString('id-ID'),
        l.actor?.full_name || 'Sistem',
        l.action,
        l.entity_type,
        l.entity_id,
        l.reason || '-',
        l.ip_address || '-',
      ]);
      const filename = `Audit_Trail_${new Date().toISOString().split('T')[0]}.xlsx`;
      const buffer = exportToExcel('Audit Log', headers, dataRows);
      triggerBrowserDownload(
        buffer,
        filename,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor audit log.');
    }
  };

  const handleExportCsv = () => {
    try {
      const headers = [
        'No',
        'Waktu Audit',
        'Aktor',
        'Aksi Sistem',
        'Tipe Entitas',
        'ID Entitas',
        'Alasan / Catatan',
        'Alamat IP',
      ];
      const dataRows = logs.map((l, idx) => [
        idx + 1,
        new Date(l.created_at).toLocaleString('id-ID'),
        l.actor?.full_name || 'Sistem',
        l.action,
        l.entity_type,
        l.entity_id,
        l.reason || '-',
        l.ip_address || '-',
      ]);
      const filename = `Audit_Trail_${new Date().toISOString().split('T')[0]}.csv`;
      const csvStr = exportToCsv(headers, dataRows);
      triggerBrowserDownload(csvStr, filename, 'text/csv');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor audit log CSV.');
    }
  };

  const diffs = selectedLog
    ? auditService.formatAuditDiff(selectedLog.before_json, selectedLog.after_json)
    : [];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <PageHeader
        title={isAr ? 'سجل النشاطات والأمان الرسمي' : 'Riwayat Aktivitas & Keamanan'}
        description={
          isAr
            ? 'سجل النشاطات الرسمي المحفوظ لكافة التغييرات والموافقات وصرف الرواتب'
            : 'Catatan riwayat resmi yang tersimpan permanen untuk setiap perubahan data penting, persetujuan, dan penggajian'
        }
        icon={ShieldCheck}
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={loadAuditLogs}
              disabled={isLoading}
              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold text-xs px-3 py-1.5 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Muat Ulang Log Audit"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>
            <button
              onClick={handleExportCsv}
              disabled={logs.length === 0}
              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold text-xs px-3 py-1.5 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              onClick={handleExportExcel}
              disabled={logs.length === 0}
              className="rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold text-xs px-3.5 py-1.5 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Ekspor Excel</span>
            </button>
          </div>
        }
      />

      {/* Filter Bar */}
      <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--nx-text-2)] mb-1">
              Tipe Entitas
            </label>
            <NativeSelect
              value={entityFilter}
              onValueChange={(val) => setEntityFilter(val)}
              onChange={(e) => setEntityFilter(e.target.value)}
              className="w-full"
            >
              <option value="">Semua Entitas</option>
              <option value="employees">Pegawai (employees)</option>
              <option value="paychecks">Penggajian (paychecks)</option>
              <option value="leave_requests">Izin &amp; Cuti (leave_requests)</option>
              <option value="employment_contracts">Kontrak (employment_contracts)</option>
              <option value="employee_documents">Dokumen (employee_documents)</option>
              <option value="role_assignments">Hak Akses (role_assignments)</option>
              <option value="auth_session">Sesi Login (auth_session)</option>
              <option value="fingerprint_devices">Mesin Fingerprint (fingerprint_devices)</option>
            </NativeSelect>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--nx-text-2)] mb-1">
              Aksi Sistem
            </label>
            <NativeSelect
              value={actionFilter}
              onValueChange={(val) => setActionFilter(val)}
              onChange={(e) => setActionFilter(e.target.value)}
              className="w-full"
            >
              <option value="">Semua Aksi</option>
              <option value="INSERT">INSERT (Pembuatan Data)</option>
              <option value="UPDATE">UPDATE (Perubahan Data)</option>
              <option value="LOGIN_SUCCESS">LOGIN_SUCCESS</option>
              <option value="PAYCHECK_PUBLISH">PAYCHECK_PUBLISH</option>
              <option value="PAYCHECK_LOCK">PAYCHECK_LOCK</option>
              <option value="PAYCHECK_CANCEL">PAYCHECK_CANCEL</option>
              <option value="PAYCHECK_REISSUE">PAYCHECK_REISSUE</option>
              <option value="ROLE_ASSIGNMENT_GRANT">ROLE_ASSIGNMENT_GRANT</option>
            </NativeSelect>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--nx-text-2)] mb-1">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] text-xs nx-tabular font-medium focus:outline-none focus:border-[var(--nx-focus)]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--nx-text-2)] mb-1">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] text-xs nx-tabular font-medium focus:outline-none focus:border-[var(--nx-focus)]"
            />
          </div>
        </div>

        {/* Search */}
        <div className="flex items-center gap-2 pt-2 border-t border-[var(--nx-hairline)]">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--nx-text-3)] pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadAuditLogs()}
              placeholder="Cari dalam audit log (alasan, aktor, aksi, entitas)..."
              className="w-full ps-9 pe-3 py-2 neuo-search-input rounded-full text-xs text-[var(--nx-text)]"
            />
          </div>
          <button
            onClick={loadAuditLogs}
            className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
          >
            Cari Log
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline-strong)] text-[var(--nx-danger)] rounded-2xl flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span className="font-medium">{errorMsg}</span>
          </div>
          <button
            onClick={loadAuditLogs}
            className="rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] px-3 py-1 text-xs font-semibold hover:bg-[var(--nx-surface-soft)] shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Table of Audit Logs */}
      <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] overflow-hidden">
        <div className="p-3.5 border-b border-[var(--nx-hairline)] flex items-center justify-between text-xs">
          <span className="font-bold text-[var(--nx-text)] nx-tabular">
            Riwayat Log Aktivitas ({logs.length} Rekaman)
          </span>
          <span className="text-[10px] text-[var(--nx-text-2)] flex items-center gap-1 font-mono">
            <Clock className="w-3 h-3" /> Waktu Server (UTC/WIB)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs border-collapse">
            <thead className="bg-[var(--nx-surface-soft)] text-[11px] uppercase font-semibold text-[var(--nx-text-2)] border-b border-[var(--nx-hairline-strong)]">
              <tr>
                <th className="p-3">Waktu (WIB)</th>
                <th className="p-3">Aktor Pelaksana</th>
                <th className="p-3">Aksi</th>
                <th className="p-3">Entitas</th>
                <th className="p-3">Alasan / Catatan Sistem</th>
                <th className="p-3 text-center">Diff Perubahan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nx-hairline)]">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[var(--nx-text-2)]">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-[var(--nx-brand)]" />
                      <span>Memuat riwayat rekam jejak audit...</span>
                    </div>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-[var(--nx-text-2)]">
                    Tidak ada log audit yang cocok dengan kriteria pencarian.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                  >
                    <td className="p-3 font-mono font-medium nx-tabular text-[11px] whitespace-nowrap text-[var(--nx-text-2)]">
                      {new Date(log.created_at).toLocaleString('id-ID')}
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-[var(--nx-text)]">
                        {log.actor?.full_name || 'Sistem / Service Role'}
                      </div>
                      <div className="text-[10px] text-[var(--nx-text-2)] font-mono">
                        {log.actor?.email || '-'}
                      </div>
                    </td>
                    <td className="p-3 whitespace-nowrap font-mono text-[11px]">
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                        {log.action}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-[11px] text-[var(--nx-text-2)]">
                      {log.entity_type}
                    </td>
                    <td className="p-3 max-w-xs truncate text-[11px] text-[var(--nx-text-2)]" title={log.reason || '-'}>
                      {log.reason || '-'}
                    </td>
                    <td className="p-3 text-center">
                      {(log.before_json || log.after_json) ? (
                        <button
                          onClick={() => setSelectedLog(log)}
                          className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold px-2.5 py-1 text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer"
                          title="Bandingkan Before & After JSON"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Diff</span>
                        </button>
                      ) : (
                        <span className="text-[var(--nx-text-3)] text-[10px]">-</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Diff Modal */}
      {selectedLog && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn">
            <div className="rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] w-full max-w-2xl max-h-[88vh] flex flex-col animate-scaleIn overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[var(--nx-hairline)]">
              <div>
                <h3 className="font-bold text-sm text-[var(--nx-text)] flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[var(--nx-brand)]" />
                  <span>Detail Diff Perubahan Data</span>
                </h3>
                <p className="text-[11px] text-[var(--nx-text-2)] nx-tabular">
                  Aksi: <span className="font-mono font-bold text-[var(--nx-text)]">{selectedLog.action}</span> pada{' '}
                  <span className="font-mono text-[var(--nx-text)]">{selectedLog.entity_type}</span> ({new Date(selectedLog.created_at).toLocaleString('id-ID')})
                </p>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="p-1.5 text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)] rounded-full transition-colors cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1 text-xs">
              {selectedLog.reason && (
                <div className="p-3 bg-[var(--nx-field)] rounded-2xl border border-[var(--nx-hairline)]">
                  <span className="font-semibold text-[var(--nx-text-2)] block text-[10px] uppercase">
                    Alasan / Justifikasi Mutasi:
                  </span>
                  <p className="font-medium text-[var(--nx-text)] mt-0.5">{selectedLog.reason}</p>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="font-bold text-xs uppercase tracking-wider text-[var(--nx-text-2)] nx-tabular">
                  Perubahan Field ({diffs.length} field berubah)
                </span>

                {diffs.length > 0 ? (
                  <div className="border border-[var(--nx-hairline-strong)] rounded-2xl overflow-hidden">
                    <table className="w-full text-start text-xs border-collapse">
                      <thead className="bg-[var(--nx-surface-soft)] text-[10px] uppercase font-bold text-[var(--nx-text-2)] border-b border-[var(--nx-hairline-strong)]">
                        <tr>
                          <th className="p-2.5">Field</th>
                          <th className="p-2.5">Sebelum (Before)</th>
                          <th className="p-2.5">Sesudah (After)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nx-hairline)] font-mono text-[11px]">
                        {diffs.map((d, idx) => (
                          <tr key={idx} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                            <td className="p-2.5 font-bold text-[var(--nx-brand)]">{d.key}</td>
                            <td className="p-2.5 text-[var(--nx-danger)] bg-[var(--nx-danger-bg)] break-all">
                              {JSON.stringify(d.oldVal) || '-'}
                            </td>
                            <td className="p-2.5 text-[var(--nx-success)] bg-[var(--nx-success-bg)] break-all">
                              {JSON.stringify(d.newVal) || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-4 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-2xl text-center text-[var(--nx-text-2)] text-[11px]">
                    Tidak ada field diff yang terdeteksi atau rekaman baru (INSERT).
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="p-3.5 sm:p-4 border-t border-[var(--nx-hairline)] flex justify-end">
              <button
                onClick={() => setSelectedLog(null)}
                className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold px-4 py-1.5 text-xs transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
