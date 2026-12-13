import { useState, useEffect, useTransition } from 'react';
import {
  FileText,
  Upload,
  ShieldCheck,
  Clock,
  XCircle,
  Download,
  Search,
  RefreshCw,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { documentService } from '../../modules/documents/documentService';
import type { EmployeeDocument, DocumentCategory } from '../../types/document';
import { DocumentUploadModal } from '../../components/documents/DocumentUploadModal';
import { OfficialLetterSection } from '../../components/documents/OfficialLetterSection';
import { Button, NativeSelect } from '../../components/ui';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/feedback/EmptyState';
import { CardSkeleton } from '../../components/feedback/LoadingSkeleton';
import { showNativeAlert } from '../../stores/useNativeModalStore';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';

export function EmployeeDocumentsPage() {
  const { locale } = useUIStore();
  const { profile } = useAuthStore();
  const isAr = locale === 'ar';
  const [, startTransition] = useTransition();

  const [documents, setDocuments] = useState<EmployeeDocument[]>([]);
  const [categories, setCategories] = useState<DocumentCategory[]>([]);
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [activeDownloadId, setActiveDownloadId] = useState<string | null>(null);

  const fallbackCategories: DocumentCategory[] = [
    { id: 'cat-1', code: 'ktp_kk', name: 'KTP & Kartu Keluarga', is_required: true, has_expiry: false, default_expiry_reminder_days: 0, allowed_mime_types: ['application/pdf'], max_size_bytes: 5242880 },
    { id: 'cat-2', code: 'ijazah', name: 'Ijazah & Transkrip', is_required: true, has_expiry: false, default_expiry_reminder_days: 0, allowed_mime_types: ['application/pdf'], max_size_bytes: 5242880 },
    { id: 'cat-3', code: 'sertifikat_syahadah', name: 'Sertifikat & Syahadah', is_required: false, has_expiry: false, default_expiry_reminder_days: 0, allowed_mime_types: ['application/pdf'], max_size_bytes: 5242880 },
    { id: 'cat-4', code: 'sk_pengangkatan', name: 'Surat Keputusan (SK)', is_required: false, has_expiry: true, default_expiry_reminder_days: 30, allowed_mime_types: ['application/pdf'], max_size_bytes: 5242880 },
    { id: 'cat-5', code: 'surat_sehat', name: 'Surat Keterangan Sehat', is_required: false, has_expiry: true, default_expiry_reminder_days: 30, allowed_mime_types: ['application/pdf'], max_size_bytes: 5242880 },
    { id: 'cat-6', code: 'kontrak_kerja', name: 'Kontrak Kerja', is_required: false, has_expiry: true, default_expiry_reminder_days: 90, allowed_mime_types: ['application/pdf'], max_size_bytes: 5242880 },
  ];

  const loadData = async () => {
    setIsLoading(true);
    try {
      const matchedEmp = getStoredEmployees().find(
        (e) =>
          (profile?.employee_id && e.id === profile.employee_id) ||
          (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
          (profile?.full_name && e.full_name?.toLowerCase() === profile.full_name.toLowerCase())
      );
      const effectiveEmployeeId = profile?.employee_id || matchedEmp?.id;

      const [cats, docs] = await Promise.allSettled([
        documentService.getCategories(),
        documentService.getDocuments({ employeeId: effectiveEmployeeId }),
      ]);

      if (cats.status === 'fulfilled' && cats.value.length > 0) {
        setCategories(cats.value);
      } else {
        setCategories(fallbackCategories);
      }

      if (docs.status === 'fulfilled') {
        setDocuments(docs.value || []);
      } else {
        setDocuments([]);
      }
    } catch {
      setCategories(fallbackCategories);
      setDocuments([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [profile?.employee_id, profile?.email]);

  const handleDownload = async (doc: EmployeeDocument) => {
    try {
      setActiveDownloadId(doc.id);
      const url = await documentService.createSignedUrl(
        doc.file_path,
        60,
        doc.id,
        profile?.id
      );
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      showNativeAlert(err instanceof Error ? err.message : 'Gagal membuka berkas dokumen.', {
        type: 'danger',
        title: isAr ? 'خطأ في فتح الملف' : 'Gagal Membuka Berkas',
      });
    } finally {
      setActiveDownloadId(null);
    }
  };

  // Filtered documents
  const filteredDocuments = documents.filter((doc) => {
    const matchCategory =
      selectedCategory === 'all' || doc.category_code === selectedCategory;
    const matchStatus =
      selectedStatus === 'all' || doc.verification_status === selectedStatus;
    const matchSearch =
      searchQuery === '' ||
      doc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doc.file_name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCategory && matchStatus && matchSearch;
  });

  // Metrics
  const totalCount = documents.length;
  const verifiedCount = documents.filter((d) => d.verification_status === 'verified').length;
  const pendingCount = documents.filter((d) => d.verification_status === 'pending').length;
  const rejectedCount = documents.filter((d) => d.verification_status === 'rejected').length;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Warm Gold Wash Band */}
      <div className="nx-wash-gold -mx-5 px-5 pt-4 pb-6 rounded-b-[28px] md:mx-0 md:rounded-[24px] md:p-6 space-y-5">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <span className="nx-eyebrow block text-[var(--nx-ink)] opacity-75">
              {isAr ? 'أرشيف الوثائق الرسمية' : 'Arsip Pribadi & Kepatuhan HR'}
            </span>
            <h1 className="nx-display-title text-[var(--nx-ink)]">
              {isAr ? 'مركز وثائق الموظف' : 'Pusat Dokumen Pegawai'}
            </h1>
            <p className="nx-page-subtitle">
              {isAr
                ? 'تخزين آمن وخاص للمستندات والشهادات الرسمية'
                : 'Penyimpanan berkas private, terenkripsi, dan sesuai kepatuhan HR'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadData()}
              className="w-9 h-9 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] flex items-center justify-center transition-colors cursor-pointer"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className="w-4 h-4 text-[var(--nx-ink)]" />
            </button>
            <Button type="button" size="sm" onClick={() => setIsUploadOpen(true)}>
              <Upload />
              <span>{isAr ? 'رفع وثيقة جديدة' : 'Unggah Dokumen'}</span>
            </Button>
          </div>
        </div>

        {/* Metrics Row (Responsive 2-col to 4-col) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--nx-ink)] font-medium">
              <span>{isAr ? 'إجمالي الملفات' : 'Total Berkas'}</span>
              <FileText className="w-4 h-4 text-[var(--nx-ink)]" />
            </div>
            <p className="text-2xl font-medium tracking-tight text-[var(--nx-ink)] nx-tabular">
              {totalCount}
            </p>
          </div>

          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--nx-ink)] font-medium">
              <span>{isAr ? 'تم التحقق' : 'Terverifikasi'}</span>
              <ShieldCheck className="w-4 h-4 text-[var(--nx-ink)]" />
            </div>
            <p className="text-2xl font-medium tracking-tight text-[var(--nx-ink)] nx-tabular">
              {verifiedCount}
            </p>
          </div>

          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--nx-ink)] font-medium">
              <span>{isAr ? 'قيد المراجعة' : 'Menunggu'}</span>
              <Clock className="w-4 h-4 text-[var(--nx-ink)]" />
            </div>
            <p className="text-2xl font-medium tracking-tight text-[var(--nx-ink)] nx-tabular">
              {pendingCount}
            </p>
          </div>

          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--nx-ink)] font-medium">
              <span>{isAr ? 'مرفوض' : 'Ditolak'}</span>
              <XCircle className="w-4 h-4 text-[var(--nx-ink)]" />
            </div>
            <p className="text-2xl font-medium tracking-tight text-[var(--nx-ink)] nx-tabular">
              {rejectedCount}
            </p>
          </div>
        </div>
      </div>

      {/* Search and Filter Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              startTransition(() => setSearchQuery(val));
            }}
            placeholder={isAr ? 'بحث عن وثيقة...' : 'Cari judul dokumen atau nama berkas...'}
            className="w-full ps-10 pe-4 py-2.5 text-sm neuo-search-input text-[var(--nx-ink)]"
          />
        </div>

        <div className="flex items-center gap-2">
          <NativeSelect
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="w-44"
            aria-label="Filter Kategori"
          >
            <option value="all">{isAr ? 'جميع الفئات' : 'Semua Kategori'}</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </NativeSelect>

          <NativeSelect
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="w-40"
            aria-label="Filter Status"
          >
            <option value="all">{isAr ? 'جميع الحالات' : 'Semua Status'}</option>
            <option value="verified">{isAr ? 'تم التحقق' : 'Terverifikasi'}</option>
            <option value="pending">{isAr ? 'Menunggu Verifikasi' : 'Menunggu'}</option>
            <option value="rejected">{isAr ? 'مرفوض' : 'Ditolak'}</option>
            <option value="expired">{isAr ? 'منتهي' : 'Kedaluwarsa'}</option>
          </NativeSelect>
        </div>
      </div>

      {/* Documents List */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : filteredDocuments.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-6 h-6 text-[var(--nx-ink)]" />}
          title={isAr ? 'لا توجد وثائق مطابقة' : 'Belum Ada Dokumen'}
          description={
            isAr
              ? 'لم يتم العثور على أي ملفات في هذا القسم'
              : 'Silakan unggah dokumen identitas, ijazah, atau sertifikat Anda untuk melengkapi berkas kepegawaian.'
          }
          action={{
            label: isAr ? 'رفع أول وثيقة' : 'Unggah Sekarang',
            onClick: () => setIsUploadOpen(true),
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredDocuments.map((doc) => {
            const isVerified = doc.verification_status === 'verified';
            const isRejected = doc.verification_status === 'rejected';
            const isPending = doc.verification_status === 'pending';
            const isExpired = doc.verification_status === 'expired';

            return (
              <div
                key={doc.id}
                className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-3.5 flex flex-col justify-between transition-colors hover:border-[var(--nx-hairline-strong)]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0">
                      <FileText className="w-5 h-5 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="text-[11px] font-medium text-[var(--nx-ink)] uppercase tracking-[0.04em] block">
                          {doc.category_code}
                        </span>
                        <h3 className="text-sm font-semibold text-[var(--nx-ink)] leading-snug truncate">
                          {doc.title}
                        </h3>
                        <p className="text-xs text-[var(--nx-ink)] truncate max-w-[220px] mt-0.5 nx-tabular">
                          {doc.file_name} • {(doc.size_bytes / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                    </div>

                    {/* Status Badge */}
                    <div className="shrink-0">
                      {isVerified && (
                        <StatusBadge
                          variant="success"
                          label={isAr ? 'موثق' : 'Terverifikasi'}
                          size="sm"
                        />
                      )}
                      {isPending && (
                        <StatusBadge
                          variant="warning"
                          label={isAr ? 'قيد المراجعة' : 'Menunggu'}
                          size="sm"
                        />
                      )}
                      {isRejected && (
                        <StatusBadge
                          variant="danger"
                          label={isAr ? 'مرفوض' : 'Ditolak'}
                          size="sm"
                        />
                      )}
                      {isExpired && (
                        <StatusBadge
                          variant="neutral"
                          label={isAr ? 'منتهي' : 'Kedaluwarsa'}
                          size="sm"
                        />
                      )}
                    </div>
                  </div>

                  {/* Rejection notice box */}
                  {isRejected && doc.rejection_reason && (
                    <div className="p-3 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-xs space-y-1">
                      <div className="font-semibold flex items-center gap-1.5 text-[var(--nx-ink)]">
                        <XCircle className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                        <span>Alasan Penolakan:</span>
                      </div>
                      <p className="text-[var(--nx-ink)] leading-relaxed">{doc.rejection_reason}</p>
                    </div>
                  )}
                </div>

                {/* Footer and Actions */}
                <div className="flex items-center justify-between pt-3 border-t border-[var(--nx-hairline)] text-xs">
                  <span className="text-xs text-[var(--nx-ink)] nx-tabular">
                    {new Date(doc.created_at).toLocaleDateString('id-ID')}
                  </span>

                  <div className="flex items-center gap-2">
                    {isRejected && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setIsUploadOpen(true)}
                        className="text-[var(--nx-ink)] hover:bg-[var(--nx-field)]"
                      >
                        Unggah Ulang
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => handleDownload(doc)}
                      disabled={activeDownloadId === doc.id}
                      className="text-[var(--nx-ink)]"
                      title="Unduh Dokumen Resmi"
                      aria-label="Unduh Dokumen Resmi"
                    >
                      {activeDownloadId === doc.id ? (
                        <span className="w-3.5 h-3.5 border-2 border-[var(--nx-ink)] border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Download />
                      )}
                      <span>{isAr ? 'تحميل' : 'Lihat'}</span>
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Official Letters Request & QR Download */}
      <OfficialLetterSection mode="employee" />

      {/* Upload Modal */}
      <DocumentUploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onSuccess={() => loadData()}
        categories={categories}
      />
    </div>
  );
}
