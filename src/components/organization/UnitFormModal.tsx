import React, { useState, useEffect, useMemo, useRef } from 'react';
import { X, Layers, Building2, User, Users, FileText, CheckCircle2 } from 'lucide-react';
import type { OrgDivisionNode, OrgUnitNode } from '../../types/organization';
import type { Employee } from '../../types/employee';
import { NativeSelect } from '../ui/NativeSelect';
import { ModalPortal } from '@/components/common';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import {
  organizationService,
  getStandardUnitsForDivision,
} from '../../modules/organization/organizationService';
import { EmployeeAutofillInput } from './EmployeeAutofillInput';

export interface UnitFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (unit: OrgUnitNode, isEdit: boolean) => void;
  divisions: OrgDivisionNode[];
  initialDivisionId?: string;
  unitToEdit?: { divisionId: string; unit: OrgUnitNode } | null;
  branchKey?: string;
  employees?: Employee[];
}

export const UnitFormModal: React.FC<UnitFormModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  divisions,
  initialDivisionId,
  unitToEdit,
  branchKey,
  employees,
}) => {
  const isEdit = Boolean(unitToEdit);

  const [divisionId, setDivisionId] = useState('');
  const [selectedUnitOption, setSelectedUnitOption] = useState('');
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [headName, setHeadName] = useState('');
  const [employeeCount, setEmployeeCount] = useState<number>(0);
  const [description, setDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });

  const currentDivision = useMemo(() => {
    return divisions.find((d) => d.id === divisionId);
  }, [divisions, divisionId]);

  const standardUnits = useMemo(() => {
    if (!divisionId) return [];
    return getStandardUnitsForDivision(divisionId, currentDivision?.name);
  }, [divisionId, currentDivision]);

  useEffect(() => {
    if (isOpen) {
      if (unitToEdit) {
        setDivisionId(unitToEdit.divisionId);
        setName(unitToEdit.unit.name);
        setCode(unitToEdit.unit.code);
        setHeadName(unitToEdit.unit.headName);
        setEmployeeCount(unitToEdit.unit.employeeCount || 0);
        setDescription(unitToEdit.unit.description || '');

        const divUnits = getStandardUnitsForDivision(
          unitToEdit.divisionId,
          divisions.find((d) => d.id === unitToEdit.divisionId)?.name
        );
        const match = divUnits.find(
          (u) =>
            u.name.toLowerCase() === unitToEdit.unit.name.toLowerCase() ||
            u.code === unitToEdit.unit.code
        );
        if (match) {
          setSelectedUnitOption(match.name);
          setIsCustomMode(false);
        } else {
          setSelectedUnitOption('__custom__');
          setIsCustomMode(true);
        }
      } else {
        const defaultDivId = initialDivisionId || divisions[0]?.id || '';
        setDivisionId(defaultDivId);
        setSelectedUnitOption('');
        setIsCustomMode(false);
        setName('');
        setCode('');
        setHeadName('');
        setEmployeeCount(0);
        setDescription('');
      }
      setErrorMsg(null);
      setIsSubmitting(false);
    }
  }, [isOpen, unitToEdit, initialDivisionId, divisions]);

  if (!isOpen) return null;

  const handleDivisionChange = (newDivisionId: string) => {
    setDivisionId(newDivisionId);
    if (!isEdit) {
      setSelectedUnitOption('');
      setIsCustomMode(false);
      setName('');
      setCode('');
      setHeadName('');
      setDescription('');
    }
  };

  const handleUnitOptionChange = (val: string) => {
    setSelectedUnitOption(val);

    if (val === '__custom__') {
      setIsCustomMode(true);
      setName('');
      setCode('');
    } else if (!val) {
      setIsCustomMode(false);
      setName('');
      setCode('');
    } else {
      setIsCustomMode(false);
      const matched = standardUnits.find((u) => u.name === val || u.code === val);
      if (matched) {
        setName(matched.name);
        setCode(matched.code);
        if (!headName || headName === 'Belum Ditunjuk') {
          setHeadName(matched.headName || '');
        }
        if (!description) {
          setDescription(matched.description || '');
        }
      } else {
        setName(val);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Silakan pilih unit dari daftar atau masukkan nama unit.');
      return;
    }
    if (!code.trim()) {
      setErrorMsg('Kode unit kerja wajib diisi (misal: TU_HR, AKAD_UMUM).');
      return;
    }
    if (!divisionId) {
      setErrorMsg('Silakan pilih divisi induk unit ini.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEdit && unitToEdit) {
        organizationService.updateUnit(
          {
            divisionId,
            unitId: unitToEdit.unit.id,
            name: name.trim(),
            code: code.trim().toUpperCase(),
            headName: headName.trim() || 'Belum Ditunjuk',
            employeeCount: Number(employeeCount) || 0,
            description: description.trim(),
          },
          branchKey
        );
        onSuccess(
          {
            id: unitToEdit.unit.id,
            name: name.trim(),
            code: code.trim().toUpperCase(),
            headName: headName.trim() || 'Belum Ditunjuk',
            employeeCount: Number(employeeCount) || 0,
            description: description.trim(),
          },
          true
        );
      } else {
        const created = organizationService.addUnit(
          {
            divisionId,
            name: name.trim(),
            code: code.trim().toUpperCase(),
            headName: headName.trim() || 'Belum Ditunjuk',
            employeeCount: Number(employeeCount) || 0,
            description: description.trim(),
          },
          branchKey
        );
        onSuccess(created, false);
      }
      onClose();
    } catch {
      setErrorMsg('Terjadi kesalahan saat menyimpan data unit kerja.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unit-modal-title"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
        onClick={onClose}
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          className="w-full max-w-lg bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col animate-scaleIn focus:outline-none"
          onClick={(e) => e.stopPropagation()}
        >
        <div className="md:hidden w-9 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mt-2.5 shrink-0" />
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between shrink-0 bg-[var(--nx-surface)]">
          <div className="flex items-center gap-3">
            <Layers className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            <div>
              <h2
                id="unit-modal-title"
                className="text-sm sm:text-base font-semibold text-[var(--nx-ink)]"
              >
                {isEdit ? 'Edit Unit / Departemen' : 'Tambah Unit / Departemen Baru'}
              </h2>
              <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">
                {isEdit
                  ? 'Perbarui rincian, penanggung jawab, atau struktur divisi unit'
                  : 'Daftarkan unit operasional baru di yayasan'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            {errorMsg && (
              <div className="p-3 rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium animate-fadeIn">
                {errorMsg}
              </div>
            )}

            {/* Divisi Induk */}
            <div className="space-y-1.5">
              <label
                htmlFor="unit-division-select"
                className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5"
              >
                <Building2 className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                <span>Divisi Induk</span>
                <span className="text-[var(--nx-ink)]">*</span>
              </label>
              <NativeSelect
                id="unit-division-select"
                aria-label="Divisi Induk"
                value={divisionId}
                onChange={(e) => handleDivisionChange(e.target.value)}
                fullWidth
                triggerClassName="bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[12px] hover:border-[var(--nx-hairline-strong)] text-xs min-h-[42px]"
              >
                {divisions.map((div) => (
                  <option key={div.id} value={div.id}>
                    {div.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            {/* Nama Unit (Dropdown) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="unit-name-select"
                  className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5"
                >
                  <Layers className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>Nama Unit / Departemen</span>
                  <span className="text-[var(--nx-ink)]">*</span>
                </label>
                {!isCustomMode && name && (
                  <button
                    type="button"
                    onClick={() => setIsCustomMode(true)}
                    className="text-[11px] text-[var(--nx-ink)] hover:underline font-semibold cursor-pointer"
                  >
                    Kustomisasi Nama
                  </button>
                )}
              </div>
              <NativeSelect
                id="unit-name-select"
                aria-label="Nama Unit / Departemen"
                value={isCustomMode ? '__custom__' : selectedUnitOption}
                onChange={(e) => handleUnitOptionChange(e.target.value)}
                fullWidth
                triggerClassName="bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[12px] hover:border-[var(--nx-hairline-strong)] text-xs min-h-[42px]"
              >
                <option value="">-- Pilih Unit / Departemen --</option>
                {standardUnits.map((u) => (
                  <option key={u.code} value={u.name}>
                    {u.name} ({u.code})
                  </option>
                ))}
                <option value="__custom__">+ Input Unit Kustom / Lainnya...</option>
              </NativeSelect>
            </div>

            {/* Kode Unit & Jumlah Staf */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="unit-code-input"
                  className="text-xs font-semibold text-[var(--nx-ink)]"
                >
                  Kode Unit <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <input
                  id="unit-code-input"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="TU_HR"
                  className="w-full px-3 py-2 text-xs font-mono uppercase font-semibold rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="unit-staff-input"
                  className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>Jumlah Staf</span>
                </label>
                <input
                  id="unit-staff-input"
                  type="number"
                  min="0"
                  max="500"
                  value={employeeCount}
                  onChange={(e) => setEmployeeCount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-xs font-mono font-semibold rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-ink)] transition-colors nx-tabular"
                />
                <span className="text-[10px] text-[var(--nx-ink)] block leading-tight">
                  Staf dapat ditambahkan dan dikeluarkan secara langsung pada bagan via tombol <strong>+ Staf</strong>.
                </span>
              </div>
            </div>

            {/* Custom Unit Name Input when isCustomMode is active */}
            {isCustomMode && (
              <div className="space-y-1.5 animate-fadeIn">
                <label
                  htmlFor="unit-name-input"
                  className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5"
                >
                  <span>Nama Unit Kustom</span>
                  <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <input
                  id="unit-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Unit Lab Bahasa & Multimedia"
                  className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 font-medium focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  required
                />
              </div>
            )}

            {/* Selected unit indicator with custom option */}
            {!isCustomMode && name && (
              <div className="flex items-center justify-between px-3 py-2 rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-xs text-[var(--nx-ink)]">
                <span className="break-words whitespace-normal">
                  Unit terpilih: <strong className="font-semibold">{name}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setIsCustomMode(true)}
                  className="underline font-medium shrink-0 ms-2 cursor-pointer"
                >
                  Kustomisasi Nama
                </button>
              </div>
            )}

            {/* Kepala Unit / Koordinator */}
            <div className="space-y-1.5">
              <label
                htmlFor="unit-head-input"
                className="text-xs font-semibold text-[var(--nx-ink)] flex items-center justify-between"
              >
                <div className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>Kepala Unit / Koordinator</span>
                </div>
                <span className="text-[10px] text-[var(--nx-ink)] font-normal">
                  Autofill data pegawai
                </span>
              </label>
              <EmployeeAutofillInput
                id="unit-head-input"
                value={headName}
                onChange={(val) => setHeadName(val)}
                placeholder="Contoh: Ustadz Ahmad Fauzi"
                employees={employees}
                branchKey={branchKey}
              />
            </div>

            {/* Deskripsi / Uraian Tugas */}
            <div className="space-y-1.5">
              <label
                htmlFor="unit-desc-input"
                className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                <span>Deskripsi / Uraian Tugas Singkat</span>
              </label>
              <textarea
                id="unit-desc-input"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Uraian singkat fokus operasional dan lingkup tugas unit..."
                className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors resize-none leading-relaxed"
              />
            </div>
          </div>

          {/* Footer Action Buttons */}
          <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--nx-hairline)] flex items-center justify-end gap-2 bg-[var(--nx-surface)] shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="h-9 px-4 rounded-full text-xs font-semibold text-[var(--nx-ink)] bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] whitespace-nowrap transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 sm:px-5 rounded-full text-xs font-semibold text-[var(--nx-on-ink)] bg-[var(--nx-ink)] hover:opacity-90 transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{isEdit ? 'Simpan Perubahan Unit' : 'Tambahkan Unit'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
};
