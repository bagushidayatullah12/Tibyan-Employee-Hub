import { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  FolderTree,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Plus,
  Users,
  Layers,
  Pencil,
  Trash2,
  RotateCcw,
  Search,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  UserPlus,
  UserMinus,
  Settings2,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { showNativeConfirm } from '../../stores/useNativeModalStore';
import { organizationService } from '../../modules/organization/organizationService';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import type { OrgDivisionNode, OrgUnitNode } from '../../types/organization';
import type { Employee } from '../../types/employee';
import { UnitFormModal } from '../../components/organization/UnitFormModal';
import { DivisionFormModal } from '../../components/organization/DivisionFormModal';
import { StaffMasterConfigManager } from '../../components/organization/StaffMasterConfigManager';
import { AssignStaffModal } from '../../components/organization/AssignStaffModal';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';
import { cn } from '../../utils/cn';

export function AdminOrganizationPage() {
  const { activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const [searchParams, setSearchParams] = useSearchParams();

  // Main Page View: 'tree' (Struktur Organisasi) or 'config' (Konfigurasi 5 Kolom Kepegawaian)
  const initialTabParam = searchParams.get('tab') === 'config' ? 'config' : 'tree';
  const [activeMainTab, setActiveMainTab] = useState<'tree' | 'config'>(initialTabParam);

  const branchKey = activeInstitution?.branch_type || 'ikhwan';

  // Master State
  const [divisions, setDivisions] = useState<OrgDivisionNode[]>(() =>
    organizationService.getDivisions(branchKey)
  );
  const [employees, setEmployees] = useState<Employee[]>(() => getStoredEmployees());

  // Sync state when active branch changes or remote cloud sync events occur
  useEffect(() => {
    const syncOrgAndEmployees = (divs?: OrgDivisionNode[]) => {
      const activeDivs = divs || organizationService.getDivisions(branchKey);
      setDivisions(activeDivs);
      if (
        typeof organizationService.hasConfiguredOrgStorage === 'function' &&
        organizationService.hasConfiguredOrgStorage(branchKey)
      ) {
        const syncedEmps = organizationService.syncOrganizationToEmployees(branchKey, {
          divisionsOverride: activeDivs,
          persistRemote: false,
          includeDefaultDivisionHeads: true,
        });
        setEmployees(syncedEmps);
      } else {
        setEmployees(getStoredEmployees());
      }
    };

    syncOrgAndEmployees();

    const handleOrgUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ divisions?: OrgDivisionNode[]; branchIdOrSlug?: string }>;
      syncOrgAndEmployees(customEvent.detail?.divisions);
    };

    const handleEmployeesUpdated = () => {
      setEmployees(getStoredEmployees());
    };

    window.addEventListener('tibyan:org-divisions-updated', handleOrgUpdate);
    window.addEventListener('tibyan:cloud-sync', handleOrgUpdate);
    window.addEventListener('tibyan:employees-updated', handleEmployeesUpdated);

    return () => {
      window.removeEventListener('tibyan:org-divisions-updated', handleOrgUpdate);
      window.removeEventListener('tibyan:cloud-sync', handleOrgUpdate);
      window.removeEventListener('tibyan:employees-updated', handleEmployeesUpdated);
    };
  }, [branchKey]);

  // Search filter
  const [searchQuery, setSearchQuery] = useState('');

  // Expand / collapse state for divisions (all expanded by default for full transparency)
  const [expandedDivisions, setExpandedDivisions] = useState<Record<string, boolean>>({
    'div-1': true,
    'div-2': true,
    'div-3': true,
    'div-4': true,
    'div-5': true,
  });

  // Collapse state for unit staff membership lists (false = expanded by default)
  const [collapsedUnits, setCollapsedUnits] = useState<Record<string, boolean>>({});

  // Modals state
  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);
  const [unitToEdit, setUnitToEdit] = useState<{ divisionId: string; unit: OrgUnitNode } | null>(null);
  const [targetDivisionIdForUnit, setTargetDivisionIdForUnit] = useState<string | undefined>(undefined);

  const [isDivisionModalOpen, setIsDivisionModalOpen] = useState(false);
  const [divisionToEdit, setDivisionToEdit] = useState<OrgDivisionNode | null>(null);

  // Assign staff modal state
  const [isAssignStaffModalOpen, setIsAssignStaffModalOpen] = useState(false);
  const [targetUnitForStaff, setTargetUnitForStaff] = useState<{
    divisionId: string;
    divisionName?: string;
    unit: OrgUnitNode;
  } | null>(null);

  // Feedback banner state
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showFeedback = (msg: string) => {
    setFeedbackMessage(msg);
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackMessage(null);
    }, 4000);
  };

  const toggleDivision = (id: string) => {
    setExpandedDivisions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleUnitMembers = (unitId: string) => {
    setCollapsedUnits((prev) => ({ ...prev, [unitId]: !prev[unitId] }));
  };

  const allUnitIds = useMemo(
    () => divisions.flatMap((div) => div.units.map((u) => u.id)),
    [divisions]
  );

  const areAllUnitsCollapsed = useMemo(
    () => allUnitIds.length > 0 && allUnitIds.every((id) => Boolean(collapsedUnits[id])),
    [allUnitIds, collapsedUnits]
  );

  const toggleAllUnitMembers = () => {
    if (areAllUnitsCollapsed) {
      setCollapsedUnits({});
    } else {
      const next: Record<string, boolean> = {};
      allUnitIds.forEach((id) => {
        next[id] = true;
      });
      setCollapsedUnits(next);
    }
  };

  // Precompute members per unit
  const unitMembersMap = useMemo(() => {
    const map: Record<string, Employee[]> = {};
    divisions.forEach((div) => {
      div.units.forEach((u) => {
        map[u.id] = organizationService.getUnitMembers(u, employees);
      });
    });
    return map;
  }, [divisions, employees]);

  // Handler: Add new unit (global or division specific)
  const handleOpenAddUnit = (divisionId?: string) => {
    setUnitToEdit(null);
    setTargetDivisionIdForUnit(divisionId || divisions[0]?.id);
    setIsUnitModalOpen(true);
  };

  // Handler: Edit unit
  const handleOpenEditUnit = (divisionId: string, unit: OrgUnitNode) => {
    setUnitToEdit({ divisionId, unit });
    setTargetDivisionIdForUnit(divisionId);
    setIsUnitModalOpen(true);
  };

  // Handler: Delete unit
  const handleDeleteUnit = async (divisionId: string, unit: OrgUnitNode) => {
    const confirmed = await showNativeConfirm(
      `Apakah Anda yakin ingin menghapus unit "${unit.name}" (${unit.code})? ` +
        (unit.employeeCount > 0
          ? `Unit ini saat ini memiliki ${unit.employeeCount} pegawai terdaftar.`
          : 'Tindakan ini tidak dapat dibatalkan.'),
      {
        title: 'Konfirmasi Hapus Unit',
        type: 'danger',
        confirmText: 'Ya, Hapus Unit',
        cancelText: 'Batal',
      }
    );

    if (confirmed) {
      const ok = organizationService.deleteUnit(divisionId, unit.id, branchKey);
      if (ok) {
        setDivisions(organizationService.getDivisions(branchKey));
        showFeedback(`Unit "${unit.name}" berhasil dihapus dari struktur organisasi.`);
      }
    }
  };

  // Handler: Add staff to unit
  const handleOpenAddStaff = (divisionId: string, unit: OrgUnitNode, divisionName?: string) => {
    setTargetUnitForStaff({ divisionId, unit, divisionName });
    setIsAssignStaffModalOpen(true);
  };

  // Handler: Remove staff from unit
  const handleRemoveStaff = async (_divisionId: string, unit: OrgUnitNode, member: Employee) => {
    const isHead =
      Boolean(unit.headName) &&
      (member.full_name.toLowerCase().includes(unit.headName.toLowerCase()) ||
        unit.headName.toLowerCase().includes(member.full_name.toLowerCase()));

    const confirmMsg = isHead
      ? `Apakah Anda yakin ingin mengeluarkan "${member.full_name}" dari unit "${unit.name}"?\n\nPerhatian: Pegawai ini saat ini tercatat sebagai Kepala Unit. Mengeluarkannya akan membebastugaskan pegawai dari keanggotaan unit ini.`
      : `Apakah Anda yakin ingin mengeluarkan "${member.full_name}" dari keanggotaan staf "${unit.name}"?`;

    const confirmed = await showNativeConfirm(confirmMsg, {
      title: 'Keluarkan Staf dari Unit',
      type: 'danger',
      confirmText: 'Ya, Keluarkan dari Unit',
      cancelText: 'Batal',
    });

    if (!confirmed) return;

    try {
      await organizationService.removeStaffFromUnit(unit.id, member.id, branchKey);
      const freshEmployees = getStoredEmployees();
      setEmployees(freshEmployees);
      setDivisions(organizationService.getDivisions(branchKey));
      showFeedback(`"${member.full_name}" berhasil dikeluarkan dari unit "${unit.name}".`);
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Gagal mengeluarkan staf dari unit.');
    }
  };

  // Handler: Add new division
  const handleOpenAddDivision = () => {
    setDivisionToEdit(null);
    setIsDivisionModalOpen(true);
  };

  // Handler: Edit division
  const handleOpenEditDivision = (division: OrgDivisionNode) => {
    setDivisionToEdit(division);
    setIsDivisionModalOpen(true);
  };

  // Handler: Delete division
  const handleDeleteDivision = async (division: OrgDivisionNode) => {
    const totalUnitsInDiv = division.units.length;
    const confirmed = await showNativeConfirm(
      `Apakah Anda yakin ingin menghapus "${division.name}"? ` +
        (totalUnitsInDiv > 0
          ? `Perhatian: Seluruh ${totalUnitsInDiv} unit kerja di bawah divisi ini akan ikut terhapus!`
          : 'Tindakan ini tidak dapat dibatalkan.'),
      {
        title: 'Konfirmasi Hapus Divisi',
        type: 'danger',
        confirmText: 'Ya, Hapus Divisi',
        cancelText: 'Batal',
      }
    );

    if (confirmed) {
      const ok = organizationService.deleteDivision(division.id, branchKey);
      if (ok) {
        setDivisions(organizationService.getDivisions(branchKey));
        showFeedback(`Divisi "${division.name}" berhasil dihapus.`);
      }
    }
  };

  // Handler: Reset to default yayasan
  const handleResetDefault = async () => {
    const confirmed = await showNativeConfirm(
      'Apakah Anda ingin mengembalikan bagan struktur organisasi ke standar bawaan Yayasan Ponpes At Tibyan?',
      {
        title: 'Reset Struktur Organisasi',
        type: 'warning',
        confirmText: 'Reset ke Standar',
        cancelText: 'Batal',
      }
    );

    if (confirmed) {
      const defaults = organizationService.resetToDefaults(branchKey);
      setDivisions(defaults);
      showFeedback('Struktur organisasi berhasil dikembalikan ke standar awal yayasan.');
    }
  };

  // KPI Calculations
  const totalUnits = useMemo(
    () => divisions.reduce((acc, div) => acc + div.units.length, 0),
    [divisions]
  );
  const totalStaff = useMemo(
    () =>
      divisions.reduce(
        (acc, div) => acc + div.units.reduce((uAcc, u) => uAcc + u.employeeCount, 0),
        0
      ),
    [divisions]
  );

  // Search Filtering (including staff member names & NIP)
  const filteredDivisions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return divisions;

    return divisions
      .map((div) => {
        const divMatch =
          div.name.toLowerCase().includes(q) ||
          div.headName.toLowerCase().includes(q) ||
          div.description.toLowerCase().includes(q);

        const matchingUnits = div.units.filter((u) => {
          const unitTextMatch =
            u.name.toLowerCase().includes(q) ||
            u.code.toLowerCase().includes(q) ||
            u.headName.toLowerCase().includes(q) ||
            (u.description && u.description.toLowerCase().includes(q));
          if (unitTextMatch) return true;

          const members = unitMembersMap[u.id] || [];
          return members.some(
            (emp) =>
              emp.full_name.toLowerCase().includes(q) ||
              (emp.nip && emp.nip.toLowerCase().includes(q)) ||
              (emp.employee_code && emp.employee_code.toLowerCase().includes(q))
          );
        });

        if (divMatch || matchingUnits.length > 0) {
          return {
            ...div,
            units: divMatch ? div.units : matchingUnits,
          };
        }
        return null;
      })
      .filter((d): d is OrgDivisionNode => d !== null);
  }, [divisions, searchQuery, unitMembersMap]);

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      {/* Title & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0">
          <h1 className="nx-display-title [font-weight:var(--nx-display-weight,700)] text-[var(--nx-ink)] leading-tight">
            {isAr ? 'الهيكل التنظيمي للمعهد' : 'Struktur Organisasi Yayasan'}
          </h1>
          <p className="nx-page-subtitle mt-1 text-xs sm:text-sm leading-relaxed">
            {activeInstitution?.name || 'Cabang Ikhwan'} • <span className="nx-tabular">{divisions.length}</span> Divisi Utama, Unit Kerja, dan Hierarki Jabatan
          </p>
        </div>

        {/* Global Action Buttons (Mobile 2-col + full CTA; Desktop inline pills) */}
        <div className="grid grid-cols-2 sm:flex sm:items-center sm:flex-wrap gap-2 w-full lg:w-auto shrink-0">
          <button
            type="button"
            onClick={handleResetDefault}
            className="h-9 px-3 sm:px-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-pressed)] text-xs sm:text-[13px] font-semibold text-[var(--nx-ink)] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer active:scale-[0.98]"
            title="Kembalikan ke standar bagan yayasan"
            aria-label="Reset Default"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
            <span>Reset Default</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAddDivision}
            className="h-9 px-3 sm:px-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-pressed)] text-xs sm:text-[13px] font-semibold text-[var(--nx-ink)] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer active:scale-[0.98]"
          >
            <Building2 className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
            <span>Tambah Divisi</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenAddUnit()}
            className="col-span-2 sm:col-span-1 h-9 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-all"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
            <span>Tambah Unit / Departemen</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div className="p-3 sm:p-3.5 rounded-[14px] sm:rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium flex items-center gap-2.5 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
          <span className="leading-snug">{feedbackMessage}</span>
        </div>
      )}

      {/* Sub-Navigation Tabs: Bagan Struktur Organisasi vs Konfigurasi 5 Kolom Kepegawaian */}
      <div
        className="grid grid-cols-2 sm:inline-flex items-stretch sm:items-center gap-1 sm:gap-1.5 p-1 sm:p-1.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] w-full sm:w-fit max-w-full"
        data-testid="org-view-tabs"
      >
        <button
          type="button"
          onClick={() => {
            setActiveMainTab('tree');
            setSearchParams({});
          }}
          className={cn(
            'min-w-0 min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-semibold leading-tight transition-colors flex items-center justify-center gap-1.5 sm:gap-2 text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]',
            activeMainTab === 'tree'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
          )}
        >
          <FolderTree className="w-3.5 h-3.5 shrink-0" />
          <span className="sm:whitespace-nowrap">Bagan Struktur Organisasi</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveMainTab('config');
            setSearchParams({ tab: 'config' });
          }}
          className={cn(
            'min-w-0 min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-semibold leading-tight transition-colors flex items-center justify-center gap-1.5 sm:gap-2 text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]',
            activeMainTab === 'config'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
          )}
        >
          <Settings2 className="w-3.5 h-3.5 shrink-0" />
          <span className="leading-tight sm:whitespace-nowrap">
            <span>Konfigurasi 5 Kolom Kepegawaian</span>{' '}
            <span
              className={cn(
                'text-[10px] sm:text-[11px] font-mono whitespace-nowrap',
                activeMainTab === 'config' ? 'text-white' : 'text-[var(--nx-ink)]'
              )}
            >
              (5 Kolom)
            </span>
          </span>
        </button>
      </div>

      {activeMainTab === 'config' ? (
        <StaffMasterConfigManager />
      ) : (
        <>
          {/* KPI Cards (Compact 3-column summary row on mobile & desktop) */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
        <div className="rounded-[14px] sm:rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-2 sm:p-4 flex flex-col justify-between gap-1 text-[var(--nx-ink)] min-w-0">
          <div className="flex items-center gap-1 sm:gap-1.5 text-[var(--nx-ink)] font-semibold text-[10px] sm:text-xs leading-tight">
            <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="leading-tight">Divisi Utama</span>
          </div>
          <div className="text-[13px] sm:text-2xl font-semibold text-[var(--nx-ink)] nx-tabular leading-tight sm:whitespace-nowrap">
            {divisions.length} Divisi
          </div>
        </div>

        <div className="rounded-[14px] sm:rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-2 sm:p-4 flex flex-col justify-between gap-1 text-[var(--nx-ink)] min-w-0">
          <div className="flex items-center gap-1 sm:gap-1.5 text-[var(--nx-ink)] font-semibold text-[10px] sm:text-xs leading-tight">
            <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="leading-tight">Unit / Departemen</span>
          </div>
          <div className="text-[13px] sm:text-2xl font-semibold text-[var(--nx-ink)] nx-tabular leading-tight sm:whitespace-nowrap">
            {totalUnits} Unit
          </div>
        </div>

        <div className="rounded-[14px] sm:rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-2 sm:p-4 flex flex-col justify-between gap-1 text-[var(--nx-ink)] min-w-0">
          <div className="flex items-center gap-1 sm:gap-1.5 text-[var(--nx-ink)] font-semibold text-[10px] sm:text-xs leading-tight">
            <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="leading-tight">Total Pos Terisi</span>
          </div>
          <div className="text-[13px] sm:text-2xl font-semibold text-[var(--nx-ink)] nx-tabular leading-tight sm:whitespace-nowrap">
            {totalStaff} Pegawai
          </div>
        </div>
      </div>

      {/* Hierarchical Tree View */}
      <div className="rounded-[18px] sm:rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3 sm:p-5 md:p-6 space-y-3.5 sm:space-y-4 text-[var(--nx-ink)] min-w-0">
        {/* Tree Header & Search Filter */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3 border-b border-[var(--nx-hairline)] pb-3 sm:pb-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-ink)]">
            <FolderTree className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
            <span className="leading-snug">Struktur Hierarki Organisasi Ponpes At Tibyan</span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={toggleAllUnitMembers}
              className="h-9 sm:h-8 px-3.5 rounded-full text-[11px] font-semibold text-[var(--nx-ink)] bg-transparent hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-[0.98]"
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>
                {areAllUnitsCollapsed ? 'Tampilkan Semua Anggota Unit' : 'Sembunyikan Semua Anggota Unit'}
              </span>
            </button>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari divisi, unit, kode, atau staf..."
                className="w-full ps-8 pe-8 py-2 text-xs rounded-full neuo-search-input"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="w-6 h-6 rounded-full absolute end-2 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] hover:bg-[var(--nx-field)] flex items-center justify-center text-xs font-semibold cursor-pointer"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Divisions & Units List */}
        <div className="space-y-3.5 sm:space-y-4">
          {filteredDivisions.length === 0 ? (
            <div className="p-6 sm:p-8 rounded-[16px] bg-[var(--nx-field)] border border-dashed border-[var(--nx-hairline-strong)] text-center space-y-2">
              <AlertTriangle className="w-6 h-6 text-[var(--nx-ink)] mx-auto" />
              <p className="text-xs text-[var(--nx-ink)] font-semibold">
                Tidak ada divisi atau unit kerja yang sesuai dengan kata kunci "{searchQuery}".
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-[var(--nx-ink)] font-semibold hover:underline cursor-pointer"
              >
                Reset Pencarian
              </button>
            </div>
          ) : (
            filteredDivisions.map((division) => {
              const isExpanded = expandedDivisions[division.id] || Boolean(searchQuery);

              return (
                <div
                  key={division.id}
                  className="bg-[var(--nx-surface)] p-3 sm:p-4 space-y-3 border border-[var(--nx-hairline)] rounded-[14px] sm:rounded-[16px] transition-all text-[var(--nx-ink)] min-w-0"
                >
                  {/* Division Header Row */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
                    <div
                      onClick={() => toggleDivision(division.id)}
                      className="flex items-start gap-2.5 cursor-pointer select-none flex-1 min-w-0"
                    >
                      <span className="w-6 h-6 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-ink)] shrink-0 mt-0.5">
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between lg:justify-start lg:items-center gap-2">
                          <h3 className="text-[13px] sm:text-sm font-semibold text-[var(--nx-ink)] leading-snug break-words">
                            {division.name}
                          </h3>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[10px] font-semibold text-[var(--nx-ink)] nx-tabular whitespace-nowrap shrink-0 mt-0.5 lg:mt-0">
                            {division.units.length} Unit
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--nx-ink)] mt-1 leading-relaxed">
                          {division.description}
                        </p>
                      </div>
                    </div>

                    {/* Division Meta & Actions */}
                    <div className="flex items-center justify-between lg:justify-end gap-2.5 shrink-0 pt-2.5 lg:pt-0 border-t lg:border-t-0 border-[var(--nx-hairline)]">
                      <div className="text-start lg:text-end min-w-0 flex-1 lg:flex-initial">
                        <span className="text-[10px] text-[var(--nx-ink)] uppercase tracking-wide block font-semibold">
                          Kepala Divisi
                        </span>
                        <div className="text-xs font-semibold text-[var(--nx-ink)] leading-snug break-words lg:truncate lg:max-w-[200px]">
                          {division.headName}
                        </div>
                      </div>

                      {/* Division Action Controls */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenAddUnit(division.id)}
                          className="w-8 h-8 rounded-full border border-[var(--nx-hairline)] lg:border-transparent bg-[var(--nx-field)] lg:bg-transparent hover:bg-[var(--nx-field)] text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer active:scale-[0.96]"
                          title={`Tambah unit ke ${division.name}`}
                          aria-label={`Tambah unit ke ${division.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenEditDivision(division)}
                          className="w-8 h-8 rounded-full border border-[var(--nx-hairline)] lg:border-transparent bg-[var(--nx-field)] lg:bg-transparent hover:bg-[var(--nx-field)] text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer active:scale-[0.96]"
                          title="Edit Divisi"
                          aria-label="Edit Divisi"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteDivision(division)}
                          className="w-8 h-8 rounded-full border border-[var(--nx-hairline)] lg:border-transparent bg-[var(--nx-field)] lg:bg-transparent hover:bg-[var(--nx-field)] text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer active:scale-[0.96]"
                          title="Hapus Divisi"
                          aria-label="Hapus Divisi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Sub-Units Tree Node */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-[var(--nx-hairline)] ps-2 sm:ps-5 space-y-2.5 sm:space-y-3 border-s-2 border-[var(--nx-hairline-strong)] ms-0.5 sm:ms-4 min-w-0">
                      {division.units.length === 0 ? (
                        <div className="p-3 text-center text-xs text-[var(--nx-ink)] italic">
                          Belum ada unit kerja di bawah divisi ini.{' '}
                          <button
                            type="button"
                            onClick={() => handleOpenAddUnit(division.id)}
                            className="text-[var(--nx-ink)] font-semibold hover:underline cursor-pointer"
                          >
                            + Tambah Unit Sekarang
                          </button>
                        </div>
                      ) : (
                        division.units.map((unit) => {
                          const unitMembers = unitMembersMap[unit.id] || [];
                          const staffCount =
                            unitMembers.length > 0 ? unitMembers.length : unit.employeeCount;
                          const isMembersExpanded =
                            !collapsedUnits[unit.id] || Boolean(searchQuery);
                          const headNameLower = (unit.headName || '').trim().toLowerCase();

                          return (
                            <div
                              key={unit.id}
                              className="p-2.5 sm:p-3.5 rounded-[14px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-2.5 sm:space-y-3 text-xs text-[var(--nx-ink)] hover:border-[var(--nx-hairline-strong)] transition-colors min-w-0"
                            >
                              {/* Unit Top Row */}
                              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 min-w-0">
                                <div className="space-y-1 min-w-0 flex-1">
                                  <div className="font-semibold text-[var(--nx-ink)] flex items-start justify-between lg:justify-start lg:items-center gap-2 min-w-0">
                                    <span className="text-[13px] sm:text-xs leading-snug break-words">
                                      {unit.name}
                                    </span>
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[10px] text-[var(--nx-ink)] font-mono font-semibold whitespace-nowrap shrink-0 mt-0.5 lg:mt-0">
                                      {unit.code}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[var(--nx-ink)] flex items-center gap-x-3 gap-y-0.5 flex-wrap leading-snug">
                                    <span className="break-words">
                                      Kepala Unit:{' '}
                                      <span className="font-semibold text-[var(--nx-ink)]">
                                        {unit.headName}
                                      </span>
                                    </span>
                                    {unit.description && (
                                      <span className="hidden lg:inline text-[var(--nx-ink)] truncate max-w-xs">
                                        • {unit.description}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div
                                  className="flex flex-wrap items-center justify-between lg:justify-end gap-1.5 sm:gap-2 shrink-0 pt-2.5 lg:pt-0 border-t lg:border-t-0 border-[var(--nx-hairline)] w-full lg:w-auto min-w-0"
                                  data-testid={`unit-actions-${unit.code}`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => toggleUnitMembers(unit.id)}
                                    className="h-8 px-2 sm:px-3 rounded-full bg-[var(--nx-field)] lg:bg-transparent hover:bg-[var(--nx-field)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer active:scale-[0.98]"
                                    title={
                                      isMembersExpanded
                                        ? 'Sembunyikan daftar anggota staf unit'
                                        : 'Lihat daftar anggota staf unit'
                                    }
                                    aria-label={`Daftar anggota ${unit.name}`}
                                  >
                                    <Users className="w-3.5 h-3.5 shrink-0 text-[var(--nx-ink)]" />
                                    <span className="nx-tabular whitespace-nowrap">{staffCount} Staf</span>
                                    <span className="text-[10px] font-semibold text-[var(--nx-ink)] hidden lg:inline whitespace-nowrap">
                                      • {isMembersExpanded ? 'Tutup Daftar' : 'Lihat Anggota'}
                                    </span>
                                    {isMembersExpanded ? (
                                      <ChevronUp className="w-3 h-3 shrink-0 text-[var(--nx-ink)]" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3 shrink-0 text-[var(--nx-ink)]" />
                                    )}
                                  </button>

                                  <div className="flex items-center flex-wrap gap-1 sm:gap-1.5 ms-auto lg:ms-0 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAddStaff(division.id, unit, division.name)}
                                      className="h-8 px-2 sm:px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:border-[var(--nx-ink)] text-[11px] sm:text-xs inline-flex items-center justify-center gap-1 text-[var(--nx-ink)] cursor-pointer font-semibold whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
                                      title={`Tambah staf ke ${unit.name}`}
                                    >
                                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                                      <span>+ Staf</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditUnit(division.id, unit)}
                                      className="h-8 px-2 sm:px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[11px] sm:text-xs inline-flex items-center justify-center gap-1 text-[var(--nx-ink)] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors active:scale-[0.98]"
                                      title="Edit atau Kelola Unit"
                                    >
                                      <Pencil className="w-3.5 h-3.5 shrink-0" />
                                      <span>Kelola</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleDeleteUnit(division.id, unit)}
                                      className="w-8 h-8 rounded-full border border-[var(--nx-hairline)] lg:border-transparent text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer active:scale-[0.96]"
                                      title="Hapus Unit"
                                      aria-label="Hapus Unit"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>

                              {/* Transparansi Keanggotaan: Daftar Staf Unit */}
                              {isMembersExpanded && (
                                <div className="pt-2.5 border-t border-[var(--nx-hairline)] space-y-2">
                                  <div className="flex items-start justify-between gap-2 flex-wrap">
                                    <div className="flex items-start gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)] leading-snug">
                                      <UserCheck className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                                      <span>
                                        Transparansi Keanggotaan Staf (<span className="nx-tabular">{unitMembers.length}</span> Orang Terdaftar)
                                      </span>
                                    </div>
                                    {unitMembers.length > 0 && (
                                      <div className="flex items-center gap-2 text-[10px] font-semibold text-[var(--nx-ink)] nx-tabular ps-5 sm:ps-0">
                                        <span>
                                          Ikhwan: {unitMembers.filter((m) => m.gender === 'L').length}
                                        </span>
                                        <span>•</span>
                                        <span>
                                          Akhwat: {unitMembers.filter((m) => m.gender === 'P').length}
                                        </span>
                                      </div>
                                    )}
                                  </div>

                                  {unitMembers.length === 0 ? (
                                    <div className="p-2.5 sm:p-3 rounded-[10px] bg-[var(--nx-field)] border border-dashed border-[var(--nx-hairline-strong)] flex items-center justify-center">
                                      <span className="text-[11px] text-[var(--nx-ink)] italic text-center leading-relaxed">
                                        Belum ada anggota staf yang ditempatkan secara spesifik pada unit ini.
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                                      {unitMembers.map((member, idx) => {
                                        const isHead =
                                          Boolean(headNameLower) &&
                                          (member.full_name.toLowerCase().includes(headNameLower) ||
                                            headNameLower.includes(member.full_name.toLowerCase()));
                                        const roleLabel =
                                          member.primary_assignment?.position?.name ||
                                          member.personnel_status ||
                                          'Staf Pelaksana';
                                        const isAkhwat =
                                          member.institution_id ===
                                            '22222222-2222-2222-2222-222222222222' ||
                                          member.gender === 'P';

                                        return (
                                          <div
                                            key={member.id}
                                            className={`p-2.5 sm:p-3 rounded-[12px] border flex items-start gap-2.5 transition-colors text-[var(--nx-ink)] min-w-0 ${
                                              isHead
                                                ? 'bg-[var(--nx-surface)] border-2 border-[var(--nx-ink)]'
                                                : 'bg-[var(--nx-surface)] border-[var(--nx-hairline)]'
                                            }`}
                                          >
                                            <div
                                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold nx-tabular shrink-0 mt-0.5 ${
                                                isHead
                                                  ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)]'
                                                  : 'bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)]'
                                              }`}
                                            >
                                              {idx + 1}
                                            </div>

                                            <div className="min-w-0 flex-1 space-y-0.5">
                                              <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="font-semibold text-[11px] text-[var(--nx-ink)] leading-snug break-words">
                                                  {formatEmployeeNameWithTitles(member)}
                                                </span>
                                                {isHead && (
                                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-[9px] font-semibold whitespace-nowrap">
                                                    Kepala Unit
                                                  </span>
                                                )}
                                              </div>

                                              <div className="text-[10px] text-[var(--nx-ink)] font-medium leading-snug break-words">
                                                {roleLabel}
                                              </div>

                                              {member.secondary_positions &&
                                                member.secondary_positions.length > 0 && (
                                                  <div className="text-[9px] text-[var(--nx-ink)] leading-snug break-words">
                                                    Tugas tambahan: {member.secondary_positions.join(', ')}
                                                  </div>
                                                )}

                                              <div className="flex items-center gap-x-2 gap-y-0.5 flex-wrap pt-0.5">
                                                <span className="text-[9px] font-mono text-[var(--nx-ink)] nx-tabular">
                                                  NIP: {member.nip || member.employee_code}
                                                </span>
                                                <span className="text-[9px] font-medium text-[var(--nx-ink)]">
                                                  • {isAkhwat ? 'Akhwat' : 'Ikhwan'}
                                                </span>
                                                <span className="inline-flex items-center gap-1 text-[9px] font-medium text-[var(--nx-ink)]">
                                                  <span className={`w-1.5 h-1.5 rounded-full ${member.active ? 'bg-[var(--nx-ink)]' : 'border border-[var(--nx-ink)] bg-transparent'}`} />
                                                  <span>{member.active ? 'Aktif' : 'Nonaktif'}</span>
                                                </span>
                                              </div>
                                            </div>

                                            <button
                                              type="button"
                                              onClick={() => handleRemoveStaff(division.id, unit, member)}
                                              className="w-8 h-8 rounded-full border border-[var(--nx-hairline)] sm:border-transparent text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 self-start active:scale-[0.96]"
                                              title={`Keluarkan ${member.full_name} dari ${unit.name}`}
                                              aria-label={`Keluarkan ${member.full_name} dari ${unit.name}`}
                                            >
                                              <UserMinus className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
      </>
      )}

      {/* Unit Form Modal (Add / Edit) */}
      <UnitFormModal
        isOpen={isUnitModalOpen}
        onClose={() => {
          setIsUnitModalOpen(false);
          setUnitToEdit(null);
        }}
        onSuccess={(unit, isEdit) => {
          const nextDivisions = organizationService.getDivisions(branchKey);
          setDivisions(nextDivisions);
          if (typeof organizationService.syncOrganizationToEmployees === 'function') {
            const updatedEmps = organizationService.syncOrganizationToEmployees(branchKey, {
              divisionsOverride: nextDivisions,
              persistRemote: true,
              includeDefaultDivisionHeads: true,
            });
            setEmployees(updatedEmps);
          }
          showFeedback(
            isEdit
              ? `Unit "${unit.name}" (${unit.code}) berhasil diperbarui & diselaraskan ke data pegawai.`
              : `Unit "${unit.name}" (${unit.code}) berhasil ditambahkan & diselaraskan ke data pegawai.`
          );
        }}
        divisions={divisions}
        initialDivisionId={targetDivisionIdForUnit}
        unitToEdit={unitToEdit}
        branchKey={branchKey}
        employees={employees}
      />

      {/* Division Form Modal (Add / Edit) */}
      <DivisionFormModal
        isOpen={isDivisionModalOpen}
        onClose={() => {
          setIsDivisionModalOpen(false);
          setDivisionToEdit(null);
        }}
        onSuccess={(division, isEdit) => {
          const nextDivisions = organizationService.getDivisions(branchKey);
          setDivisions(nextDivisions);
          if (typeof organizationService.syncOrganizationToEmployees === 'function') {
            const updatedEmps = organizationService.syncOrganizationToEmployees(branchKey, {
              divisionsOverride: nextDivisions,
              persistRemote: true,
              includeDefaultDivisionHeads: true,
            });
            setEmployees(updatedEmps);
          }
          showFeedback(
            isEdit
              ? `Divisi "${division.name}" berhasil diperbarui & diselaraskan ke data pegawai.`
              : `Divisi "${division.name}" berhasil ditambahkan & diselaraskan ke data pegawai.`
          );
        }}
        divisionToEdit={divisionToEdit}
        branchKey={branchKey}
        employees={employees}
      />

      {/* Assign Staff Modal (Add Staff to Unit) */}
      <AssignStaffModal
        isOpen={isAssignStaffModalOpen}
        onClose={() => {
          setIsAssignStaffModalOpen(false);
          setTargetUnitForStaff(null);
        }}
        onAssignSuccess={(assignedEmp, updatedUnit) => {
          const freshEmployees = getStoredEmployees();
          setEmployees(freshEmployees);
          setDivisions(organizationService.getDivisions(branchKey));
          // Auto expand the target unit so the admin immediately sees the new staff
          setCollapsedUnits((prev) => ({ ...prev, [updatedUnit.id]: false }));
          showFeedback(
            `"${assignedEmp.full_name}" berhasil ditambahkan ke unit "${updatedUnit.name}".`
          );
        }}
        unit={targetUnitForStaff?.unit || null}
        divisionId={targetUnitForStaff?.divisionId}
        divisionName={targetUnitForStaff?.divisionName}
        employees={employees}
        currentUnitMemberIds={
          targetUnitForStaff
            ? (unitMembersMap[targetUnitForStaff.unit.id] || []).map((m) => m.id)
            : []
        }
        branchKey={branchKey}
      />
    </div>
  );
}
