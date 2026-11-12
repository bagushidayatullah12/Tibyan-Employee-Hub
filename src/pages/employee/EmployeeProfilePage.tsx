import { useState, useMemo, useEffect } from 'react';
import {
  Award,
  MapPin,
  Edit3,
  Printer,
  Eye,
  EyeOff,
  CheckCircle2,
  Users,
  CreditCard,
  Building2,
  User,
  Sparkles,
  X,
  GraduationCap,
  Phone,
  Fingerprint,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { getStoredEmployees, saveStoredEmployees } from '../../modules/employees/initialEmployees';
import { employeeService } from '../../modules/employees/employeeService';
import { mockCurrentUser } from '../../data/mockData';
import { EmployeeFormModal, type EmployeeFormTab } from '../../components/employees/EmployeeFormModal';
import type { Employee } from '../../types/employee';
import {
  calculateCategoryCompleteness,
  calculateCompleteness,
} from '../../modules/employees/employeeCompleteness';
import { useStaffMasterConfig } from '../../hooks/useStaffMasterConfig';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';
import { Button } from '../../components/ui';
import { Avatar } from '../../components/common/Avatar';
import { StatusBadge } from '../../components/common/StatusBadge';

export function EmployeeProfilePage() {
  const { locale } = useUIStore();
  const { profile, activeInstitution, roles } = useAuthStore();
  const isAr = locale === 'ar';

  const branchKey = activeInstitution?.id?.includes('22222222') ? 'akhwat' : 'ikhwan';
  const staffConfig = useStaffMasterConfig(branchKey, isAr ? 'ar' : 'id');

  // Master employees list from localStorage
  const [employeesList, setEmployeesList] = useState<Employee[]>(() => getStoredEmployees());

  // Resolve matching employee record
  const resolvedEmployee = useMemo(() => {
    return (
      employeesList.find(
        (e) =>
          (profile?.employee_id && e.id === profile.employee_id) ||
          (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
          (profile?.full_name && e.full_name.toLowerCase() === profile.full_name.toLowerCase())
      ) || null
    );
  }, [employeesList, profile]);

  // Fallback initial employee if not yet registered in master array
  const defaultEmp: Employee = useMemo(() => {
    if (resolvedEmployee) return resolvedEmployee;

    const firstReal = employeesList[0];
    return {
      id: profile?.employee_id || firstReal?.id || 'emp-001',
      institution_id: activeInstitution?.id || firstReal?.institution_id || '11111111-1111-1111-1111-111111111111',
      employee_code: firstReal?.employee_code || 'TYB-IKH-200001',
      nik: firstReal?.nik,
      nip: firstReal?.nip,
      full_name: profile?.full_name || firstReal?.full_name || mockCurrentUser.fullName,
      title_prefix: firstReal?.title_prefix,
      title_suffix: firstReal?.title_suffix,
      gender: firstReal?.gender || 'L',
      birth_place: firstReal?.birth_place,
      birth_date: firstReal?.birth_date,
      phone: profile?.phone || firstReal?.phone,
      email: profile?.email || firstReal?.email || mockCurrentUser.fullName,
      employment_status: firstReal?.employment_status || 'permanent',
      personnel_status: firstReal?.personnel_status || undefined,
      joined_date: firstReal?.joined_date || '2020-01-01',
      tenure_text: firstReal?.tenure_text,
      sk_number: firstReal?.sk_number,
      sk_date: firstReal?.sk_date,
      device_user_id: firstReal?.device_user_id || '001',
      active: true,
      created_at: firstReal?.created_at || new Date().toISOString(),
      updated_at: firstReal?.updated_at || new Date().toISOString(),
      primary_assignment: firstReal?.primary_assignment || undefined,
    };
  }, [resolvedEmployee, employeesList, profile, activeInstitution, roles]);

  const [currentEmp, setCurrentEmp] = useState<Employee>(defaultEmp);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [revealedNik, setRevealedNik] = useState(false);
  const [activeTab, setActiveTab] = useState<'ringkasan' | EmployeeFormTab>('ringkasan');
  const [modalInitialTab, setModalInitialTab] = useState<EmployeeFormTab>('identitas');

  const openEditModal = (tab: EmployeeFormTab = 'identitas') => {
    setModalInitialTab(tab);
    setIsEditModalOpen(true);
  };

  // Sync state if resolved employee changes
  useEffect(() => {
    if (resolvedEmployee) {
      setCurrentEmp(resolvedEmployee);
    }
  }, [resolvedEmployee]);

  // Synchronize state when master employees cache is updated or synced from cloud
  useEffect(() => {
    const handleUpdate = () => {
      setEmployeesList(getStoredEmployees());
    };
    window.addEventListener('tibyan:employees-updated', handleUpdate);
    if (typeof employeeService.syncEmployeesFromRemote === 'function') {
      employeeService.syncEmployeesFromRemote().catch(() => {});
    }
    return () => window.removeEventListener('tibyan:employees-updated', handleUpdate);
  }, []);

  const categoryStats = useMemo(() => calculateCategoryCompleteness(currentEmp), [currentEmp]);
  const completeness = useMemo(() => calculateCompleteness(currentEmp), [currentEmp]);

  // Handle successful self-edit
  const handleSaveSuccess = (updatedEmp: Employee) => {
    setIsEditModalOpen(false);
    setCurrentEmp(updatedEmp);

    // 1. Update in master list & localStorage
    const stored = getStoredEmployees();
    const idx = stored.findIndex((e) => e.id === updatedEmp.id);
    let updatedList: Employee[];
    if (idx >= 0) {
      updatedList = [...stored];
      updatedList[idx] = updatedEmp;
    } else {
      updatedList = [updatedEmp, ...stored];
    }
    setEmployeesList(updatedList);
    saveStoredEmployees(updatedList);

    // 2. Synchronize profile in auth store
    if (profile && (profile.employee_id === updatedEmp.id || profile.email === updatedEmp.email)) {
      useAuthStore.setState({
        profile: {
          ...profile,
          full_name: updatedEmp.full_name,
          email: updatedEmp.email,
          phone: updatedEmp.phone || profile.phone,
        },
      });
    }

    setSaveNotice('Alhamdulillah! Data diri Anda telah berhasil diperbarui dan tersimpan dalam sistem.');
    setTimeout(() => {
      setSaveNotice(null);
    }, 6000);
  };

  const fullName = currentEmp.full_name || profile?.full_name || mockCurrentUser.fullName;
  const branchName =
    activeInstitution?.name ||
    (currentEmp.institution_id === '22222222-2222-2222-2222-222222222222'
      ? 'Ponpes At Tibyan Akhwat'
      : 'Ponpes At Tibyan Ikhwan');

  const positionTitle =
    currentEmp.primary_assignment?.position?.name ||
    (roles && roles.length > 0 ? roles[0].role_name : '-');

  const divisionName =
    currentEmp.primary_assignment?.division?.name || '-';
  const unitName =
    currentEmp.primary_assignment?.unit?.name || '-';

  const employeeCode = currentEmp.employee_code || mockCurrentUser.employeeCode;
  const isFemale = currentEmp.gender === 'P';

  const maskedNik = currentEmp.nik
    ? revealedNik
      ? currentEmp.nik
      : `••••••••••••${currentEmp.nik.slice(-4)}`
    : '-';

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Top Warm Gold Wash Band */}
      <div className="nx-wash-gold -mx-5 px-5 pt-4 pb-6 rounded-b-[28px] md:mx-0 md:rounded-[24px] md:p-6 space-y-5">
        {/* Top Header & Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="nx-eyebrow">
                {isAr ? 'الخدمة الذاتية للموظف' : 'Layanan Mandiri Pegawai'}
              </span>
              <StatusBadge
                variant={currentEmp.active ? 'success' : 'neutral'}
                label={isAr ? 'نشط' : currentEmp.active ? 'Aktif' : 'Nonaktif'}
                size="sm"
              />
            </div>
            <h1 className="nx-display-title">
              {isAr ? 'بيانات الموظف' : 'Data Pegawai'}
            </h1>
            <p className="text-sm text-[var(--nx-text-2)] leading-relaxed">
              {isAr
                ? 'البيانات الشخصية والمهنية الرسمية مع إمكانية التحديث المباشر'
                : 'Data kanonikal kepegawaian resmi & fasilitas pembaruan data diri secara mandiri'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => window.print()}
              title="Cetak Salinan Data Pegawai"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">{isAr ? 'طباعة' : 'Cetak'}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => setIsEditModalOpen(true)}
            >
              <Edit3 className="w-4 h-4" />
              <span>{isAr ? 'تعديل بياناتي' : 'Edit Data Diri Pegawai'}</span>
            </Button>
          </div>
        </div>

        {/* Success Notice Banner */}
        {saveNotice && (
          <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-success)]/30 text-[var(--nx-text)] flex items-start gap-3 animate-fadeIn">
            <CheckCircle2 className="w-5 h-5 text-[var(--nx-success)] shrink-0 mt-0.5" />
            <div className="flex-1 text-xs">
              <span className="font-semibold block text-sm text-[var(--nx-success)]">
                {isAr ? 'تم الحفظ بنجاح!' : 'Pembaruan Berhasil Disimpan!'}
              </span>
              <span className="mt-0.5 block text-[var(--nx-text-2)]">{saveNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setSaveNotice(null)}
              className="w-8 h-8 rounded-full hover:bg-[var(--nx-field)] flex items-center justify-center text-[var(--nx-text-2)] cursor-pointer shrink-0"
              aria-label="Tutup pemberitahuan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Identity Intro Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar name={fullName} size="lg" />
            <div className="min-w-0 space-y-1">
              <h2 className="nx-display-title truncate">
                {formatEmployeeNameWithTitles(currentEmp)}
              </h2>
              <p className="text-xs sm:text-sm font-medium text-[var(--nx-brand)] flex items-center gap-1.5 flex-wrap">
                <GraduationCap className="w-4 h-4 shrink-0" />
                <span>
                  {currentEmp.primary_assignment?.position?.name || currentEmp.primary_assignment?.unit?.name
                    ? `${positionTitle} • ${divisionName} (${unitName})`
                    : 'Belum Ada Penugasan / Unit (Belum Dikonfigurasi)'}
                </span>
              </p>
              <p className="text-xs text-[var(--nx-text-2)]">
                Masa Kerja: {currentEmp.tenure_text || 'Aktif Sejak ' + currentEmp.joined_date}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setIsEditModalOpen(true)}
            className="self-start sm:self-center shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Perbarui Profil</span>
          </Button>
        </div>

        {/* Gold-Framed Official Digital Employee ID Card (Tanpa QR Code) */}
        <div className="nx-id-card p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-brand-soft)] text-[var(--nx-brand)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-brand)]" />
                <span>{branchName}</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-text-2)]">
                {isFemale ? 'Akhwat (Putri)' : 'Ikhwan (Putra)'}
              </span>
            </div>

            {/* Tibyan Brand Monogram Top-End (Tanpa QR) */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-full bg-[var(--nx-brand)] text-white flex items-center justify-center">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 3l7 4v10l-7 4-7-4V7l7-4z" />
                  <circle cx="12" cy="12" r="2.5" />
                </svg>
              </div>
              <span className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--nx-text-2)]">
                At Tibyan ID
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
            <div>
              <span className="text-[11px] text-[var(--nx-text-3)] block">Kode Pegawai</span>
              <span className="font-semibold text-[var(--nx-text)] nx-tabular">{employeeCode}</span>
            </div>
            <div>
              <span className="text-[11px] text-[var(--nx-text-3)] block">Nomor Induk (NIPTY)</span>
              <span className="font-semibold text-[var(--nx-text)] nx-tabular">{currentEmp.nip || '-'}</span>
            </div>
            <div>
              <span className="text-[11px] text-[var(--nx-text-3)] block">PIN Fingerprint</span>
              <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                {currentEmp.device_user_id || 'Belum Terpetakan'}
              </span>
            </div>
          </div>

          {/* Profile Completeness Interactive Bar */}
          <div className="pt-3.5 border-t border-[var(--nx-hairline)] space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[var(--nx-text-2)] flex items-center gap-1.5 flex-wrap">
                <Sparkles className="w-3.5 h-3.5 text-[var(--nx-gold)] shrink-0" />
                <span>{isAr ? 'مستوى اكتمال البيانات' : 'Kelengkapan Data Pegawai'}</span>
                <span className="text-[11px] text-[var(--nx-text-3)] nx-tabular">
                  ({completeness.filled} dari {completeness.total} data profil terisi)
                </span>
              </span>
              <span className="font-semibold text-[var(--nx-brand)] nx-tabular text-sm shrink-0">
                {completeness.percentage}%
              </span>
            </div>

            <div className="h-2 rounded-full overflow-hidden bg-[var(--nx-field)]">
              <div
                className="h-full bg-[var(--nx-brand)] rounded-full transition-all duration-700"
                style={{ width: `${completeness.percentage}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Underline Tabs Navigation */}
      <div
        role="tablist"
        aria-label="Kategori Data Pegawai"
        className="nx-tabs-list overflow-x-auto pb-px"
      >
        {[
          { id: 'ringkasan', label: 'Ringkasan & Metrik', icon: Building2 },
          { id: 'identitas', label: '1. Identitas Pokok', icon: User },
          { id: 'kepegawaian', label: '2. Kepegawaian & SK', icon: Award },
          { id: 'kontak', label: '3. Kontak & Domisili', icon: Phone },
          { id: 'keluarga_bank', label: '4. Keluarga & Bank', icon: Users },
          { id: 'pendidikan', label: '5. Riwayat Pendidikan', icon: GraduationCap },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className="nx-tab inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 px-3"
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 0: RINGKASAN */}
      {activeTab === 'ringkasan' && (
        <div className="space-y-5">
          {/* 4 Metric Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {/* Status Kepegawaian */}
            <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-2">
              <span className="text-[11px] uppercase font-medium text-[var(--nx-text-2)] tracking-[0.04em] block">
                STATUS PEGAWAI
              </span>
              <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                <StatusBadge
                  variant={currentEmp.active ? 'success' : 'neutral'}
                  label={currentEmp.active ? 'Aktif' : 'Nonaktif'}
                  size="sm"
                />
                <span className="text-xs text-[var(--nx-brand)] font-semibold">
                  {staffConfig.getPersonnelStatusLabel(currentEmp.personnel_status) || 'Pegawai'}
                </span>
              </div>
            </div>

            {/* Jabatan & Unit */}
            <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-2">
              <span className="text-[11px] uppercase font-medium text-[var(--nx-text-2)] tracking-[0.04em] block">
                JABATAN & UNIT
              </span>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--nx-text)] truncate pt-0.5">
                <GraduationCap className="w-4 h-4 text-[var(--nx-brand)] shrink-0" />
                <span className="truncate">{positionTitle}</span>
              </div>
            </div>

            {/* Kualitas Data */}
            <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-2">
              <span className="text-[11px] uppercase font-medium text-[var(--nx-text-2)] tracking-[0.04em] block">
                STATUS DATA
              </span>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--nx-success)] pt-0.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Terverifikasi Yayasan</span>
              </div>
            </div>

            {/* Kelengkapan */}
            <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-2">
              <span className="text-[11px] uppercase font-medium text-[var(--nx-text-2)] tracking-[0.04em] block">
                KELENGKAPAN DATA
              </span>
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-2xl font-medium text-[var(--nx-success)] nx-tabular">
                  {completeness.percentage}%
                </span>
                <button
                  type="button"
                  onClick={() => openEditModal('identitas')}
                  className="text-xs text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
                >
                  Edit Data
                </button>
              </div>
            </div>
          </div>

          {/* Indikator Kelengkapan per Kategori */}
          <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-xs sm:text-sm font-semibold text-[var(--nx-text)] uppercase tracking-wider flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[var(--nx-brand)]" />
                <span>INDIKATOR KELENGKAPAN PER KATEGORI</span>
              </h3>
              <p className="text-xs text-[var(--nx-text-2)] mt-1">
                Klik kategori untuk melihat atau memperbarui data diri sesuai formulir resmi
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {categoryStats.map((cat) => (
                <button
                  key={cat.tab}
                  type="button"
                  onClick={() => setActiveTab(cat.tab)}
                  className="rounded-[20px] bg-[var(--nx-field)] p-4 text-start space-y-2.5 hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer group"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--nx-text)]">
                    <span>{cat.title}</span>
                    <span className="text-[var(--nx-brand)] nx-tabular">{cat.pct}%</span>
                  </div>
                  <div className="w-full bg-[var(--nx-surface)] h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-[var(--nx-brand)] h-full rounded-full transition-all duration-500"
                      style={{ width: `${cat.pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--nx-text-2)] nx-tabular">
                    <span>{cat.count}</span>
                    <span className="text-[var(--nx-brand)] group-hover:translate-x-0.5 transition-transform">
                      →
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Key Data 2-Column Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Left: Data Identitas Kunci */}
            <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3">
                <h3 className="text-xs sm:text-sm font-semibold text-[var(--nx-text)] uppercase tracking-wider flex items-center gap-2">
                  <User className="w-4 h-4 text-[var(--nx-brand)]" />
                  <span>Data Identitas Kunci</span>
                </h3>
                <button
                  type="button"
                  onClick={() => openEditModal('identitas')}
                  className="text-xs text-[var(--nx-brand)] font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Ubah</span>
                </button>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">NIP / NIPTY</span>
                  <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                    {currentEmp.nip || '-'}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">Nomor Induk Kependudukan (NIK)</span>
                  <div className="flex items-center gap-2 font-semibold text-[var(--nx-text)] nx-tabular">
                    <span>{maskedNik}</span>
                    <button
                      type="button"
                      onClick={() => setRevealedNik(!revealedNik)}
                      className="p-1 hover:bg-[var(--nx-field)] rounded-lg text-[var(--nx-text-2)] hover:text-[var(--nx-text)] cursor-pointer"
                      title={revealedNik ? 'Sembunyikan NIK' : 'Tampilkan NIK'}
                    >
                      {revealedNik ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">Jenis Kelamin</span>
                  <span className="font-medium text-[var(--nx-text)]">
                    {isFemale ? 'Perempuan (Akhwat / Putri)' : 'Laki-Laki (Ikhwan / Putra)'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">Tempat, Tanggal Lahir</span>
                  <span className="font-medium text-[var(--nx-text)] nx-tabular">
                    {currentEmp.birth_place || '-'}, {currentEmp.birth_date || '-'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">Agama & Golongan Darah</span>
                  <span className="font-medium text-[var(--nx-text)]">
                    {currentEmp.religion || 'Islam'} (Golongan Darah: {currentEmp.blood_type || '-'})
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">Riwayat Pendidikan</span>
                  <span className="font-semibold text-[var(--nx-brand)] text-end max-w-[220px]">
                    {currentEmp.education || currentEmp.education_history || 'Belum diisi'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 gap-3">
                  <span className="text-[var(--nx-text-2)]">Status Pernikahan</span>
                  <span className="font-medium text-[var(--nx-text)]">
                    {currentEmp.marital_status === 'married'
                      ? 'Menikah'
                      : currentEmp.marital_status === 'widowed'
                      ? 'Duda / Janda'
                      : 'Belum Menikah'}
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Domisili & Kontak Utama */}
            <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3">
                <h3 className="text-xs sm:text-sm font-semibold text-[var(--nx-text)] uppercase tracking-wider flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[var(--nx-brand)]" />
                  <span>Domisili & Kontak Utama</span>
                </h3>
                <button
                  type="button"
                  onClick={() => openEditModal('kontak')}
                  className="text-xs text-[var(--nx-brand)] font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Ubah</span>
                </button>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">No. Handphone / WhatsApp</span>
                  <span className="font-semibold text-[var(--nx-brand)] nx-tabular">
                    {currentEmp.phone ? (
                      <a
                        href={`https://wa.me/${currentEmp.phone.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:underline flex items-center gap-1.5"
                      >
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span>{currentEmp.phone}</span>
                      </a>
                    ) : (
                      <span className="text-[var(--nx-danger)] italic">Belum diisi</span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">Email Resmi Internal</span>
                  <span className="text-[var(--nx-text)] nx-tabular truncate">{currentEmp.email}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">Alamat Domisili</span>
                  <span className="font-medium text-[var(--nx-text)] text-end max-w-[220px]">
                    {currentEmp.address}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--nx-hairline)] gap-3">
                  <span className="text-[var(--nx-text-2)]">Rekening Gaji (BSI / Bank)</span>
                  <span className="font-medium text-[var(--nx-text)] text-end nx-tabular">
                    {currentEmp.bank_account?.account_number
                      ? `${currentEmp.bank_account.bank_name || 'Bank'}: ${currentEmp.bank_account.account_number}`
                      : 'Belum Dilengkapi'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 gap-3">
                  <span className="text-[var(--nx-text-2)]">Nomor SK Pengangkatan</span>
                  <span className="font-medium text-[var(--nx-text)] text-end nx-tabular">
                    {currentEmp.sk_number || 'Nomor: 001/YPIA-AT/SK/VI/2026'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: IDENTITAS POKOK */}
      {activeTab === 'identitas' && (
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--nx-hairline)] pb-3.5">
            <h3 className="text-sm font-semibold text-[var(--nx-text)] uppercase tracking-wider flex items-center gap-2">
              <User className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>1. Identitas Pokok Pegawai (Sesuai KTP & Ijazah)</span>
            </h3>
            <Button type="button" size="sm" onClick={() => openEditModal('identitas')}>
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Identitas Pokok</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Gelar Depan</span>
              <div className="font-semibold text-[var(--nx-text)]">{currentEmp.title_prefix || '-'}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Nama Lengkap</span>
              <div className="font-semibold text-[var(--nx-text)] text-sm">{fullName}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Gelar Belakang</span>
              <div className="font-semibold text-[var(--nx-text)]">{currentEmp.title_suffix || '-'}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">NIK (16 Digit)</span>
              <div className="flex items-center justify-between font-semibold text-[var(--nx-text)] nx-tabular">
                <span>{maskedNik}</span>
                <button
                  type="button"
                  onClick={() => setRevealedNik(!revealedNik)}
                  className="text-xs text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
                >
                  {revealedNik ? 'Tutup' : 'Lihat'}
                </button>
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">NIP / NIPTY</span>
              <div className="font-semibold text-[var(--nx-text)] nx-tabular">{currentEmp.nip || '-'}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Kode Pegawai</span>
              <div className="font-semibold text-[var(--nx-brand)] nx-tabular">{currentEmp.employee_code || '-'}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Jenis Kelamin</span>
              <div className="font-semibold text-[var(--nx-text)]">
                {isFemale ? 'Perempuan (Akhwat / Putri)' : 'Laki-Laki (Ikhwan / Putra)'}
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Status Pernikahan</span>
              <div className="font-semibold text-[var(--nx-text)]">
                {currentEmp.marital_status === 'married'
                  ? 'Menikah'
                  : currentEmp.marital_status === 'widowed'
                  ? 'Duda / Janda'
                  : 'Belum Menikah'}
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Golongan Darah</span>
              <div className="font-semibold text-[var(--nx-text)] nx-tabular">
                {currentEmp.blood_type ? `Golongan ${currentEmp.blood_type}` : 'Belum Tercatat'}
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Tempat Lahir</span>
              <div className="font-semibold text-[var(--nx-text)]">{currentEmp.birth_place || '-'}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Tanggal Lahir</span>
              <div className="font-semibold text-[var(--nx-text)] nx-tabular">
                {currentEmp.birth_date || '-'}
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Agama</span>
              <div className="font-semibold text-[var(--nx-text)]">{currentEmp.religion || 'Islam'}</div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: KEPEGAWAIAN & SK */}
      {activeTab === 'kepegawaian' && (
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--nx-hairline)] pb-3.5">
            <h3 className="text-sm font-semibold text-[var(--nx-text)] uppercase tracking-wider flex items-center gap-2">
              <Award className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>2. Struktur Penugasan, SK Pengangkatan & Solution P208</span>
            </h3>
            <Button type="button" size="sm" onClick={() => openEditModal('kepegawaian')}>
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Kepegawaian & SK</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Divisi Induk</span>
              <div className="font-semibold text-[var(--nx-text)]">{divisionName}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Unit Kerja</span>
              <div className="font-semibold text-[var(--nx-text)]">{unitName}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Jabatan Utama (Jabatan 1)</span>
              <div className="font-semibold text-[var(--nx-text)]">{positionTitle}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Status Personel (Excel)</span>
              <div
                className={`font-semibold ${
                  currentEmp.personnel_status ? 'text-[var(--nx-success)]' : 'text-[var(--nx-text-2)]'
                }`}
              >
                {staffConfig.getPersonnelStatusLabel(currentEmp.personnel_status)}
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Status Kepegawaian</span>
              <div className="font-semibold text-[var(--nx-success)]">
                {staffConfig.getEmploymentStatusLabel(currentEmp.employment_status, isAr ? 'ar' : 'id')}
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium flex items-center gap-1">
                <Fingerprint className="w-3.5 h-3.5 text-[var(--nx-brand)]" />
                <span>PIN Fingerprint Solution P208</span>
              </span>
              <div className="font-semibold text-[var(--nx-brand)] nx-tabular">
                {currentEmp.device_user_id ? `PIN: ${currentEmp.device_user_id}` : 'Belum Terpetakan'}
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Tanggal Mulai Kerja</span>
              <div className="font-semibold text-[var(--nx-text)] nx-tabular">{currentEmp.joined_date || '-'}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Lama Kerja / Masa Kerja</span>
              <div className="font-semibold text-[var(--nx-brand)]">{currentEmp.tenure_text || 'Aktif'}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">Tanggal SK Pengangkatan</span>
              <div className="font-semibold text-[var(--nx-text)] nx-tabular">{currentEmp.sk_date || 'Belum Diisi'}</div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1 sm:col-span-2 lg:col-span-3">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">
                Nomor SK Pengangkatan Pegawai Terbaru
              </span>
              <div className="font-semibold text-[var(--nx-text)] nx-tabular">
                {currentEmp.sk_number || 'Belum Diisi'}
              </div>
            </div>
          </div>

          <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-2">
            <h4 className="text-xs font-semibold text-[var(--nx-brand)] uppercase">
              Tugas Tambahan / Jabatan Sekunder (Jabatan 2, 3, 4)
            </h4>
            {currentEmp.secondary_positions && currentEmp.secondary_positions.length > 0 ? (
              <ul className="list-disc list-inside space-y-1 text-xs text-[var(--nx-text)] font-medium">
                {currentEmp.secondary_positions.map((pos, i) => (
                  <li key={i}>{pos}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--nx-text-2)] italic">
                Tidak ada tugas tambahan / jabatan sekunder tercatat
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: KONTAK & DOMISILI */}
      {activeTab === 'kontak' && (
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--nx-hairline)] pb-3.5">
            <h3 className="text-sm font-semibold text-[var(--nx-text)] uppercase tracking-wider flex items-center gap-2">
              <Phone className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>3. Kontak & Domisili</span>
            </h3>
            <Button type="button" size="sm" onClick={() => openEditModal('kontak')}>
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Kontak & Domisili</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">
                Nomor WhatsApp / Handphone
              </span>
              <div className="font-semibold text-[var(--nx-brand)] text-sm nx-tabular">
                {currentEmp.phone || 'Belum Diisi'}
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">
                Alamat Email Resmi / Internal
              </span>
              <div className="font-medium text-[var(--nx-text)] text-sm nx-tabular">
                {currentEmp.email || 'Belum Diisi'}
              </div>
            </div>
            <div className="bg-[var(--nx-field)] p-4 rounded-[20px] space-y-1 sm:col-span-2">
              <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium">
                Alamat Domisili Lengkap Saat Ini
              </span>
              <div className="font-semibold text-[var(--nx-text)] text-sm">
                {currentEmp.address || 'Belum Diisi'}
              </div>
            </div>
          </div>

          {/* Kontak Darurat (Emergency Contact) */}
          <div className="p-4 rounded-[20px] bg-[var(--nx-field)] space-y-2.5">
            <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
              <Phone className="w-3.5 h-3.5" />
              <span>Kontak Darurat (Emergency Contact)</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Nama Kontak Darurat
                </span>
                <span className="font-semibold text-[var(--nx-text)]">
                  {currentEmp.emergency_contact?.name || 'Belum Diisi'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Hubungan Keluarga
                </span>
                <span className="font-semibold text-[var(--nx-text)]">
                  {currentEmp.emergency_contact?.relationship || 'Belum Diisi'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  No. Telepon Darurat
                </span>
                <span className="font-semibold text-[var(--nx-brand)] nx-tabular">
                  {currentEmp.emergency_contact?.phone || 'Belum Diisi'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: KELUARGA & BANK */}
      {activeTab === 'keluarga_bank' && (
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--nx-hairline)] pb-3.5">
            <h3 className="text-sm font-semibold text-[var(--nx-text)] uppercase tracking-wider flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>4. Susunan Anggota Keluarga & Rekening Bank Penggajian (Payroll)</span>
            </h3>
            <Button type="button" size="sm" onClick={() => openEditModal('keluarga_bank')}>
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Keluarga & Bank</span>
            </Button>
          </div>

          <div className="p-4 rounded-[20px] bg-[var(--nx-field)] space-y-2.5">
            <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
              <Users className="w-3.5 h-3.5" />
              <span>Susunan Anggota Keluarga</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Status Pernikahan
                </span>
                <div className="font-semibold text-[var(--nx-text)] text-sm">
                  {currentEmp.marital_status === 'married'
                    ? 'Menikah'
                    : currentEmp.marital_status === 'widowed'
                    ? 'Duda / Janda'
                    : 'Belum Menikah'}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Nama Pasangan (Suami / Istri)
                </span>
                <div className="font-semibold text-[var(--nx-text)] text-sm">
                  {currentEmp.family_members?.spouse || (currentEmp.marital_status === 'married' ? 'Tercatat' : '-')}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Jml. Tanggungan Anak
                </span>
                <div className="font-semibold text-[var(--nx-text)] text-sm nx-tabular">
                  {currentEmp.family_members?.children_count !== undefined
                    ? `${currentEmp.family_members.children_count} Anak`
                    : '0 Anak'}
                </div>
              </div>
            </div>
          </div>

          {/* Rekening Bank */}
          <div className="p-4 rounded-[20px] bg-[var(--nx-field)] space-y-2.5">
            <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
              <CreditCard className="w-3.5 h-3.5" />
              <span>Rekening Bank Penggajian (Payroll)</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Nama Bank
                </span>
                <span className="font-semibold text-[var(--nx-text)]">
                  {currentEmp.bank_account?.bank_name || 'Bank Syariah Indonesia (BSI)'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Nomor Rekening
                </span>
                <span className="font-semibold text-[var(--nx-brand)] nx-tabular">
                  {currentEmp.bank_account?.account_number || 'Belum Diisi'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Atas Nama Rekening
                </span>
                <span className="font-semibold text-[var(--nx-text)]">
                  {currentEmp.bank_account?.account_holder || fullName}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: RIWAYAT PENDIDIKAN */}
      {activeTab === 'pendidikan' && (
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--nx-hairline)] pb-3.5">
            <h3 className="text-sm font-semibold text-[var(--nx-text)] uppercase tracking-wider flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[var(--nx-brand)]" />
              <span>5. Riwayat Pendidikan & Kualifikasi Akademik</span>
            </h3>
            <Button type="button" size="sm" onClick={() => openEditModal('pendidikan')}>
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Riwayat Pendidikan</span>
            </Button>
          </div>

          {/* Kualifikasi Pendidikan Formal / Pesantren Terakhir */}
          <div className="p-4 rounded-[20px] bg-[var(--nx-field)] space-y-3">
            <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Kualifikasi Pendidikan Formal / Pesantren Terakhir</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Jenjang Pendidikan Terakhir
                </span>
                <span className="font-semibold text-[var(--nx-brand)] text-sm">
                  {currentEmp.education_records?.find((r) => r.is_highest)?.level ||
                    (currentEmp.education && currentEmp.education.includes('S3')
                      ? 'S3'
                      : currentEmp.education && currentEmp.education.includes('S2')
                      ? 'S2'
                      : 'S1')}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Nama Sekolah / Kampus / Ma&apos;had
                </span>
                <span className="font-semibold text-[var(--nx-text)]">
                  {currentEmp.education_records?.find((r) => r.is_highest)?.institution_name ||
                    currentEmp.education ||
                    'Belum Diisi'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Jurusan / Program Studi / Peminatan
                </span>
                <span className="font-semibold text-[var(--nx-text)]">
                  {currentEmp.education_records?.find((r) => r.is_highest)?.major || 'Belum Diisi'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--nx-text-2)] uppercase font-medium block">
                  Tahun Kelulusan
                </span>
                <span className="font-semibold text-[var(--nx-text)] nx-tabular">
                  {currentEmp.education_records?.find((r) => r.is_highest)?.graduation_year || 'Belum Diisi'}
                </span>
              </div>
            </div>
          </div>

          {/* Riwayat Pendidikan Per-Jenjang (Lengkap) */}
          <div className="p-4 rounded-[20px] bg-[var(--nx-field)] space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--nx-hairline)] pb-2">
              <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Riwayat Pendidikan Per-Jenjang (Lengkap)</span>
              </span>
              {currentEmp.education_records && currentEmp.education_records.length > 0 && (
                <span className="text-[11px] text-[var(--nx-brand)] font-semibold nx-tabular">
                  {currentEmp.education_records.length} Jenjang Tercatat
                </span>
              )}
            </div>

            {currentEmp.education_records && currentEmp.education_records.length > 0 ? (
              <div className="space-y-2 pt-1">
                {currentEmp.education_records.map((rec, idx) => (
                  <div
                    key={rec.id || idx}
                    className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-text)] font-medium text-[11px]">
                          Jenjang: {rec.level}
                        </span>
                        {rec.is_highest && (
                          <StatusBadge variant="info" label="Pendidikan Terakhir" size="sm" />
                        )}
                        <span className="font-semibold text-[var(--nx-text)]">
                          {rec.institution_name || '-'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--nx-text-2)] flex items-center gap-2 flex-wrap">
                        {rec.major && <span>Jurusan / Peminatan: {rec.major}</span>}
                        {rec.notes && <span className="italic">({rec.notes})</span>}
                      </div>
                    </div>
                    {rec.graduation_year && (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)] nx-tabular shrink-0">
                        Tahun Lulus: {rec.graduation_year}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[var(--nx-text-2)] italic">
                Belum ada rincian riwayat pendidikan per-jenjang yang ditambahkan.
              </div>
            )}
          </div>

          {/* Sanad Keilmuan & Rincian Ringkas Riwayat Pendidikan */}
          <div className="p-4 rounded-[20px] bg-[var(--nx-field)] space-y-1.5">
            <span className="font-semibold text-[var(--nx-brand)] flex items-center gap-1.5 text-xs">
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Sanad Keilmuan & Rincian Ringkas Riwayat Pendidikan</span>
            </span>
            <div className="font-semibold text-[var(--nx-text)] text-sm">
              {currentEmp.education || currentEmp.education_history || 'Belum Diisi'}
            </div>
          </div>
        </div>
      )}

      {/* Edit Employee Modal */}
      {isEditModalOpen && (
        <EmployeeFormModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSuccess={handleSaveSuccess}
          existingCount={employeesList.length}
          initialEmployee={currentEmp}
          mode="self"
          initialTab={modalInitialTab}
        />
      )}
    </div>
  );
}
export default EmployeeProfilePage;
