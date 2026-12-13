import { useState, useEffect, useTransition } from 'react';
import {
  FileText,
  Clock,
  AlertTriangle,
  Search,
  CheckCircle2,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { documentService } from '../../modules/documents/documentService';
import type { EmployeeDocument } from '../../types/document';
import { DocumentVerificationModal } from '../../components/documents/DocumentVerificationModal';
import { OfficialLetterSection } from '../../components/documents/OfficialLetterSection';
import { PageHeader, StatusBadge } from '../../components/common';
import { SectionLoadingState } from '../../components/feedback/LoadingSkeleton';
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
              className="h-9 w-9 inline-flex items-center justify-center rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:opacity-80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-x-auto no-scrollbar w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] ${
            activeTab === 'pending'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'في انتظار المراجعة' : 'Antrean Verifikasi'}</span>
          {pendingCount > 0 && (
            <span
              className={`text-[11px] font-semibold nx-tabular ${
                activeTab === 'pending'
                  ? 'text-white'
                  : 'text-[var(--nx-ink)]'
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
              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'جميع الوثائق' : 'Semua Dokumen'}</span>
          <span
            className={`text-[11px] font-semibold nx-tabular ${
              activeTab === 'all'
                ? 'text-white'
                : 'text-[var(--nx-ink)]'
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
              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'تنبيهات الانتهاء' : 'Peringatan Kedaluwarsa'}</span>
          {expiringCount > 0 && (
            <span
              className={`text-[11px] font-semibold nx-tabular ${
                activeTab === 'expiring'
                  ? 'text-white'
                  : 'text-[var(--nx-ink)]'
              }`}
            >
              {expiringCount}
            </span>
          )}
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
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
        <SectionLoadingState label="Memuat data dokumen..." />
      ) : filteredDocuments.length === 0 ? (
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-12 text-center space-y-3 text-[var(--nx-ink)]">
          <CheckCircle2 className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
          <h3 className="text-sm font-bold text-[var(--nx-ink)]">
            {documents.length === 0
              ? activeTab === 'pending'
                ? (isAr ? 'لا توجد طلبات في الانتظار' : 'Tidak Ada Antrean Verifikasi')
                : activeTab === 'all'
                ? (isAr ? 'لا توجد وثائق' : 'Belum Ada Dokumen')
                : (isAr ? 'لا توجد تنبيهات' : 'Tidak Ada Dokumen Kedaluwarsa')
              : (isAr ? 'لا توجد وثائق مطابقة' : 'Tidak Ada Dokumen yang Ditemukan')}
          </h3>
          <p className="text-xs text-[var(--nx-ink)] max-w-sm mx-auto">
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
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden text-[var(--nx-ink)]">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-[var(--nx-field)] text-[var(--nx-ink)] uppercase tracking-wider text-[11px] border-b border-[var(--nx-hairline)]">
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
                        <div className="font-bold text-[var(--nx-ink)]">
                          {doc.employee?.full_name || 'Pegawai Terkait'}
                        </div>
                        <div className="text-[11px] text-[var(--nx-ink)] nx-tabular font-medium">
                          {doc.employee?.employee_code || '-'}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase">
                          {doc.category_code}
                        </span>
                        <div className="font-semibold text-[var(--nx-ink)]">
                          {doc.title}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-[var(--nx-ink)]">
                          <FileText className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                          <span className="truncate max-w-[140px]">{doc.file_name}</span>
                        </div>
                        <span className="text-[11px] text-[var(--nx-ink)] nx-tabular font-medium">
                          {(doc.size_bytes / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </td>

                      <td className="px-4 py-3 text-[var(--nx-ink)] nx-tabular font-medium">
                        {new Date(doc.created_at).toLocaleDateString('id-ID')}
                      </td>

                      <td className="px-4 py-3">
                        {doc.expires_at ? (
                          <div className="nx-tabular font-medium">
                            <span className="text-[var(--nx-ink)]">
                              {new Date(doc.expires_at).toLocaleDateString('id-ID')}
                            </span>
                            {doc.is_expiring_soon && (
                              <span className="block text-[11px] text-[var(--nx-ink)] font-semibold">
                                Sisa {doc.days_until_expiry} hari
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[var(--nx-ink)] text-[11px]">Tanpa Kedaluwarsa</span>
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
                            className="w-8 h-8 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                            title="Buka Pratinjau Dokumen"
                            aria-label="Buka Pratinjau Dokumen"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {doc.verification_status === 'pending' && (
                            <button
                              onClick={() => handleOpenVerifyModal(doc)}
                              className="h-8 px-3 rounded-full text-xs font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] inline-flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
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

      {/* Official Letters & Verification Registry */}
      <OfficialLetterSection mode="admin" institutionFilter={selectedBranch} />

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
