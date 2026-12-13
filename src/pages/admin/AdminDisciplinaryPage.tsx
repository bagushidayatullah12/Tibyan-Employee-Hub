import { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  Download,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  ShieldAlert,
  X,
  Clock,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { disciplinaryService } from '../../services/disciplinaryService';
import { DisciplinaryFormModal } from '../../components/disciplinary/DisciplinaryFormModal';
import { ModalPortal } from '../../components/common/ModalPortal';
import { SectionLoadingState } from '../../components/feedback/LoadingSkeleton';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { showNativeConfirm, showNativeAlert } from '../../stores/useNativeModalStore';
import { getPemutihanDetails, isSpEligibleForPemutihan } from '../../utils/pemutihanUtils';
import { exportToCsv, triggerBrowserDownload } from '../../modules/reports/reportExporter';
import type {
  DisciplinaryRecord,
  DisciplinarySeverity,
  DisciplinaryStatus,
} from '../../types/disciplinary';
import {
  DISCIPLINARY_CATEGORIES,
  DISCIPLINARY_SEVERITIES,
} from '../../types/disciplinary';

export function AdminDisciplinaryPage() {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [records, setRecords] = useState<DisciplinaryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInstitution, setSelectedInstitution] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSeverity, setSelectedSeverity] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  // Modal states
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<DisciplinaryRecord | null>(null);
  const [detailRecord, setDetailRecord] = useState<DisciplinaryRecord | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const data = await disciplinaryService.getDisciplinaryRecords({
        institutionId: selectedInstitution !== 'all' ? selectedInstitution : undefined,
        category: selectedCategory !== 'all' ? selectedCategory : undefined,
        severity: selectedSeverity !== 'all' ? selectedSeverity : undefined,
        status: selectedStatus !== 'all' ? selectedStatus : undefined,
        search: searchQuery.trim() || undefined,
      });
      setRecords(data);
    } catch (err) {
      console.error('Failed to load disciplinary records:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedInstitution, selectedCategory, selectedSeverity, selectedStatus, searchQuery]);

  // KPI Stats
  const stats = useMemo(() => disciplinaryService.getDisciplinaryStats(records), [records]);

  // Handle Delete
  const handleDelete = async (record: DisciplinaryRecord) => {
    const confirmed = await showNativeConfirm(
      isAr
        ? `هل أنت متأكد من حذف سجل مخالفة "${record.title}" للموظف ${record.employee_name}؟ لا يمكن التراجع عن هذا الإجراء.`
        : `Apakah Anda yakin ingin menghapus catatan pelanggaran "${record.title}" untuk pegawai ${record.employee_name}? Tindakan ini bersifat permanen.`,
      {
        title: isAr ? 'تأكيد الحذف' : 'Hapus Catatan Pelanggaran?',
        confirmText: isAr ? 'نعم، احذف' : 'Ya, Hapus',
        cancelText: isAr ? 'إلغاء' : 'Batal',
        type: 'danger',
      }
    );

    if (confirmed) {
      try {
        await disciplinaryService.deleteDisciplinaryRecord(record.id);
        await showNativeAlert(
          isAr ? 'تم حذف السجل التأديبي بنجاح.' : 'Catatan pelanggaran berhasil dihapus.',
          {
            title: isAr ? 'تم الحذف' : 'Berhasil Dihapus',
            type: 'success',
          }
        );
        loadData();
      } catch (err) {
        console.error('Failed to delete record:', err);
        await showNativeAlert(
          isAr ? 'حدث خطأ أثناء محاولة الحذف.' : 'Terjadi kesalahan saat menghapus data.',
          {
            title: isAr ? 'خطأ' : 'Gagal Menghapus',
            type: 'danger',
          }
        );
      }
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (records.length === 0) return;

    const headers = [
      'ID',
      'Nama Pegawai',
      'NIP/Kode',
      'Cabang/Institusi',
      'Tanggal Pelanggaran',
      'Kategori',
      'Tingkat Sanksi',
      'Judul Pelanggaran',
      'Tindakan/Sanksi',
      'Berlaku Mulai',
      'Berlaku Hingga',
      'Status',
      'Tindak Lanjut',
    ];

    const rows: (string | number)[][] = records.map((r) => [
      r.id,
      r.employee_name,
      r.employee_code,
      r.institution_name || '-',
      r.violation_date,
      r.category,
      r.severity,
      r.title || '',
      r.action_taken || '',
      r.valid_from,
      r.valid_until || '-',
      r.status,
      r.follow_up || '',
    ]);

    const csvContent = exportToCsv(headers, rows);
    triggerBrowserDownload(
      csvContent,
      `Rekap_Pelanggaran_Pegawai_${new Date().toISOString().split('T')[0]}.csv`,
      'text/csv'
    );
  };

  const getSeverityBadge = (sev: DisciplinarySeverity) => {
    const found = DISCIPLINARY_SEVERITIES.find((s) => s.value === sev);
    const label = found ? (isAr ? found.labelAr : found.labelId) : sev;

    return (
      <span className="inline-flex items-center text-[11px] font-bold text-[var(--nx-ink)]">
        {label}
      </span>
    );
  };

  const getStatusBadge = (st: DisciplinaryStatus) => {
    switch (st) {
      case 'active':
        return (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
            {isAr ? 'نشط / سار' : 'Aktif / Berlaku'}
          </span>
        );
      case 'resolved':
        return (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
            {isAr ? 'تمت التسوية' : 'Selesai / Terbina'}
          </span>
        );
      case 'appealed':
        return (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
            {isAr ? 'قيد المراجعة' : 'Banding / Klarifikasi'}
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--nx-ink)]">
            <span className="w-1.5 h-1.5 rounded-full border border-[var(--nx-ink)] bg-transparent shrink-0" />
            {isAr ? 'ملغي' : 'Dibatalkan'}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[var(--nx-hairline)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 sm:w-6 sm:h-6 text-[var(--nx-ink)] shrink-0" />
            <div>
              <h1 className="nx-display-title text-[var(--nx-ink)]">
                {isAr ? 'سجل مخالفات الموظفين' : 'Data Pelanggaran Pegawai'}
              </h1>
              <p className="nx-page-subtitle mt-0.5">
                {isAr
                  ? 'متابعة سجلات الانضباط والعقوبات وخطابات الإنذار والتوجيه التأهيلي'
                  : 'Pusat pencatatan pelanggaran disiplin, penerbitan surat peringatan (SP), dan pembinaan pegawai yayasan'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => loadData()}
            className="w-9 h-9 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-center justify-center transition-colors cursor-pointer"
            title={isAr ? 'تحديث البيانات' : 'Muat Ulang Data'}
            aria-label={isAr ? 'تحديث البيانات' : 'Muat Ulang Data'}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={handleExportCSV}
            disabled={records.length === 0}
            className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs sm:text-[13px] font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isAr ? 'تصدير CSV' : 'Ekspor CSV'}</span>
          </button>
          <button
            onClick={() => {
              setEditingRecord(null);
              setIsFormModalOpen(true);
            }}
            className="h-9 px-3.5 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs sm:text-[13px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'تسجيل مخالفة جديدة' : 'Catat Pelanggaran'}</span>
          </button>
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[var(--nx-surface)] rounded-2xl p-4 space-y-1.5 border border-[var(--nx-hairline)]">
          <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block">
            {isAr ? 'إجمالي السجلات' : 'Total Kasus'}
          </span>
          <div className="text-2xl sm:text-3xl font-bold text-[var(--nx-ink)] nx-tabular">
            {stats.total}
          </div>
          <span className="text-[11px] text-[var(--nx-ink)]">
            {isAr ? 'جميع المخالفات المسجلة' : 'Seluruh rekam kedisiplinan'}
          </span>
        </div>

        <div className="bg-[var(--nx-surface)] rounded-2xl p-4 space-y-1.5 border border-[var(--nx-hairline)]">
          <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block">
            {isAr ? 'إنذارات SP النشطة' : 'SP Aktif (SP 1/2/3)'}
          </span>
          <div className="text-2xl sm:text-3xl font-bold text-[var(--nx-ink)] nx-tabular">
            {stats.activeWarnings}
          </div>
          <span className="text-[11px] text-[var(--nx-ink)]">
            {isAr ? 'سارية المفعول حالياً' : 'Dalam masa berlaku sanksi'}
          </span>
        </div>

        <div className="bg-[var(--nx-surface)] rounded-2xl p-4 space-y-1.5 border border-[var(--nx-hairline)]">
          <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block">
            {isAr ? 'التنبيهات الشفهية' : 'Teguran & Pembinaan'}
          </span>
          <div className="text-2xl sm:text-3xl font-bold text-[var(--nx-ink)] nx-tabular">
            {stats.verbalWarnings}
          </div>
          <span className="text-[11px] text-[var(--nx-ink)]">
            {isAr ? 'تنبيهات لسانية وخطية' : 'Teguran lisan & tertulis'}
          </span>
        </div>

        <div className="bg-[var(--nx-surface)] rounded-2xl p-4 space-y-1.5 border border-[var(--nx-hairline)]">
          <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block">
            {isAr ? 'حالات تمت تسويتها' : 'Selesai / Terbina'}
          </span>
          <div className="text-2xl sm:text-3xl font-bold text-[var(--nx-ink)] nx-tabular">
            {stats.resolved}
          </div>
          <span className="text-[11px] text-[var(--nx-ink)]">
            {isAr ? 'تحسن السلوك وانتهاء العقوبة' : 'Telah selesai pembinaan'}
          </span>
        </div>
      </div>

      {/* Filter and Search Controls */}
      <div className="bg-[var(--nx-surface)] p-4 rounded-2xl border border-[var(--nx-hairline)] space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAr
                  ? 'ابحث باسم الموظف، الرقم الوظيفي، أو ملخص المخالفة...'
                  : 'Cari nama pegawai, NIP, judul pelanggaran, atau kronologi...'
              }
              className="w-full ps-10 pe-4 py-2 rounded-full neuo-search-input text-xs text-[var(--nx-ink)]"
            />
          </div>

          {/* Institution Selector */}
          <div className="w-full md:w-56 shrink-0">
            <NativeSelect
              value={selectedInstitution}
              onChange={(e) => setSelectedInstitution(e.target.value)}
              fullWidth
            >
              <option value="all">{isAr ? 'جميع الفروع (بنين وبنات)' : 'Semua Cabang'}</option>
              <option value="11111111-1111-1111-1111-111111111111">Ponpes At Tibyan Ikhwan</option>
              <option value="22222222-2222-2222-2222-222222222222">Ponpes At Tibyan Akhwat</option>
            </NativeSelect>
          </div>
        </div>

        {/* Dropdown Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[var(--nx-ink)] uppercase">
              {isAr ? 'تصنيف المخالفة' : 'Kategori Pelanggaran'}
            </label>
            <NativeSelect
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              fullWidth
            >
              <option value="all">{isAr ? 'جميع التصنيفات' : 'Semua Kategori'}</option>
              {DISCIPLINARY_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {isAr ? c.labelAr : c.labelId}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold text-[var(--nx-ink)] uppercase">
              {isAr ? 'مستوى العقوبة' : 'Tingkat Sanksi'}
            </label>
            <NativeSelect
              value={selectedSeverity}
              onChange={(e) => setSelectedSeverity(e.target.value)}
              fullWidth
            >
              <option value="all">{isAr ? 'جميع مستويات العقوبة' : 'Semua Tingkat Sanksi'}</option>
              {DISCIPLINARY_SEVERITIES.map((s) => (
                <option key={s.value} value={s.value}>
                  {isAr ? s.labelAr : s.labelId}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold text-[var(--nx-ink)] uppercase">
              {isAr ? 'حالة السجل' : 'Status Catatan'}
            </label>
            <NativeSelect
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              fullWidth
            >
              <option value="all">{isAr ? 'جميع الحالات' : 'Semua Status'}</option>
              <option value="active">{isAr ? 'نشط / سار' : 'Aktif / Berlaku'}</option>
              <option value="resolved">{isAr ? 'تمت التسوية' : 'Selesai / Terbina'}</option>
              <option value="appealed">{isAr ? 'قيد المراجعة' : 'Banding / Klarifikasi'}</option>
              <option value="cancelled">{isAr ? 'ملغي' : 'Dibatalkan'}</option>
            </NativeSelect>
          </div>
        </div>
      </div>

      {/* Main Records List / Table */}
      <div className="bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] overflow-hidden">
        {isLoading ? (
          <SectionLoadingState
            label={isAr ? 'جار تحميل سجلات المخالفات...' : 'Memuat data pelanggaran pegawai...'}
            className="border-0 rounded-none"
          />
        ) : records.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <CheckCircle2 className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
            <h3 className="text-sm font-bold text-[var(--nx-ink)]">
              {isAr ? 'لا توجد سجلات مخالفات مطابقة' : 'Tidak Ada Data Pelanggaran'}
            </h3>
            <p className="text-xs text-[var(--nx-ink)] max-w-sm mx-auto">
              {searchQuery || selectedCategory !== 'all' || selectedSeverity !== 'all' || selectedStatus !== 'all'
                ? isAr
                  ? 'لم يتم العثور على سجلات تطابق معايير التصفية المحددة.'
                  : 'Tidak ditemukan catatan pelanggaran yang cocok dengan kriteria filter.'
                : isAr
                  ? 'سجل الموظفين نظيف ولم تسجل أي مخالفات تأديبية حتى الآن.'
                  : 'Belum ada catatan pelanggaran disiplin pegawai yang dicatat.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-ink)] font-bold uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4">{isAr ? 'الموظف' : 'Pegawai'}</th>
                  <th className="py-3 px-3">{isAr ? 'التاريخ' : 'Tanggal'}</th>
                  <th className="py-3 px-3">{isAr ? 'العقوبة / الإجراء' : 'Tingkat Sanksi'}</th>
                  <th className="py-3 px-3">{isAr ? 'المخالفة' : 'Perkara Pelanggaran'}</th>
                  <th className="py-3 px-3">{isAr ? 'ساري حتى' : 'Masa Berlaku'}</th>
                  <th className="py-3 px-3">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-3 px-4 text-end">{isAr ? 'الإجراءات' : 'Aksi'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nx-hairline)]">
                {records.map((record) => (
                  <tr
                    key={record.id}
                    className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                  >
                    {/* Pegawai Info */}
                    <td className="py-3.5 px-4">
                      <div className="space-y-0.5">
                        <div className="font-bold text-[var(--nx-ink)] text-xs flex items-center gap-1.5">
                          <span>{record.employee_name}</span>
                        </div>
                        <div className="text-[11px] text-[var(--nx-ink)] flex items-center gap-2">
                          <span className="font-mono nx-tabular">{record.employee_code}</span>
                          <span>•</span>
                          <span>{record.unit_name || record.institution_name || 'Unit Kerja'}</span>
                        </div>
                      </div>
                    </td>

                    {/* Tanggal Pelanggaran */}
                    <td className="py-3.5 px-3 whitespace-nowrap text-[var(--nx-ink)] font-medium nx-tabular">
                      {record.violation_date}
                    </td>

                    {/* Tingkat Sanksi */}
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      {getSeverityBadge(record.severity)}
                    </td>

                    {/* Judul & Deskripsi Singkat */}
                    <td className="py-3.5 px-3 max-w-xs sm:max-w-md">
                      <div className="space-y-0.5">
                        <div className="font-semibold text-[var(--nx-ink)] line-clamp-1">
                          {record.title}
                        </div>
                        <div className="text-[11px] text-[var(--nx-ink)] line-clamp-1">
                          {record.description}
                        </div>
                      </div>
                    </td>

                    {/* Masa Berlaku & Status Pemutihan SP */}
                    <td className="py-3.5 px-3 whitespace-nowrap text-[11px]">
                      {isSpEligibleForPemutihan(record.severity) ? (
                        (() => {
                          const pemutihan = getPemutihanDetails(record);
                          return (
                            <div className="space-y-1">
                              <span className="text-[var(--nx-ink)] block nx-tabular">
                                s.d. {pemutihan.pemutihanDate}
                              </span>
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] text-[var(--nx-ink)]"
                                title={isAr ? pemutihan.countdownTextAr : pemutihan.countdownTextId}
                              >
                                <Clock className="w-2.5 h-2.5 shrink-0" />
                                <span>{isAr ? pemutihan.countdownTextAr : pemutihan.countdownTextId}</span>
                              </span>
                            </div>
                          );
                        })()
                      ) : record.valid_until ? (
                        <span className="text-[var(--nx-ink)] nx-tabular">s.d. {record.valid_until}</span>
                      ) : (
                        <span className="text-[var(--nx-ink)]">-</span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      {getStatusBadge(record.status)}
                    </td>

                    {/* Action buttons */}
                    <td className="py-3.5 px-4 text-end whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setDetailRecord(record)}
                          className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
                          title={isAr ? 'عرض التفاصيل' : 'Lihat Detail'}
                          aria-label={isAr ? 'عرض التفاصيل' : 'Lihat Detail'}
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            setEditingRecord(record);
                            setIsFormModalOpen(true);
                          }}
                          className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
                          title={isAr ? 'تعديل السجل' : 'Ubah Data'}
                          aria-label={isAr ? 'تعديل السجل' : 'Ubah Data'}
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(record)}
                          className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
                          title={isAr ? 'حذف السجل' : 'Hapus Catatan'}
                          aria-label={isAr ? 'حذف السجل' : 'Hapus Catatan'}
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

      {/* Detail Modal */}
      {detailRecord && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="detail-modal-title"
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
          >
            <div className="rounded-t-[28px] sm:rounded-[24px] w-full max-w-lg bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col animate-scaleIn">
              <div className="px-5 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between shrink-0 bg-[var(--nx-surface)]">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                  <h3 id="detail-modal-title" className="text-sm font-bold text-[var(--nx-ink)]">
                    {isAr ? 'تفاصيل السجل التأديبي' : 'Detail Catatan Pelanggaran'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailRecord(null)}
                  aria-label={isAr ? 'إغلاق' : 'Tutup'}
                  className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
                {/* Employee Info Block */}
                <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase font-bold text-[var(--nx-ink)]">
                      {isAr ? 'الموظف المعني' : 'Pegawai Terkait'}
                    </span>
                    {getStatusBadge(detailRecord.status)}
                  </div>
                  <div className="font-bold text-sm text-[var(--nx-ink)]">
                    {detailRecord.employee_name}
                  </div>
                  <div className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                    {detailRecord.employee_code} • {detailRecord.unit_name || detailRecord.institution_name || 'Yayasan'}
                  </div>
                </div>

                {/* Sanksi & Kategori */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-2xl bg-[var(--nx-field)] space-y-1 border border-[var(--nx-hairline)]">
                    <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase block">
                      {isAr ? 'مستوى العقوبة' : 'Tingkat Sanksi'}
                    </span>
                    <div>{getSeverityBadge(detailRecord.severity)}</div>
                  </div>

                  <div className="p-3 rounded-2xl bg-[var(--nx-field)] space-y-1 border border-[var(--nx-hairline)]">
                    <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase block">
                      {isAr ? 'تاريخ الواقعة' : 'Tanggal Pelanggaran'}
                    </span>
                    <div className="font-semibold text-[var(--nx-ink)] nx-tabular">
                      {detailRecord.violation_date}
                    </div>
                  </div>
                </div>

                {/* Judul & Kronologi */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase">
                    {isAr ? 'عنوان المخالفة' : 'Perkara Pelanggaran'}
                  </span>
                  <div className="font-bold text-sm text-[var(--nx-ink)]">
                    {detailRecord.title}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase">
                    {isAr ? 'وصف الواقعة والملابسات' : 'Kronologi Kejadian'}
                  </span>
                  <div className="p-3 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] leading-relaxed whitespace-pre-wrap">
                    {detailRecord.description}
                  </div>
                </div>

                {detailRecord.action_taken && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase">
                      {isAr ? 'الإجراء المتخذ' : 'Tindakan yang Diberikan'}
                    </span>
                    <div className="p-3 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] leading-relaxed">
                      {detailRecord.action_taken}
                    </div>
                  </div>
                )}

                {/* Masa Berlaku */}
                <div className="grid grid-cols-2 gap-3 text-[11px]">
                  <div>
                    <span className="text-[var(--nx-ink)] block">{isAr ? 'ساري من' : 'Berlaku Sejak'}:</span>
                    <span className="font-semibold text-[var(--nx-ink)] nx-tabular">{detailRecord.valid_from}</span>
                  </div>
                  <div>
                    <span className="text-[var(--nx-ink)] block">{isAr ? 'ساري حتى' : 'Berlaku Hingga'}:</span>
                    <span className="font-semibold text-[var(--nx-ink)] nx-tabular">{detailRecord.valid_until || '-'}</span>
                  </div>
                </div>

                {/* Kotak Informasi Khusus Pemutihan SP 1 & SP 2 */}
                {isSpEligibleForPemutihan(detailRecord.severity) && (() => {
                  const pemutihan = getPemutihanDetails(detailRecord);
                  return (
                    <div className="p-3.5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] space-y-2.5">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[11px] font-bold text-[var(--nx-ink)] flex items-center gap-1.5">
                          <Clock className="w-4 h-4 shrink-0" />
                          <span>{isAr ? 'حساب فترة التبييض (6 أشهر):' : 'Status & Masa Pemutihan (6 Bulan):'}</span>
                        </span>
                        <span className="text-[11px] font-bold text-[var(--nx-ink)]">
                          {isAr ? pemutihan.statusBadge.labelAr : pemutihan.statusBadge.labelId}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-[var(--nx-ink)] block text-[11px] uppercase font-bold">
                            {isAr ? 'تاريخ صدور الإنذار' : 'Tanggal Diterbitkan SP'}
                          </span>
                          <span className="font-semibold text-[var(--nx-ink)] nx-tabular">{pemutihan.issueDate}</span>
                        </div>
                        <div>
                          <span className="text-[var(--nx-ink)] block text-[11px] uppercase font-bold">
                            {isAr ? 'تاريخ استحقاق التبييض' : 'Target Tanggal Pemutihan'}
                          </span>
                          <span className="font-semibold text-[var(--nx-ink)] nx-tabular">{pemutihan.pemutihanDate}</span>
                        </div>
                      </div>

                      {/* Progress bar masa pemutihan */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-[var(--nx-ink)]">
                          <span>{isAr ? 'نسبة انقضاء فترة المراقبة:' : 'Progres Masa Berlaku Sanksi:'}</span>
                          <span className="font-mono font-bold text-[var(--nx-ink)] nx-tabular">{pemutihan.progressPercent}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[var(--nx-surface-soft)] overflow-hidden">
                          <div
                            className="h-full transition-all duration-300 bg-[var(--nx-ink)]"
                            style={{ width: `${pemutihan.progressPercent}%` }}
                          />
                        </div>
                      </div>

                      <div className="text-[11px] font-semibold text-[var(--nx-ink)] pt-0.5">
                        <span className="text-[var(--nx-ink)] font-normal">{isAr ? 'الوقت المتبقي حتى التبييض: ' : 'Sisa Waktu Hingga Pemutihan: '}</span>
                        <span className="text-[var(--nx-ink)] font-bold">
                          {isAr ? pemutihan.countdownTextAr : pemutihan.countdownTextId}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {detailRecord.follow_up && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase">
                      {isAr ? 'ملاحظات المتابعة والتأهيل' : 'Tindak Lanjut & Catatan Pembinaan'}
                    </span>
                    <div className="p-3 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] leading-relaxed">
                      {detailRecord.follow_up}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-[var(--nx-hairline)] bg-[var(--nx-surface)] flex justify-end">
                <button
                  type="button"
                  onClick={() => setDetailRecord(null)}
                  className="h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  {isAr ? 'إغلاق' : 'Tutup'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Form Modal (Create / Edit) */}
      <DisciplinaryFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingRecord(null);
        }}
        onSuccess={() => {
          loadData();
        }}
        initialData={editingRecord}
        institutionId={selectedInstitution !== 'all' ? selectedInstitution : undefined}
      />
    </div>
  );
}
