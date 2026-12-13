import { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  FolderTree,
  Briefcase,
  Users,
  ShieldCheck,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Search,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { RiListSettingsLine } from '@remixicon/react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { showNativeConfirm } from '../../stores/useNativeModalStore';
import {
  staffMasterConfigService,
  STAFF_CONFIG_UPDATED_EVENT,
  type MasterPositionItem,
  type MasterPersonnelStatusItem,
  type MasterEmploymentStatusItem,
} from '../../services/staffMasterConfigService';
import type { OrgDivisionNode, OrgUnitNode } from '../../types/organization';
import { UnitFormModal } from './UnitFormModal';
import { DivisionFormModal } from './DivisionFormModal';
import { NativeSelect } from '../ui/NativeSelect';

export type ConfigTabType = 'divisions' | 'units' | 'positions' | 'personnel' | 'employment';

interface StaffMasterConfigManagerProps {
  initialTab?: ConfigTabType;
  onClose?: () => void;
  showHeaderClose?: boolean;
}

export function StaffMasterConfigManager({
  initialTab = 'divisions',
  onClose,
  showHeaderClose = false,
}: StaffMasterConfigManagerProps) {
  const { activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const branchKey = activeInstitution?.branch_type || 'ikhwan';

  const [activeTab, setActiveTab] = useState<ConfigTabType>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');

  // Master Data State
  const [divisions, setDivisions] = useState<OrgDivisionNode[]>(() =>
    staffMasterConfigService.getDivisions(branchKey)
  );
  const [positions, setPositions] = useState<MasterPositionItem[]>(() =>
    staffMasterConfigService.getPositions()
  );
  const [personnelStatuses, setPersonnelStatuses] = useState<MasterPersonnelStatusItem[]>(() =>
    staffMasterConfigService.getPersonnelStatuses()
  );
  const [employmentStatuses, setEmploymentStatuses] = useState<MasterEmploymentStatusItem[]>(() =>
    staffMasterConfigService.getEmploymentStatuses()
  );

  // Sub-modals for Division & Unit
  const [isDivisionModalOpen, setIsDivisionModalOpen] = useState(false);
  const [divisionToEdit, setDivisionToEdit] = useState<OrgDivisionNode | null>(null);

  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);
  const [unitToEdit, setUnitToEdit] = useState<{ divisionId: string; unit: OrgUnitNode } | null>(null);
  const [targetDivisionIdForUnit, setTargetDivisionIdForUnit] = useState<string | undefined>(undefined);

  // Inline forms for Positions, Personnel Status, and Employment Status
  const [isAddingPosition, setIsAddingPosition] = useState(false);
  const [editingPosition, setEditingPosition] = useState<MasterPositionItem | null>(null);
  const [posForm, setPosForm] = useState({ name: '', code: '', category: 'Pendidik', description: '' });

  const [isAddingPersonnel, setIsAddingPersonnel] = useState(false);
  const [editingPersonnel, setEditingPersonnel] = useState<MasterPersonnelStatusItem | null>(null);
  const [perForm, setPerForm] = useState({ name: '', code: '', description: '' });

  const [isAddingEmployment, setIsAddingEmployment] = useState(false);
  const [editingEmployment, setEditingEmployment] = useState<MasterEmploymentStatusItem | null>(null);
  const [empForm, setEmpForm] = useState({ code: '', labelId: '', labelAr: '', description: '' });

  // Notification Banner
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Reload state from service
  const reloadAll = () => {
    setDivisions(staffMasterConfigService.getDivisions(branchKey));
    setPositions(staffMasterConfigService.getPositions());
    setPersonnelStatuses(staffMasterConfigService.getPersonnelStatuses());
    setEmploymentStatuses(staffMasterConfigService.getEmploymentStatuses());
  };

  useEffect(() => {
    const handleUpdate = () => reloadAll();
    window.addEventListener(STAFF_CONFIG_UPDATED_EVENT, handleUpdate);
    return () => window.removeEventListener(STAFF_CONFIG_UPDATED_EVENT, handleUpdate);
  }, [branchKey]);

  useEffect(() => {
    reloadAll();
  }, [branchKey]);

  // Tab definitions
  const tabs = [
    {
      id: 'divisions' as ConfigTabType,
      labelId: '1. Divisi Induk',
      labelAr: '١. القسم الرئيسي',
      count: divisions.length,
      icon: Building2,
      fieldRef: 'Divisi Induk (Form Pegawai)',
      desc: 'Entitas organisasi tingkat yayasan (contoh: Pendidikan, Kepengasuhan, Administrasi).',
    },
    {
      id: 'units' as ConfigTabType,
      labelId: '2. Unit Kerja',
      labelAr: '٢. وحدة العمل',
      count: divisions.reduce((acc, d) => acc + d.units.length, 0),
      icon: FolderTree,
      fieldRef: 'Unit Kerja (Form Pegawai)',
      desc: 'Sub-bagian operasional di bawah divisi tempat pegawai bertugas sehari-hari.',
    },
    {
      id: 'positions' as ConfigTabType,
      labelId: '3. Jabatan Utama (Jabatan 1)',
      labelAr: '٣. المسمى الوظيفي الرئيسي',
      count: positions.length,
      icon: Briefcase,
      fieldRef: 'Jabatan Utama (Form Pegawai)',
      desc: 'Daftar nama jabatan / titel profesi resmi yayasan (Guru Diniyah, Musyrif, TU, dll).',
    },
    {
      id: 'personnel' as ConfigTabType,
      labelId: '4. Status Personel (Excel)',
      labelAr: '٤. تصنيف الموظفين',
      count: personnelStatuses.length,
      icon: Users,
      fieldRef: 'Status Personel (Form Pegawai)',
      desc: 'Klasifikasi kelompok SDM dari database Excel (Guru / Pendidik, Pegawai, Tenaga Kependidikan).',
    },
    {
      id: 'employment' as ConfigTabType,
      labelId: '5. Status Kepegawaian *',
      labelAr: '٥. الحالة الوظيفية',
      count: employmentStatuses.length,
      icon: ShieldCheck,
      fieldRef: 'Status Kepegawaian (Form Pegawai)',
      desc: 'Status ikatan kerja legal yayasan (Pegawai Tetap, Kontrak/PKWT, Honorer, Probasi).',
    },
  ];

  // Filtering
  const filteredDivisions = useMemo(() => {
    if (!searchQuery.trim()) return divisions;
    const q = searchQuery.toLowerCase();
    return divisions.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.description?.toLowerCase().includes(q) ||
        d.headName?.toLowerCase().includes(q)
    );
  }, [divisions, searchQuery]);

  const filteredPositions = useMemo(() => {
    if (!searchQuery.trim()) return positions;
    const q = searchQuery.toLowerCase();
    return positions.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category?.toLowerCase().includes(q) ||
        p.description?.toLowerCase().includes(q)
    );
  }, [positions, searchQuery]);

  const filteredPersonnel = useMemo(() => {
    if (!searchQuery.trim()) return personnelStatuses;
    const q = searchQuery.toLowerCase();
    return personnelStatuses.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.description?.toLowerCase().includes(q)
    );
  }, [personnelStatuses, searchQuery]);

  const filteredEmployment = useMemo(() => {
    if (!searchQuery.trim()) return employmentStatuses;
    const q = searchQuery.toLowerCase();
    return employmentStatuses.filter(
      (e) =>
        e.labelId.toLowerCase().includes(q) ||
        e.code.toLowerCase().includes(q) ||
        e.labelAr.toLowerCase().includes(q) ||
        e.description?.toLowerCase().includes(q)
    );
  }, [employmentStatuses, searchQuery]);

  // Handlers for Positions
  const handleSavePosition = (e: React.FormEvent) => {
    e.preventDefault();
    if (!posForm.name.trim()) return;

    if (editingPosition) {
      staffMasterConfigService.updatePosition(editingPosition.id, {
        name: posForm.name,
        code: posForm.code,
        category: posForm.category,
        description: posForm.description,
      });
      showToast(`Jabatan "${posForm.name}" berhasil diperbarui.`);
      setEditingPosition(null);
    } else {
      staffMasterConfigService.addPosition({
        name: posForm.name,
        code: posForm.code,
        category: posForm.category,
        description: posForm.description,
      });
      showToast(`Jabatan baru "${posForm.name}" berhasil ditambahkan.`);
      setIsAddingPosition(false);
    }
    setPosForm({ name: '', code: '', category: 'Pendidik', description: '' });
    reloadAll();
  };

  const handleDeletePosition = async (pos: MasterPositionItem) => {
    const ok = await showNativeConfirm(`Hapus jabatan "${pos.name}" (${pos.code}) dari daftar master?`, {
      title: 'Hapus Master Jabatan',
      type: 'danger',
      confirmText: 'Ya, Hapus',
    });
    if (ok) {
      staffMasterConfigService.deletePosition(pos.id);
      showToast(`Jabatan "${pos.name}" telah dihapus.`);
      reloadAll();
    }
  };

  // Handlers for Personnel Status
  const handleSavePersonnel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!perForm.name.trim()) return;

    if (editingPersonnel) {
      staffMasterConfigService.updatePersonnelStatus(editingPersonnel.id, {
        name: perForm.name,
        code: perForm.code || perForm.name,
        description: perForm.description,
      });
      showToast(`Status personel "${perForm.name}" berhasil diperbarui.`);
      setEditingPersonnel(null);
    } else {
      staffMasterConfigService.addPersonnelStatus({
        name: perForm.name,
        code: perForm.code || perForm.name,
        description: perForm.description,
      });
      showToast(`Status personel "${perForm.name}" berhasil ditambahkan.`);
      setIsAddingPersonnel(false);
    }
    setPerForm({ name: '', code: '', description: '' });
    reloadAll();
  };

  const handleDeletePersonnel = async (item: MasterPersonnelStatusItem) => {
    const ok = await showNativeConfirm(`Hapus status personel "${item.name}" dari daftar master?`, {
      title: 'Hapus Status Personel',
      type: 'danger',
      confirmText: 'Ya, Hapus',
    });
    if (ok) {
      staffMasterConfigService.deletePersonnelStatus(item.id);
      showToast(`Status personel "${item.name}" telah dihapus.`);
      reloadAll();
    }
  };

  // Handlers for Employment Status
  const handleSaveEmployment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.labelId.trim()) return;

    if (editingEmployment) {
      staffMasterConfigService.updateEmploymentStatus(editingEmployment.id, {
        labelId: empForm.labelId,
        labelAr: empForm.labelAr || empForm.labelId,
        description: empForm.description,
      });
      showToast(`Status kepegawaian "${empForm.labelId}" berhasil diperbarui.`);
      setEditingEmployment(null);
    } else {
      staffMasterConfigService.addEmploymentStatus({
        code: empForm.code || empForm.labelId.toLowerCase().replace(/[^a-z0-9]/g, '_'),
        labelId: empForm.labelId,
        labelAr: empForm.labelAr,
        description: empForm.description,
      });
      showToast(`Status kepegawaian "${empForm.labelId}" berhasil ditambahkan.`);
      setIsAddingEmployment(false);
    }
    setEmpForm({ code: '', labelId: '', labelAr: '', description: '' });
    reloadAll();
  };

  const handleDeleteEmployment = async (item: MasterEmploymentStatusItem) => {
    const ok = await showNativeConfirm(`Hapus status kepegawaian "${item.labelId}" dari daftar master?`, {
      title: 'Hapus Status Kepegawaian',
      type: 'danger',
      confirmText: 'Ya, Hapus',
    });
    if (ok) {
      staffMasterConfigService.deleteEmploymentStatus(item.id);
      showToast(`Status kepegawaian "${item.labelId}" telah dihapus.`);
      reloadAll();
    }
  };

  // Reset all to default yayasan
  const handleResetToDefault = async () => {
    const ok = await showNativeConfirm(
      'Apakah Anda ingin mengembalikan seluruh 5 kolom master (Divisi, Unit, Jabatan, Status Personel, Status Kepegawaian) ke standar baku Yayasan Ponpes At Tibyan?',
      {
        title: 'Reset Seluruh Master Data Kepegawaian',
        type: 'warning',
        confirmText: 'Reset ke Standar Yayasan',
      }
    );
    if (ok) {
      staffMasterConfigService.resetAll(branchKey);
      reloadAll();
      showToast('Seluruh master konfigurasi kepegawaian telah di-reset ke standar resmi.');
    }
  };

  return (
    <div className="space-y-4" data-testid="staff-master-config-manager">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 end-6 z-50 animate-fade-in rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] shadow-[var(--nx-shadow-menu)] text-[var(--nx-ink)] px-4 py-2.5 flex items-center gap-2 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Info Panel */}
      <div className="rounded-[18px] sm:rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3.5 sm:p-5 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[var(--nx-hairline)]">
          <div>
            <div className="flex items-start sm:items-center gap-2">
              <RiListSettingsLine className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5 sm:mt-0" />
              <h2 className="text-base sm:text-lg font-semibold text-[var(--nx-ink)] tracking-tight leading-snug">
                Pusat Konfigurasi Master Data Kepegawaian & Penempatan
              </h2>
            </div>
            <p className="text-xs text-[var(--nx-ink)] mt-1 leading-relaxed">
              Kelola daftar pilihan resmi untuk 5 kolom formulir data pegawai: <span className="font-semibold text-[var(--nx-ink)]">Divisi Induk</span>, <span className="font-semibold text-[var(--nx-ink)]">Unit Kerja</span>, <span className="font-semibold text-[var(--nx-ink)]">Jabatan Utama</span>, <span className="font-semibold text-[var(--nx-ink)]">Status Personel</span>, dan <span className="font-semibold text-[var(--nx-ink)]">Status Kepegawaian</span>.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              onClick={handleResetToDefault}
              className="h-8 px-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              title="Kembalikan semua pilihan ke standar yayasan"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Reset Standar Yayasan</span>
            </button>
            {showHeaderClose && onClose && (
              <button
                onClick={onClose}
                className="h-8 px-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center whitespace-nowrap transition-colors cursor-pointer"
              >
                Tutup
              </button>
            )}
          </div>
        </div>

        {/* 5 Tab Navigation Pills */}
        <div
          className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] w-full sm:w-fit max-w-full mt-3"
          role="tablist"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTab(tab.id);
                  setSearchQuery('');
                }}
                className={`min-h-[36px] w-full sm:w-auto px-3 sm:px-3.5 py-2 rounded-[14px] text-xs font-semibold transition-colors inline-flex items-center justify-between sm:justify-start gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
                  isActive
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{isAr ? tab.labelAr : tab.labelId}</span>
                </span>
                <span
                  className={`text-[10px] font-mono nx-tabular shrink-0 ${
                    isActive
                      ? 'bg-transparent text-white font-semibold'
                      : 'bg-transparent text-[var(--nx-ink)]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Explanatory Banner for Selected Tab */}
      <div className="rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] px-4 py-3 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5" />
        <div className="text-xs text-[var(--nx-ink)]">
          <span className="font-semibold text-[var(--nx-ink)]">
            {tabs.find((t) => t.id === activeTab)?.fieldRef}:
          </span>{' '}
          {tabs.find((t) => t.id === activeTab)?.desc}
          <span className="block text-[11px] text-[var(--nx-ink)] mt-0.5">
            Semua opsi yang ditambahkan atau diubah di sini langsung tersinkronisasi dan dapat langsung dipilih oleh Admin HR saat membuka formulir tambah atau edit pegawai.
          </span>
        </div>
      </div>

      {/* Search & Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Cari dalam ${tabs.find((t) => t.id === activeTab)?.labelId}...`}
            className="w-full ps-9 pe-3 py-2 rounded-[12px] text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
          />
        </div>

        {/* Tab specific Add Action */}
        <div>
          {activeTab === 'divisions' && (
            <button
              onClick={() => {
                setDivisionToEdit(null);
                setIsDivisionModalOpen(true);
              }}
              className="w-full sm:w-auto px-4 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Divisi Baru</span>
            </button>
          )}

          {activeTab === 'units' && (
            <button
              onClick={() => {
                setUnitToEdit(null);
                setTargetDivisionIdForUnit(divisions[0]?.id);
                setIsUnitModalOpen(true);
              }}
              className="w-full sm:w-auto px-4 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Unit Kerja Baru</span>
            </button>
          )}

          {activeTab === 'positions' && !isAddingPosition && (
            <button
              onClick={() => {
                setEditingPosition(null);
                setPosForm({ name: '', code: '', category: 'Pendidik', description: '' });
                setIsAddingPosition(true);
              }}
              className="w-full sm:w-auto px-4 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Jabatan Baru</span>
            </button>
          )}

          {activeTab === 'personnel' && !isAddingPersonnel && (
            <button
              onClick={() => {
                setEditingPersonnel(null);
                setPerForm({ name: '', code: '', description: '' });
                setIsAddingPersonnel(true);
              }}
              className="w-full sm:w-auto px-4 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Status Personel</span>
            </button>
          )}

          {activeTab === 'employment' && !isAddingEmployment && (
            <button
              onClick={() => {
                setEditingEmployment(null);
                setEmpForm({ code: '', labelId: '', labelAr: '', description: '' });
                setIsAddingEmployment(true);
              }}
              className="w-full sm:w-auto px-4 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Status Kepegawaian</span>
            </button>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: DIVISI INDUK CONTENT */}
      {/* ==================================================================== */}
      {activeTab === 'divisions' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredDivisions.map((div, idx) => (
              <div
                key={div.id}
                className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3.5 sm:p-4 flex flex-col justify-between gap-3 hover:border-[var(--nx-hairline-strong)] transition-all"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <span className="text-xs font-mono font-semibold text-[var(--nx-ink)] nx-tabular shrink-0 mt-0.5">
                        {idx + 1}.
                      </span>
                      <h3 className="font-semibold text-xs sm:text-sm text-[var(--nx-ink)] leading-snug break-words">
                        {div.name}
                      </h3>
                    </div>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[10px] font-semibold text-[var(--nx-ink)] nx-tabular whitespace-nowrap shrink-0">
                      {div.units.length} Unit
                    </span>
                  </div>
                  {div.description && (
                    <p className="text-xs text-[var(--nx-ink)] mt-2 ps-0 sm:ps-6 leading-relaxed">
                      {div.description}
                    </p>
                  )}
                  {div.headName && (
                    <p className="text-[11px] text-[var(--nx-ink)] mt-1 ps-0 sm:ps-6 break-words">
                      Kepala Divisi: <span className="font-semibold text-[var(--nx-ink)]">{div.headName}</span>
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[var(--nx-hairline)]">
                  <button
                    onClick={() => {
                      setDivisionToEdit(div);
                      setIsDivisionModalOpen(true);
                    }}
                    className="w-8 h-8 rounded-full sm:rounded-lg sm:w-auto sm:h-auto sm:p-1.5 bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Edit nama atau deskripsi divisi"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={async () => {
                      const ok = await showNativeConfirm(
                        `Hapus divisi "${div.name}" beserta ${div.units.length} unit di dalamnya?`,
                        { title: 'Hapus Divisi', type: 'danger', confirmText: 'Ya, Hapus' }
                      );
                      if (ok) {
                        staffMasterConfigService.deleteDivision(div.id, branchKey);
                        showToast(`Divisi "${div.name}" telah dihapus.`);
                        reloadAll();
                      }
                    }}
                    className="w-8 h-8 rounded-full sm:rounded-lg sm:w-auto sm:h-auto sm:p-1.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Hapus divisi"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          {filteredDivisions.length === 0 && (
            <div className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-8 text-center text-xs text-[var(--nx-ink)]">
              Tidak ada divisi yang sesuai dengan pencarian.
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: UNIT KERJA CONTENT */}
      {/* ==================================================================== */}
      {activeTab === 'units' && (
        <div className="space-y-4">
          {divisions.map((div) => {
            const unitsInDiv = div.units.filter((u) =>
              searchQuery
                ? u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  u.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  u.headName?.toLowerCase().includes(searchQuery.toLowerCase())
                : true
            );

            if (searchQuery && unitsInDiv.length === 0) return null;

            return (
              <div key={div.id} className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-3.5 sm:p-4 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[var(--nx-hairline)]">
                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                    <Building2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5 sm:mt-0" />
                    <h4 className="font-semibold text-xs sm:text-sm text-[var(--nx-ink)] leading-snug break-words">
                      {div.name}
                    </h4>
                  </div>
                  <button
                    onClick={() => {
                      setUnitToEdit(null);
                      setTargetDivisionIdForUnit(div.id);
                      setIsUnitModalOpen(true);
                    }}
                    className="h-8 px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center gap-1 whitespace-nowrap self-start sm:self-auto shrink-0 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Tambah Unit di Divisi Ini</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {unitsInDiv.map((unit) => (
                    <div
                      key={unit.id}
                      className="rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="font-semibold text-xs text-[var(--nx-ink)]">
                            {unit.name}
                          </span>
                          <span className="text-[10px] font-mono font-semibold text-[var(--nx-ink)]">
                            {unit.code}
                          </span>
                        </div>
                        {unit.headName && (
                          <p className="text-[11px] text-[var(--nx-ink)] mt-1">
                            Koordinator: <strong className="text-[var(--nx-ink)]">{unit.headName}</strong>
                          </p>
                        )}
                        {unit.description && (
                          <p className="text-[10px] text-[var(--nx-ink)] mt-1 leading-snug">
                            {unit.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-1 pt-1.5 border-t border-[var(--nx-hairline)]">
                        <button
                          onClick={() => {
                            setUnitToEdit({ divisionId: div.id, unit });
                            setTargetDivisionIdForUnit(div.id);
                            setIsUnitModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] cursor-pointer transition-colors"
                          title="Edit unit"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          onClick={async () => {
                            const ok = await showNativeConfirm(`Hapus unit "${unit.name}" (${unit.code})?`, {
                              title: 'Hapus Unit',
                              type: 'danger',
                              confirmText: 'Ya, Hapus',
                            });
                            if (ok) {
                              staffMasterConfigService.deleteUnit(div.id, unit.id, branchKey);
                              showToast(`Unit "${unit.name}" telah dihapus.`);
                              reloadAll();
                            }
                          }}
                          className="p-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] cursor-pointer transition-colors"
                          title="Hapus unit"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {unitsInDiv.length === 0 && (
                    <div className="col-span-full py-3 text-center text-xs text-[var(--nx-ink)] italic">
                      Belum ada unit terdaftar di divisi ini.
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: JABATAN UTAMA (MASTER POSITIONS) */}
      {/* ==================================================================== */}
      {activeTab === 'positions' && (
        <div className="space-y-4">
          {/* Inline Add / Edit Position Form */}
          {(isAddingPosition || editingPosition) && (
            <form
              onSubmit={handleSavePosition}
              className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-3 animate-fadeIn"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[var(--nx-hairline)]">
                <h4 className="font-semibold text-xs text-[var(--nx-ink)] flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>{editingPosition ? 'Edit Master Jabatan' : 'Tambah Jabatan Resmi Baru'}</span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingPosition(false);
                    setEditingPosition(null);
                  }}
                  className="text-xs text-[var(--nx-ink)] cursor-pointer"
                >
                  Batal
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold mb-1 text-[var(--nx-ink)]">
                    Nama Jabatan *
                  </label>
                  <input
                    type="text"
                    required
                    value={posForm.name}
                    onChange={(e) => setPosForm({ ...posForm, name: e.target.value })}
                    placeholder="Contoh: Guru Diniyah / Asatidz, Musyrif, dll"
                    className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-[var(--nx-ink)]">
                    Kategori / Rumpun
                  </label>
                  <NativeSelect
                    aria-label="Kategori / Rumpun"
                    value={posForm.category}
                    onChange={(e) => setPosForm({ ...posForm, category: e.target.value })}
                    fullWidth
                    size="sm"
                    triggerClassName="bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[12px]"
                  >
                    <option value="Pendidik">Pendidik (Guru / Pengajar)</option>
                    <option value="Kepengasuhan">Kepengasuhan & Asrama</option>
                    <option value="Struktural">Struktural Yayasan</option>
                    <option value="Kependidikan">Tenaga Kependidikan</option>
                    <option value="Penunjang">Tenaga Penunjang / Umum</option>
                  </NativeSelect>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold mb-1 text-[var(--nx-ink)]">
                    Uraian Singkat / Deskripsi Tugas
                  </label>
                  <input
                    type="text"
                    value={posForm.description}
                    onChange={(e) => setPosForm({ ...posForm, description: e.target.value })}
                    placeholder="Contoh: Pengajar materi diniyah dan hafalan Al-Qur'an santri"
                    className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold text-xs cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all"
                >
                  {editingPosition ? 'Simpan Perubahan' : 'Tambahkan ke Master Jabatan'}
                </button>
              </div>
            </form>
          )}

          {/* Positions Table (Mobile responsive single-DOM card rows, desktop 5-col table) */}
          <div className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden">
            <div className="sm:overflow-x-auto">
              <table className="w-full text-start text-xs block sm:table">
                <thead className="hidden sm:table-header-group border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-ink)] uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold w-12 text-center">No</th>
                    <th className="py-2.5 px-3 font-semibold text-start">Nama Jabatan Utama</th>
                    <th className="py-2.5 px-3 font-semibold text-start w-32">Kategori</th>
                    <th className="py-2.5 px-3 font-semibold text-start">Uraian / Lingkup Kerja</th>
                    <th className="py-2.5 px-3 font-semibold text-end w-24">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-hairline)] block sm:table-row-group">
                  {filteredPositions.map((pos, idx) => (
                    <tr
                      key={pos.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] sm:table-row gap-x-2 gap-y-1 p-3 sm:p-0 hover:bg-[var(--nx-field)]/60 transition-colors items-start"
                    >
                      <td className="hidden sm:table-cell py-2.5 px-3 text-center text-[var(--nx-ink)] font-mono nx-tabular text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="col-start-1 row-start-1 min-w-0 break-words sm:py-2.5 sm:px-3 font-semibold text-[var(--nx-ink)] leading-snug block sm:table-cell">
                        {pos.name}
                        {pos.code && (
                          <span className="ms-2 text-[10px] font-mono text-[var(--nx-ink)]">
                            ({pos.code})
                          </span>
                        )}
                      </td>
                      <td className="col-span-2 sm:py-2.5 sm:px-3 block sm:table-cell">
                        <span className="inline-flex sm:inline items-center px-2 py-0.5 sm:p-0 rounded-full sm:rounded-none bg-[var(--nx-field)] sm:bg-transparent border border-[var(--nx-hairline)] sm:border-0 text-[10px] sm:text-[11px] font-medium text-[var(--nx-ink)]">
                          {pos.category || 'Umum'}
                        </span>
                      </td>
                      <td className="col-span-2 sm:py-2.5 sm:px-3 text-[var(--nx-ink)] text-[11px] leading-relaxed block sm:table-cell">
                        {pos.description || '-'}
                      </td>
                      <td className="col-start-2 row-start-1 sm:py-2.5 sm:px-3 text-end block sm:table-cell">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => {
                              setEditingPosition(pos);
                              setPosForm({
                                name: pos.name,
                                code: pos.code,
                                category: pos.category || 'Pendidik',
                                description: pos.description || '',
                              });
                              setIsAddingPosition(false);
                            }}
                            className="p-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] cursor-pointer transition-colors"
                            title="Edit jabatan"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => handleDeletePosition(pos)}
                            className="p-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] cursor-pointer transition-colors"
                            title="Hapus jabatan"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredPositions.length === 0 && (
                    <tr className="block sm:table-row">
                      <td colSpan={5} className="block sm:table-cell py-8 text-center text-[var(--nx-ink)] italic">
                        Tidak ada master jabatan yang cocok.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: STATUS PERSONEL (EXCEL / HISTORIS) */}
      {/* ==================================================================== */}
      {activeTab === 'personnel' && (
        <div className="space-y-4">
          {/* Inline Add / Edit Personnel Form */}
          {(isAddingPersonnel || editingPersonnel) && (
            <form
              onSubmit={handleSavePersonnel}
              className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-3 animate-fadeIn"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[var(--nx-hairline)]">
                <h4 className="font-semibold text-xs text-[var(--nx-ink)] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>{editingPersonnel ? 'Edit Status Personel' : 'Tambah Status Personel Baru'}</span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingPersonnel(false);
                    setEditingPersonnel(null);
                  }}
                  className="text-xs text-[var(--nx-ink)] cursor-pointer"
                >
                  Batal
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-[var(--nx-ink)]">
                    Nama Status Personel *
                  </label>
                  <input
                    type="text"
                    required
                    value={perForm.name}
                    onChange={(e) => setPerForm({ ...perForm, name: e.target.value })}
                    placeholder="Contoh: Guru / Tenaga Pendidik, Pegawai, dll"
                    className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-[var(--nx-ink)]">
                    Deskripsi / Penggunaan di Excel
                  </label>
                  <input
                    type="text"
                    value={perForm.description}
                    onChange={(e) => setPerForm({ ...perForm, description: e.target.value })}
                    placeholder="Contoh: Klasifikasi guru pengajar madrasah dan asrama"
                    className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold text-xs cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all"
                >
                  {editingPersonnel ? 'Simpan Perubahan' : 'Tambahkan Status Personel'}
                </button>
              </div>
            </form>
          )}

          {/* Personnel Table (Mobile responsive single-DOM card rows, desktop 4-col table) */}
          <div className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden">
            <div className="sm:overflow-x-auto">
              <table className="w-full text-start text-xs block sm:table">
                <thead className="hidden sm:table-header-group border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-ink)] uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold w-12 text-center">No</th>
                    <th className="py-2.5 px-3 font-semibold text-start">Label Status Personel</th>
                    <th className="py-2.5 px-3 font-semibold text-start">Keterangan / Fungsi di Database</th>
                    <th className="py-2.5 px-3 font-semibold text-end w-24">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-hairline)] block sm:table-row-group">
                  {filteredPersonnel.map((per, idx) => (
                    <tr
                      key={per.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] sm:table-row gap-x-2 gap-y-1 p-3 sm:p-0 hover:bg-[var(--nx-field)]/60 transition-colors items-start"
                    >
                      <td className="hidden sm:table-cell py-2.5 px-3 text-center text-[var(--nx-ink)] font-mono nx-tabular text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="col-start-1 row-start-1 min-w-0 break-words sm:py-2.5 sm:px-3 font-semibold text-[var(--nx-ink)] leading-snug block sm:table-cell">
                        {per.name}
                      </td>
                      <td className="col-span-2 sm:py-2.5 sm:px-3 text-[var(--nx-ink)] text-[11px] leading-relaxed block sm:table-cell">
                        {per.description || '-'}
                      </td>
                      <td className="col-start-2 row-start-1 sm:py-2.5 sm:px-3 text-end block sm:table-cell">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => {
                              setEditingPersonnel(per);
                              setPerForm({
                                name: per.name,
                                code: per.code,
                                description: per.description || '',
                              });
                              setIsAddingPersonnel(false);
                            }}
                            className="p-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] cursor-pointer transition-colors"
                            title="Edit status personel"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => handleDeletePersonnel(per)}
                            className="p-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] cursor-pointer transition-colors"
                            title="Hapus status personel"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 5: STATUS KEPEGAWAIAN (IKATAN KERJA HUKUM) */}
      {/* ==================================================================== */}
      {activeTab === 'employment' && (
        <div className="space-y-4">
          {/* Inline Add / Edit Employment Form */}
          {(isAddingEmployment || editingEmployment) && (
            <form
              onSubmit={handleSaveEmployment}
              className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-3 animate-fadeIn"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[var(--nx-hairline)]">
                <h4 className="font-semibold text-xs text-[var(--nx-ink)] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>{editingEmployment ? 'Edit Status Kepegawaian' : 'Tambah Status Kepegawaian Baru'}</span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingEmployment(false);
                    setEditingEmployment(null);
                  }}
                  className="text-xs text-[var(--nx-ink)] cursor-pointer"
                >
                  Batal
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold mb-1 text-[var(--nx-ink)]">
                    Label Status Kepegawaian (Indonesia) *
                  </label>
                  <input
                    type="text"
                    required
                    value={empForm.labelId}
                    onChange={(e) => setEmpForm({ ...empForm, labelId: e.target.value })}
                    placeholder="Contoh: Pegawai Tetap, Guru Kontrak PKWT, dll"
                    className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-[var(--nx-ink)]">
                    Label Bahasa Arab
                  </label>
                  <input
                    type="text"
                    value={empForm.labelAr}
                    onChange={(e) => setEmpForm({ ...empForm, labelAr: e.target.value })}
                    placeholder="مثال: موظف دائم"
                    dir="rtl"
                    className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold mb-1 text-[var(--nx-ink)]">
                    Deskripsi / Ketentuan Hak Cuti & Kontrak
                  </label>
                  <input
                    type="text"
                    value={empForm.description}
                    onChange={(e) => setEmpForm({ ...empForm, description: e.target.value })}
                    placeholder="Contoh: Memiliki hak cuti tahunan penuh dan SK Yayasan"
                    className="w-full px-3 py-1.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-ink)] transition-colors"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold text-xs cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all"
                >
                  {editingEmployment ? 'Simpan Perubahan' : 'Tambahkan Status Kepegawaian'}
                </button>
              </div>
            </form>
          )}

          {/* Employment Table (Mobile responsive single-DOM card rows, desktop 5-col table) */}
          <div className="rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden">
            <div className="sm:overflow-x-auto">
              <table className="w-full text-start text-xs block sm:table">
                <thead className="hidden sm:table-header-group border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-ink)] uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold w-12 text-center">No</th>
                    <th className="py-2.5 px-3 font-semibold text-start">Status Kepegawaian (ID / AR)</th>
                    <th className="py-2.5 px-3 font-semibold text-start w-32">Kode Sistem</th>
                    <th className="py-2.5 px-3 font-semibold text-start">Keterangan Hak & Regulasi</th>
                    <th className="py-2.5 px-3 font-semibold text-end w-24">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-hairline)] block sm:table-row-group">
                  {filteredEmployment.map((emp, idx) => (
                    <tr
                      key={emp.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] sm:table-row gap-x-2 gap-y-1 p-3 sm:p-0 hover:bg-[var(--nx-field)]/60 transition-colors items-start"
                    >
                      <td className="hidden sm:table-cell py-2.5 px-3 text-center text-[var(--nx-ink)] font-mono nx-tabular text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="col-start-1 row-start-1 min-w-0 break-words sm:py-2.5 sm:px-3 font-semibold text-[var(--nx-ink)] leading-snug block sm:table-cell">
                        {emp.labelId}
                        {emp.labelAr && (
                          <span className="block text-[11px] font-normal text-[var(--nx-ink)] font-cairo">
                            {emp.labelAr}
                          </span>
                        )}
                      </td>
                      <td className="col-span-2 sm:py-2.5 sm:px-3 font-mono text-[10px] sm:text-[11px] font-semibold text-[var(--nx-ink)] block sm:table-cell">
                        <span className="inline-flex sm:inline items-center px-2 py-0.5 sm:p-0 rounded-full sm:rounded-none bg-[var(--nx-field)] sm:bg-transparent border border-[var(--nx-hairline)] sm:border-0">
                          {emp.code}
                        </span>
                      </td>
                      <td className="col-span-2 sm:py-2.5 sm:px-3 text-[var(--nx-ink)] text-[11px] leading-relaxed block sm:table-cell">
                        {emp.description || '-'}
                      </td>
                      <td className="col-start-2 row-start-1 sm:py-2.5 sm:px-3 text-end block sm:table-cell">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => {
                              setEditingEmployment(emp);
                              setEmpForm({
                                code: emp.code,
                                labelId: emp.labelId,
                                labelAr: emp.labelAr,
                                description: emp.description || '',
                              });
                              setIsAddingEmployment(false);
                            }}
                            className="p-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] cursor-pointer transition-colors"
                            title="Edit status"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => handleDeleteEmployment(emp)}
                            className="p-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] cursor-pointer transition-colors"
                            title="Hapus status"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sub-modals for Division & Unit */}
      {isDivisionModalOpen && (
        <DivisionFormModal
          isOpen={isDivisionModalOpen}
          divisionToEdit={divisionToEdit}
          branchKey={branchKey}
          onClose={() => {
            setIsDivisionModalOpen(false);
            setDivisionToEdit(null);
            reloadAll();
          }}
          onSuccess={() => {
            setIsDivisionModalOpen(false);
            setDivisionToEdit(null);
            reloadAll();
            showToast('Divisi berhasil disimpan.');
          }}
        />
      )}

      {isUnitModalOpen && (
        <UnitFormModal
          isOpen={isUnitModalOpen}
          divisions={divisions}
          branchKey={branchKey}
          initialDivisionId={targetDivisionIdForUnit}
          unitToEdit={unitToEdit}
          onClose={() => {
            setIsUnitModalOpen(false);
            setUnitToEdit(null);
            reloadAll();
          }}
          onSuccess={() => {
            setIsUnitModalOpen(false);
            setUnitToEdit(null);
            reloadAll();
            showToast('Unit kerja berhasil disimpan.');
          }}
        />
      )}
    </div>
  );
}
