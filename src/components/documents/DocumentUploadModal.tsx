import { useState, useRef } from 'react';
import { Upload, X, AlertCircle, FileText, CheckCircle2 } from 'lucide-react';
import type { DocumentCategory } from '../../types/document';
import { validateDocumentFile } from '../../utils/documentValidation';
import { documentService } from '../../modules/documents/documentService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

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

  if (!isOpen) return null;

  const currentCategory = categories.find((c) => c.code === selectedCategoryCode);
  const empId = targetEmployeeId || profile?.employee_id || 'synthetic-employee-uuid';
  const instId = targetInstitutionId || activeInstitution?.id || '11111111-1111-1111-1111-111111111111';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateDocumentFile(file);
    if (!validation.valid) {
      setErrorMsg(validation.error || 'Berkas tidak valid');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
      <div className="bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-surface-darkElevated">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-appText dark:text-appText-dark">
                {isAr ? 'رفع وثيقة جديدة' : 'Unggah Dokumen Baru'}
              </h2>
              <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
                {isAr ? 'الحد الأقصى 5 ميغابايت (PDF, JPG, PNG, WEBP)' : 'Penyimpanan private dan aman (Maks 5 MB)'}
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 rounded-lg text-appText-muted hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {uploadSuccess ? (
          <div className="py-8 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-feedback-success mx-auto animate-bounce" />
            <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
              {isAr ? 'تم رفع الوثيقة بنجاح!' : 'Dokumen Berhasil Diunggah!'}
            </h3>
            <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
              Menunggu proses verifikasi oleh Admin HR.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger flex items-start gap-2.5 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Category selection */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'نوع الوثيقة' : 'Kategori Dokumen'} <span className="text-feedback-danger">*</span>
              </label>
              <select
                value={selectedCategoryCode}
                onChange={(e) => setSelectedCategoryCode(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {categories.map((cat) => (
                  <option key={cat.code} value={cat.code}>
                    {cat.name} {cat.is_required ? '(Wajib)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Title */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'عنوان الوثيقة' : 'Judul Dokumen'} <span className="text-feedback-danger">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: KTP & KK Asli 2026"
                className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                required
              />
            </div>

            {/* File drop area */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'ملف الوثيقة' : 'Berkas Dokumen'} <span className="text-feedback-danger">*</span>
              </label>
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-gray-200 dark:border-surface-darkElevated hover:border-primary/50 dark:hover:border-primary/50 rounded-xl p-4 text-center cursor-pointer transition-colors bg-gray-50/50 dark:bg-surface-darkElevated/30"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {selectedFile ? (
                  <div className="flex items-center justify-center gap-2 text-xs text-primary font-medium">
                    <FileText className="w-4 h-4" />
                    <span className="truncate max-w-[240px]">{selectedFile.name}</span>
                    <span className="text-appText-muted dark:text-appText-darkMuted text-[10px]">
                      ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                    </span>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Upload className="w-6 h-6 text-appText-muted mx-auto mb-1" />
                    <p className="text-xs font-medium text-appText dark:text-appText-dark">
                      Klik untuk memilih berkas atau seret ke sini
                    </p>
                    <p className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
                      PDF, JPG, PNG, atau WEBP (Maksimal 5 MB)
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Expiry date (optional / conditional) */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'تاريخ انتهاء الصلاحية' : 'Tanggal Kedaluwarsa'}
                </label>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                  {isAr ? 'تنبيه قبل (أيام)' : 'Pengingat Sebelum (Hari)'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={expiryReminderDays}
                  onChange={(e) => setExpiryReminderDays(parseInt(e.target.value) || 30)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-surface-darkElevated">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl text-xs font-medium text-appText-muted hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
              >
                {isAr ? 'إلغاء' : 'Batal'}
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !selectedFile}
                className="btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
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
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
