import { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Search,
  RefreshCw,
  Plus,
  Eye,
  Edit2,
  Trash2,
  Printer,
  X,
  FileCheck,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { sopService } from '../../services/sopService';
import {
  SOP_CATEGORIES,
  SOP_TARGET_SCOPES,
  type WorkSopRecord,
  type CreateSopPayload,
  type SopCategory,
} from '../../types/sop';
import { SopFormModal } from '../../components/sop/SopFormModal';
import { ModalPortal } from '../../components/common/ModalPortal';
import { Button } from '../../components/ui';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/feedback/EmptyState';
import { CardSkeleton } from '../../components/feedback/LoadingSkeleton';
import { showNativeConfirm, showNativeAlert } from '../../stores/useNativeModalStore';
import { isSuperAdmin } from '../../modules/auth/scopeResolver';

export function SopKerjaPage() {
  const { roles, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  // Role authorization: Admin HR & Super Admin can create/edit/delete SOP
  const canManageSop = useMemo(() => {
    return isSuperAdmin(roles) || roles.some((r) => r.role_code === 'admin_hr');
  }, [roles]);

  const [sops, setSops] = useState<WorkSopRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedScope, setSelectedScope] = useState<string>('all');
  const [selectedInstitution, setSelectedInstitution] = useState<string>('all');

  // Modal states
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingSop, setEditingSop] = useState<WorkSopRecord | null>(null);
  const [detailSop, setDetailSop] = useState<WorkSopRecord | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const data = await sopService.getSopRecords({
        institutionId: selectedInstitution !== 'all' ? selectedInstitution : undefined,
        category: selectedCategory !== 'all' ? selectedCategory : undefined,
        targetScope: selectedScope !== 'all' ? selectedScope : undefined,
        search: searchQuery.trim() || undefined,
      });
      setSops(data);
    } catch (err) {
      console.error('Failed to load SOP records:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedCategory, selectedScope, selectedInstitution, searchQuery]);

  const stats = useMemo(() => sopService.getSopStats(sops), [sops]);

  const handleSave = async (payload: CreateSopPayload) => {
    if (editingSop) {
      await sopService.updateSopRecord(editingSop.id, payload);
    } else {
      await sopService.createSopRecord(payload);
    }
    await loadData();
    setEditingSop(null);
  };

  const handleDelete = async (sop: WorkSopRecord) => {
    const confirmed = await showNativeConfirm(
      isAr
        ? `هل أنت متأكد من حذف إجراء العمل "${sop.title}" (${sop.sop_code})؟`
        : `Apakah Anda yakin ingin menghapus SOP Kerja "${sop.title}" (${sop.sop_code})?`,
      {
        title: isAr ? 'تأكيد الحذف' : 'Hapus Dokumen SOP?',
        confirmText: isAr ? 'نعم، احذف' : 'Ya, Hapus',
        cancelText: isAr ? 'إلغاء' : 'Batal',
        type: 'danger',
      }
    );

    if (confirmed) {
      try {
        await sopService.deleteSopRecord(sop.id);
        await showNativeAlert(
          isAr ? 'تم حذف إجراء العمل بنجاح.' : 'Dokumen SOP Kerja berhasil dihapus.',
          {
            title: isAr ? 'تم الحذف' : 'Berhasil Dihapus',
            type: 'success',
          }
        );
        loadData();
      } catch (err) {
        console.error('Failed to delete SOP:', err);
      }
    }
  };

  const getCategoryLabel = (cat: SopCategory) => {
    const match = SOP_CATEGORIES.find((c) => c.value === cat);
    return isAr ? match?.labelAr || cat : match?.labelId || cat;
  };

  return (
    <div className="space-y-6 w-full pb-16 animate-fadeIn">
      {/* Top Warm Gold Wash Header */}
      <div className="nx-wash-gold -mx-5 px-5 pt-4 pb-6 rounded-b-[28px] md:mx-0 md:rounded-[24px] md:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
              <BookOpen className="w-6 h-6" />
            </div>
            <div className="space-y-1 min-w-0">
              <span className="nx-eyebrow block">
                {isAr ? 'دليل العمل' : 'Pedoman Resmi Operasional'}
              </span>
              <h1 className="nx-display-title">
                {isAr ? 'إجراءات العمل القياسية (SOP)' : 'Standar Operasional Prosedur (SOP) Kerja'}
              </h1>
              <p className="text-sm text-[var(--nx-text-2)] leading-relaxed">
                {isAr
                  ? 'دليل الإجراءات والخطوات المعتمدة لجميع الموظفين بمعهد التبيان'
                  : 'Pedoman standar instruksi kerja, tata tertib operasional, dan alur prosedur untuk seluruh pegawai Ponpes At Tibyan'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            {canManageSop && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingSop(null);
                  setIsFormModalOpen(true);
                }}
              >
                <Plus className="w-4 h-4" />
                <span>{isAr ? 'إضافة إجراء جديد' : 'Terbitkan SOP Baru'}</span>
              </Button>
            )}

            <button
              type="button"
              onClick={loadData}
              className="w-10 h-10 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)] flex items-center justify-center transition-colors cursor-pointer"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* SOP Category Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <div className="text-xs font-medium text-[var(--nx-text-2)]">Total SOP Kerja</div>
          <div className="text-xl font-medium nx-tabular text-[var(--nx-text)] mt-1">
            {stats.totalSop}
          </div>
          <div className="text-[11px] text-[var(--nx-success)] font-medium mt-0.5">
            {stats.activeCount} Aktif
          </div>
        </div>

        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <div className="text-xs font-medium text-[var(--nx-text-2)]">Tahfidz & Akademik</div>
          <div className="text-xl font-medium nx-tabular text-[var(--nx-brand)] mt-1">
            {stats.akademikCount}
          </div>
          <div className="text-[11px] text-[var(--nx-text-3)] mt-0.5">Halaqah Qur`an</div>
        </div>

        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <div className="text-xs font-medium text-[var(--nx-text-2)]">Kepengasuhan</div>
          <div className="text-xl font-medium nx-tabular text-[var(--nx-text)] mt-1">
            {stats.asramaCount}
          </div>
          <div className="text-[11px] text-[var(--nx-text-3)] mt-0.5">Musyrif Asrama</div>
        </div>

        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <div className="text-xs font-medium text-[var(--nx-text-2)]">Administrasi TU</div>
          <div className="text-xl font-medium nx-tabular text-[var(--nx-text)] mt-1">
            {stats.tuCount}
          </div>
          <div className="text-[11px] text-[var(--nx-text-3)] mt-0.5">Pelayanan Santri</div>
        </div>

        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <div className="text-xs font-medium text-[var(--nx-text-2)]">Sarpras & Gedung</div>
          <div className="text-xl font-medium nx-tabular text-[var(--nx-text)] mt-1">
            {stats.sarprasCount}
          </div>
          <div className="text-[11px] text-[var(--nx-text-3)] mt-0.5">Fasilitas Pesantren</div>
        </div>

        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
          <div className="text-xs font-medium text-[var(--nx-text-2)]">Kedisiplinan</div>
          <div className="text-xl font-medium nx-tabular text-[var(--nx-text)] mt-1">
            {stats.kedisiplinanCount}
          </div>
          <div className="text-[11px] text-[var(--nx-text-3)] mt-0.5">Solution P208</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="relative lg:col-span-4">
            <Search className="w-4 h-4 text-[var(--nx-text-3)] pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAr ? 'بحث في إجراءات العمل والكلمات المفتاحية...' : 'Cari judul SOP, kode, atau instruksi...'
              }
              className="w-full ps-10 pe-4 py-2.5 rounded-full text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
            />
          </div>

          <div className="lg:col-span-3">
            <NativeSelect
              value={selectedInstitution}
              onChange={(e) => setSelectedInstitution(e.target.value)}
              className="w-full text-xs"
            >
              <option value="all">{isAr ? 'جميع الفروع' : 'Semua Cabang Pesantren'}</option>
              <option value="11111111-1111-1111-1111-111111111111">Ponpes At Tibyan Ikhwan</option>
              <option value="22222222-2222-2222-2222-222222222222">Ponpes At Tibyan Akhwat</option>
            </NativeSelect>
          </div>

          <div className="lg:col-span-3">
            <NativeSelect
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full text-xs"
            >
              <option value="all">{isAr ? 'جميع التصنيفات' : 'Semua Kategori Prosedur'}</option>
              {SOP_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {isAr ? c.labelAr : c.labelId}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="lg:col-span-2">
            <NativeSelect
              value={selectedScope}
              onChange={(e) => setSelectedScope(e.target.value)}
              className="w-full text-xs"
            >
              <option value="all">{isAr ? 'جميع النطاقات' : 'Semua Cakupan Sasaran'}</option>
              {SOP_TARGET_SCOPES.filter((sc) => sc.value !== 'all').map((sc) => (
                <option key={sc.value} value={sc.value}>
                  {isAr ? sc.labelAr : sc.labelId}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
      </div>

      {/* Transparency Notice */}
      <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-[var(--nx-text)] tracking-tight">
              {isAr ? 'دليل إجراءات العمل المعتمد (SOP)' : 'Direktori SOP Terbuka Seluruh Pegawai'}
            </h2>
            <p className="text-xs text-[var(--nx-text-2)] leading-relaxed">
              {isAr
                ? 'يمكن لجميع موظفي مجمع التبيان الاطلاع على كافة إجراءات العمل والتعليمات التشغيلية وطباعتها.'
                : 'Seluruh pedoman dan standar prosedur operasional di bawah ini dapat dibaca, dipelajari, dan dicetak oleh seluruh staf Ponpes At Tibyan.'}
            </p>
          </div>
        </div>

        {canManageSop && (
          <StatusBadge
            variant="info"
            label={isAr ? 'صلاحية إدارة (Admin HR)' : 'Akses Kelola Admin HR'}
            size="sm"
          />
        )}
      </div>

      {/* SOP Cards Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : sops.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-10 h-10 stroke-[1.5]" />}
          title="Tidak Ditemukan Dokumen SOP"
          description="Tidak ada dokumen SOP Kerja yang cocok dengan kata kunci atau filter yang Anda pilih."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sops.map((sop) => (
            <div
              key={sop.id}
              className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 flex flex-col justify-between space-y-4 hover:border-[var(--nx-hairline-strong)] transition-colors group"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium nx-tabular uppercase tracking-wider bg-[var(--nx-brand-soft)] text-[var(--nx-brand)]">
                    {sop.sop_code} &bull; v{sop.version}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--nx-text-3)] nx-tabular">
                    {sop.effective_date}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-semibold text-[var(--nx-text)] group-hover:text-[var(--nx-brand)] transition-colors line-clamp-2">
                    {sop.title}
                  </h3>
                  <div className="text-xs font-medium text-[var(--nx-brand)] mt-1">
                    {getCategoryLabel(sop.category)}
                  </div>
                </div>

                <p className="text-xs text-[var(--nx-text-2)] line-clamp-3 leading-relaxed">
                  {sop.summary}
                </p>

                {(sop.division_name || sop.position_name || sop.target_employee_name) && (
                  <div className="pt-2.5 border-t border-[var(--nx-hairline)] text-xs text-[var(--nx-text-2)] space-y-0.5">
                    {sop.division_name && (
                      <div>
                        Divisi: <span className="font-semibold text-[var(--nx-text)]">{sop.division_name}</span>
                      </div>
                    )}
                    {sop.position_name && (
                      <div>
                        Jabatan: <span className="font-semibold text-[var(--nx-text)]">{sop.position_name}</span>
                      </div>
                    )}
                    {sop.target_employee_name && (
                      <div>
                        Pegawai:{' '}
                        <span className="font-semibold text-[var(--nx-brand)]">{sop.target_employee_name}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Card Footer Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-[var(--nx-hairline)] gap-2">
                <span className="text-xs font-medium text-[var(--nx-text-2)] flex items-center gap-1.5 nx-tabular">
                  <Layers className="w-3.5 h-3.5 text-[var(--nx-text-3)]" />
                  <span>{sop.steps_json?.length || 0} Langkah Kerja</span>
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDetailSop(sop)}
                    className="h-8 px-3 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-xs font-medium text-[var(--nx-brand)] flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Buka Langkah Kerja Lengkap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Buka SOP</span>
                  </button>

                  {canManageSop && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSop(sop);
                          setIsFormModalOpen(true);
                        }}
                        className="w-8 h-8 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text-2)] hover:text-[var(--nx-brand)] flex items-center justify-center transition-colors cursor-pointer"
                        title="Edit SOP"
                        aria-label="Edit SOP"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(sop)}
                        className="w-8 h-8 rounded-full bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] hover:opacity-80 flex items-center justify-center transition-opacity cursor-pointer"
                        title="Hapus SOP"
                        aria-label="Hapus SOP"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SOP Detail Modal (Langkah-Langkah Kerja Lengkap & Cetak A4) */}
      {detailSop && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn">
            <div className="w-full max-w-3xl rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[92dvh]">
              {/* Mobile drag handle */}
              <div
                className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0"
                aria-hidden="true"
              />

              {/* Modal Header */}
              <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--nx-hairline)] shrink-0 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="nx-tabular text-xs font-semibold text-[var(--nx-brand)] px-2.5 py-0.5 rounded-full bg-[var(--nx-brand-soft)]">
                        {detailSop.sop_code}
                      </span>
                      <span className="text-[11px] text-[var(--nx-text-3)] font-medium nx-tabular">
                        Versi {detailSop.version} &bull; Efektif: {detailSop.effective_date}
                      </span>
                    </div>
                    <h2 className="text-base sm:text-lg font-semibold text-[var(--nx-text)] mt-1">
                      {detailSop.title}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 print:hidden">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="w-9 h-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] flex items-center justify-center transition-colors cursor-pointer"
                    title="Cetak SOP A4"
                    aria-label="Cetak SOP A4"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailSop(null)}
                    className="w-9 h-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="Tutup"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="overflow-y-auto p-5 sm:p-6 space-y-5 flex-1">
                {/* Ringkasan Prosedur */}
                <div className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--nx-text)] flex items-center gap-1.5">
                    <FileCheck className="w-4 h-4 text-[var(--nx-brand)]" />
                    <span>Tujuan & Ruang Lingkup SOP:</span>
                  </div>
                  <p className="text-xs text-[var(--nx-text-2)] leading-relaxed">
                    {detailSop.summary}
                  </p>
                </div>

                {/* Langkah-Langkah Prosedur Kerja */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-[var(--nx-text)] uppercase tracking-wider flex items-center justify-between">
                    <span>Instruksi Teknis Pelaksanaan Prosedur:</span>
                    <span className="text-xs font-medium text-[var(--nx-brand)] nx-tabular">
                      {detailSop.steps_json?.length || 0} Langkah Kerja
                    </span>
                  </h3>

                  <div className="space-y-3">
                    {detailSop.steps_json?.map((st) => (
                      <div
                        key={st.step_number}
                        className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2.5">
                            <span className="w-6 h-6 rounded-full bg-[var(--nx-brand)] text-white text-xs font-medium nx-tabular flex items-center justify-center shrink-0">
                              {st.step_number}
                            </span>
                            <h4 className="text-sm font-semibold text-[var(--nx-text)]">
                              {st.title}
                            </h4>
                          </div>

                          <div className="flex items-center gap-2">
                            {st.pic_role && (
                              <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)]">
                                PIC: {st.pic_role}
                              </span>
                            )}
                            {st.is_mandatory && (
                              <StatusBadge variant="danger" label="Wajib" size="sm" />
                            )}
                          </div>
                        </div>

                        <p className="text-xs text-[var(--nx-text-2)] ps-8.5 leading-relaxed">
                          {st.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Footer Notes */}
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-text-2)] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Diterbitkan oleh: {detailSop.created_by_name || 'Admin HR Yayasan Ponpes At Tibyan'}
                  </span>
                  <span>Standar Mutu & Tata Tertib Pesantren</span>
                </div>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Form Modal (Create / Edit SOP) */}
      <SopFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        onSave={handleSave}
        initialData={editingSop}
        institutionId={activeInstitution?.id}
      />
    </div>
  );
}
