// src/components/organization/AssignStaffModal.tsx
// Modal for assigning/adding staff to a specific organization unit

import React, { useState, useMemo, useRef } from 'react';
import {
  UserPlus,
  Search,
  X,
  Check,
  Building2,
  AlertCircle,
  Briefcase,
  Users,
  ShieldCheck,
} from 'lucide-react';
import type { OrgUnitNode } from '@/types/organization';
import type { Employee } from '@/types/employee';
import { formatEmployeeNameWithTitles } from '@/utils/employeeNameFormat';
import { ModalPortal } from '@/components/common';
import { NativeSelect } from '@/components/ui';
import { useDialogAccessibility } from '@/hooks/useDialogAccessibility';

interface AssignStaffModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAssignSuccess: (employee: Employee, unit: OrgUnitNode) => void;
  unit: OrgUnitNode | null;
  divisionId?: string;
  divisionName?: string;
  employees: Employee[];
  currentUnitMemberIds?: string[];
  branchKey?: string;
}

const COMMON_POSITIONS = [
  'Staf Pelaksana',
  'Sekretaris Unit',
  'Bendahara Unit',
  'Koordinator Lapangan',
  'Operator & Data Teknis',
  'Musyrif Harian',
  'Musyrifah Harian',
  'Pengampu Halaqah',
  'Petugas Sarana & Prasarana',
  'Lainnya (Kustom)',
];

