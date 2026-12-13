import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Building2,
  User,
  Users,
  FileText,
  CheckCircle2,
  ChevronDown,
  UserCheck,
} from 'lucide-react';
import type { OrgDivisionNode } from '../../types/organization';
import type { Employee } from '../../types/employee';
import { organizationService } from '../../modules/organization/organizationService';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { ModalPortal } from '@/components/common';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import { useOverlayBackHandler } from '../../hooks/useOverlayBackHandler';

export interface DivisionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (division: OrgDivisionNode, isEdit: boolean) => void;
  divisionToEdit?: OrgDivisionNode | null;
  branchKey?: string;
  employees?: Employee[];
}

function getEmployeeInitials(name: string): string {
  const clean = name
    .replace(/^(Ustadz|Ustadzah|Dr\.|H\.|Hj\.|Ir\.|Drs\.|Dra\.|M\.)\s+/gi, '')
    .trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'KD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const DivisionFormModal: React.FC<DivisionFormModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  divisionToEdit,
  branchKey,
  employees,
}) => {
  const isEdit = Boolean(divisionToEdit);

  const [name, setName] = useState('');
  const [headName, setHeadName] = useState('');
  const [description, setDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Autofill Combobox State
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });

  useOverlayBackHandler({
    isOpen: isOpen && isDropdownOpen,
    id: 'division-leader-autofill',
    priority: 95,
    onClose: () => {
      setIsDropdownOpen(false);
      setHighlightedIndex(-1);
    },
  });

  // Employees master list
  const masterEmployees = useMemo(() => {
    return employees && employees.length > 0 ? employees : getStoredEmployees();
  }, [employees]);

  // Filtered employees for dropdown
  const filteredEmployees = useMemo(() => {
    const q = headName.trim().toLowerCase();
    if (!q) {
      return masterEmployees.slice(0, 15);
    }

    return masterEmployees
      .filter((emp) => {
        const nameMatch = emp.full_name.toLowerCase().includes(q);
        const codeMatch = emp.employee_code.toLowerCase().includes(q);
        const nipMatch = Boolean(emp.nip && emp.nip.toLowerCase().includes(q));
        const unitMatch = Boolean(
          emp.primary_assignment?.unit?.name &&
            emp.primary_assignment.unit.name.toLowerCase().includes(q)
        );
        const posMatch = Boolean(
          emp.primary_assignment?.position?.name &&
            emp.primary_assignment.position.name.toLowerCase().includes(q)
        );
        return nameMatch || codeMatch || nipMatch || unitMatch || posMatch;
      })
      .slice(0, 15);
  }, [masterEmployees, headName]);

  // Check if headName exactly or closely matches an existing employee
  const matchedEmployee = useMemo(() => {
    if (!headName.trim()) return null;
    const cleanHead = headName.trim().toLowerCase();
    return (
      masterEmployees.find(
        (emp) => emp.full_name.trim().toLowerCase() === cleanHead
      ) || null
    );
  }, [masterEmployees, headName]);

  useEffect(() => {
    if (isOpen) {
      if (divisionToEdit) {
        setName(divisionToEdit.name);
        setHeadName(divisionToEdit.headName);
        setDescription(divisionToEdit.description || '');
      } else {
        setName('');
        setHeadName('');
        setDescription('');
      }
      setErrorMsg(null);
      setIsSubmitting(false);
      setIsDropdownOpen(false);
      setHighlightedIndex(-1);
    }
  }, [isOpen, divisionToEdit]);

  // Click outside to close autofill dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    };

    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDropdownOpen]);

  if (!isOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || (e.key === 'Enter' && !matchedEmployee)) {
        e.preventDefault();
        setIsDropdownOpen(true);
        setHighlightedIndex(filteredEmployees.length > 0 ? 0 : -1);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredEmployees.length === 0) return;
      setHighlightedIndex((prev) =>
        prev < filteredEmployees.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredEmployees.length === 0) return;
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : filteredEmployees.length - 1
      );
    } else if (e.key === 'Enter') {
      if (filteredEmployees.length > 0) {
        const targetIdx = highlightedIndex >= 0 && highlightedIndex < filteredEmployees.length ? highlightedIndex : 0;
        e.preventDefault();
        e.stopPropagation();
        const selected = filteredEmployees[targetIdx];
        setHeadName(selected.full_name);
        setIsDropdownOpen(false);
        setHighlightedIndex(-1);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setIsDropdownOpen(false);
      setHighlightedIndex(-1);
    } else if (e.key === 'Tab') {
      setIsDropdownOpen(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Nama divisi wajib diisi.');
      return;
    }
    if (!headName.trim()) {
      setErrorMsg('Nama Kepala Divisi wajib diisi.');
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Deskripsi tugas divisi wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEdit && divisionToEdit) {
        organizationService.updateDivision(
          {
            divisionId: divisionToEdit.id,
            name: name.trim(),
            headName: headName.trim(),
            description: description.trim(),
          },
          branchKey
        );
        onSuccess(
          {
            ...divisionToEdit,
            name: name.trim(),
            headName: headName.trim(),
            description: description.trim(),
          },
          true
        );
      } else {
        const created = organizationService.addDivision(
          {
            name: name.trim(),
            headName: headName.trim(),
            description: description.trim(),
          },
          branchKey
        );
        onSuccess(created, false);
      }
      onClose();
    } catch {
      setErrorMsg('Terjadi kesalahan saat menyimpan divisi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="division-modal-title"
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
              <Building2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div>
                <h2
                  id="division-modal-title"
                  className="text-sm sm:text-base font-semibold text-[var(--nx-ink)]"
                >
                  {isEdit ? 'Edit Divisi Utama' : 'Tambah Divisi Utama Baru'}
                </h2>
                <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">
                  {isEdit
                    ? 'Perbarui nama divisi, deskripsi tugas, atau kepala divisi penanggung jawab'
                    : 'Bentuk direktorat atau divisi struktural baru di hierarki yayasan'}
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

              {/* Nama Divisi */}
              <div className="space-y-1.5">
                <label
                  htmlFor="division-name-input"
                  className="text-xs font-semibold text-[var(--nx-ink)]"
                >
                  Nama Divisi <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <input
                  id="division-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: 6. Divisi Pengembangan Wakaf & Aset"
                  className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 font-medium focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  required
                />
              </div>

              {/* Kepala Divisi with Autofill */}
              <div className="space-y-1.5 relative">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="division-head-input"
                    className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5"
                  >
                    <User className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                    <span>
                      Kepala Divisi <span className="text-[var(--nx-ink)]">*</span>
                    </span>
                  </label>
                  <div className="flex items-center gap-1 text-[11px] text-[var(--nx-ink)]">
                    <Users className="w-3 h-3 text-[var(--nx-ink)]" />
                    <span>Autofill Pegawai</span>
                  </div>
                </div>

                <div className="relative">
                  <div className="relative flex items-center">
                    <input
                      ref={inputRef}
                      id="division-head-input"
                      data-testid="input-division-leader"
                      type="text"
                      role="combobox"
                      aria-expanded={isDropdownOpen}
                      aria-autocomplete="list"
                      aria-controls="leader-autofill-dropdown"
                      value={headName}
                      onChange={(e) => {
                        setHeadName(e.target.value);
                        setIsDropdownOpen(true);
                        setHighlightedIndex(0);
                      }}
                      onFocus={() => {
                        setIsDropdownOpen(true);
                        setHighlightedIndex(-1);
                      }}
                      onKeyDown={handleKeyDown}
                      placeholder="Ketik nama atau NIP pegawai..."
                      className="w-full ps-3 pe-16 py-2 text-xs rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 font-medium focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                      required
                      autoComplete="off"
                    />

                    <div className="absolute end-2 flex items-center gap-1 text-[var(--nx-ink)]">
                      {headName && (
                        <button
                          type="button"
                          data-testid="btn-clear-leader"
                          onClick={() => {
                            setHeadName('');
                            setIsDropdownOpen(true);
                            setHighlightedIndex(-1);
                            inputRef.current?.focus();
                          }}
                          aria-label="Hapus nama"
                          className="p-1 text-[var(--nx-ink)] rounded-md transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="btn-toggle-leader-dropdown"
                        onClick={() => {
                          setIsDropdownOpen((prev) => !prev);
                          setHighlightedIndex(-1);
                          inputRef.current?.focus();
                        }}
                        aria-label="Tampilkan daftar pegawai"
                        className="p-1 text-[var(--nx-ink)] rounded-md transition-colors cursor-pointer"
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 text-[var(--nx-ink)] ${
                            isDropdownOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Dropdown Suggestions List */}
                  {isDropdownOpen && (
                    <div
                      ref={dropdownRef}
                      id="leader-autofill-dropdown"
                      data-nx-dropdown-open="true"
                      data-testid="leader-autofill-dropdown"
                      className="absolute z-50 inset-x-0 mt-1 bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] overflow-hidden animate-fadeIn"
                    >
                      <div className="px-3 py-2 bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] flex items-center justify-between text-[11px] text-[var(--nx-ink)]">
                        <span className="font-semibold flex items-center gap-1.5 text-[var(--nx-ink)]">
                          <Users className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                          <span>Master Pegawai ({filteredEmployees.length})</span>
                        </span>
                        <span className="text-[10px] text-[var(--nx-ink)]">
                          Klik / Tekan Enter untuk memilih
                        </span>
                      </div>

                      <div className="max-h-56 overflow-y-auto divide-y divide-[var(--nx-hairline)]">
                        {filteredEmployees.length === 0 ? (
                          <div className="p-4 text-center text-xs text-[var(--nx-ink)]">
                            <p className="font-medium">
                              Tidak ditemukan pegawai dengan kata kunci &quot;{headName}&quot;
                            </p>
                            <p className="text-[11px] text-[var(--nx-ink)] mt-1">
                              Anda tetap dapat menggunakan nama ini sebagai penanggung jawab kustom.
                            </p>
                          </div>
                        ) : (
                          filteredEmployees.map((emp, index) => {
                            const isSelected =
                              emp.full_name.trim().toLowerCase() ===
                              headName.trim().toLowerCase();
                            const isHighlighted = index === highlightedIndex;

                            return (
                              <button
                                key={emp.id}
                                type="button"
                                data-testid={`leader-suggestion-${emp.id}`}
                                onClick={() => {
                                  setHeadName(emp.full_name);
                                  setIsDropdownOpen(false);
                                  setHighlightedIndex(-1);
                                }}
                                onMouseEnter={() => setHighlightedIndex(index)}
                                className={`w-full text-start px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                                  isHighlighted
                                    ? 'bg-[var(--nx-field)] text-[var(--nx-ink)]'
                                    : isSelected
                                    ? 'bg-[var(--nx-field)] text-[var(--nx-ink)] font-semibold'
                                    : 'hover:bg-[var(--nx-field)] text-[var(--nx-ink)]'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-7 h-7 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-center justify-center font-semibold text-xs shrink-0">
                                    {getEmployeeInitials(emp.full_name)}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-semibold text-xs text-[var(--nx-ink)] truncate">
                                      {emp.full_name}
                                    </p>
                                    <p className="text-[11px] text-[var(--nx-ink)] truncate">
                                      <span className="font-mono nx-tabular">
                                        {emp.employee_code || emp.nip}
                                      </span>
                                      {emp.primary_assignment?.unit?.name
                                        ? ` • ${emp.primary_assignment.unit.name}`
                                        : ''}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {emp.employee_code?.includes('IKH') && (
                                    <span className="text-[10px] text-[var(--nx-ink)] font-medium">
                                      Ikhwan
                                    </span>
                                  )}
                                  {emp.employee_code?.includes('AKH') && (
                                    <span className="text-[10px] text-[var(--nx-ink)] font-medium">
                                      Akhwat
                                    </span>
                                  )}
                                  {isSelected && (
                                    <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                                  )}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Matched Employee Info Badge */}
                {matchedEmployee ? (
                  <div
                    data-testid="selected-leader-badge"
                    className="flex items-center justify-between p-2.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs animate-fadeIn"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <UserCheck className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                      <div className="truncate">
                        <div className="font-semibold text-[var(--nx-ink)] truncate flex items-center gap-1.5">
                          <span>Terhubung ke Data Pegawai</span>
                          <span className="text-[11px] text-[var(--nx-ink)] font-mono nx-tabular">
                            • {matchedEmployee.employee_code || matchedEmployee.nip}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--nx-ink)] truncate">
                          {matchedEmployee.primary_assignment?.unit?.name ||
                            matchedEmployee.primary_assignment?.position?.name ||
                            'Pegawai Terdaftar'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsDropdownOpen(true);
                        inputRef.current?.focus();
                      }}
                      className="text-[11px] font-semibold text-[var(--nx-ink)] hover:underline shrink-0 ms-2 cursor-pointer"
                    >
                      Ganti
                    </button>
                  </div>
                ) : headName.trim().length > 0 ? (
                  <p className="text-[11px] text-[var(--nx-ink)] italic">
                    * Nama dimasukkan secara manual (tidak terhubung ke master data pegawai)
                  </p>
                ) : null}
              </div>

              {/* Deskripsi Divisi */}
              <div className="space-y-1.5">
                <label
                  htmlFor="division-desc-input"
                  className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>
                    Deskripsi & Tanggung Jawab Divisi <span className="text-[var(--nx-ink)]">*</span>
                  </span>
                </label>
                <textarea
                  id="division-desc-input"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan mandat utama, lingkup operasional, dan arah divisi..."
                  className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors resize-none leading-relaxed"
                  required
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
                <span>{isEdit ? 'Simpan Perubahan Divisi' : 'Tambahkan Divisi'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
};
