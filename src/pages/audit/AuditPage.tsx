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
} from 'lucide-react';
import type { AuditLog } from '../../types/audit';
import { auditService } from '../../modules/audit/auditService';
import {
  exportToExcel,
  exportToCsv,
  triggerBrowserDownload,
} from '../../modules/reports/reportExporter';
import { useUIStore } from '../../stores/useUIStore';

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
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat rekam jejak audit.');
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-appText dark:text-appText-dark flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary" />
            <span>{isAr ? 'سجل التدقيق الأمني الثابت' : 'Audit Trail & Rekam Keamanan'}</span>
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted mt-0.5">
            {isAr
              ? 'سجل غير قابل للتعديل لكل العمليات الحساسة في النظام'
              : 'Log append-only immutable untuk setiap mutasi data sensitif, perubahan role, persetujuan, dan slip gaji'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            className="btn-secondary text-xs px-2.5 py-1.5 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            onClick={handleExportExcel}
            disabled={logs.length === 0}
            className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Ekspor Excel</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="neu-surface p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-appText-muted mb-1">
              Tipe Entitas
            </label>
            <select
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl"
            >
              <option value="">Semua Entitas</option>
              <option value="employees">Pegawai (employees)</option>
              <option value="paychecks">Penggajian (paychecks)</option>
              <option value="leave_requests">Izin & Cuti (leave_requests)</option>
              <option value="employment_contracts">Kontrak (employment_contracts)</option>
              <option value="employee_documents">Dokumen (employee_documents)</option>
              <option value="role_assignments">Hak Akses (role_assignments)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-appText-muted mb-1">
              Aksi Sistem
            </label>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl"
            >
              <option value="">Semua Aksi</option>
              <option value="INSERT">INSERT (Pembuatan Data)</option>
              <option value="UPDATE">UPDATE (Perubahan Data)</option>
              <option value="PAYCHECK_PUBLISH">PAYCHECK_PUBLISH</option>
              <option value="PAYCHECK_LOCK">PAYCHECK_LOCK</option>
              <option value="PAYCHECK_CANCEL">PAYCHECK_CANCEL</option>
              <option value="PAYCHECK_REISSUE">PAYCHECK_REISSUE</option>
              <option value="ROLE_ASSIGNMENT_GRANT">ROLE_ASSIGNMENT_GRANT</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-appText-muted mb-1">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-appText-muted mb-1">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl text-xs"
            />
          </div>
        </div>

        {/* Search */}
        <div className="flex items-center gap-2 pt-1 border-t border-gray-100 dark:border-surface-darkElevated">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-appText-muted absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadAuditLogs()}
              placeholder="Cari dalam audit log (alasan, aktor, aksi, entitas)..."
              className="w-full pl-9 pr-3 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl text-xs"
            />
          </div>
          <button
            onClick={loadAuditLogs}
            className="btn-secondary px-3 py-1.5 text-xs font-semibold"
          >
            Cari Log
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2 text-xs">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {/* Table of Audit Logs */}
      <div className="neu-surface overflow-hidden">
        <div className="p-3.5 border-b border-gray-100 dark:border-surface-darkElevated flex items-center justify-between text-xs">
          <span className="font-bold text-appText dark:text-appText-dark">
            Riwayat Log Aktivitas ({logs.length} Rekaman)
          </span>
          <span className="text-[10px] text-appText-muted flex items-center gap-1 font-mono">
            <Clock className="w-3 h-3" /> Waktu Server (UTC/WIB)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-gray-50 dark:bg-surface-darkElevated text-[10px] uppercase font-bold text-appText-muted border-b border-gray-200 dark:border-gray-700">
              <tr>
                <th className="p-3">Waktu (WIB)</th>
                <th className="p-3">Aktor Pelaksana</th>
                <th className="p-3">Aksi</th>
                <th className="p-3">Entitas</th>
                <th className="p-3">Alasan / Catatan Sistem</th>
                <th className="p-3 text-center">Diff Perubahan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
              {logs.map((log) => (
                <tr
                  key={log.id}
                  className="hover:bg-gray-50/50 dark:hover:bg-surface-darkElevated/30 transition-colors"
                >
                  <td className="p-3 font-mono text-[11px] whitespace-nowrap text-appText-muted">
                    {new Date(log.created_at).toLocaleString('id-ID')}
                  </td>
                  <td className="p-3">
                    <div className="font-semibold text-appText dark:text-appText-dark">
                      {log.actor?.full_name || 'Sistem / Service Role'}
                    </div>
                    <div className="text-[10px] text-appText-muted font-mono">
                      {log.actor?.email || '-'}
                    </div>
                  </td>
                  <td className="p-3 whitespace-nowrap font-mono">
                    <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 dark:bg-surface-darkElevated text-appText dark:text-appText-dark">
                      {log.action}
                    </span>
                  </td>
                  <td className="p-3 font-mono text-[11px] text-appText-muted">
                    {log.entity_type}
                  </td>
                  <td className="p-3 max-w-xs truncate text-[11px]" title={log.reason || '-'}>
                    {log.reason || '-'}
                  </td>
                  <td className="p-3 text-center">
                    {(log.before_json || log.after_json) ? (
                      <button
                        onClick={() => setSelectedLog(log)}
                        className="btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                        title="Bandingkan Before & After JSON"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Diff</span>
                      </button>
                    ) : (
                      <span className="text-gray-400 text-[10px]">-</span>
                    )}
                  </td>
                </tr>
              ))}

              {logs.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-appText-muted">
                    Tidak ada log audit yang cocok dengan kriteria pencarian.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Diff Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl animate-scale-in">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-surface-darkElevated">
              <div>
                <h3 className="font-bold text-sm text-appText dark:text-appText-dark flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  <span>Detail Diff Perubahan Data</span>
                </h3>
                <p className="text-[11px] text-appText-muted">
                  Aksi: <span className="font-mono font-bold">{selectedLog.action}</span> pada{' '}
                  <span className="font-mono">{selectedLog.entity_type}</span> ({new Date(selectedLog.created_at).toLocaleString('id-ID')})
                </p>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="p-1 text-appText-muted hover:text-appText rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
              {selectedLog.reason && (
                <div className="p-2.5 bg-gray-50 dark:bg-surface-darkElevated rounded-lg border border-gray-200 dark:border-gray-700">
                  <span className="font-semibold text-appText-muted block text-[10px] uppercase">
                    Alasan / Justifikasi Mutasi:
                  </span>
                  <p className="font-medium mt-0.5">{selectedLog.reason}</p>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="font-bold text-xs uppercase tracking-wider text-appText-muted">
                  Perubahan Field ({diffs.length} field berubah)
                </span>

                {diffs.length > 0 ? (
                  <div className="border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-gray-50 dark:bg-surface-darkElevated text-[10px] uppercase font-bold text-appText-muted border-b border-gray-200 dark:border-gray-700">
                        <tr>
                          <th className="p-2.5">Field</th>
                          <th className="p-2.5">Sebelum (Before)</th>
                          <th className="p-2.5">Sesudah (After)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated font-mono text-[11px]">
                        {diffs.map((d, idx) => (
                          <tr key={idx} className="hover:bg-gray-50/50">
                            <td className="p-2.5 font-bold text-primary">{d.key}</td>
                            <td className="p-2.5 text-feedback-danger bg-feedback-danger/5 break-all">
                              {JSON.stringify(d.oldVal) || '-'}
                            </td>
                            <td className="p-2.5 text-feedback-success bg-feedback-success/5 break-all">
                              {JSON.stringify(d.newVal) || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-4 bg-gray-50 dark:bg-surface-darkElevated rounded-xl text-center text-appText-muted text-[11px]">
                    Tidak ada field diff yang terdeteksi atau rekaman baru (INSERT).
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="p-3 border-t border-gray-100 dark:border-surface-darkElevated flex justify-end">
              <button
                onClick={() => setSelectedLog(null)}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
