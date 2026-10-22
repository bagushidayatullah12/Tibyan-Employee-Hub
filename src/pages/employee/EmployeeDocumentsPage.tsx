import { useState, useEffect, useTransition } from 'react';
import {
  FileText,
  Upload,
  ShieldCheck,
  Clock,
  XCircle,
  AlertTriangle,
  Download,
  Search,
  RefreshCw,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { documentService } from '../../modules/documents/documentService';
import type { EmployeeDocument, DocumentCategory } from '../../types/document';
import { DocumentUploadModal } from '../../components/documents/DocumentUploadModal';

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

  const fallbackDocuments: EmployeeDocument[] = [
    {
      id: 'doc-demo-1',
      employee_id: profile?.employee_id || 'emp-demo',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'ktp_kk',
      title: 'KTP & Kartu Keluarga (KK)',
      file_path: 'ikhwan/ktp_ustadz.pdf',
      file_name: 'ktp_kk_2026.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1420000,
      verification_status: 'verified',
      verified_at: '2026-02-10T08:00:00Z',
      expiry_reminder_days: 0,
      is_latest: true,
      created_at: '2026-02-01T08:00:00Z',
      updated_at: '2026-02-10T08:00:00Z',
    },
    {
      id: 'doc-demo-2',
      employee_id: profile?.employee_id || 'emp-demo',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'ijazah',
      title: 'Ijazah S2 Pendidikan Agama Islam',
      file_path: 'ikhwan/ijazah_s2.pdf',
      file_name: 'ijazah_s2_uin.pdf',
      mime_type: 'application/pdf',
      size_bytes: 2850000,
      verification_status: 'verified',
      verified_at: '2026-02-12T09:30:00Z',
      expiry_reminder_days: 0,
      is_latest: true,
      created_at: '2026-02-05T08:00:00Z',
      updated_at: '2026-02-12T09:30:00Z',
    },
    {
      id: 'doc-demo-3',
      employee_id: profile?.employee_id || 'emp-demo',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'sertifikat_syahadah',
      title: 'Syahadah Tahfidz 30 Juz Mutqin',
      file_path: 'ikhwan/syahadah_tahfidz.pdf',
      file_name: 'syahadah_tahfidz.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1980000,
      verification_status: 'pending',
      expiry_reminder_days: 0,
      is_latest: true,
      created_at: '2026-10-20T10:00:00Z',
      updated_at: '2026-10-20T10:00:00Z',
    },
    {
      id: 'doc-demo-4',
      employee_id: profile?.employee_id || 'emp-demo',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'surat_sehat',
      title: 'Surat Keterangan Bebas Narkoba',
      file_path: 'ikhwan/skbn_2024.pdf',
      file_name: 'skbn_2024.pdf',
      mime_type: 'application/pdf',
      size_bytes: 890000,
      verification_status: 'rejected',
      rejection_reason: 'Scan dokumen terpotong di bagian tanggal dan stempel basah klinik.',
      expiry_reminder_days: 30,
      is_latest: true,
      created_at: '2026-10-15T09:00:00Z',
      updated_at: '2026-10-18T14:00:00Z',
    },
  ];

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [cats, docs] = await Promise.allSettled([
        documentService.getCategories(),
        documentService.getDocuments({ employeeId: profile?.employee_id || undefined }),
      ]);

      if (cats.status === 'fulfilled' && cats.value.length > 0) {
        setCategories(cats.value);
      } else {
        setCategories(fallbackCategories);
      }

      if (docs.status === 'fulfilled' && docs.value.length > 0) {
        setDocuments(docs.value);
      } else {
        setDocuments(fallbackDocuments);
      }
    } catch {
      setCategories(fallbackCategories);
      setDocuments(fallbackDocuments);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [profile?.employee_id]);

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
      alert(err instanceof Error ? err.message : 'Gagal membuka berkas dokumen.');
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
    <div className="space-y-5 animate-fadeIn">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-bold text-appText dark:text-appText-dark">
            {isAr ? 'مركز وثائق الموظف' : 'Pusat Dokumen Pegawai'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr
              ? 'تخزين آمن وخاص للمستندات والشهادات الرسمية'
              : 'Penyimpanan berkas private, terenkripsi, dan sesuai kepatuhan HR'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadData()}
            className="p-2 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText-muted hover:text-primary transition-colors"
            title="Muat Ulang"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIsUploadOpen(true)}
            className="btn-primary text-xs flex items-center gap-1.5 shadow-md shadow-primary/20"
          >
            <Upload className="w-4 h-4" />
            <span>{isAr ? 'رفع وثيقة جديدة' : 'Unggah Dokumen'}</span>
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="neu-card p-3.5 space-y-1">
          <div className="flex items-center justify-between text-xs text-appText-muted dark:text-appText-darkMuted">
            <span>{isAr ? 'إجمالي الملفات' : 'Total Berkas'}</span>
            <FileText className="w-4 h-4 text-primary" />
          </div>
          <p className="text-xl font-bold text-appText dark:text-appText-dark">{totalCount}</p>
        </div>

        <div className="neu-card p-3.5 space-y-1">
          <div className="flex items-center justify-between text-xs text-feedback-success">
            <span>{isAr ? 'تم التحقق' : 'Terverifikasi'}</span>
            <ShieldCheck className="w-4 h-4" />
          </div>
          <p className="text-xl font-bold text-appText dark:text-appText-dark">{verifiedCount}</p>
        </div>

        <div className="neu-card p-3.5 space-y-1">
          <div className="flex items-center justify-between text-xs text-feedback-warning">
            <span>{isAr ? 'قيد المراجعة' : 'Menunggu'}</span>
            <Clock className="w-4 h-4" />
          </div>
          <p className="text-xl font-bold text-appText dark:text-appText-dark">{pendingCount}</p>
        </div>

        <div className="neu-card p-3.5 space-y-1">
          <div className="flex items-center justify-between text-xs text-feedback-danger">
            <span>{isAr ? 'مرفوض' : 'Ditolak'}</span>
            <XCircle className="w-4 h-4" />
          </div>
          <p className="text-xl font-bold text-appText dark:text-appText-dark">{rejectedCount}</p>
        </div>
      </div>

      {/* Search and Filter Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-appText-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              startTransition(() => setSearchQuery(val));
            }}
            placeholder={isAr ? 'بحث عن وثيقة...' : 'Cari judul dokumen atau nama berkas...'}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">{isAr ? 'جميع الفئات' : 'Semua Kategori'}</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">{isAr ? 'جميع الحالات' : 'Semua Status'}</option>
            <option value="verified">{isAr ? 'تم التحقق' : 'Terverifikasi'}</option>
            <option value="pending">{isAr ? 'Menunggu Verifikasi' : 'Menunggu'}</option>
            <option value="rejected">{isAr ? 'مرفوض' : 'Ditolak'}</option>
            <option value="expired">{isAr ? 'منتهي' : 'Kedaluwarsa'}</option>
          </select>
        </div>
      </div>

      {/* Documents List */}
      {isLoading ? (
        <div className="py-12 text-center space-y-2">
          <span className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin inline-block" />
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">Memuat dokumen...</p>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="neu-card p-12 text-center space-y-3">
          <FileText className="w-12 h-12 text-appText-muted mx-auto stroke-1" />
          <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
            {isAr ? 'لا توجد وثائق مطابقة' : 'Belum Ada Dokumen'}
          </h3>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted max-w-sm mx-auto">
            {isAr
              ? 'لم يتم العثور على أي ملفات في هذا القسم'
              : 'Silakan unggah dokumen identitas, ijazah, atau sertifikat Anda untuk melengkapi berkas kepegawaian.'}
          </p>
          <button
            onClick={() => setIsUploadOpen(true)}
            className="btn-primary text-xs inline-flex items-center gap-1.5 mt-2"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{isAr ? 'رفع أول وثيقة' : 'Unggah Sekarang'}</span>
          </button>
        </div>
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
                className="neu-card p-4 space-y-3 flex flex-col justify-between hover:shadow-md transition-shadow border-l-4"
                style={{
                  borderLeftColor: isVerified
                    ? '#10b981'
                    : isPending
                    ? '#f59e0b'
                    : isRejected
                    ? '#ef4444'
                    : '#6b7280',
                }}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-primary dark:text-primary-light uppercase tracking-wider">
                          {doc.category_code}
                        </span>
                        <h3 className="text-xs md:text-sm font-bold text-appText dark:text-appText-dark leading-snug">
                          {doc.title}
                        </h3>
                        <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted truncate max-w-[220px]">
                          {doc.file_name} • {(doc.size_bytes / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                    </div>

                    {/* Status Badge */}
                    {isVerified && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-feedback-success/10 text-feedback-success shrink-0">
                        <ShieldCheck className="w-3 h-3" />
                        <span>{isAr ? 'موثق' : 'Terverifikasi'}</span>
                      </span>
                    )}
                    {isPending && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-feedback-warning/10 text-feedback-warning shrink-0">
                        <Clock className="w-3 h-3" />
                        <span>{isAr ? 'قيد المراجعة' : 'Menunggu'}</span>
                      </span>
                    )}
                    {isRejected && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-feedback-danger/10 text-feedback-danger shrink-0">
                        <XCircle className="w-3 h-3" />
                        <span>{isAr ? 'مرفوض' : 'Ditolak'}</span>
                      </span>
                    )}
                    {isExpired && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600 shrink-0">
                        <AlertTriangle className="w-3 h-3" />
                        <span>{isAr ? 'منتهي' : 'Kedaluwarsa'}</span>
                      </span>
                    )}
                  </div>

                  {/* Rejection notice box */}
                  {isRejected && doc.rejection_reason && (
                    <div className="p-2.5 rounded-xl bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger text-xs space-y-1">
                      <div className="font-semibold flex items-center gap-1 text-[11px]">
                        <XCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>Alasan Penolakan:</span>
                      </div>
                      <p className="text-[11px] text-appText dark:text-appText-dark">
                        {doc.rejection_reason}
                      </p>
                    </div>
                  )}
                </div>

                {/* Footer and Actions */}
                <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-surface-darkElevated text-xs">
                  <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
                    {new Date(doc.created_at).toLocaleDateString('id-ID')}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {isRejected && (
                      <button
                        onClick={() => setIsUploadOpen(true)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        Unggah Ulang
                      </button>
                    )}
                    <button
                      onClick={() => handleDownload(doc)}
                      disabled={activeDownloadId === doc.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-appText-muted hover:text-primary hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
                      title="Unduh Berkas via Signed URL"
                    >
                      {activeDownloadId === doc.id ? (
                        <span className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{isAr ? 'تحميل' : 'Lihat'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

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
