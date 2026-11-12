import React, { useState, useEffect, useMemo, useRef } from 'react';
import { User, CheckCircle2, ChevronDown, X, Search, UserCheck } from 'lucide-react';
import type { Employee } from '../../types/employee';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';

export interface EmployeeAutofillInputProps {
  id?: string;
  value: string;
  onChange: (value: string, selectedEmployee?: Employee | null) => void;
  placeholder?: string;
  employees?: Employee[];
  branchKey?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  'data-testid'?: string;
}

function getEmployeeInitials(name: string): string {
  const clean = name
    .replace(/^(Ustadz|Ustadzah|Dr\.|H\.|Hj\.|Ir\.|Drs\.|Dra\.|M\.)\s+/gi, '')
    .trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'KU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const EmployeeAutofillInput: React.FC<EmployeeAutofillInputProps> = ({
  id = 'unit-head-input',
  value,
  onChange,
  placeholder = 'Contoh: Ustadz Ahmad Fauzi',
  employees: propEmployees,
  branchKey,
  disabled = false,
  required = false,
  className = '',
  'data-testid': testId,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  // Fallback to stored employees if prop not provided
  const allEmployees = useMemo(() => {
    if (propEmployees && propEmployees.length > 0) {
      return propEmployees;
    }
    return getStoredEmployees();
  }, [propEmployees]);

  // Determine branch institution id
  const branchInstitutionId = useMemo(() => {
    if (branchKey === 'akhwat') {
      return '22222222-2222-2222-2222-222222222222';
    }
    return '11111111-1111-1111-1111-111111111111';
  }, [branchKey]);

  // Filter and sort suggestions
  const filteredEmployees = useMemo(() => {
    const q = (value || '').trim().toLowerCase();

    // Base list
    let list = allEmployees;

    if (q) {
      list = allEmployees.filter((emp) => {
        const nameMatch = (emp.full_name || '').toLowerCase().includes(q);
        const codeMatch = (emp.employee_code || '').toLowerCase().includes(q);
        const nipMatch = (emp.nip || '').toLowerCase().includes(q);
        const unitMatch = (emp.primary_assignment?.unit?.name || '').toLowerCase().includes(q);
        const posMatch = (emp.primary_assignment?.position?.name || '').toLowerCase().includes(q);
        return nameMatch || codeMatch || nipMatch || unitMatch || posMatch;
      });
    }

    // Sort: current branch first, then active status, then alphabetical name
    return [...list].sort((a, b) => {
      // 1. Same branch priority
      const aSameBranch = a.institution_id === branchInstitutionId ? 1 : 0;
      const bSameBranch = b.institution_id === branchInstitutionId ? 1 : 0;
      if (aSameBranch !== bSameBranch) return bSameBranch - aSameBranch;

      // 2. Exact name prefix priority when query exists
      if (q) {
        const aStarts = a.full_name.toLowerCase().startsWith(q) ? 1 : 0;
        const bStarts = b.full_name.toLowerCase().startsWith(q) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
      }

      // 3. Active employees first
      if (a.active !== b.active) return a.active ? -1 : 1;

      // 4. Alphabetical
      return a.full_name.localeCompare(b.full_name, 'id');
    }).slice(0, 15);
  }, [allEmployees, value, branchInstitutionId]);

  // Detect if current value matches an employee in the system
  const matchedEmployee = useMemo(() => {
    const trimmed = (value || '').trim().toLowerCase();
    if (!trimmed) return null;
    return (
      allEmployees.find(
        (e) =>
          e.full_name.trim().toLowerCase() === trimmed ||
          (e.employee_code && e.employee_code.toLowerCase() === trimmed) ||
          (e.nip && e.nip.toLowerCase() === trimmed)
      ) || null
    );
  }, [allEmployees, value]);

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Scroll active item into view when navigating with keyboard
  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listRef.current) {
      const itemEl = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
      if (itemEl && typeof itemEl.scrollIntoView === 'function') {
        itemEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [highlightedIndex, isOpen]);

  const handleSelectEmployee = (emp: Employee) => {
    onChange(emp.full_name, emp);
    setIsOpen(false);
    setHighlightedIndex(-1);
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('', null);
    setIsOpen(false);
    setHighlightedIndex(-1);
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsOpen(true);
        setHighlightedIndex(0);
        return;
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < filteredEmployees.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : filteredEmployees.length - 1
      );
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && highlightedIndex < filteredEmployees.length) {
        e.preventDefault();
        handleSelectEmployee(filteredEmployees[highlightedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const isUnitHead = id === 'unit-head-input';

  return (
    <div ref={containerRef} className="relative w-full space-y-1.5" data-testid={testId}>
      {/* Input Group */}
      <div className="relative flex items-center">
        <div className="absolute start-3 pointer-events-none text-[var(--nx-text-3)]">
          <User className="w-3.5 h-3.5" />
        </div>

        <input
          ref={inputRef}
          id={id}
          data-testid={testId || (isUnitHead ? 'input-unit-head' : 'input-autofill')}
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value, null);
            if (!isOpen) setIsOpen(true);
            setHighlightedIndex(0);
          }}
          onFocus={() => {
            setIsOpen(true);
            setHighlightedIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={`${id}-suggestions`}
          className={`w-full ps-9 pe-16 py-2 text-xs rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] font-medium focus:outline-none focus:border-[var(--nx-brand)] transition-colors ${className}`}
        />

        {/* Action icons end: clear & dropdown chevron */}
        <div className="absolute end-2 flex items-center gap-1">
          {value && !disabled && (
            <button
              type="button"
              data-testid={isUnitHead ? 'btn-clear-unit-head' : 'btn-clear-autofill'}
              onClick={handleClear}
              aria-label="Bersihkan input nama kepala unit"
              className="p-1 rounded-md text-[var(--nx-text-3)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            data-testid={isUnitHead ? 'btn-toggle-unit-head-dropdown' : 'btn-toggle-autofill'}
            onClick={() => {
              if (!disabled) {
                setIsOpen((prev) => !prev);
                inputRef.current?.focus();
              }
            }}
            aria-label="Buka saran pegawai"
            className="p-1 rounded-md text-[var(--nx-text-3)] hover:text-[var(--nx-brand)] transition-colors cursor-pointer"
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                isOpen ? 'rotate-180 text-[var(--nx-brand)]' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Verified Match Pill */}
      {matchedEmployee ? (
        <div
          data-testid={isUnitHead ? 'selected-unit-head-badge' : 'selected-autofill-badge'}
          className="flex items-center justify-between p-2.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs animate-fadeIn"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-full bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center font-semibold text-[10px] shrink-0">
              <UserCheck className="w-3.5 h-3.5" />
            </div>
            <div className="truncate">
              <div className="font-semibold text-[var(--nx-text)] truncate flex items-center gap-1.5">
                <span>Terhubung ke Data Pegawai</span>
                <span className="text-[10px] px-1.5 py-0.5 bg-[var(--nx-surface)] text-[var(--nx-success)] font-mono rounded border border-[var(--nx-hairline)] nx-tabular">
                  {matchedEmployee.employee_code || matchedEmployee.nip}
                </span>
              </div>
              <p className="text-[11px] text-[var(--nx-text-2)] truncate">
                <strong className="text-[var(--nx-text)] font-medium">
                  {matchedEmployee.full_name}
                </strong>
                {matchedEmployee.primary_assignment?.unit?.name && (
                  <span> • {matchedEmployee.primary_assignment.unit.name}</span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsOpen(true);
              inputRef.current?.focus();
            }}
            className="text-[11px] font-semibold text-[var(--nx-brand)] hover:underline shrink-0 ms-2 cursor-pointer"
          >
            Ganti
          </button>
        </div>
      ) : value.trim().length > 0 ? (
        <p className="text-[11px] text-[var(--nx-text-2)] italic">
          * Nama dimasukkan secara manual (tidak terhubung ke master data pegawai)
        </p>
      ) : null}

      {/* Suggestion Dropdown Popover */}
      {isOpen && (
        <div
          id={`${id}-suggestions`}
          data-testid={isUnitHead ? 'unit-head-autofill-dropdown' : `${id}-dropdown`}
          role="listbox"
          className="absolute z-50 inset-x-0 top-full mt-1 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[16px] shadow-[var(--nx-shadow-menu)] overflow-hidden animate-fadeIn"
        >
          {/* Header indicator */}
          <div className="px-3 py-2 bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] flex items-center justify-between text-[11px] text-[var(--nx-text-2)] font-semibold">
            <span className="flex items-center gap-1.5 text-[var(--nx-text)]">
              <Search className="w-3.5 h-3.5 text-[var(--nx-brand)]" />
              <span>Master Pegawai ({filteredEmployees.length})</span>
            </span>
            <span className="text-[10px] text-[var(--nx-text-3)] font-normal">
              Klik / Tekan Enter untuk memilih
            </span>
          </div>

          <ul
            ref={listRef}
            className="max-h-56 overflow-y-auto divide-y divide-[var(--nx-hairline)]"
          >
            {filteredEmployees.length === 0 ? (
              <li className="p-4 text-center text-xs text-[var(--nx-text-2)]">
                <p className="font-medium">
                  Tidak ditemukan pegawai dengan kata kunci &quot;{value}&quot;
                </p>
                <p className="text-[11px] text-[var(--nx-text-3)] mt-1">
                  Anda tetap dapat menggunakan nama ini sebagai penanggung jawab kustom.
                </p>
              </li>
            ) : (
              filteredEmployees.map((emp, idx) => {
                const isHighlighted = idx === highlightedIndex;
                const isSelected =
                  value.trim().toLowerCase() === emp.full_name.trim().toLowerCase();
                const isIkhwan =
                  emp.institution_id === '11111111-1111-1111-1111-111111111111';

                return (
                  <li
                    key={emp.id}
                    role="option"
                    aria-selected={isSelected}
                    data-testid={`unit-head-suggestion-${emp.id}`}
                    onMouseDown={(e) => {
                      // Prevent blur before click fires
                      e.preventDefault();
                    }}
                    onClick={() => handleSelectEmployee(emp)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`w-full text-start px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                      isHighlighted
                        ? 'bg-[var(--nx-brand-soft)] text-[var(--nx-brand)]'
                        : isSelected
                        ? 'bg-[var(--nx-field)] text-[var(--nx-text)]'
                        : 'hover:bg-[var(--nx-field)] text-[var(--nx-text)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center font-semibold text-xs shrink-0">
                        {getEmployeeInitials(emp.full_name)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-[var(--nx-text)] truncate">
                          {emp.full_name}
                        </p>
                        <p className="text-[11px] text-[var(--nx-text-2)] truncate">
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
                      {isIkhwan ? (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] font-medium">
                          Ikhwan
                        </span>
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] font-medium">
                          Akhwat
                        </span>
                      )}
                      {isSelected && (
                        <CheckCircle2 className="w-4 h-4 text-[var(--nx-brand)] shrink-0" />
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
};
