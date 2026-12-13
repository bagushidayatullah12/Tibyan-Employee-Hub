import { useState, useEffect, useRef } from 'react';
import { X, Plus, Trash2, Calculator, CheckCircle2 } from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import { NativeSelect } from '../ui/NativeSelect';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { calculateKpiScore } from '../../services/kpiService';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';
import {
  KPI_CATEGORIES,
  type EmployeeKpiRecord,
  type CreateKpiPayload,
  type KpiIndicatorItem,
  type KpiCategory,
  type KpiRecordStatus,
} from '../../types/kpi';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (payload: CreateKpiPayload) => Promise<void>;
  initialData?: EmployeeKpiRecord | null;
  institutionId?: string;
}

export function KpiFormModal({ isOpen, onClose, onSave, initialData, institutionId }: Props) {
  const employees = getStoredEmployees();

  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [periodName, setPeriodName] = useState('Semester Ganjil 2026/2027');
  const [periodStart, setPeriodStart] = useState('2026-07-01');
  const [periodEnd, setPeriodEnd] = useState('2026-12-31');
  const [status, setStatus] = useState<KpiRecordStatus>('evaluated');
  const [evaluatorName, setEvaluatorName] = useState('');
  const [summaryNotes, setSummaryNotes] = useState('');

  const [indicators, setIndicators] = useState<KpiIndicatorItem[]>([
    {
      id: 'ind-new-1',
      title: 'Tingkat Kehadiran Shalat Berjamaah / Halaqah',
      category: 'kepengasuhan_adab',
      target_value: 100,
      unit: '%',
      weight: 35,
      actual_value: 95,
      score: 95,
    },
    {
      id: 'ind-new-2',
      title: 'Kedisiplinan Presensi Mesin Solution P208',
      category: 'kedisiplinan_presensi',
      target_value: 95,
      unit: '%',
      weight: 35,
      actual_value: 90,
      score: 95,
    },
    {
      id: 'ind-new-3',
      title: 'Kualitas Pelayanan Administrasi & Laporan Santri',
      category: 'administrasi_layanan',
      target_value: 100,
      unit: '%',
      weight: 30,
      actual_value: 92,
      score: 92,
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
      setSelectedEmployeeId(initialData.employee_id);
      setPeriodName(initialData.period_name);
      setPeriodStart(initialData.period_start);
      setPeriodEnd(initialData.period_end);
      setStatus(initialData.status);
      setEvaluatorName(initialData.evaluator_name || '');
      setSummaryNotes(initialData.summary_notes || '');
      setIndicators(
        initialData.indicators_json?.length
          ? initialData.indicators_json
          : []
      );
    } else {
      setSelectedEmployeeId(employees[0]?.id || '');
      setPeriodName('Semester Ganjil 2026/2027');
      setPeriodStart('2026-07-01');
      setPeriodEnd('2026-12-31');
      setStatus('evaluated');
      setEvaluatorName('Admin HR At Tibyan');
      setSummaryNotes('');
    }
    setErrorMsg(null);
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const selectedEmp = employees.find((e) => e.id === selectedEmployeeId);
  const { totalScore, grade, indicatorsWithScores } = calculateKpiScore(indicators);
  const totalWeight = indicators.reduce((acc, curr) => acc + (Number(curr.weight) || 0), 0);

  const handleAddIndicator = () => {
    const newItem: KpiIndicatorItem = {
      id: `ind-${Date.now()}`,
      title: '',
      category: 'pengajaran_tahfidz',
      target_value: 100,
      unit: '%',
      weight: 10,
      actual_value: 0,
      score: 0,
    };
    setIndicators([...indicators, newItem]);
  };

  const handleRemoveIndicator = (index: number) => {
    setIndicators(indicators.filter((_, idx) => idx !== index));
  };

  const handleIndicatorChange = (index: number, field: keyof KpiIndicatorItem, value: unknown) => {
    const updated = [...indicators];
    updated[index] = {
      ...updated[index],
      [field]: value,
    };
    setIndicators(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp && !initialData) {
      setErrorMsg('Pilih pegawai terlebih dahulu.');
      return;
    }

    if (indicators.length === 0) {
      setErrorMsg('Minimal sertakan 1 indikator KPI.');
      return;
    }

    if (Math.abs(totalWeight - 100) > 0.5) {
      setErrorMsg(`Total bobot indikator saat ini adalah ${totalWeight}%. Harus tepat 100%.`);
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const payload: CreateKpiPayload = {
        institution_id: selectedEmp?.institution_id || institutionId || '11111111-1111-1111-1111-111111111111',
        employee_id: selectedEmp?.id || initialData!.employee_id,
        employee_name: formatEmployeeNameWithTitles(selectedEmp, initialData?.employee_name || 'Pegawai'),
        employee_code: selectedEmp?.employee_code || initialData!.employee_code,
        division_name: selectedEmp?.primary_assignment?.division?.name || initialData?.division_name,
        unit_name: selectedEmp?.primary_assignment?.unit?.name || initialData?.unit_name,
        position_name: selectedEmp?.primary_assignment?.position?.name || initialData?.position_name,
        period_name: periodName.trim(),
        period_start: periodStart,
        period_end: periodEnd,
        indicators_json: indicatorsWithScores,
        total_score: totalScore,
        grade,
        status,
        evaluator_name: evaluatorName.trim(),
        summary_notes: summaryNotes.trim(),
      };

      await onSave(payload);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan KPI pegawai');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          className="rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] w-full max-w-3xl my-0 sm:my-6 overflow-hidden flex flex-col max-h-[92dvh] animate-scaleIn focus:outline-none"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[var(--nx-hairline)] shrink-0 bg-[var(--nx-surface)]">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[var(--nx-ink)]">
                {initialData ? 'Edit Target & Evaluasi KPI Pegawai' : 'Buat Target & Evaluasi KPI Baru'}
              </h2>
              <p className="text-xs text-[var(--nx-ink)]">
                Tetapkan indikator, bobot penilaian, dan nilai capaian kinerja berkala pegawai
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Tutup"
              className="p-1.5 rounded-full text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form Content */}
          <form onSubmit={handleSubmit} className="overflow-y-auto p-4 sm:p-6 space-y-5 flex-1">
            {errorMsg && (
              <div className="p-3 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            {/* Bagian Pegawai */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1.5">
                  Pilih Pegawai *
                </label>
                <NativeSelect
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  disabled={Boolean(initialData)}
                  className="w-full text-xs"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {formatEmployeeNameWithTitles(emp)} ({emp.employee_code})
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1.5">
                  Nama Periode Penilaian *
                </label>
                <input
                  type="text"
                  value={periodName}
                  onChange={(e) => setPeriodName(e.target.value)}
                  placeholder="Contoh: Semester Ganjil 2026/2027"
                  required
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>
            </div>

            {/* Info Pegawai Terpilih */}
            {selectedEmp && (
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-[var(--nx-ink)]">Unit / Divisi:</span>
                  <span className="font-semibold text-[var(--nx-ink)]">
                    {selectedEmp.primary_assignment?.unit?.name || selectedEmp.primary_assignment?.division?.name || '-'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--nx-ink)]">Jabatan:</span>
                  <span className="font-semibold text-[var(--nx-ink)]">
                    {selectedEmp.primary_assignment?.position?.name || '-'}
                  </span>
                </div>
              </div>
            )}

            {/* Periode Tanggal */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1.5">
                  Tanggal Mulai *
                </label>
                <input
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1.5">
                  Tanggal Berakhir *
                </label>
                <input
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1.5">
                  Status Evaluasi
                </label>
                <NativeSelect
                  value={status}
                  onChange={(e) => setStatus(e.target.value as KpiRecordStatus)}
                  className="w-full text-xs"
                >
                  <option value="active">Target Aktif</option>
                  <option value="evaluated">Sudah Dinilai (Evaluated)</option>
                  <option value="finalized">Final (Terkunci)</option>
                  <option value="draft">Draft</option>
                </NativeSelect>
              </div>
            </div>

            {/* Live Score Summary Preview */}
            <div className="p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Calculator className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <div className="text-xs font-bold text-[var(--nx-ink)]">
                    Kalkulasi Total Skor KPI
                  </div>
                  <div className="text-[11px] text-[var(--nx-ink)]">
                    Total Bobot: <span className="text-[var(--nx-ink)] font-bold">{totalWeight}%</span> (Harus 100%)
                  </div>
                </div>
              </div>

              <div className="text-end">
                <div className="text-xl sm:text-2xl font-bold text-[var(--nx-ink)] font-mono nx-tabular">
                  {totalScore}
                </div>
                <div className="text-xs font-bold text-[var(--nx-ink)]">
                  Predikat: {grade}
                </div>
              </div>
            </div>

            {/* Indikator KPI Builder */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[var(--nx-ink)] uppercase tracking-wider">
                  Daftar Indikator Penilaian KPI
                </label>
                <button
                  type="button"
                  onClick={handleAddIndicator}
                  className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] px-3 py-1 text-xs flex items-center gap-1 font-semibold text-[var(--nx-ink)] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Indikator</span>
                </button>
              </div>

              <div className="space-y-3">
                {indicators.map((ind, idx) => (
                  <div key={ind.id || idx} className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--nx-ink)]">
                        Indikator #{idx + 1}
                      </span>
                      {indicators.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveIndicator(idx)}
                          className="p-1 text-[var(--nx-ink)] hover:opacity-80 cursor-pointer"
                          title="Hapus Indikator"
                          aria-label="Hapus Indikator"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <input
                          type="text"
                          value={ind.title}
                          onChange={(e) => handleIndicatorChange(idx, 'title', e.target.value)}
                          placeholder="Judul Indikator (e.g. Setoran Tahfidz Santri)"
                          required
                          className="w-full px-3 py-1.5 rounded-xl text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-focus)]"
                        />
                      </div>
                      <div>
                        <NativeSelect
                          value={ind.category}
                          onChange={(e) => handleIndicatorChange(idx, 'category', e.target.value as KpiCategory)}
                          className="w-full text-xs"
                        >
                          {KPI_CATEGORIES.map((cat) => (
                            <option key={cat.value} value={cat.value}>
                              {cat.labelId}
                            </option>
                          ))}
                        </NativeSelect>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <span className="block text-[10px] text-[var(--nx-ink)] mb-0.5">Target</span>
                        <input
                          type="number"
                          value={ind.target_value}
                          onChange={(e) => handleIndicatorChange(idx, 'target_value', Number(e.target.value))}
                          required
                          min={1}
                          className="w-full px-2.5 py-1.5 rounded-xl text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--nx-ink)] mb-0.5">Satuan</span>
                        <input
                          type="text"
                          value={ind.unit}
                          onChange={(e) => handleIndicatorChange(idx, 'unit', e.target.value)}
                          placeholder="%, Hari, Sesi"
                          required
                          className="w-full px-2.5 py-1.5 rounded-xl text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-focus)]"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--nx-ink)] mb-0.5">Bobot (%)</span>
                        <input
                          type="number"
                          value={ind.weight}
                          onChange={(e) => handleIndicatorChange(idx, 'weight', Number(e.target.value))}
                          required
                          min={1}
                          max={100}
                          className="w-full px-2.5 py-1.5 rounded-xl text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--nx-ink)] mb-0.5">Capaian Aktual</span>
                        <input
                          type="number"
                          value={ind.actual_value}
                          onChange={(e) => handleIndicatorChange(idx, 'actual_value', Number(e.target.value))}
                          min={0}
                          className="w-full px-2.5 py-1.5 rounded-xl text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:border-[var(--nx-focus)]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Evaluator & Catatan */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1.5">
                  Nama Penilai / Evaluator
                </label>
                <input
                  type="text"
                  value={evaluatorName}
                  onChange={(e) => setEvaluatorName(e.target.value)}
                  placeholder="e.g. Kepala Divisi / Admin HR"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1.5">
                  Catatan Evaluasi / Rekomendasi
                </label>
                <input
                  type="text"
                  value={summaryNotes}
                  onChange={(e) => setSummaryNotes(e.target.value)}
                  placeholder="e.g. Tingkatkan pengawalan adab santri"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--nx-hairline)]">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-5 py-2 text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSubmitting ? 'Menyimpan...' : 'Simpan Data KPI'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
