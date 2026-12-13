import React, { useState, useMemo, useRef } from 'react';
import {
  Printer,
  Eye,
  EyeOff,
  FileText,
  X,
  ShieldCheck,
} from 'lucide-react';
import { NativeSelect } from '../ui/NativeSelect';
import { useUIStore } from '../../stores/useUIStore';
import { ROLE_DISPLAY_NAMES } from '../../services/userManagementService';
import { organizationService } from '../../modules/organization/organizationService';
import { ModalPortal } from '@/components/common';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import type { UserAccount } from '../../types/userManagement';
import type { Employee } from '../../types/employee';
import type { RoleCode } from '../../types/auth';

export type PdfExportScope = 'all' | 'division' | 'unit';

export interface UserPdfExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: UserAccount[];
  employees: Employee[];
  institutionName?: string;
  currentUserFullName?: string;
}

export interface EnrichedUserAccount extends UserAccount {
  division_name: string;
  division_id?: string;
  unit_name: string;
  unit_id?: string;
  position_title?: string;
}

export function UserPdfExportModal({
  isOpen,
  onClose,
  accounts,
  employees,
  institutionName = 'Yayasan Pondok Pesantren At-Tibyan',
  currentUserFullName = 'Administrator HRD',
}: UserPdfExportModalProps) {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  // Configuration state
  const [scope, setScope] = useState<PdfExportScope>('all');
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });
  const [selectedDivision, setSelectedDivision] = useState<string>('');
  const [selectedUnit, setSelectedUnit] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [showInitialPassword, setShowInitialPassword] = useState<boolean>(false);

  // 1. Build lookup maps for employee assignments
  const employeeLookup = useMemo(() => {
    const byId = new Map<string, Employee>();
    const byCode = new Map<string, Employee>();
    const byEmail = new Map<string, Employee>();

    employees.forEach((emp) => {
      if (emp.id) byId.set(emp.id, emp);
      if (emp.employee_code) byCode.set(emp.employee_code.toLowerCase().trim(), emp);
      if (emp.email) byEmail.set(emp.email.toLowerCase().trim(), emp);
    });

    return { byId, byCode, byEmail };
  }, [employees]);

  // 2. Enrich all accounts with division & unit data
  const enrichedAccounts: EnrichedUserAccount[] = useMemo(() => {
    return accounts.map((acc) => {
      let matchedEmp: Employee | undefined;

      if (acc.employee_id && employeeLookup.byId.has(acc.employee_id)) {
        matchedEmp = employeeLookup.byId.get(acc.employee_id);
      } else if (acc.employee_code && employeeLookup.byCode.has(acc.employee_code.toLowerCase().trim())) {
        matchedEmp = employeeLookup.byCode.get(acc.employee_code.toLowerCase().trim());
      } else if (acc.email && employeeLookup.byEmail.has(acc.email.toLowerCase().trim())) {
        matchedEmp = employeeLookup.byEmail.get(acc.email.toLowerCase().trim());
      }

      const divisionName = matchedEmp?.primary_assignment?.division?.name?.trim() || 'Pusat / Non-Divisi';
      const divisionId = matchedEmp?.primary_assignment?.division?.id;
      const unitName = matchedEmp?.primary_assignment?.unit?.name?.trim() || 'Pusat / Non-Unit';
      const unitId = matchedEmp?.primary_assignment?.unit?.id;
      const positionTitle = matchedEmp?.primary_assignment?.position?.name;

      return {
        ...acc,
        division_name: divisionName,
        division_id: divisionId,
        unit_name: unitName,
        unit_id: unitId,
        position_title: positionTitle,
      };
    });
  }, [accounts, employeeLookup]);

  // 3. Extract unique divisions list from organizationService and employees
  const divisionOptions = useMemo(() => {
    const set = new Set<string>();

    // From enriched accounts
    enrichedAccounts.forEach((acc) => {
      if (acc.division_name && acc.division_name !== 'Pusat / Non-Divisi') {
        set.add(acc.division_name.trim());
      }
    });

    // From organization service (normalized without leading numbers to avoid duplicates)
    try {
      const orgDivs = organizationService.getDivisions();
      orgDivs.forEach((d) => {
        if (!d.name) return;
        const cleanName = d.name.replace(/^\d+\.\s*(?:Divisi\s+)?/i, '').trim();
        const exists = Array.from(set).some(
          (existing) =>
            existing.toLowerCase() === cleanName.toLowerCase() ||
            existing.toLowerCase().includes(cleanName.toLowerCase()) ||
            cleanName.toLowerCase().includes(existing.toLowerCase())
        );
        if (!exists) {
          set.add(cleanName);
        }
      });
    } catch {
      // Ignore fallback
    }

    // Also include 'Pusat / Non-Divisi' if any account has it
    if (enrichedAccounts.some((a) => a.division_name === 'Pusat / Non-Divisi')) {
      set.add('Pusat / Non-Divisi');
    }

    return Array.from(set).sort();
  }, [enrichedAccounts]);

  // Set default division when division options change and scope is 'division'
  React.useEffect(() => {
    if (scope === 'division') {
      if (divisionOptions.length > 0 && (!selectedDivision || !divisionOptions.includes(selectedDivision))) {
        setSelectedDivision(divisionOptions[0]);
      }
    }
  }, [scope, divisionOptions, selectedDivision]);

  // 4. Extract unit options (filtered by selected division if applicable)
  const unitOptions = useMemo(() => {
    const set = new Set<string>();

    // From accounts matching the division
    enrichedAccounts.forEach((acc) => {
      if (!selectedDivision || acc.division_name.toLowerCase().trim() === selectedDivision.toLowerCase().trim()) {
        if (acc.unit_name && acc.unit_name !== 'Pusat / Non-Unit') {
          set.add(acc.unit_name.trim());
        }
      }
    });

    // From organization service
    try {
      const orgDivs = organizationService.getDivisions();
      orgDivs.forEach((d) => {
        const cleanDivName = d.name.replace(/^\d+\.\s*(?:Divisi\s+)?/i, '').trim();
        const matchesDiv =
          !selectedDivision ||
          d.name.trim().toLowerCase() === selectedDivision.toLowerCase() ||
          cleanDivName.toLowerCase() === selectedDivision.toLowerCase();

        if (matchesDiv) {
          d.units.forEach((u) => {
            if (u.name) {
              const uName = u.name.trim();
              const exists = Array.from(set).some((ex) => ex.toLowerCase() === uName.toLowerCase());
              if (!exists) {
                set.add(uName);
              }
            }
          });
        }
      });
    } catch {
      // Ignore fallback
    }

    // Fallback: if no units found for this division, add all units from accounts
    if (set.size === 0) {
      enrichedAccounts.forEach((acc) => {
        if (acc.unit_name) set.add(acc.unit_name.trim());
      });
    }

    return Array.from(set).sort();
  }, [enrichedAccounts, selectedDivision]);

  // Set default unit when unit options change
  React.useEffect(() => {
    if (unitOptions.length > 0 && (!selectedUnit || !unitOptions.includes(selectedUnit))) {
      setSelectedUnit(unitOptions[0]);
    }
  }, [unitOptions, selectedUnit]);

  // 5. Filter accounts based on active scope and filters
  const filteredAccounts = useMemo(() => {
    return enrichedAccounts.filter((acc) => {
      // Status filter
      if (statusFilter !== 'all') {
        if (acc.status !== statusFilter) return false;
      }

      // Scope filter
      if (scope === 'division') {
        if (!selectedDivision) return true;
        return acc.division_name.toLowerCase().trim() === selectedDivision.toLowerCase().trim();
      }

      if (scope === 'unit') {
        if (!selectedUnit) return true;
        return acc.unit_name.toLowerCase().trim() === selectedUnit.toLowerCase().trim();
      }

      return true;
    });
  }, [enrichedAccounts, scope, selectedDivision, selectedUnit, statusFilter]);

  // Summary counts
  const totalCount = filteredAccounts.length;
  const activeCount = filteredAccounts.filter((a) => a.status === 'active').length;
  const suspendedCount = filteredAccounts.filter((a) => a.status === 'suspended').length;

  // Print handler: prints formatted document or opens native print dialog
  const handlePrint = () => {
    window.print();
  };

  if (!isOpen) return null;

  const currentDateFormatted = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const getScopeSubtitle = () => {
    if (scope === 'all') {
      return isAr ? 'النطاق: جميع المستخدمين في النظام' : 'Lingkup Dokumen: Seluruh Pengguna Sistem';
    }
    if (scope === 'division') {
      return isAr
        ? `النطاق: قسم / شعبة ${selectedDivision}`
        : `Lingkup Dokumen: Per Divisi — ${selectedDivision}`;
    }
    return isAr
      ? `النطاق: وحدة العمل ${selectedUnit} (القسم: ${selectedDivision || 'الكل'})`
      : `Lingkup Dokumen: Per Unit Kerja — ${selectedUnit}${selectedDivision ? ` (Divisi: ${selectedDivision})` : ''}`;
  };

  const formatRoleLabel = (acc: UserAccount): string => {
    if (acc.role_codes && acc.role_codes.length > 0) {
      return acc.role_codes.map((r) => ROLE_DISPLAY_NAMES[r as RoleCode] || r).join(', ');
    }
    return acc.role_name || ROLE_DISPLAY_NAMES[acc.role_code] || acc.role_code;
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-pdf-export-title"
        onClick={onClose}
        className="printable-modal fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-5 bg-black/45 animate-fade-in print:p-0 print:bg-white print:static overflow-y-auto"
      >
      <div
        ref={dialogCardRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[95dvh] flex flex-col rounded-t-[28px] sm:rounded-[24px] overflow-hidden animate-scale-in bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] [box-shadow:var(--nx-shadow-menu)] print:border-none print:shadow-none print:w-full print:max-w-none print:rounded-none print:bg-white print:max-h-none print:text-black focus:outline-none"
      >
        <div className="w-10 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mt-2.5 sm:hidden print:hidden shrink-0" />

        {/* MODAL TOOLBAR (Hidden during print) */}
        <div className="flex items-center justify-between p-4 sm:px-5 border-b border-[var(--nx-hairline)] bg-[var(--nx-surface)] print:hidden">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            <div>
              <h2 id="user-pdf-export-title" className="text-sm font-semibold text-[var(--nx-ink)]">
                {isAr ? 'تصدير وتحميل حسابات المستخدمين (PDF A4)' : 'Unduh & Cetak PDF Pengguna (Format A4)'}
              </h2>
              <p className="text-[11px] text-[var(--nx-ink)]">
                {isAr
                  ? 'تصفية وتصدير قائمة الحسابات لجميع المستخدمين، لكل قسم أو لكل وحدة'
                  : 'Ekspor dokumen resmi data akun pengguna: Seluruh Pengguna, Per Divisi, atau Per Unit Kerja'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handlePrint}
              data-testid="btn-print-pdf-dialog"
              className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 transition-opacity whitespace-nowrap"
              title="Cetak atau Simpan sebagai PDF Format A4"
            >
              <Printer className="w-4 h-4" />
              <span>{isAr ? 'طباعة / حفظ PDF' : 'Cetak / Simpan PDF (A4)'}</span>
            </button>
            <button
              onClick={onClose}
              data-testid="btn-close-pdf-modal"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] transition-colors shrink-0"
              aria-label="Tutup Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* CONTROLS & FILTER SECTION (Hidden during print) */}
        <div className="p-4 bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] space-y-3.5 print:hidden">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {/* 1. Scope Selector */}
            <div>
              <label className="block text-[11px] font-semibold text-[var(--nx-ink)] uppercase mb-1">
                {isAr ? 'نطاق التصدير' : 'Lingkup Ekspor'}
              </label>
              <div className="grid grid-cols-3 gap-1 bg-[var(--nx-surface)] p-1 rounded-full border border-[var(--nx-hairline)]" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={scope === 'all'}
                  data-testid="scope-all"
                  onClick={() => {
                    setScope('all');
                    setSelectedDivision('');
                  }}
                  className={`h-8 px-2 rounded-full text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center ${
                    scope === 'all'
                      ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                      : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                  }`}
                >
                  {isAr ? 'الكل' : 'Semua'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={scope === 'division'}
                  data-testid="scope-division"
                  onClick={() => {
                    setScope('division');
                    if (divisionOptions.length > 0) {
                      setSelectedDivision(divisionOptions[0]);
                    }
                  }}
                  className={`h-8 px-2 rounded-full text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center ${
                    scope === 'division'
                      ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                      : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                  }`}
                >
                  {isAr ? 'بالقسم' : 'Per Divisi'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={scope === 'unit'}
                  data-testid="scope-unit"
                  onClick={() => {
                    setScope('unit');
                    setSelectedDivision('');
                  }}
                  className={`h-8 px-2 rounded-full text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center ${
                    scope === 'unit'
                      ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                      : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                  }`}
                >
                  {isAr ? 'بالوحدة' : 'Per Unit'}
                </button>
              </div>
            </div>

            {/* 2. Division Select */}
            <div>
              <label className="block text-[11px] font-semibold text-[var(--nx-ink)] uppercase mb-1">
                {isAr ? 'اختر القسم / الشعبة' : 'Pilih Divisi'}
              </label>
              <NativeSelect
                data-testid="select-division"
                value={selectedDivision}
                onValueChange={(val) => setSelectedDivision(val)}
                onChange={(e) => setSelectedDivision(e.target.value)}
                disabled={scope === 'all'}
                aria-label="Pilih Divisi"
                placeholder={divisionOptions.length === 0 ? 'Tidak ada divisi' : 'Semua Divisi'}
                options={[
                  ...(scope === 'unit' ? [{ value: '', label: isAr ? 'جميع الأقسام (الكل)' : 'Semua Divisi' }] : []),
                  ...divisionOptions.map((d) => ({
                    value: d,
                    label: d,
                  })),
                ]}
              />
            </div>

            {/* 3. Unit Select */}
            <div>
              <label className="block text-[11px] font-semibold text-[var(--nx-ink)] uppercase mb-1">
                {isAr ? 'اختر وحدة العمل' : 'Pilih Unit Kerja'}
              </label>
              <NativeSelect
                data-testid="select-unit"
                value={selectedUnit}
                onValueChange={(val) => setSelectedUnit(val)}
                onChange={(e) => setSelectedUnit(e.target.value)}
                disabled={scope !== 'unit'}
                aria-label="Pilih Unit Kerja"
                placeholder={unitOptions.length === 0 ? 'Tidak ada unit' : 'Pilih Unit...'}
                options={unitOptions.map((u) => ({
                  value: u,
                  label: u,
                }))}
              />
            </div>

            {/* 4. Password Visibility & Status Filter */}
            <div className="flex flex-col justify-between">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--nx-ink)] uppercase mb-1">
                  {isAr ? 'حالة الحساب' : 'Status Akun'}
                </label>
                <NativeSelect
                  data-testid="select-status"
                  value={statusFilter}
                  onValueChange={(val) => setStatusFilter(val as 'all' | 'active' | 'suspended')}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
                  aria-label="Filter Status Akun"
                  options={[
                    { value: 'all', label: isAr ? 'جميع الحالات' : 'Semua Status' },
                    { value: 'active', label: isAr ? 'نشط فقط' : 'Hanya Aktif' },
                    { value: 'suspended', label: isAr ? 'معلق فقط' : 'Hanya Ditangguhkan' },
                  ]}
                />
              </div>
            </div>
          </div>

          {/* Sub-row: Password toggle and summary count */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--nx-hairline)] text-xs">
            <div className="flex items-center gap-3">
              {import.meta.env.DEV && (
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-[var(--nx-ink)] select-none">
                  <input
                    type="checkbox"
                    data-testid="toggle-show-password"
                    checked={showInitialPassword}
                    onChange={(e) => setShowInitialPassword(e.target.checked)}
                    className="rounded accent-[var(--nx-ink)] focus:ring-[var(--nx-focus)] h-4 w-4 border-[var(--nx-hairline-strong)]"
                  />
                  <span className="flex items-center gap-1.5">
                    {showInitialPassword ? (
                      <Eye className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                    )}
                    <span>
                      {isAr
                        ? 'إظهار كلمة المرور الأولية في التقرير (غير مشفرة)'
                        : 'Tampilkan Kata Sandi Awal di Dokumen PDF'}
                    </span>
                  </span>
                </label>
              )}
            </div>

            <div className="flex items-center gap-2 text-[var(--nx-ink)] font-medium">
              <span>{isAr ? 'إجمالي الحسابات المعروضة:' : 'Ditemukan:'}</span>
              <span className="font-semibold nx-tabular text-[var(--nx-ink)]">
                {totalCount} Akun
              </span>
            </div>
          </div>
        </div>

        {/* A4 PRINTABLE DOCUMENT CONTAINER */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[var(--nx-surface-pressed)] print:p-0 print:bg-white print:overflow-visible">
          
          {/* A4 PAPER SHEET */}
          <div
            data-testid="pdf-printable-sheet"
            className="mx-auto w-full max-w-[210mm] bg-white text-black border border-[var(--nx-hairline-strong)] rounded-xl p-8 space-y-6 print:m-0 print:w-full print:max-w-none print:border-none print:rounded-none print:p-0 print:space-y-4 print:text-black"
          >
            {/* KOP SURAT YAYASAN AT-TIBYAN */}
            <div className="flex items-start justify-between border-b-2 border-black pb-3">
              <div className="space-y-1">
                <div className="text-[11px] font-bold tracking-widest text-black uppercase">
                  YAYASAN PONDOK PESANTREN AT-TIBYAN
                </div>
                <h1 className="text-lg font-bold text-black tracking-tight leading-tight">
                  MADRASAH TSANAWIYAH &amp; MADRASAH ALIYAH AT-TIBYAN
                </h1>
                <p className="text-[10px] text-black leading-tight">
                  Sistem Informasi Kepegawaian &amp; Tata Kelola SDM (Tibyan Employee Hub)
                  <br />
                  Kampus Putra &amp; Kampus Putri Ponpes At-Tibyan | Email: sekretariat@tibyan.sch.id
                </p>
              </div>

              <div className="text-end space-y-1 shrink-0">
                <div className="text-[10px] uppercase font-bold text-black">KODE DOKUMEN</div>
                <div className="font-mono nx-tabular font-bold text-xs text-black">
                  DOC-USR/{new Date().getFullYear()}/{String(new Date().getMonth() + 1).padStart(2, '0')}
                </div>
                <div className="text-[10px] text-black">
                  Format: <span className="font-bold text-black">A4 Cetak Resmi</span>
                </div>
              </div>
            </div>

            {/* DOCUMENT TITLE & FILTER METADATA */}
            <div className="space-y-2">
              <div className="text-center space-y-1">
                <h2 className="text-base font-bold tracking-wide uppercase text-black">
                  DAFTAR AKUN PENGGUNA SISTEM (USER ACCOUNTS)
                </h2>
                <p className="text-xs font-semibold text-black">{getScopeSubtitle()}</p>
              </div>

              {/* Metadata strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] bg-white p-2.5 rounded-lg border border-black/20">
                <div>
                  <span className="text-black block">Lembaga / Cabang:</span>
                  <span className="font-bold text-black">{institutionName}</span>
                </div>
                <div>
                  <span className="text-black block">Tanggal Unduh:</span>
                  <span className="font-bold nx-tabular text-black">{currentDateFormatted}</span>
                </div>
                <div>
                  <span className="text-black block">Petugas HR:</span>
                  <span className="font-bold text-black">{currentUserFullName}</span>
                </div>
                <div>
                  <span className="text-black block">Total Akun:</span>
                  <span className="font-bold nx-tabular text-black">{totalCount} Pengguna</span>
                </div>
              </div>
            </div>

            {/* USERS DATA TABLE */}
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse border border-black/30 text-[10px] text-black">
                <thead>
                  <tr className="bg-black/5 text-black border-b border-black/30 font-bold uppercase text-[9px]">
                    <th className="p-2 border border-black/30 text-center w-8">No</th>
                    <th className="p-2 border border-black/30">Nama Lengkap Pegawai</th>
                    <th className="p-2 border border-black/30">Email / Akun Login</th>
                    <th className="p-2 border border-black/30">Sandi Awal</th>
                    <th className="p-2 border border-black/30">Peran (Role)</th>
                    <th className="p-2 border border-black/30">Divisi</th>
                    <th className="p-2 border border-black/30">Unit Kerja</th>
                    <th className="p-2 border border-black/30 text-center w-16">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/15">
                  {filteredAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-black italic">
                        Tidak ada akun pengguna yang sesuai dengan filter lingkup yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    filteredAccounts.map((account, index) => (
                      <tr
                        key={account.id}
                        className="break-inside-avoid"
                      >
                        <td className="p-2 border border-black/30 text-center font-mono nx-tabular text-black">
                          {index + 1}
                        </td>
                        <td className="p-2 border border-black/30 font-semibold text-black">
                          {account.full_name}
                          {account.employee_code && (
                            <span className="block text-[9px] font-mono text-black">
                              {account.employee_code}
                            </span>
                          )}
                        </td>
                        <td className="p-2 border border-black/30 font-mono text-black">
                          {account.email}
                        </td>
                        <td className="p-2 border border-black/30 font-mono text-black">
                          {import.meta.env.DEV && showInitialPassword ? (
                            <span className="font-bold text-black">
                              {account.initial_password || '-'}
                            </span>
                          ) : (
                            <span className="tracking-widest text-black">••••••••</span>
                          )}
                        </td>
                        <td className="p-2 border border-black/30 text-black">
                          {formatRoleLabel(account)}
                        </td>
                        <td className="p-2 border border-black/30 text-black">
                          {account.division_name}
                        </td>
                        <td className="p-2 border border-black/30 text-black">
                          {account.unit_name}
                        </td>
                        <td className="p-2 border border-black/30 text-center">
                          {account.status === 'active' ? (
                            <span className="text-[10px] font-semibold text-black">
                              Aktif
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-black">
                              Ditangguhkan
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* SUMMARY STATS & NOTES */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[10px] break-inside-avoid pt-2 text-black">
              <div className="border border-black/20 rounded-lg p-3 space-y-1.5 bg-white">
                <div className="font-bold text-black uppercase tracking-wider text-[9px]">
                  Catatan Penting Keamanan:
                </div>
                <ul className="list-disc ps-4 space-y-0.5 text-black">
                  <li>Kata sandi awal hanya digunakan untuk login perdana oleh pegawai.</li>
                  <li>Pegawai diwajibkan mengubah kata sandi segera setelah berhasil login.</li>
                  <li>Pemberian hak akses ganda (multi-role) diawasi dan disetujui oleh Super Admin.</li>
                </ul>
              </div>

              <div className="border border-black/20 rounded-lg p-3 space-y-1 bg-white">
                <div className="font-bold text-black uppercase tracking-wider text-[9px]">
                  Rekapitulasi Akun:
                </div>
                <div className="flex justify-between py-0.5 border-b border-black/15">
                  <span className="text-black">Total Pengguna Terdaftar:</span>
                  <span className="font-bold nx-tabular text-black">{totalCount} orang</span>
                </div>
                <div className="flex justify-between py-0.5 border-b border-black/15">
                  <span className="text-black">Akun Status Aktif:</span>
                  <span className="font-bold nx-tabular text-black">{activeCount} orang</span>
                </div>
                <div className="flex justify-between py-0.5">
                  <span className="text-black">Akun Status Ditangguhkan:</span>
                  <span className="font-bold nx-tabular text-black">{suspendedCount} orang</span>
                </div>
              </div>
            </div>

            {/* OFFICIAL SIGNATORY SECTION (TANDA TANGAN & PENGESAHAN) */}
            <div className="pt-6 border-t border-black/30 break-inside-avoid text-black">
              <div className="grid grid-cols-2 gap-8 text-center text-[10px]">
                {/* Left: Prepared By */}
                <div className="space-y-14">
                  <div>
                    <div className="text-black">Dibuat &amp; Diverifikasi Oleh:</div>
                    <div className="font-bold text-black uppercase">
                      Bagian Administrasi &amp; HRD Ponpes
                    </div>
                  </div>
                  <div>
                    <div className="font-bold underline text-black">{currentUserFullName}</div>
                    <div className="text-black font-mono text-[9px]">Admin Pengelola Akun</div>
                  </div>
                </div>

                {/* Right: Approved By */}
                <div className="space-y-14">
                  <div>
                    <div className="text-black">Mengetahui &amp; Menyetujui:</div>
                    <div className="font-bold text-black uppercase">
                      Pimpinan Pesantren / Yayasan At-Tibyan
                    </div>
                  </div>
                  <div>
                    <div className="font-bold underline text-black">
                      Ust. H. Ahmad Dahlan, Lc., M.A.
                    </div>
                    <div className="text-black font-mono text-[9px]">
                      Pimpinan Yayasan Pondok Pesantren
                    </div>
                  </div>
                </div>
              </div>

              <div className="text-center text-[9px] text-black mt-6 pt-2 border-t border-black/15">
                Dokumen resmi ini dicetak secara otomatis melalui Tibyan Employee Hub PWA pada {currentDateFormatted}.
              </div>
            </div>

          </div>
        </div>

        {/* MODAL FOOTER (Hidden during print) */}
        <div className="p-3.5 sm:px-5 border-t border-[var(--nx-hairline)] bg-[var(--nx-surface)] flex items-center justify-between gap-2 print:hidden">
          <div className="text-xs text-[var(--nx-ink)] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[var(--nx-ink)]" />
            <span>Format cetak dioptimasi untuk kertas A4 Portrait (Standar Yayasan)</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] transition-colors"
            >
              {isAr ? 'إغلاق' : 'Tutup'}
            </button>
            <button
              onClick={handlePrint}
              className="px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 transition-opacity"
            >
              <Printer className="w-4 h-4" />
              <span>{isAr ? 'طباعة / حفظ PDF' : 'Cetak / Simpan PDF (A4)'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
    </ModalPortal>
  );
}
