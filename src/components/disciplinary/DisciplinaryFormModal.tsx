import React, { useState, useEffect, useRef } from 'react';
import { X, AlertTriangle, User, Calendar, FileText, CheckCircle2, ShieldAlert, Clock } from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import { NativeSelect } from '../ui/NativeSelect';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { employeeService } from '../../modules/employees/employeeService';
import { disciplinaryService } from '../../services/disciplinaryService';
import { isSpEligibleForPemutihan, calculatePemutihanDate } from '../../utils/pemutihanUtils';
import type {
  DisciplinaryRecord,
  DisciplinaryCategory,
  DisciplinarySeverity,
  DisciplinaryStatus,
} from '../../types/disciplinary';
import {
  DISCIPLINARY_CATEGORIES,
  DISCIPLINARY_SEVERITIES,
} from '../../types/disciplinary';
import type { Employee } from '../../types/employee';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';

interface DisciplinaryFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: DisciplinaryRecord | null;
  institutionId?: string;
}

export function DisciplinaryFormModal({
  isOpen,
  onClose,
  onSuccess,
  initialData,
  institutionId,
}: DisciplinaryFormModalProps) {
  const { locale } = useUIStore();
  const { activeInstitution, profile } = useAuthStore();
  const isAr = locale === 'ar';

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [violationDate, setViolationDate] = useState('');
  const [category, setCategory] = useState<DisciplinaryCategory>('kedisiplinan_presensi');
  const [severity, setSeverity] = useState<DisciplinarySeverity>('teguran_lisan');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [status, setStatus] = useState<DisciplinaryStatus>('active');

  const [isLoadingEmployees, setIsLoadingEmployees] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });

  // Load employees list on open
  useEffect(() => {
    if (!isOpen) return;

    const loadEmployees = async () => {
      setIsLoadingEmployees(true);
      try {
        const targetInst = institutionId || activeInstitution?.id;
        const data = await employeeService.getEmployees(targetInst ? { institutionId: targetInst } : {});
        setEmployees(data);
      } catch (err) {
        console.error('Failed to load employees for disciplinary form:', err);
      } finally {
        setIsLoadingEmployees(false);
      }
    };

    loadEmployees();
  }, [isOpen, institutionId, activeInstitution?.id]);

  // Populate form if editing or reset if new
  useEffect(() => {
    if (!isOpen) return;

    if (initialData) {
      setSelectedEmployeeId(initialData.employee_id);
      setViolationDate(initialData.violation_date);
      setCategory(initialData.category);
      setSeverity(initialData.severity);
      setTitle(initialData.title);
      setDescription(initialData.description);
      setActionTaken(initialData.action_taken || '');
      setValidFrom(initialData.valid_from);
      setValidUntil(initialData.valid_until || '');
      setFollowUp(initialData.follow_up || '');
      setStatus(initialData.status);
    } else {
      const today = new Date().toISOString().split('T')[0];
      setSelectedEmployeeId('');
      setViolationDate(today);
      setCategory('kedisiplinan_presensi');
      setSeverity('teguran_lisan');
      setTitle('');
      setDescription('');
      setActionTaken('');
      setValidFrom(today);
      setValidUntil('');
      setFollowUp('');
      setStatus('active');
    }
    setErrorMessage(null);
  }, [isOpen, initialData]);

  // Otomatisasi perhitungan masa pemutihan 6 bulan untuk Surat Peringatan (SP 1 & SP 2)
  useEffect(() => {
    if (isSpEligibleForPemutihan(severity)) {
      const start = validFrom || violationDate;
      if (start) {
        const autoPemutihan = calculatePemutihanDate(start);
        if (autoPemutihan) {
          setValidUntil(autoPemutihan);
        }
      }
    }
  }, [severity, validFrom, violationDate]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!selectedEmployeeId) {
      setErrorMessage(isAr ? 'يرجى اختيار الموظف المعني.' : 'Silakan pilih pegawai yang bersangkutan.');
      return;
    }

    if (!title.trim()) {
      setErrorMessage(isAr ? 'يرجى إدخال عنوان أو ملخص المخالفة.' : 'Judul / ringkasan pelanggaran wajib diisi.');
      return;
    }

    if (!description.trim()) {
      setErrorMessage(isAr ? 'يرجى كتابة وصف تفصيلي لوقائع المخالفة.' : 'Kronologi / deskripsi pelanggaran wajib diisi.');
      return;
    }

    const employee = employees.find((emp) => emp.id === selectedEmployeeId);
    const targetInstitutionId = employee?.institution_id || institutionId || activeInstitution?.id || '11111111-1111-1111-1111-111111111111';

    setIsSubmitting(true);
    try {
      if (initialData) {
        await disciplinaryService.updateDisciplinaryRecord(initialData.id, {
          employee_id: selectedEmployeeId,
          employee_name: formatEmployeeNameWithTitles(employee, initialData.employee_name),
          employee_code: employee?.employee_code || initialData.employee_code,
          category,
          severity,
          title: title.trim(),
          description: description.trim(),
          action_taken: actionTaken.trim() || undefined,
          valid_from: validFrom || violationDate,
          valid_until: validUntil || null,
          follow_up: followUp.trim() || null,
          status,
        });
      } else {
        await disciplinaryService.createDisciplinaryRecord({
          employee_id: selectedEmployeeId,
          employee_name: formatEmployeeNameWithTitles(employee, 'Pegawai'),
          employee_code: employee?.employee_code || '-',
          institution_id: targetInstitutionId,
          institution_name: activeInstitution?.name || 'Yayasan Ponpes At Tibyan',
          division_name: employee?.primary_assignment?.division?.name,
          unit_name: employee?.primary_assignment?.unit?.name,
          violation_date: violationDate,
          category,
          severity,
          title: title.trim(),
          description: description.trim(),
          action_taken: actionTaken.trim() || undefined,
          valid_from: validFrom || violationDate,
          valid_until: validUntil || null,
          follow_up: followUp.trim() || null,
          status,
          recorded_by: profile?.full_name || profile?.email || 'Admin HR',
        });
      }

      onSuccess();
      onClose();
    } catch (err) {
      console.error('Failed to save disciplinary record:', err);
      const msg = err instanceof Error ? err.message : '';
      setErrorMessage(msg || (isAr ? 'فشل حفظ السجل التأديبي.' : 'Gagal menyimpan catatan pelanggaran.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="disciplinary-modal-title"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          className="rounded-t-[28px] sm:rounded-[24px] w-full max-w-2xl bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col animate-scaleIn focus:outline-none"
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between shrink-0 bg-[var(--nx-surface)]">
            <div className="flex items-center gap-3">
              <ShieldAlert className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div>
                <h2
                  id="disciplinary-modal-title"
                  className="text-base font-bold text-[var(--nx-ink)] flex items-center gap-2"
                >
                  {initialData
                    ? isAr
                      ? 'تعديل سجل المخالفة التأديبية'
                      : 'Edit Data Pelanggaran Pegawai'
                    : isAr
                      ? 'تسجيل مخالفة تأديبية جديدة'
                      : 'Catat Pelanggaran Pegawai Baru'}
                </h2>
                <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">
                  {isAr
                    ? 'سجل رسمي للمخالفات والإنذارات وإجراءات Pembinaan'
                    : 'Pencatatan resmi pelanggaran tata tertib, sanksi SP, dan rekam pembinaan'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
              aria-label={isAr ? 'إغلاق' : 'Tutup'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form Content */}
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
            <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              {errorMessage && (
                <div className="p-3 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Row 1: Pilih Pegawai */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--nx-ink)] flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>{isAr ? 'الموظف المعني *' : 'Pegawai Terkait *'}</span>
                </label>
                <NativeSelect
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  placeholder={
                    isLoadingEmployees
                      ? isAr
                        ? 'جار تحميل الموظفين...'
                        : 'Memuat daftar pegawai...'
                      : isAr
                        ? 'اختر الموظف...'
                        : 'Pilih Pegawai Yayasan...'
                  }
                  searchable
                  searchPlaceholder={isAr ? 'ابحث بالاسم أو الرقم...' : 'Cari nama atau NIP pegawai...'}
                  fullWidth
                  disabled={Boolean(initialData)}
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {formatEmployeeNameWithTitles(emp)} ({emp.employee_code || '-'}) — {emp.primary_assignment?.unit?.name || 'Unit Kerja'}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              {/* Row 2: Tanggal Pelanggaran & Kategori */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="font-semibold text-[var(--nx-ink)] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                    <span>{isAr ? 'تاريخ وقوع المخالفة *' : 'Tanggal Pelanggaran *'}</span>
                  </label>
                  <input
                    type="date"
                    value={violationDate}
                    onChange={(e) => {
                      setViolationDate(e.target.value);
                      if (!validFrom) setValidFrom(e.target.value);
                    }}
                    required
                    className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] text-xs nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'نوع / تصنيف المخالفة *' : 'Kategori Pelanggaran *'}
                  </label>
                  <NativeSelect
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DisciplinaryCategory)}
                    fullWidth
                  >
                    {DISCIPLINARY_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {isAr ? cat.labelAr : cat.labelId}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>

              {/* Row 3: Tingkat Sanksi / Tindakan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'مستوى العقوبة / الإجراء *' : 'Tingkat Sanksi / Sanksi SP *'}
                  </label>
                  <NativeSelect
                    data-testid="select-severity"
                    aria-label="Tingkat Sanksi / Sanksi SP *"
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as DisciplinarySeverity)}
                    fullWidth
                  >
                    {DISCIPLINARY_SEVERITIES.map((sev) => (
                      <option key={sev.value} value={sev.value}>
                        {isAr ? sev.labelAr : sev.labelId}
                      </option>
                    ))}
                  </NativeSelect>
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'حالة السجل التأديبي *' : 'Status Catatan *'}
                  </label>
                  <NativeSelect
                    value={status}
                    onChange={(e) => setStatus(e.target.value as DisciplinaryStatus)}
                    fullWidth
                  >
                    <option value="active">{isAr ? 'نشط / سار المفعول' : 'Aktif / Berlaku'}</option>
                    <option value="resolved">{isAr ? 'تمت التسوية / إنهاء الإجراء' : 'Selesai / Terbina'}</option>
                    <option value="appealed">{isAr ? 'قيد التظلم والمراجعة' : 'Proses Banding / Klarifikasi'}</option>
                    <option value="cancelled">{isAr ? 'ملغي' : 'Dibatalkan'}</option>
                  </NativeSelect>
                </div>
              </div>

              {/* Row 4: Judul Pelanggaran */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--nx-ink)] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>{isAr ? 'عنوان المخالفة الموجز *' : 'Judul / Perkara Pelanggaran *'}</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: التأخر المتكرر عن حصص الفجر بدون عذر...'
                      : 'Contoh: Keterlambatan mengajar berulang / kelalaian piket malam...'
                  }
                  required
                  className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] text-xs focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>

              {/* Row 5: Deskripsi & Kronologi */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'تفاصيل الواقعة والوقائع المثبتة *' : 'Kronologi & Deskripsi Kejadian *'}
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    isAr
                      ? 'اكتب شرحاً وافياً عن ملابسات المخالفة والتاريخ والأدلة...'
                      : 'Jelaskan kronologi kejadian, saksi/temuan, dan aturan pondok yang dilanggar...'
                  }
                  required
                  className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] text-xs focus:outline-none focus:border-[var(--nx-focus)] resize-y"
                />
              </div>

              {/* Row 6: Tindakan / Sanksi Nyata */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'الإجراء المتخذ تفصيلاً' : 'Tindakan / Sanksi yang Diberikan'}
                </label>
                <input
                  type="text"
                  value={actionTaken}
                  onChange={(e) => setActionTaken(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: إصدار خطاب إنذار أول مع تعهد خطي بعدم التكرار...'
                      : 'Contoh: Penerbitan SP 1 resmi dan penandatanganan pakta integritas...'
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] text-xs focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>

              {/* Row 7: Masa Berlaku Sanksi (Mulai s.d. Berakhir) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'ساري من تاريخ' : 'Berlaku Sejak'}
                  </label>
                  <input
                    type="date"
                    value={validFrom}
                    onChange={(e) => setValidFrom(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] text-xs nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'حتى تاريخ (نهاية العقوبة)' : 'Berlaku Hingga (Masa Kedaluwarsa Sanksi)'}
                  </label>
                  <input
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] text-xs nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                  />
                  <p className="text-[10px] text-[var(--nx-ink)]">
                    {isSpEligibleForPemutihan(severity)
                      ? isAr
                        ? 'تلقائياً: 6 أشهر فترة تبييض الإنذار'
                        : 'Otomatis: 6 bulan masa pemutihan SP'
                      : isAr
                      ? 'حدد موعد انتهاء مفعول الإجراء التأديبي'
                      : 'Batas akhir berlakunya sanksi administratif'}
                  </p>
                </div>
              </div>

              {/* Informative Banner Khusus SP 1 & SP 2 Pemutihan */}
              {isSpEligibleForPemutihan(severity) && (
                <div className="p-3 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs flex items-start gap-2.5">
                  <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="font-bold block">
                      {isAr ? 'قاعدة التبييض الرسمي (6 أشهر):' : 'Ketentuan Pemutihan SP Yayasan (6 Bulan):'}
                    </span>
                    <p className="text-[11px] leading-relaxed">
                      {isAr
                        ? `يتم تبييض إنذار (${severity === 'sp_1' ? 'SP 1' : 'SP 2'}) للموظف تلقائياً بعد مرور 6 أشهر من تاريخ الإصدار (${validUntil || calculatePemutihanDate(validFrom || violationDate)}).`
                        : `Surat Peringatan (${severity === 'sp_1' ? 'SP 1' : 'SP 2'}) memiliki masa pemutihan resmi selama 6 bulan sejak tanggal diterbitkan (${validUntil || calculatePemutihanDate(validFrom || violationDate)}).`}
                    </p>
                  </div>
                </div>
              )}

              {/* Row 8: Tindak Lanjut & Catatan Pembinaan */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'ملاحظات المتابعة والتأهيل (Pembinaan)' : 'Tindak Lanjut & Rekomendasi Pembinaan'}
                </label>
                <textarea
                  rows={2}
                  value={followUp}
                  onChange={(e) => setFollowUp(e.target.value)}
                  placeholder={
                    isAr
                      ? 'ملاحظات المستشار أو رئيس الوحدة حول تحسن أداء الموظف...'
                      : 'Catatan pembinaan dari Kepala Unit / Kepala Divisi terkait perbaikan pegawai...'
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] text-xs focus:outline-none focus:border-[var(--nx-focus)] resize-y"
                />
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="px-5 py-3 border-t border-[var(--nx-hairline)] bg-[var(--nx-field)] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Batal'}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-5 py-2 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>{isAr ? 'جار الحفظ...' : 'Menyimpan...'}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {initialData
                        ? isAr
                          ? 'حفظ التعديلات'
                          : 'Simpan Perubahan'
                        : isAr
                          ? 'تسجيل المخالفة'
                          : 'Catat Pelanggaran'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
