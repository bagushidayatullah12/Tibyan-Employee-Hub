import { useState, useEffect, useTransition } from 'react';
import {
  FileText,
  ShieldCheck,
  Clock,
  XCircle,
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

  const fallbackDocuments: EmployeeDocument[] = [
    {
      id: 'doc-adm-1',
      employee_id: 'emp-01',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'ktp_kk',
      title: 'KTP & Kartu Keluarga (KK)',
      file_path: 'ikhwan/emp-01/ktp.pdf',
      file_name: 'ktp_ustadz_fauzi.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1250000,
      verification_status: 'pending',
      expiry_reminder_days: 0,
      is_latest: true,
      created_at: '2026-10-21T09:00:00Z',
      updated_at: '2026-10-21T09:00:00Z',
      employee: {
        id: 'emp-01',
        full_name: 'Ustadz Ahmad Fauzi, M.Pd.',
        employee_code: 'ATB-IKH-001',
      },
    },
    {
      id: 'doc-adm-2',
      employee_id: 'emp-02',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'ijazah',
      title: 'Ijazah S2 Pendidikan Islam UIN',
      file_path: 'ikhwan/emp-02/ijazah.pdf',
      file_name: 'ijazah_s2_uin.pdf',
      mime_type: 'application/pdf',
      size_bytes: 2400000,
      verification_status: 'verified',
      verified_at: '2026-10-18T10:00:00Z',
      expiry_reminder_days: 0,
      is_latest: true,
      created_at: '2026-10-15T08:00:00Z',
      updated_at: '2026-10-18T10:00:00Z',
      employee: {
        id: 'emp-02',
        full_name: 'Ustadz Muhammad Ziyad, Lc.',
        employee_code: 'ATB-IKH-002',
      },
      verifier: {
        id: 'hr-01',
        full_name: 'Admin HR Pusat',
      },
    },
    {
      id: 'doc-adm-3',
      employee_id: 'emp-03',
      institution_id: '22222222-2222-2222-2222-222222222222',
      category_code: 'surat_sehat',
      title: 'Surat Keterangan Sehat Bebas Narkoba',
      file_path: 'akhwat/emp-03/surat_sehat.pdf',
      file_name: 'skbn_2026.pdf',
      mime_type: 'application/pdf',
      size_bytes: 980000,
      verification_status: 'pending',
      expires_at: '2026-11-10T00:00:00Z',
      expiry_reminder_days: 30,
      is_expiring_soon: true,
      days_until_expiry: 19,
      is_latest: true,
      created_at: '2026-10-20T11:00:00Z',
      updated_at: '2026-10-20T11:00:00Z',
      employee: {
        id: 'emp-03',
        full_name: 'Ustadzah Fatimah Az-Zahra',
        employee_code: 'ATB-AKH-001',
      },
    },
  ];

  const loadDocuments = async () => {
    setIsLoading(true);
    try {
      const data = await documentService.getDocuments({
        institutionId: selectedBranch === 'all' ? undefined : selectedBranch,
      });
      if (data && data.length > 0) {
        setDocuments(data);
      } else {
        setDocuments(fallbackDocuments);
      }
    } catch {
      setDocuments(fallbackDocuments);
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
      alert(err instanceof Error ? err.message : 'Gagal membuka berkas.');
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
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark">
            {isAr ? 'إدارة الوثائق والتحقق' : 'Pusat Verifikasi Dokumen'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr
              ? 'مراجعة واعتماد وثائق الموظفين مع سجل التدقيق والمراقبة'
              : 'Verifikasi berkas legalitas pegawai, pelacak kedaluwarsa, dan audit trail per cabang'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">Semua Cabang</option>
            <option value="11111111-1111-1111-1111-111111111111">Cabang Ikhwan</option>
            <option value="22222222-2222-2222-2222-222222222222">Cabang Akhwat</option>
          </select>

          <button
            onClick={() => loadDocuments()}
            className="p-2 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText-muted hover:text-primary transition-colors"
            title="Muat Ulang"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 dark:border-surface-darkElevated gap-2">
        <button
          onClick={() => setActiveTab('pending')}
          className={`pb-3 px-3 text-xs font-bold transition-all relative flex items-center gap-2 ${
            activeTab === 'pending'
              ? 'text-primary border-b-2 border-primary'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>{isAr ? 'في انتظار المراجعة' : 'Antrean Verifikasi'}</span>
          {pendingCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-warning/20 text-feedback-warning">
              {pendingCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('all')}
          className={`pb-3 px-3 text-xs font-bold transition-all relative flex items-center gap-2 ${
            activeTab === 'all'
              ? 'text-primary border-b-2 border-primary'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>{isAr ? 'جميع الوثائق' : 'Semua Dokumen'}</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-surface-darkElevated text-appText-muted">
            {documents.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('expiring')}
          className={`pb-3 px-3 text-xs font-bold transition-all relative flex items-center gap-2 ${
            activeTab === 'expiring'
              ? 'text-primary border-b-2 border-primary'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark'
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          <span>{isAr ? 'تنبيهات الانتهاء' : 'Peringatan Kedaluwarsa'}</span>
          {expiringCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-danger/20 text-feedback-danger">
              {expiringCount}
            </span>
          )}
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-appText-muted" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => {
            const val = e.target.value;
            startTransition(() => setSearchQuery(val));
          }}
          placeholder="Cari berdasarkan nama pegawai, NIP, atau judul dokumen..."
          className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
        />
      </div>

      {/* Document Table / Cards */}
      {isLoading ? (
        <div className="py-16 text-center space-y-2">
          <span className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin inline-block" />
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">Memuat data dokumen...</p>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="neu-card p-12 text-center space-y-3">
          <CheckCircle className="w-12 h-12 text-feedback-success mx-auto stroke-1" />
          <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
            {activeTab === 'pending'
              ? 'Tidak Ada Antrean Verifikasi'
              : 'Tidak Ada Dokumen yang Ditemukan'}
          </h3>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted max-w-sm mx-auto">
            {activeTab === 'pending'
              ? 'Semua berkas yang diunggah pegawai telah diverifikasi dan berstatus valid.'
              : 'Gunakan kata kunci pencarian lain atau ubah filter cabang.'}
          </p>
        </div>
      ) : (
        <div className="neu-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50/80 dark:bg-surface-darkElevated/60 text-appText-muted dark:text-appText-darkMuted uppercase tracking-wider text-[10px] border-b border-gray-200 dark:border-surface-darkElevated">
                <tr>
                  <th className="px-4 py-3">Pegawai</th>
                  <th className="px-4 py-3">Kategori & Judul</th>
                  <th className="px-4 py-3">File</th>
                  <th className="px-4 py-3">Tanggal Unggah</th>
                  <th className="px-4 py-3">Masa Berlaku</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
                {filteredDocuments.map((doc) => {
                  const isVerified = doc.verification_status === 'verified';
                  const isPending = doc.verification_status === 'pending';
                  const isRejected = doc.verification_status === 'rejected';
                  const isExpired = doc.verification_status === 'expired';

                  return (
                    <tr
                      key={doc.id}
                      className="hover:bg-gray-50/50 dark:hover:bg-surface-darkElevated/20 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-appText dark:text-appText-dark">
                          {doc.employee?.full_name || 'Pegawai Terkait'}
                        </div>
                        <div className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
                          {doc.employee?.employee_code || '-'}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <span className="text-[9px] font-bold text-primary uppercase">
                          {doc.category_code}
                        </span>
                        <div className="font-semibold text-appText dark:text-appText-dark">
                          {doc.title}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-appText-muted dark:text-appText-darkMuted">
                          <FileText className="w-3.5 h-3.5 text-primary" />
                          <span className="truncate max-w-[140px]">{doc.file_name}</span>
                        </div>
                        <span className="text-[10px] text-appText-muted">
                          {(doc.size_bytes / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </td>

                      <td className="px-4 py-3 text-appText-muted dark:text-appText-darkMuted">
                        {new Date(doc.created_at).toLocaleDateString('id-ID')}
                      </td>

                      <td className="px-4 py-3">
                        {doc.expires_at ? (
                          <div>
                            <span className="text-appText dark:text-appText-dark">
                              {new Date(doc.expires_at).toLocaleDateString('id-ID')}
                            </span>
                            {doc.is_expiring_soon && (
                              <span className="block text-[10px] text-feedback-danger font-semibold">
                                Sisa {doc.days_until_expiry} hari
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-appText-muted text-[11px]">Tanpa Kedaluwarsa</span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {isVerified && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-success/10 text-feedback-success">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Terverifikasi</span>
                          </span>
                        )}
                        {isPending && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-warning/10 text-feedback-warning">
                            <Clock className="w-3 h-3" />
                            <span>Menunggu</span>
                          </span>
                        )}
                        {isRejected && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-danger/10 text-feedback-danger">
                            <XCircle className="w-3 h-3" />
                            <span>Ditolak</span>
                          </span>
                        )}
                        {isExpired && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Kedaluwarsa</span>
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenSignedPreview(doc)}
                            className="p-1.5 rounded-lg text-appText-muted hover:text-primary hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
                            title="Buka Pratinjau Dokumen"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {isPending && (
                            <button
                              onClick={() => handleOpenVerifyModal(doc)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-primary text-white hover:bg-primary/90 transition-colors shadow-sm"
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
