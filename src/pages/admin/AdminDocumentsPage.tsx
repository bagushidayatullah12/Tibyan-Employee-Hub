import { useState, useEffect, useTransition } from 'react';
import {
  FileText,
  Clock,
  AlertTriangle,
  Search,
  CheckCircle,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { documentService } from '../../modules/documents/documentService';
import type { EmployeeDocument } from '../../types/document';
import { DocumentVerificationModal } from '../../components/documents/DocumentVerificationModal';
import { PageHeader, StatusBadge } from '../../components/common';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { showNativeAlert } from '../../stores/useNativeModalStore';

export function AdminDocumentsPage() {
  const { locale } = useUIStore();
  const { profile } = useAuthStore();
  const isAr = locale === 'ar';
  const [, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<'pending' | 'all' | 'expiring'>('pending');
  const [documents, setDocuments] = useState<EmployeeDocument[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [verifyingDoc, setVerifyingDoc] = useState<EmployeeDocument | null>(null);
  const [isVerifyingModalOpen, setIsVerifyingModalOpen] = useState(false);

  const loadDocuments = async () => {
    setIsLoading(true);
    try {
      const data = await documentService.getDocuments({
        institutionId: selectedBranch === 'all' ? undefined : selectedBranch,
      });
      setDocuments(data || []);
    } catch {
      setDocuments([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, [selectedBranch]);

  const handleOpenVerifyModal = (doc: EmployeeDocument) => {
    setVerifyingDoc(doc);
    setIsVerifyingModalOpen(true);
  };

  const handleOpenSignedPreview = async (doc: EmployeeDocument) => {
    try {
      const url = await documentService.createSignedUrl(
        doc.file_path,
        120,
        doc.id,
        profile?.id
      );
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      showNativeAlert(err instanceof Error ? err.message : 'Gagal membuka berkas.', {
        type: 'danger',
        title: 'Kesalahan',
      });
    }
  };

  // Filter based on active tab and search query
  const filteredDocuments = documents.filter((doc) => {
    const matchesSearch =
      searchQuery === '' ||
      doc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doc.employee?.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doc.employee?.employee_code.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;

    if (activeTab === 'pending') {
      return doc.verification_status === 'pending';
    }
    if (activeTab === 'expiring') {
      return doc.is_expiring_soon || doc.verification_status === 'expired';
    }
    return true; // 'all'
  });

  const pendingCount = documents.filter((d) => d.verification_status === 'pending').length;
  const expiringCount = documents.filter((d) => d.is_expiring_soon || d.verification_status === 'expired').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title={isAr ? 'إدارة الوثائق والتحقق' : 'Pusat Verifikasi Dokumen'}
        description={
          isAr
            ? 'مراجعة واعتماد وثائق الموظفين مع سجل التدقيق والمراقبة'
            : 'Verifikasi berkas legalitas pegawai, pelacak kedaluwarsa, dan audit trail per cabang'
        }
        actions={
          <div className="flex items-center gap-2">
            <NativeSelect
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              size="sm"
              className="w-36 sm:w-40"
              aria-label="Filter Cabang"
            >
              <option value="all">Semua Cabang</option>
              <option value="11111111-1111-1111-1111-111111111111">Cabang Ikhwan</option>
              <option value="22222222-2222-2222-2222-222222222222">Cabang Akhwat</option>
            </NativeSelect>

            <button
              onClick={() => loadDocuments()}
              className="h-9 w-9 inline-flex items-center justify-center rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-1.5 p-1.5 rounded-full bg-[var(--nx-surface-soft)] border border-[var(--nx-hairline)] overflow-x-auto no-scrollbar w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] ${
            activeTab === 'pending'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)]'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'في انتظار المراجعة' : 'Antrean Verifikasi'}</span>
          {pendingCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold nx-tabular ${
                activeTab === 'pending'
                  ? 'bg-white/20 text-white'
                  : 'bg-[var(--nx-surface)] text-[var(--nx-text-2)]'
              }`}
            >
              {pendingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] ${
            activeTab === 'all'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)]'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'جميع الوثائق' : 'Semua Dokumen'}</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold nx-tabular ${
              activeTab === 'all'
                ? 'bg-white/20 text-white'
                : 'bg-[var(--nx-surface)] text-[var(--nx-text-2)]'
            }`}
          >
            {documents.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('expiring')}
          className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] ${
            activeTab === 'expiring'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)]'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'تنبيهات الانتهاء' : 'Peringatan Kedaluwarsa'}</span>
          {expiringCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold nx-tabular ${
                activeTab === 'expiring'
                  ? 'bg-white/20 text-white'
                  : 'bg-[var(--nx-surface)] text-[var(--nx-text-2)]'
              }`}
            >
              {expiringCount}
            </span>
          )}
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => {
            const val = e.target.value;
            startTransition(() => setSearchQuery(val));
          }}
          placeholder="Cari berdasarkan nama pegawai, NIP, atau judul dokumen..."
          className="w-full ps-9 pe-3 py-2.5 text-xs rounded-full neuo-search-input"
        />
      </div>

      {/* Document Table / Cards */}
      {isLoading ? (
        <div className="py-16 text-center space-y-2">
          <span className="w-7 h-7 border-2 border-[var(--nx-brand)] border-t-transparent rounded-full animate-spin inline-block" />
          <p className="text-xs text-[var(--nx-text-2)]">Memuat data dokumen...</p>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-12 text-center space-y-3">
          <CheckCircle className="w-12 h-12 text-[var(--nx-success)] mx-auto stroke-1" />
          <h3 className="text-sm font-bold text-[var(--nx-text)]">
            {documents.length === 0
              ? activeTab === 'pending'
                ? (isAr ? 'لا توجد طلبات في الانتظار' : 'Tidak Ada Antrean Verifikasi')
                : activeTab === 'all'
                ? (isAr ? 'لا توجد وثائق' : 'Belum Ada Dokumen')
                : (isAr ? 'لا توجد تنبيهات' : 'Tidak Ada Dokumen Kedaluwarsa')
              : (isAr ? 'لا توجد وثائق مطابقة' : 'Tidak Ada Dokumen yang Ditemukan')}
          </h3>
          <p className="text-xs text-[var(--nx-text-2)] max-w-sm mx-auto">
            {documents.length === 0
              ? activeTab === 'pending'
                ? (isAr ? 'لا توجد وثائق في قائمة الانتظار للمراجعة.' : 'Saat ini tidak ada berkas yang menunggu verifikasi dari pegawai.')
                : activeTab === 'all'
                ? (isAr ? 'لم يقم أي موظف برفع وثائق حتى الآن.' : 'Belum ada berkas dokumen legalitas yang diunggah oleh pegawai. Berkas baru akan tampil di sini saat pegawai mengunggah dokumen.')
                : (isAr ? 'لا توجد وثائق منتهية الصلاحية.' : 'Tidak ada dokumen pegawai yang mendekati masa kedaluwarsa atau telah kedaluwarsa.')
              : (isAr ? 'يرجى تجربة كلمات بحث أخرى أو تغيير الفرع.' : 'Gunakan kata kunci pencarian lain atau ubah filter cabang.')}
          </p>
        </div>
      ) : (
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-[var(--nx-field)] text-[var(--nx-text-2)] uppercase tracking-wider text-[10px] border-b border-[var(--nx-hairline)]">
                <tr>
                  <th className="px-4 py-3">Pegawai</th>
                  <th className="px-4 py-3">Kategori & Judul</th>
                  <th className="px-4 py-3">File</th>
                  <th className="px-4 py-3">Tanggal Unggah</th>
                  <th className="px-4 py-3">Masa Berlaku</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-end">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nx-hairline)]">
                {filteredDocuments.map((doc) => {
                  return (
                    <tr
                      key={doc.id}
                      className="hover:bg-[var(--nx-field)] transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-[var(--nx-text)]">
                          {doc.employee?.full_name || 'Pegawai Terkait'}
                        </div>
                        <div className="text-[10px] text-[var(--nx-text-2)] nx-tabular font-medium">
                          {doc.employee?.employee_code || '-'}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <span className="text-[9px] font-bold text-[var(--nx-brand)] uppercase">
                          {doc.category_code}
                        </span>
                        <div className="font-semibold text-[var(--nx-text)]">
                          {doc.title}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-[var(--nx-text-2)]">
                          <FileText className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
                          <span className="truncate max-w-[140px]">{doc.file_name}</span>
                        </div>
                        <span className="text-[10px] text-[var(--nx-text-3)] nx-tabular font-medium">
                          {(doc.size_bytes / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </td>

                      <td className="px-4 py-3 text-[var(--nx-text-2)] nx-tabular font-medium">
                        {new Date(doc.created_at).toLocaleDateString('id-ID')}
                      </td>

                      <td className="px-4 py-3">
                        {doc.expires_at ? (
                          <div className="nx-tabular font-medium">
                            <span className="text-[var(--nx-text)]">
                              {new Date(doc.expires_at).toLocaleDateString('id-ID')}
                            </span>
                            {doc.is_expiring_soon && (
                              <span className="block text-[10px] text-[var(--nx-danger)] font-semibold">
                                Sisa {doc.days_until_expiry} hari
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[var(--nx-text-3)] text-[11px]">Tanpa Kedaluwarsa</span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {doc.verification_status === 'verified' && (
                          <StatusBadge variant="success" size="sm" label="Terverifikasi" />
                        )}
                        {doc.verification_status === 'pending' && (
                          <StatusBadge variant="warning" size="sm" label="Menunggu" pulse />
                        )}
                        {doc.verification_status === 'rejected' && (
                          <StatusBadge variant="danger" size="sm" label="Ditolak" />
                        )}
                        {doc.verification_status === 'expired' && (
                          <StatusBadge variant="neutral" size="sm" label="Kedaluwarsa" />
                        )}
                      </td>

                      <td className="px-4 py-3 text-end">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenSignedPreview(doc)}
                            className="p-1.5 rounded-full text-[var(--nx-text-2)] hover:text-[var(--nx-brand)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                            title="Buka Pratinjau Dokumen"
                            aria-label="Buka Pratinjau Dokumen"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {doc.verification_status === 'pending' && (
                            <button
                              onClick={() => handleOpenVerifyModal(doc)}
                              className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                            >
                              Verifikasi
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Verification Modal */}
      <DocumentVerificationModal
        isOpen={isVerifyingModalOpen}
        onClose={() => setIsVerifyingModalOpen(false)}
        onSuccess={() => loadDocuments()}
        document={verifyingDoc}
      />
    </div>
  );
}