export const AssignStaffModal: React.FC<AssignStaffModalProps> = ({
  isOpen,
  onClose,
  onAssignSuccess,
  unit,
  divisionId,
  divisionName,
  employees,
  currentUnitMemberIds = [],
  branchKey = 'ikhwan',
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'L' | 'P' | 'unassigned'>('all');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [selectedPosition, setSelectedPosition] = useState('Staf Pelaksana');
  const [customPosition, setCustomPosition] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  const handleClose = () => {
    setSelectedEmployeeId(null);
    setSearchQuery('');
    setGenderFilter('all');
    setSelectedPosition('Staf Pelaksana');
    setCustomPosition('');
    setErrorMsg(null);
    onClose();
  };

  useDialogAccessibility({
    isOpen: Boolean(isOpen && unit),
    onClose: handleClose,
    containerRef: dialogCardRef,
  });

  const existingMemberSet = useMemo(() => {
    return new Set(currentUnitMemberIds.map((id) => id.toLowerCase()));
  }, [currentUnitMemberIds]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return employees.filter((emp) => {
      // 1. Gender / branch filter
      if (genderFilter === 'L' && emp.gender !== 'L') return false;
      if (genderFilter === 'P' && emp.gender !== 'P') return false;
      if (genderFilter === 'unassigned') {
        const asgId = emp.primary_assignment?.unit_id;
        const asgName = emp.primary_assignment?.unit?.name;
        if (asgId || asgName) return false;
      }

      // 2. Search query filter
      if (!q) return true;
      const nameMatch =
        emp.full_name.toLowerCase().includes(q) ||
        formatEmployeeNameWithTitles(emp).toLowerCase().includes(q);
      const nipMatch = emp.nip && emp.nip.toLowerCase().includes(q);
      const codeMatch = emp.employee_code && emp.employee_code.toLowerCase().includes(q);
      const unitMatch = emp.primary_assignment?.unit?.name?.toLowerCase().includes(q);
      const posMatch = emp.primary_assignment?.position?.name?.toLowerCase().includes(q);

      return Boolean(nameMatch || nipMatch || codeMatch || unitMatch || posMatch);
    });
  }, [employees, searchQuery, genderFilter]);

  if (!isOpen || !unit) return null;

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);
  const isSelectedAlreadyInUnit = selectedEmployeeId
    ? existingMemberSet.has(selectedEmployeeId.toLowerCase())
    : false;

  const effectivePositionName =
    selectedPosition === 'Lainnya (Kustom)'
      ? customPosition.trim() || 'Staf Pelaksana'
      : selectedPosition;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedEmployeeId || !selectedEmployee) {
      setErrorMsg('Silakan pilih salah satu pegawai yang akan ditugaskan.');
      return;
    }

    if (isSelectedAlreadyInUnit) {
      setErrorMsg('Pegawai yang dipilih sudah terdaftar di unit ini.');
      return;
    }

    setSubmitting(true);
    try {
      const { organizationService } = await import('@/modules/organization/organizationService');
      const result = await organizationService.addStaffToUnit(unit.id, selectedEmployee.id, {
        positionName: effectivePositionName,
        divisionId,
        branchIdOrSlug: branchKey,
      });

      onAssignSuccess(result.employee, result.unit);
      handleClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menugaskan pegawai ke unit kerja.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4 bg-black/45 animate-fadeIn">
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="assign-staff-title"
          className="relative w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden focus:outline-none"
        >
          <div className="md:hidden w-9 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mt-2.5 shrink-0" />
          {/* Header */}
          <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between gap-2.5 bg-[var(--nx-surface)]">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <UserPlus className="w-5 h-5 text-[var(--nx-ink)] shrink-0 mt-0.5 sm:mt-0" />
              <div className="min-w-0">
                <h3
                  id="assign-staff-title"
                  className="font-semibold text-sm text-[var(--nx-ink)] leading-snug"
                >
                  Tambah Staf ke Unit Kerja
                </h3>
                <p className="text-xs text-[var(--nx-ink)] break-words leading-snug">
                  {unit.name} ({unit.code}) • {divisionName || 'Pohon Organisasi'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] shrink-0 transition-colors cursor-pointer"
              aria-label="Tutup Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form Content */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex items-start gap-2.5 text-xs text-[var(--nx-ink)]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--nx-ink)]" />
                <div className="flex-1">{errorMsg}</div>
              </div>
            )}

            {/* Target Unit Context Card */}
            <div className="p-3.5 rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Building2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                <span className="font-semibold text-[var(--nx-ink)]">
                  Unit Sasaran:
                </span>
                <span className="font-semibold text-[var(--nx-ink)]">
                  {unit.name}
                </span>
                <span className="text-[10px] font-mono font-semibold text-[var(--nx-ink)]">
                  · {unit.code}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--nx-ink)] font-medium">
                <Users className="w-3.5 h-3.5" />
                <span>Kepala: {unit.headName || 'Belum Ditunjuk'}</span>
              </div>
            </div>

            {/* Position / Jabatan Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                <span>Jabatan / Penugasan di Unit Ini</span>
              </label>
              <NativeSelect
                value={selectedPosition}
                onChange={(e) => setSelectedPosition(e.target.value)}
                className="w-full text-xs"
              >
                {COMMON_POSITIONS.map((pos) => (
                  <option key={pos} value={pos}>
                    {pos}
                  </option>
                ))}
              </NativeSelect>

              {selectedPosition === 'Lainnya (Kustom)' && (
                <div className="pt-1.5 animate-fadeIn">
                  <input
                    type="text"
                    value={customPosition}
                    onChange={(e) => setCustomPosition(e.target.value)}
                    placeholder="Ketik nama jabatan kustom (cth: Pengelola Laboratorium Komputer)"
                    className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 font-medium focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                    required
                  />
                </div>
              )}
            </div>

            {/* Employee Search & Filter Controls */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-semibold text-[var(--nx-ink)]">
                  Pilih Pegawai dari Master Database
                </label>
                <span className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                  Ditemukan {filteredEmployees.length} pegawai
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2 relative">
                  <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama pegawai, NIP, atau NIK..."
                    className="w-full ps-9 pe-3 py-2 text-xs rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 font-medium focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Hapus pencarian"
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] text-xs cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div>
                  <NativeSelect
                    value={genderFilter}
                    onChange={(e) =>
                      setGenderFilter(e.target.value as 'all' | 'L' | 'P' | 'unassigned')
                    }
                    className="w-full text-xs"
                  >
                    <option value="all">Semua Pegawai</option>
                    <option value="L">Ikhwan Saja</option>
                    <option value="P">Akhwat Saja</option>
                    <option value="unassigned">Belum Ada Unit</option>
                  </NativeSelect>
                </div>
              </div>
            </div>

            {/* Scrollable Employee List */}
            <div className="space-y-1.5 max-h-[300px] overflow-y-auto pe-1">
              {filteredEmployees.length === 0 ? (
                <div className="p-6 text-center rounded-[14px] bg-[var(--nx-field)] border border-dashed border-[var(--nx-hairline-strong)] text-xs text-[var(--nx-ink)]">
                  Tidak ditemukan pegawai yang cocok dengan kata kunci pencarian.
                </div>
              ) : (
                filteredEmployees.map((emp) => {
                  const isSelected = selectedEmployeeId === emp.id;
                  const isAlreadyInThisUnit = existingMemberSet.has(emp.id.toLowerCase());
                  const currentUnitName = emp.primary_assignment?.unit?.name;
                  const isAkhwat =
                    emp.gender === 'P' ||
                    emp.institution_id === '22222222-2222-2222-2222-222222222222';

                  return (
                    <div
                      key={emp.id}
                      onClick={() => {
                        if (!isAlreadyInThisUnit) {
                          setSelectedEmployeeId(emp.id);
                        }
                      }}
                      className={`p-3 rounded-[14px] border text-xs transition-all flex items-center justify-between gap-3 ${
                        isAlreadyInThisUnit
                          ? 'opacity-50 bg-[var(--nx-surface)] border-[var(--nx-hairline)] cursor-not-allowed'
                          : isSelected
                          ? 'bg-[var(--nx-surface)] border-2 border-[var(--nx-ink)] cursor-pointer'
                          : 'bg-[var(--nx-surface)] border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {/* Radio Indicator */}
                        <div
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            isAlreadyInThisUnit
                              ? 'border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] text-[var(--nx-ink)]'
                              : isSelected
                              ? 'border-[var(--nx-ink)] bg-[var(--nx-ink)] text-[var(--nx-on-ink)]'
                              : 'border-[var(--nx-hairline-strong)]'
                          }`}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5" />}
                          {isAlreadyInThisUnit && <Check className="w-2.5 h-2.5" />}
                        </div>

                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-[var(--nx-ink)] truncate">
                              {formatEmployeeNameWithTitles(emp)}
                            </span>
                            <span className="text-[10px] font-mono text-[var(--nx-ink)] nx-tabular">
                              NIP: {emp.nip || emp.employee_code || '-'}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-[10px] text-[var(--nx-ink)] flex-wrap">
                            <span className="font-semibold text-[var(--nx-ink)]">
                              {isAkhwat ? 'Akhwat' : 'Ikhwan'} ·
                            </span>

                            {currentUnitName ? (
                              <span
                                className={`truncate max-w-[200px] text-[var(--nx-ink)] ${
                                  isAlreadyInThisUnit ? 'font-semibold' : ''
                                }`}
                              >
                                {isAlreadyInThisUnit
                                  ? '• Terdaftar di unit ini'
                                  : `• Saat ini: ${currentUnitName}`}
                              </span>
                            ) : (
                              <span className="text-[var(--nx-ink)] italic">• Belum ada unit</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Status Badges */}
                      <div className="shrink-0 text-end">
                        {isAlreadyInThisUnit ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-ink)]">
                            <ShieldCheck className="w-3 h-3 text-[var(--nx-ink)]" />
                            <span>Sudah Terdaftar</span>
                          </span>
                        ) : isSelected ? (
                          <span className="text-[10px] font-semibold text-[var(--nx-ink)]">
                            Dipilih
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Reassignment Warning */}
            {selectedEmployee &&
              selectedEmployee.primary_assignment?.unit?.name &&
              !isSelectedAlreadyInUnit && (
                <div className="p-3 rounded-[14px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex items-start gap-2 text-xs text-[var(--nx-ink)]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--nx-ink)]" />
                  <div>
                    <strong>Pemberitahuan Perpindahan Unit:</strong> Pegawai{' '}
                    <strong>{formatEmployeeNameWithTitles(selectedEmployee)}</strong> saat ini tercatat di{' '}
                    <strong>{selectedEmployee.primary_assignment.unit.name}</strong>. Menugaskannya
                    ke unit ini akan memindahkan penugasan utamanya secara resmi ke{' '}
                    <strong>{unit.name}</strong>.
                  </div>
                </div>
              )}
          </form>

          {/* Footer */}
          <div className="px-4 sm:px-5 py-3 border-t border-[var(--nx-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[var(--nx-surface)]">
            <span className="text-xs text-[var(--nx-ink)] leading-snug">
              {selectedEmployee ? (
                <span>
                  Terpilih:{' '}
                  <strong className="text-[var(--nx-ink)]">
                    {formatEmployeeNameWithTitles(selectedEmployee)}
                  </strong>
                </span>
              ) : (
                'Pilih pegawai untuk melanjutkan'
              )}
            </span>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="flex-1 sm:flex-initial h-9 px-4 rounded-full bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] text-xs font-semibold hover:bg-[var(--nx-field)] whitespace-nowrap transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!selectedEmployeeId || isSelectedAlreadyInUnit || submitting}
                className="flex-1 sm:flex-initial h-9 px-4 sm:px-5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                {submitting ? (
                  <span>Menyimpan...</span>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                    <span>Tugaskan ke Unit</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
