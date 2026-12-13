import { useState, useRef } from 'react';
import { Upload, X, AlertCircle, FileText, CheckCircle2 } from 'lucide-react';
import type { DocumentCategory } from '../../types/document';
import { validateDocumentFile, validateDocumentMagicBytes } from '../../utils/documentValidation';
import { documentService } from '../../modules/documents/documentService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { Button, NativeSelect } from '../ui';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';

interface DocumentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  categories: DocumentCategory[];
  targetEmployeeId?: string;
  targetInstitutionId?: string;
}

export function DocumentUploadModal({
  isOpen,
  onClose,
  onSuccess,
  categories,
  targetEmployeeId,
  targetInstitutionId,
}: DocumentUploadModalProps) {
  const { profile, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedCategoryCode, setSelectedCategoryCode] = useState<string>(
    categories[0]?.code || 'ktp_kk'
  );
  const [title, setTitle] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [expiryReminderDays, setExpiryReminderDays] = useState(30);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });

  if (!isOpen) return null;

  const currentCategory = categories.find((c) => c.code === selectedCategoryCode);

  const matchedEmp =
    getStoredEmployees().find(
      (e) =>
        (profile?.employee_id && e.id === profile.employee_id) ||
        (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
        (profile?.full_name && e.full_name?.toLowerCase() === profile.full_name.toLowerCase())
    ) || getStoredEmployees()[0];

  const empId = targetEmployeeId || profile?.employee_id || matchedEmp?.id || 'emp-001';
  const instId =
    targetInstitutionId ||
    activeInstitution?.id ||
    matchedEmp?.institution_id ||
    '11111111-1111-1111-1111-111111111111';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateDocumentFile(file);
    if (!validation.valid) {
      setErrorMsg(validation.error || 'Berkas tidak valid');
      setSelectedFile(null);
      return;
    }

    const magicValidation = await validateDocumentMagicBytes(file);
    if (!magicValidation.valid) {
      setErrorMsg(magicValidation.error || 'Format isi berkas tidak valid');
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
    if (!title) {
      // Auto-suggest title based on file name and category
      const cleanBase = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
      setTitle(cleanBase.charAt(0).toUpperCase() + cleanBase.slice(1));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg('Harap pilih file dokumen yang akan diunggah.');
      return;
    }
    if (!title.trim()) {
      setErrorMsg('Judul dokumen wajib diisi.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      await documentService.uploadDocument(
        {
          employee_id: empId,
          institution_id: instId,
          category_code: selectedCategoryCode,
          category_id: currentCategory?.id,
          title: title.trim(),
          file: selectedFile,
          expires_at: expiresAt || null,
          expiry_reminder_days: expiryReminderDays,
        },
        profile?.id
      );

      setUploadSuccess(true);
      setTimeout(() => {
        onSuccess();
        handleClose();
      }, 1000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunggah dokumen.';
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setSelectedFile(null);
    setTitle('');
    setExpiresAt('');
    setErrorMsg(null);
    setUploadSuccess(false);
    onClose();
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn"
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          className="w-full max-w-lg rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[92dvh] focus:outline-none"
        >
          <div
            className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0"
            aria-hidden="true"
          />

          {/* Header */}
          <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--nx-hairline)]">
            <div className="flex items-center gap-3">
              <Upload className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'رفع وثيقة جديدة' : 'Unggah Dokumen Baru'}
                </h2>
                <p className="text-xs text-[var(--nx-ink)]">
                  {isAr
                    ? 'الحد الأقصى 5 ميغابايت (PDF, JPG, PNG, WEBP)'
                    : 'Penyimpanan private dan aman (Maks 5 MB)'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="w-10 h-10 rounded-full bg-[var(--nx-field)] text-[var(--nx-ink)] flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 sm:p-6 overflow-y-auto flex-1">
            {uploadSuccess ? (
              <div className="py-8 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-[var(--nx-ink)] mx-auto" />
                <h3 className="text-sm font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'تم رفع الوثيقة بنجاح!' : 'Dokumen Berhasil Diunggah!'}
                </h3>
                <p className="text-xs text-[var(--nx-ink)]">
                  Menunggu proses verifikasi oleh Admin HR.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {errorMsg && (
                  <div className="p-3 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-start gap-2.5 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Category selection */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'نوع الوثيقة' : 'Kategori Dokumen'}{' '}
                    <span className="text-[var(--nx-ink)]">*</span>
                  </label>
                  <NativeSelect
                    value={selectedCategoryCode}
                    onChange={(e) => setSelectedCategoryCode(e.target.value)}
                    fullWidth
                  >
                    {categories.map((cat) => (
                      <option key={cat.code} value={cat.code}>
                        {cat.name} {cat.is_required ? '(Wajib)' : ''}
                      </option>
                    ))}
                  </NativeSelect>
                </div>

                {/* Title */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'عنوان الوثيقة' : 'Judul Dokumen'}{' '}
                    <span className="text-[var(--nx-ink)]">*</span>
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: KTP & KK Asli 2026"
                    className="w-full px-3.5 py-2.5 text-sm rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-2 focus:outline-[var(--nx-focus)]"
                    required
                  />
                </div>

                {/* File drop area */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'ملف الوثيقة' : 'Berkas Dokumen'}{' '}
                    <span className="text-[var(--nx-ink)]">*</span>
                  </label>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-[20px] bg-[var(--nx-field)] p-5 text-center cursor-pointer transition-colors border-2 border-dashed border-[var(--nx-hairline-strong)] hover:border-[var(--nx-ink)]"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    {selectedFile ? (
                      <div className="flex items-center justify-center gap-2 text-xs text-[var(--nx-ink)] font-semibold">
                        <FileText className="w-4 h-4 shrink-0" />
                        <span className="truncate max-w-[240px]">{selectedFile.name}</span>
                        <span className="text-[var(--nx-ink)] text-[11px] nx-tabular">
                          ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <Upload className="w-6 h-6 text-[var(--nx-ink)] mx-auto mb-1" />
                        <p className="text-xs font-medium text-[var(--nx-ink)]">
                          Klik untuk memilih berkas atau seret ke sini
                        </p>
                        <p className="text-[11px] text-[var(--nx-ink)]">
                          PDF, JPG, PNG, atau WEBP (Maksimal 5 MB)
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Expiry date (optional / conditional) */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[var(--nx-ink)]">
                      {isAr ? 'تاريخ انتهاء الصلاحية' : 'Tanggal Kedaluwarsa'}
                    </label>
                    <input
                      type="date"
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[var(--nx-ink)]">
                      {isAr ? 'تنبيه قبل (أيام)' : 'Pengingat Sebelum (Hari)'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={expiryReminderDays}
                      onChange={(e) => setExpiryReminderDays(parseInt(e.target.value) || 30)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular"
                    />
                  </div>
                </div>

                {!selectedFile && (
                  <p className="text-[11px] text-[var(--nx-ink)]">
                    Pilih berkas dokumen terlebih dahulu untuk mengaktifkan tombol unggah.
                  </p>
                )}

                {/* Actions */}
                <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--nx-hairline)]">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleClose}
                    disabled={isSubmitting}
                  >
                    {isAr ? 'إلغاء' : 'Batal'}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSubmitting || !selectedFile}
                  >
                    {isSubmitting ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>{isAr ? 'جار الرفع...' : 'Mengunggah...'}</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isAr ? 'تأكيد الرفع' : 'Mulai Unggah'}</span>
                      </>
                    )}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
