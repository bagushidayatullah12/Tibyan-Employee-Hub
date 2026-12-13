import { useState, useEffect, useRef } from 'react';
import { X, Plus, Trash2, CheckCircle2, BookOpen } from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import { Button } from '../ui';
import { NativeSelect } from '../ui/NativeSelect';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import {
  SOP_CATEGORIES,
  SOP_TARGET_SCOPES,
  type WorkSopRecord,
  type CreateSopPayload,
  type SopStepItem,
  type SopCategory,
  type SopTargetScope,
  type SopStatus,
} from '../../types/sop';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (payload: CreateSopPayload) => Promise<void>;
  initialData?: WorkSopRecord | null;
  institutionId?: string;
}

const INPUT_CLASS =
  'w-full px-3.5 py-2.5 rounded-[14px] text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]';

export function SopFormModal({ isOpen, onClose, onSave, initialData, institutionId }: Props) {
  const employees = getStoredEmployees();

  const [sopCode, setSopCode] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<SopCategory>('akademik_tahfidz');
  const [targetScope, setTargetScope] = useState<SopTargetScope>('all');
  const [divisionName, setDivisionName] = useState('');
  const [positionName, setPositionName] = useState('');
  const [targetEmployeeId, setTargetEmployeeId] = useState('');
  const [version, setVersion] = useState('1.0');
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState('');
  const [status, setStatus] = useState<SopStatus>('active');

  const [steps, setSteps] = useState<SopStepItem[]>([
    {
      step_number: 1,
      title: 'Persiapan & Kehadiran Tepat Waktu',
      description: 'Menyiapkan berkas/perangkat 10 menit sebelum jam kerja dimulai.',
      pic_role: 'Petugas Terkait',
      is_mandatory: true,
    },
    {
      step_number: 2,
      title: 'Pelaksanaan Prosedur Utama',
      description: 'Melaksanakan tugas sesuai panduan standar tanpa penundaan.',
      pic_role: 'Petugas Terkait',
      is_mandatory: true,
    },
    {
      step_number: 3,
      title: 'Pencatatan & Pelaporan Hasil',
      description: 'Mencatat penyelesaian pada formulir atau logbook berkala.',
      pic_role: 'Petugas Terkait',
      is_mandatory: false,
    },
  ]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });

  useEffect(() => {
    if (!isOpen) return;

    if (initialData) {
      setSopCode(initialData.sop_code);
      setTitle(initialData.title);
      setCategory(initialData.category);
      setTargetScope(initialData.target_scope);
      setDivisionName(initialData.division_name || '');
      setPositionName(initialData.position_name || '');
      setTargetEmployeeId(initialData.target_employee_id || '');
      setVersion(initialData.version || '1.0');
      setEffectiveDate(initialData.effective_date);
      setSummary(initialData.summary);
      setStatus(initialData.status);
      setSteps(
        initialData.steps_json?.length
          ? initialData.steps_json
          : []
      );
    } else {
      setSopCode(`SOP-${Date.now().toString().slice(-4)}`);
      setTitle('');
      setCategory('akademik_tahfidz');
      setTargetScope('all');
      setDivisionName('');
      setPositionName('');
      setTargetEmployeeId('');
      setVersion('1.0');
      setEffectiveDate(new Date().toISOString().slice(0, 10));
      setSummary('');
      setStatus('active');
    }
    setErrorMsg(null);
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const handleAddStep = () => {
    const nextNumber = steps.length + 1;
    const newStep: SopStepItem = {
      step_number: nextNumber,
      title: '',
      description: '',
      pic_role: 'Petugas Terkait',
      is_mandatory: true,
    };
    setSteps([...steps, newStep]);
  };

  const handleRemoveStep = (index: number) => {
    const filtered = steps.filter((_, idx) => idx !== index);
    const renumbered = filtered.map((st, idx) => ({ ...st, step_number: idx + 1 }));
    setSteps(renumbered);
  };

  const handleStepChange = (index: number, field: keyof SopStepItem, value: unknown) => {
    const updated = [...steps];
    updated[index] = {
      ...updated[index],
      [field]: value,
    };
    setSteps(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Judul SOP Kerja wajib diisi.');
      return;
    }
    if (!summary.trim()) {
      setErrorMsg('Ringkasan SOP Kerja wajib diisi.');
      return;
    }
    if (steps.length === 0) {
      setErrorMsg('Minimal sertakan 1 langkah prosedur kerja.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    const selectedEmployee = employees.find((e) => e.id === targetEmployeeId);

    try {
      const payload: CreateSopPayload = {
        institution_id: institutionId || '11111111-1111-1111-1111-111111111111',
        sop_code: sopCode.trim(),
        title: title.trim(),
        category,
        target_scope: targetScope,
        division_name: divisionName.trim() || undefined,
        position_name: positionName.trim() || undefined,
        target_employee_id: targetEmployeeId || undefined,
        target_employee_name: selectedEmployee?.full_name || undefined,
        version: version.trim(),
        effective_date: effectiveDate,
        summary: summary.trim(),
        steps_json: steps,
        status,
        created_by_name: 'Admin HR At Tibyan',
      };

      await onSave(payload);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan SOP Kerja');
    } finally {
      setIsSubmitting(false);
    }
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
          className="w-full max-w-3xl rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[92dvh] focus:outline-none"
        >
          {/* Mobile drag handle */}
          <div
            className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0"
            aria-hidden="true"
          />

          {/* Header */}
          <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--nx-hairline)] shrink-0 gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <BookOpen className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold text-[var(--nx-ink)]">
                  {initialData ? 'Edit Dokumen SOP Kerja' : 'Terbitkan SOP Kerja Baru'}
                </h2>
                <p className="text-xs text-[var(--nx-ink)]">
                  Standar Prosedur Kerja transparan yang dapat diakses oleh seluruh pegawai
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="w-9 h-9 rounded-full bg-transparent border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form Content */}
          <form onSubmit={handleSubmit} className="overflow-y-auto p-5 sm:p-6 space-y-5 flex-1">
            {errorMsg && (
              <div className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {/* Kode & Judul */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Nomor / Kode SOP *
                </label>
                <input
                  type="text"
                  value={sopCode}
                  onChange={(e) => setSopCode(e.target.value.toUpperCase())}
                  placeholder="e.g. SOP-TAH-001"
                  required
                  className={`${INPUT_CLASS} uppercase font-semibold nx-tabular`}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Judul Standar Operasional Prosedur *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Prosedur Pelaksanaan Halaqah & Mutabaah Santri"
                  required
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            {/* Kategori, Cakupan, dan Status */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Kategori SOP
                </label>
                <NativeSelect
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SopCategory)}
                  className="w-full text-xs"
                >
                  {SOP_CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.labelId}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Cakupan Sasaran Prosedur
                </label>
                <NativeSelect
                  value={targetScope}
                  onChange={(e) => setTargetScope(e.target.value as SopTargetScope)}
                  className="w-full text-xs"
                >
                  {SOP_TARGET_SCOPES.map((sc) => (
                    <option key={sc.value} value={sc.value}>
                      {sc.labelId}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Status Publikasi
                </label>
                <NativeSelect
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SopStatus)}
                  className="w-full text-xs"
                >
                  <option value="active">Aktif & Berlaku</option>
                  <option value="draft">Draft (Konsep)</option>
                  <option value="archived">Diarsipkan (Kadaluarsa)</option>
                </NativeSelect>
              </div>
            </div>

            {/* Field kondisional berdasarkan targetScope */}
            {targetScope === 'division' && (
              <div>
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Nama Divisi Terkait
                </label>
                <input
                  type="text"
                  value={divisionName}
                  onChange={(e) => setDivisionName(e.target.value)}
                  placeholder="e.g. Bidang Kepengasuhan & Asrama"
                  className={INPUT_CLASS}
                />
              </div>
            )}

            {targetScope === 'position' && (
              <div>
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Nama Jabatan Spesifik
                </label>
                <input
                  type="text"
                  value={positionName}
                  onChange={(e) => setPositionName(e.target.value)}
                  placeholder="e.g. Musyrif Asrama Putra / Guru Diniyah"
                  className={INPUT_CLASS}
                />
              </div>
            )}

            {targetScope === 'employee' && (
              <div>
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Pilih Pegawai Tertentu
                </label>
                <NativeSelect
                  value={targetEmployeeId}
                  onChange={(e) => setTargetEmployeeId(e.target.value)}
                  className="w-full text-xs"
                >
                  <option value="">-- Pilih Pegawai --</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.employee_code})
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}

            {/* Versi & Tanggal Efektif */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Versi Dokumen
                </label>
                <input
                  type="text"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="1.0"
                  required
                  className={`${INPUT_CLASS} nx-tabular`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                  Tanggal Efektif Berlaku *
                </label>
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  required
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            {/* Ringkasan SOP */}
            <div>
              <label className="block text-xs font-medium text-[var(--nx-ink)] mb-1.5">
                Ringkasan / Tujuan Prosedur Kerja *
              </label>
              <textarea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Jelaskan ringkasan tujuan, sasaran, dan hasil yang diharapkan dari pelaksanaan SOP ini..."
                rows={2}
                required
                className={`${INPUT_CLASS} resize-none`}
              />
            </div>

            {/* Step-by-Step Builder */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[var(--nx-ink)] uppercase tracking-wider">
                  Langkah-Langkah Kerja Prosedur
                </label>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleAddStep}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Langkah</span>
                </Button>
              </div>

              <div className="space-y-3">
                {steps.map((st, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[var(--nx-ink)] nx-tabular shrink-0">
                          {st.step_number}.
                        </span>
                        <span className="text-xs font-semibold text-[var(--nx-ink)]">
                          Langkah Kerja #{st.step_number}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <label className="flex items-center gap-1.5 text-xs text-[var(--nx-ink)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={st.is_mandatory}
                            onChange={(e) => handleStepChange(idx, 'is_mandatory', e.target.checked)}
                            className="rounded accent-[var(--nx-ink)]"
                          />
                          <span>Wajib Dilakukan</span>
                        </label>
                        {steps.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveStep(idx)}
                            className="p-1.5 rounded-full text-[var(--nx-ink)] border border-transparent hover:border-[var(--nx-hairline-strong)] transition-colors cursor-pointer"
                            title="Hapus Langkah"
                            aria-label="Hapus Langkah"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          value={st.title}
                          onChange={(e) => handleStepChange(idx, 'title', e.target.value)}
                          placeholder="Judul langkah (e.g. Absensi Kehadiran Santri)"
                          required
                          className="w-full px-3 py-2 rounded-[12px] text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                        />
                      </div>
                      <div>
                        <input
                          type="text"
                          value={st.pic_role || ''}
                          onChange={(e) => handleStepChange(idx, 'pic_role', e.target.value)}
                          placeholder="PIC / Pelaksana"
                          className="w-full px-3 py-2 rounded-[12px] text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                        />
                      </div>
                    </div>

                    <div>
                      <textarea
                        value={st.description}
                        onChange={(e) => handleStepChange(idx, 'description', e.target.value)}
                        placeholder="Rincian petunjuk teknis instruksi pelaksanaan langkah kerja..."
                        rows={2}
                        required
                        className="w-full px-3 py-2 rounded-[12px] text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] resize-none"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--nx-hairline)]">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSubmitting ? 'Menerbitkan...' : 'Simpan & Publikasikan SOP'}</span>
              </Button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
