import { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  Download,
  Eye,
  Edit2,
  Trash2,
  Target,
  X,
  Award,
  Printer,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { kpiService } from '../../services/kpiService';
import { KpiFormModal } from '../../components/kpi/KpiFormModal';
import { ModalPortal } from '../../components/common/ModalPortal';
import { SectionLoadingState } from '../../components/feedback/LoadingSkeleton';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { showNativeConfirm, showNativeAlert } from '../../stores/useNativeModalStore';
import { exportToCsv, triggerBrowserDownload } from '../../modules/reports/reportExporter';
import type { EmployeeKpiRecord, CreateKpiPayload } from '../../types/kpi';

export function AdminKpiPage() {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [records, setRecords] = useState<EmployeeKpiRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInstitution, setSelectedInstitution] = useState<string>('all');
  const [selectedGrade, setSelectedGrade] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  // Modal states
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<EmployeeKpiRecord | null>(null);
  const [detailRecord, setDetailRecord] = useState<EmployeeKpiRecord | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const data = await kpiService.getKpiRecords({
        institutionId: selectedInstitution !== 'all' ? selectedInstitution : undefined,
        grade: selectedGrade !== 'all' ? selectedGrade : undefined,
        status: selectedStatus !== 'all' ? selectedStatus : undefined,
        search: searchQuery.trim() || undefined,
      });
      setRecords(data);
    } catch (err) {
      console.error('Failed to load KPI records:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedInstitution, selectedGrade, selectedStatus, searchQuery]);

  const stats = useMemo(() => kpiService.getKpiStats(records), [records]);

  const handleSave = async (payload: CreateKpiPayload) => {
    if (editingRecord) {
      await kpiService.updateKpiRecord(editingRecord.id, payload);
    } else {
      await kpiService.createKpiRecord(payload);
    }
    await loadData();
    setEditingRecord(null);
  };

  const handleDelete = async (record: EmployeeKpiRecord) => {
    const confirmed = await showNativeConfirm(
      isAr
        ? `هل أنت متأكد من حذف تقييم مؤشرات الأداء للموظف ${record.employee_name}؟`
        : `Apakah Anda yakin ingin menghapus data KPI pegawai ${record.employee_name} untuk periode ${record.period_name}?`,
      {
        title: isAr ? 'تأكيد الحذف' : 'Hapus Data KPI?',
        confirmText: isAr ? 'نعم، احذف' : 'Ya, Hapus',
        cancelText: isAr ? 'إلغاء' : 'Batal',
        type: 'danger',
      }
    );

    if (confirmed) {
      try {
        await kpiService.deleteKpiRecord(record.id);
        await showNativeAlert(
          isAr ? 'تم حذف سجل مؤشرات الأداء بنجاح.' : 'Data KPI pegawai berhasil dihapus.',
          {
            title: isAr ? 'تم الحذف' : 'Berhasil Dihapus',
            type: 'success',
          }
        );
        loadData();
      } catch (err) {
        console.error('Failed to delete KPI record:', err);
      }
    }
  };

  const handleExportCSV = () => {
    if (records.length === 0) return;
    const headers = ['ID', 'Nama Pegawai', 'NIP/NIK', 'Divisi', 'Jabatan', 'Periode', 'Total Skor', 'Predikat', 'Status'];
    const rows: (string | number)[][] = records.map((r) => [
      r.id,
      r.employee_name,
      r.employee_code,
      r.division_name || '-',
      r.position_name || '-',
      r.period_name,
      r.total_score,
      r.grade,
      r.status,
    ]);

    const csvContent = exportToCsv(headers, rows);
    triggerBrowserDownload(
      csvContent,
      `rekap_kpi_pegawai_${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv'
    );
  };

  const getGradeBadge = (grade: string) => {
    switch (grade) {
      case 'A':
        return 'text-[var(--nx-ink)]';
      case 'B':
        return 'text-[var(--nx-ink)]';
      case 'C':
        return 'text-[var(--nx-ink)]';
      case 'D':
        return 'text-[var(--nx-ink)]';
      default:
        return 'text-[var(--nx-ink)]';
    }
  };

  return (
    <div className="space-y-5 w-full">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--nx-hairline)]">
        <div className="flex items-center gap-3">
          <Target className="w-5 h-5 sm:w-6 sm:h-6 text-[var(--nx-ink)] shrink-0" />
          <div>
            <h1 className="nx-display-title text-[var(--nx-ink)]">
              {isAr ? 'مؤشرات الأداء الرئيسية للموظفين (KPI)' : 'Key Performance Indicators (KPI) Pegawai'}
            </h1>
            <p className="nx-page-subtitle mt-0.5">
              {isAr
                ? 'إدارة وتقييم مؤشرات الأداء الفردية للموظفين لفرعي الإخوان والأخوات'
                : 'Pengelolaan target indikator capaian, pembobotan, dan evaluasi berkala pegawai Ponpes At Tibyan'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => {
              setEditingRecord(null);
              setIsFormModalOpen(true);
            }}
            className="h-9 px-3.5 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs sm:text-[13px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'إضافة تقييم جديد' : 'Tetapkan KPI Baru'}</span>
          </button>
          <button
            onClick={handleExportCSV}
            disabled={records.length === 0}
            className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs sm:text-[13px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            title="Ekspor CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </button>
          <button
            onClick={loadData}
            className="w-9 h-9 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] flex items-center justify-center text-[var(--nx-ink)] transition-colors cursor-pointer"
            title="Muat Ulang"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider">Total Pegawai Terdata</div>
          <div className="text-xl sm:text-2xl font-bold font-mono nx-tabular text-[var(--nx-ink)] mt-1">
            {stats.totalRecords}
          </div>
          <div className="text-[11px] text-[var(--nx-ink)]">Sesi Evaluasi Aktif</div>
        </div>

        <div className="bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider">Rata-rata Skor KPI</div>
          <div className="text-xl sm:text-2xl font-bold font-mono nx-tabular text-[var(--nx-ink)] mt-1">
            {stats.averageScore}
          </div>
          <div className="text-[11px] text-[var(--nx-ink)]">Skala 0 - 100</div>
        </div>

        <div className="bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider">Predikat A & B</div>
          <div className="text-xl sm:text-2xl font-bold font-mono nx-tabular text-[var(--nx-ink)] mt-1">
            {stats.gradeA + stats.gradeB}
          </div>
          <div className="text-[10px] text-[var(--nx-ink)]">Kinerja Memuaskan</div>
        </div>

        <div className="bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider">Predikat C, D, E</div>
          <div className="text-xl sm:text-2xl font-bold font-mono nx-tabular text-[var(--nx-ink)] mt-1">
            {stats.gradeC + stats.gradeD + stats.gradeE}
          </div>
          <div className="text-[10px] text-[var(--nx-ink)]">Perlu Pembinaan</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--nx-ink)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'بحث بالاسم، الرقم، أو الوظيفة...' : 'Cari nama, NIP, atau jabatan...'}
              className="w-full ps-9 pe-4 py-2 rounded-full text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-focus)]"
            />
          </div>

          <div>
            <NativeSelect
              value={selectedInstitution}
              onChange={(e) => setSelectedInstitution(e.target.value)}
              className="w-full text-xs"
            >
              <option value="all">Semua Cabang Pesantren</option>
              <option value="11111111-1111-1111-1111-111111111111">Ponpes At Tibyan Ikhwan</option>
              <option value="22222222-2222-2222-2222-222222222222">Ponpes At Tibyan Akhwat</option>
            </NativeSelect>
          </div>

          <div>
            <NativeSelect
              value={selectedGrade}
              onChange={(e) => setSelectedGrade(e.target.value)}
              className="w-full text-xs"
            >
              <option value="all">Semua Predikat (A - E)</option>
              <option value="A">Predikat A (Sangat Baik: 90 - 100)</option>
              <option value="B">Predikat B (Baik: 80 - 89.9)</option>
              <option value="C">Predikat C (Cukup: 70 - 79.9)</option>
              <option value="D">Predikat D (Kurang: 60 - 69.9)</option>
              <option value="E">Predikat E (Sangat Kurang: &lt; 60)</option>
            </NativeSelect>
          </div>

          <div>
            <NativeSelect
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full text-xs"
            >
              <option value="all">Semua Status Evaluasi</option>
              <option value="evaluated">Sudah Dievaluasi</option>
              <option value="active">Target Aktif</option>
              <option value="finalized">Final / Terkunci</option>
              <option value="draft">Draft</option>
            </NativeSelect>
          </div>
        </div>
      </div>

      {/* Main Records List / Table */}
      <div className="bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] overflow-hidden">
        {isLoading ? (
          <SectionLoadingState
            label="Memuat data KPI pegawai..."
            className="border-0 rounded-none"
          />
        ) : records.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Target className="w-10 h-10 text-[var(--nx-ink)] mx-auto" />
            <h3 className="text-sm font-bold text-[var(--nx-ink)]">
              Belum Ada Data KPI
            </h3>
            <p className="text-xs text-[var(--nx-ink)] max-w-sm mx-auto">
              Tidak ditemukan data KPI untuk kriteria filter yang dipilih. Klik tombol "+ Tetapkan KPI Baru" untuk memulai.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs text-[var(--nx-ink)]">
              <thead className="bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] text-[var(--nx-ink)] text-[11px] font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-3.5 sm:px-4">{isAr ? 'الموظف' : 'Pegawai'}</th>
                  <th className="p-3.5 hidden md:table-cell">{isAr ? 'الوظيفة والقسم' : 'Jabatan & Unit'}</th>
                  <th className="p-3.5">{isAr ? 'الفترة' : 'Periode'}</th>
                  <th className="p-3.5 text-center">{isAr ? 'الدرجة النهائية' : 'Skor Akhir'}</th>
                  <th className="p-3.5 text-center">{isAr ? 'التقدير' : 'Predikat'}</th>
                  <th className="p-3.5 text-end">{isAr ? 'الإجراء' : 'Aksi'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nx-hairline)]">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                    <td className="p-3.5 sm:px-4">
                      <div className="font-bold text-xs sm:text-sm text-[var(--nx-ink)]">
                        {r.employee_name}
                      </div>
                      <div className="text-[11px] font-mono nx-tabular text-[var(--nx-ink)]">
                        {r.employee_code}
                      </div>
                    </td>

                    <td className="p-3.5 hidden md:table-cell">
                      <div className="font-semibold text-xs text-[var(--nx-ink)]">{r.position_name || '-'}</div>
                      <div className="text-[11px] text-[var(--nx-ink)]">
                        {r.unit_name || r.division_name || '-'}
                      </div>
                    </td>

                    <td className="p-3.5">
                      <div className="font-semibold text-xs text-[var(--nx-ink)]">{r.period_name}</div>
                      <div className="text-[10px] text-[var(--nx-ink)] font-mono nx-tabular">
                        {r.period_start} s/d {r.period_end}
                      </div>
                    </td>

                    <td className="p-3.5 text-center font-bold font-mono nx-tabular text-sm text-[var(--nx-ink)]">
                      {r.total_score}
                    </td>

                    <td className="p-3.5 text-center">
                      <span className={`inline-block text-xs font-bold nx-tabular ${getGradeBadge(r.grade)}`}>
                        {r.grade}
                      </span>
                    </td>

                    <td className="p-3.5 text-end">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setDetailRecord(r)}
                          className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
                          title="Lihat Detail Indikator"
                          aria-label="Lihat Detail Indikator"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            setEditingRecord(r);
                            setIsFormModalOpen(true);
                          }}
                          className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
                          title="Edit KPI"
                          aria-label="Edit KPI"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(r)}
                          className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
                          title="Hapus KPI"
                          aria-label="Hapus KPI"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* KPI Detail Modal */}
      {detailRecord && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn">
            <div className="rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] w-full max-w-2xl my-0 sm:my-6 overflow-hidden flex flex-col max-h-[90dvh] animate-scaleIn">
              <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[var(--nx-hairline)] shrink-0 bg-[var(--nx-surface)]">
                <div className="flex items-center gap-2.5">
                  <Award className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                  <div>
                    <h2 className="text-base font-bold text-[var(--nx-ink)]">
                      Rincian Indikator Capaian KPI
                    </h2>
                    <p className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                      {detailRecord.employee_name} ({detailRecord.employee_code})
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => window.print()}
                    className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
                    title="Cetak A4"
                    aria-label="Cetak A4"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setDetailRecord(null)}
                    aria-label="Tutup"
                    className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="overflow-y-auto p-4 sm:p-6 space-y-4 flex-1">
                {/* Score Banner */}
                <div className="p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-between">
                  <div>
                    <span className="text-[11px] uppercase font-bold tracking-wider text-[var(--nx-ink)]">
                      {detailRecord.period_name}
                    </span>
                    <h3 className="text-sm font-bold text-[var(--nx-ink)] mt-1.5">
                      {detailRecord.position_name || 'Pegawai Ponpes'} &bull; {detailRecord.unit_name || detailRecord.division_name}
                    </h3>
                    <p className="text-xs text-[var(--nx-ink)] mt-0.5">
                      Penilai: {detailRecord.evaluator_name || 'Admin HR At Tibyan'}
                    </p>
                  </div>

                  <div className="text-end">
                    <div className="text-2xl font-bold font-mono nx-tabular text-[var(--nx-ink)]">
                      {detailRecord.total_score}
                    </div>
                    <div className="text-xs font-bold text-[var(--nx-ink)]">
                      Predikat {detailRecord.grade}
                    </div>
                  </div>
                </div>

                {/* Indikator List */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-[var(--nx-ink)] uppercase tracking-wider">
                    Daftar Indikator KPI
                  </h4>

                  <div className="space-y-2.5">
                    {detailRecord.indicators_json?.map((ind, idx) => (
                      <div key={ind.id || idx} className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold text-[var(--nx-ink)] uppercase tracking-wider block">
                              Indikator #{idx + 1} &bull; Bobot {ind.weight}%
                            </span>
                            <div className="text-xs font-bold text-[var(--nx-ink)] mt-0.5">
                              {ind.title}
                            </div>
                          </div>
                          <div className="text-end shrink-0">
                            <span className="text-xs font-bold font-mono nx-tabular text-[var(--nx-ink)]">
                              {ind.score}/100
                            </span>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] text-[var(--nx-ink)] font-mono nx-tabular">
                            <span>Realisasi: {ind.actual_value} {ind.unit}</span>
                            <span>Target: {ind.target_value} {ind.unit}</span>
                          </div>
                          <div className="w-full bg-[var(--nx-surface-soft)] rounded-full h-1.5 overflow-hidden">
                            <div
                              className="bg-[var(--nx-ink)] h-1.5 rounded-full"
                              style={{ width: `${Math.min(100, (ind.actual_value / (ind.target_value || 1)) * 100)}%` }}
                            />
                          </div>
                        </div>

                        {ind.notes && (
                          <p className="text-[11px] text-[var(--nx-ink)] italic">
                            Catatan: {ind.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Summary Notes */}
                {detailRecord.summary_notes && (
                  <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs space-y-1">
                    <span className="font-bold text-[var(--nx-ink)]">Catatan Evaluator:</span>
                    <p className="text-[var(--nx-ink)]">{detailRecord.summary_notes}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Form Modal (Create / Edit) */}
      <KpiFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        onSave={handleSave}
        initialData={editingRecord}
        institutionId={selectedInstitution !== 'all' ? selectedInstitution : undefined}
      />
    </div>
  );
}
