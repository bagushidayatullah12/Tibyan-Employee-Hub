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
    setDivisions(organizationService.getDivisions(branchKey));
    setEmployees(getStoredEmployees());

    const handleOrgUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ divisions?: OrgDivisionNode[]; branchIdOrSlug?: string }>;
      if (customEvent.detail?.divisions) {
        setDivisions(customEvent.detail.divisions);
      } else {
        setDivisions(organizationService.getDivisions(branchKey));
      }
      setEmployees(getStoredEmployees());
    };

    window.addEventListener('tibyan:org-divisions-updated', handleOrgUpdate);
    window.addEventListener('tibyan:cloud-sync', handleOrgUpdate);
    window.addEventListener('tibyan:employees-updated', handleOrgUpdate);

    return () => {
      window.removeEventListener('tibyan:org-divisions-updated', handleOrgUpdate);
      window.removeEventListener('tibyan:cloud-sync', handleOrgUpdate);
      window.removeEventListener('tibyan:employees-updated', handleOrgUpdate);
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
    <div className="space-y-6">
      {/* Title & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold text-[var(--nx-text)] tracking-tight">
            {isAr ? 'الهيكل التنظيمي للمعهد' : 'Struktur Organisasi Yayasan'}
          </h1>
          <p className="text-xs text-[var(--nx-text-2)] mt-0.5">
            {activeInstitution?.name || 'Cabang Ikhwan'} • <span className="nx-tabular">{divisions.length}</span> Divisi Utama, Unit Kerja, dan Hierarki Jabatan
          </p>
        </div>

        {/* Global Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleResetDefault}
            className="rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-pressed)] text-xs font-semibold text-[var(--nx-text)] px-3.5 py-2 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Kembalikan ke standar bagan yayasan"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--nx-text-2)]" />
            <span className="hidden sm:inline">Reset Default</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAddDivision}
            className="rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-pressed)] text-xs font-semibold text-[var(--nx-text)] px-3.5 py-2 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5 text-[var(--nx-text-2)]" />
            <span>Tambah Divisi</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenAddUnit()}
            className="px-4 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Tambah Unit / Departemen</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div className="p-3.5 rounded-[16px] bg-[var(--nx-success-bg)] border border-[var(--nx-hairline)] text-[var(--nx-text)] text-xs font-medium flex items-center gap-2.5 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-[var(--nx-success)] shrink-0" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Sub-Navigation Tabs: Bagan Struktur Organisasi vs Konfigurasi 5 Kolom Kepegawaian */}
      <div
        className="flex items-center gap-1.5 p-1.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] w-full sm:w-fit"
        data-testid="org-view-tabs"
      >
        <button
          type="button"
          onClick={() => {
            setActiveMainTab('tree');
            setSearchParams({});
          }}
          className={cn(
            'flex-1 sm:flex-initial px-4 py-2 rounded-full text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer border',
            activeMainTab === 'tree'
              ? 'bg-[var(--nx-surface)] text-[var(--nx-text)] border-[var(--nx-hairline-strong)]'
              : 'border-transparent text-[var(--nx-text-2)] hover:text-[var(--nx-text)]'
          )}
        >
          <FolderTree className="w-3.5 h-3.5" />
          <span>Bagan Struktur Organisasi</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveMainTab('config');
            setSearchParams({ tab: 'config' });
          }}
          className={cn(
            'flex-1 sm:flex-initial px-4 py-2 rounded-full text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer border',
            activeMainTab === 'config'
              ? 'bg-[var(--nx-surface)] text-[var(--nx-text)] border-[var(--nx-hairline-strong)]'
              : 'border-transparent text-[var(--nx-text-2)] hover:text-[var(--nx-text)]'
          )}
        >
          <Settings2 className="w-3.5 h-3.5" />
          <span>Konfigurasi 5 Kolom Kepegawaian</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] font-mono">
            5 Kolom
          </span>
        </button>
      </div>

      {activeMainTab === 'config' ? (
        <StaffMasterConfigManager />
      ) : (
        <>
          {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1">
          <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold text-xs">
            <Building2 className="w-4 h-4" />
            <span>Divisi Utama</span>
          </div>
          <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
            {divisions.length} Divisi
          </div>
        </div>

        <div className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1">
          <div className="flex items-center gap-2 text-[var(--nx-info)] font-semibold text-xs">
            <Layers className="w-4 h-4" />
            <span>Unit / Departemen</span>
          </div>
          <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
            {totalUnits} Unit
          </div>
        </div>

        <div className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1">
          <div className="flex items-center gap-2 text-[var(--nx-success)] font-semibold text-xs">
            <Users className="w-4 h-4" />
            <span>Total Pos Terisi</span>
          </div>
          <div className="text-2xl font-semibold text-[var(--nx-success)] nx-tabular">
            {totalStaff} Pegawai
          </div>
        </div>
      </div>

      {/* Hierarchical Tree View */}
      <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 space-y-4">
        {/* Tree Header & Search Filter */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[var(--nx-hairline)] pb-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)]">
            <FolderTree className="w-4 h-4 text-[var(--nx-brand)]" />
            <span>Struktur Hierarki Organisasi Ponpes At Tibyan</span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={toggleAllUnitMembers}
              className="px-3.5 py-1.5 rounded-full text-[11px] font-semibold text-[var(--nx-brand)] bg-[var(--nx-brand-soft)] hover:opacity-90 border border-[var(--nx-hairline)] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>
                {areAllUnitsCollapsed ? 'Tampilkan Semua Anggota Unit' : 'Sembunyikan Semua Anggota Unit'}
              </span>
            </button>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari divisi, nama unit, kode unit, atau staf..."
                className="w-full ps-8 pe-3 py-2 text-xs rounded-full neuo-search-input"
              />
            </div>
          </div>
        </div>

        {/* Divisions & Units List */}
        <div className="space-y-4">
          {filteredDivisions.length === 0 ? (
            <div className="p-8 rounded-[16px] bg-[var(--nx-field)] border border-dashed border-[var(--nx-hairline-strong)] text-center space-y-2">
              <AlertTriangle className="w-6 h-6 text-[var(--nx-text-3)] mx-auto" />
              <p className="text-xs text-[var(--nx-text-2)] font-semibold">
                Tidak ada divisi atau unit kerja yang sesuai dengan kata kunci "{searchQuery}".
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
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
                  className="bg-[var(--nx-field)]/60 p-4 space-y-3 border border-[var(--nx-hairline)] rounded-[16px] transition-all"
                >
                  {/* Division Header Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div
                      onClick={() => toggleDivision(division.id)}
                      className="flex items-start gap-3 cursor-pointer select-none flex-1 min-w-0"
                    >
                      <div className="p-2 rounded-[10px] bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] shrink-0 mt-0.5 sm:mt-0">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-semibold text-[var(--nx-text)] truncate">
                            {division.name}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-surface)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)] nx-tabular shrink-0">
                            {division.units.length} Unit
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                          {division.description}
                        </p>
                      </div>
                    </div>

                    {/* Division Meta & Actions */}
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--nx-hairline)]">
                      <div className="text-start sm:text-end">
                        <span className="text-[10px] text-[var(--nx-text-3)] uppercase block font-semibold">
                          Kepala Divisi
                        </span>
                        <div className="text-xs font-semibold text-[var(--nx-brand)] truncate max-w-[180px]">
                          {division.headName}
                        </div>
                      </div>

                      {/* Division Action Controls */}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenAddUnit(division.id)}
                          className="p-1.5 rounded-lg text-[var(--nx-text-2)] hover:text-[var(--nx-brand)] hover:bg-[var(--nx-surface)] transition-colors cursor-pointer"
                          title={`Tambah unit ke ${division.name}`}
                          aria-label={`Tambah unit ke ${division.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenEditDivision(division)}
                          className="p-1.5 rounded-lg text-[var(--nx-text-2)] hover:text-[var(--nx-brand)] hover:bg-[var(--nx-surface)] transition-colors cursor-pointer"
                          title="Edit Divisi"
                          aria-label="Edit Divisi"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteDivision(division)}
                          className="p-1.5 rounded-lg text-[var(--nx-text-3)] hover:text-[var(--nx-danger)] hover:bg-[var(--nx-danger-bg)] transition-colors cursor-pointer"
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
                    <div className="pt-3 border-t border-[var(--nx-hairline)] ps-3 sm:ps-6 space-y-3 border-s-2 border-[var(--nx-brand)]/30 ms-2 sm:ms-4">
                      {division.units.length === 0 ? (
                        <div className="p-3 text-center text-xs text-[var(--nx-text-3)] italic">
                          Belum ada unit kerja di bawah divisi ini.{' '}
                          <button
                            type="button"
                            onClick={() => handleOpenAddUnit(division.id)}
                            className="text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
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
                              className="p-3.5 rounded-[14px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-3 text-xs hover:border-[var(--nx-hairline-strong)] transition-colors"
                            >
                              {/* Unit Top Row */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                <div className="space-y-0.5 min-w-0">
                                  <div className="font-semibold text-[var(--nx-text)] flex items-center gap-2 flex-wrap">
                                    <span>{unit.name}</span>
                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] font-mono font-semibold">
                                      {unit.code}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[var(--nx-text-2)] flex items-center gap-3 flex-wrap">
                                    <span>
                                      Kepala Unit:{' '}
                                      <span className="font-semibold text-[var(--nx-text)]">
                                        {unit.headName}
                                      </span>
                                    </span>
                                    {unit.description && (
                                      <span className="hidden md:inline text-[var(--nx-text-3)] truncate max-w-xs">
                                        • {unit.description}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--nx-hairline)]">
                                  <button
                                    type="button"
                                    onClick={() => toggleUnitMembers(unit.id)}
                                    className="px-2.5 py-1 rounded-full bg-[var(--nx-brand-soft)] hover:opacity-90 text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center gap-1.5 text-[11px] font-semibold transition-colors cursor-pointer"
                                    title={
                                      isMembersExpanded
                                        ? 'Sembunyikan daftar anggota staf unit'
                                        : 'Lihat daftar anggota staf unit'
                                    }
                                    aria-label={`Daftar anggota ${unit.name}`}
                                  >
                                    <Users className="w-3.5 h-3.5 shrink-0" />
                                    <span className="nx-tabular">{staffCount} Staf</span>
                                    <span className="text-[10px] font-semibold opacity-80 hidden sm:inline">
                                      • {isMembersExpanded ? 'Tutup Daftar' : 'Lihat Anggota'}
                                    </span>
                                    {isMembersExpanded ? (
                                      <ChevronUp className="w-3 h-3 shrink-0" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3 shrink-0" />
                                    )}
                                  </button>

                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAddStaff(division.id, unit, division.name)}
                                      className="rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-brand-soft)] text-[11px] px-2.5 py-1 flex items-center gap-1 text-[var(--nx-brand)] cursor-pointer font-semibold transition-colors"
                                      title={`Tambah staf ke ${unit.name}`}
                                    >
                                      <UserPlus className="w-3 h-3" />
                                      <span>+ Staf</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditUnit(division.id, unit)}
                                      className="rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] text-[11px] px-2.5 py-1 flex items-center gap-1 text-[var(--nx-text)] font-medium cursor-pointer transition-colors"
                                      title="Edit atau Kelola Unit"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      <span>Kelola</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleDeleteUnit(division.id, unit)}
                                      className="p-1.5 rounded-lg text-[var(--nx-text-3)] hover:text-[var(--nx-danger)] hover:bg-[var(--nx-danger-bg)] transition-colors cursor-pointer"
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
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-text)]">
                                      <UserCheck className="w-3.5 h-3.5 text-[var(--nx-brand)]" />
                                      <span>
                                        Transparansi Keanggotaan Staf (<span className="nx-tabular">{unitMembers.length}</span> Orang Terdaftar)
                                      </span>
                                    </div>
                                    {unitMembers.length > 0 && (
                                      <div className="flex items-center gap-2 text-[10px] font-semibold text-[var(--nx-text-2)] nx-tabular">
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
                                    <div className="p-3 rounded-[10px] bg-[var(--nx-field)] border border-dashed border-[var(--nx-hairline-strong)] flex items-center justify-center">
                                      <span className="text-[11px] text-[var(--nx-text-2)] italic text-center">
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
                                            className={`p-2.5 rounded-[12px] border flex items-start gap-2.5 transition-colors ${
                                              isHead
                                                ? 'bg-[var(--nx-brand-soft)] border-[var(--nx-brand)]'
                                                : 'bg-[var(--nx-field)] border-[var(--nx-hairline)]'
                                            }`}
                                          >
                                            <div
                                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold nx-tabular shrink-0 mt-0.5 ${
                                                isHead
                                                  ? 'bg-[var(--nx-brand)] text-white'
                                                  : 'bg-[var(--nx-surface-pressed)] text-[var(--nx-text-2)]'
                                              }`}
                                            >
                                              {idx + 1}
                                            </div>

                                            <div className="min-w-0 flex-1 space-y-0.5">
                                              <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="font-semibold text-[11px] text-[var(--nx-text)] truncate">
                                                  {formatEmployeeNameWithTitles(member)}
                                                </span>
                                                {isHead && (
                                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-[var(--nx-surface)] text-[var(--nx-brand)] border border-[var(--nx-hairline)]">
                                                    Kepala Unit
                                                  </span>
                                                )}
                                              </div>

                                              <div className="text-[10px] text-[var(--nx-text-2)] font-medium truncate">
                                                {roleLabel}
                                              </div>

                                              {member.secondary_positions &&
                                                member.secondary_positions.length > 0 && (
                                                  <div className="text-[9px] text-[var(--nx-text-3)] truncate">
                                                    Tugas tambahan: {member.secondary_positions.join(', ')}
                                                  </div>
                                                )}

                                              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                                <span className="text-[9px] font-mono text-[var(--nx-text-2)] nx-tabular">
                                                  NIP: {member.nip || member.employee_code}
                                                </span>
                                                <span className="text-[9px] px-1.5 py-0.5 rounded-full font-medium bg-[var(--nx-surface)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                                                  {isAkhwat ? 'Akhwat' : 'Ikhwan'}
                                                </span>
                                                <span className="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-full font-medium bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                                                  <span className={`w-1 h-1 rounded-full ${member.active ? 'bg-[var(--nx-success)]' : 'bg-[var(--nx-danger)]'}`} />
                                                  <span>{member.active ? 'Aktif' : 'Nonaktif'}</span>
                                                </span>
                                              </div>
                                            </div>

                                            <button
                                              type="button"
                                              onClick={() => handleRemoveStaff(division.id, unit, member)}
                                              className="p-1.5 rounded-lg text-[var(--nx-text-3)] hover:text-[var(--nx-danger)] hover:bg-[var(--nx-danger-bg)] transition-colors cursor-pointer shrink-0 self-start"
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
          setDivisions(organizationService.getDivisions(branchKey));
          showFeedback(
            isEdit
              ? `Unit "${unit.name}" (${unit.code}) berhasil diperbarui.`
              : `Unit "${unit.name}" (${unit.code}) berhasil ditambahkan.`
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
          setDivisions(organizationService.getDivisions(branchKey));
          showFeedback(
            isEdit
              ? `Divisi "${division.name}" berhasil diperbarui.`
              : `Divisi "${division.name}" berhasil ditambahkan.`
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
