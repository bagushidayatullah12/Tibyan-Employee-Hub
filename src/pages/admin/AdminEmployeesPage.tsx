import { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  Upload,
  Plus,
  Eye,
  EyeOff,
  History,
  X,
} from 'lucide-react';
import { BulkImportModal } from '../../components/employees/BulkImportModal';
import { EmployeeHistoryTimeline } from '../../components/employees/EmployeeHistoryTimeline';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import type { Employee, EmployeeHistory } from '../../types/employee';

// Initial dummy employees (clean canonical mock data)
const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: 'emp-001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-2022-0042',
    nik: '3201011203840001',
    nip: '198403122022011001',
    full_name: 'Ustadz Ahmad Fauzi, M.Pd.',
    title_prefix: 'Ustadz',
    title_suffix: 'M.Pd.',
    gender: 'L',
    birth_place: 'Bogor',
    birth_date: '1984-03-12',
    marital_status: 'married',
    religion: 'Islam',
    phone: '081234567890',
    email: 'ahmad.fauzi@tibyan.sch.id',
    address: 'Komplek Ponpes At Tibyan No. 5',
    employment_status: 'permanent',
    joined_date: '2022-08-01',
    device_user_id: '042',
    active: true,
    created_at: '2022-08-01T08:00:00Z',
    updated_at: '2026-10-22T08:00:00Z',
    primary_assignment: {
      id: 'asg-001',
      employee_id: 'emp-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'u-1',
      position_id: 'p-1',
      is_primary: true,
      effective_from: '2022-08-01',
      created_at: '2022-08-01T08:00:00Z',
      unit: { id: 'u-1', division_id: 'd-1', name: 'Sub Bagian Tata Usaha', slug: 'tu', order_index: 1, active: true, created_at: '', updated_at: '' },
      division: { id: 'd-1', institution_id: '11111111-1111-1111-1111-111111111111', name: 'Administrasi', slug: 'admin', order_index: 1, active: true, created_at: '', updated_at: '' },
      position: { id: 'p-1', name: 'Kepala Bagian Kepegawaian', code: 'KB_KEPEGAWAIAN', level: 3, approval_scope: 'division', active: true, created_at: '', updated_at: '' },
    },
  },
  {
    id: 'emp-002',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-2023-0055',
    nik: '3201012508900002',
    nip: '199008252023011002',
    full_name: 'Ustadz Muhammad Rizky, Lc.',
    title_prefix: 'Ustadz',
    title_suffix: 'Lc.',
    gender: 'L',
    birth_place: 'Solo',
    birth_date: '1990-08-25',
    marital_status: 'married',
    religion: 'Islam',
    phone: '081398765432',
    email: 'rizky.lc@tibyan.sch.id',
    address: 'Jl. Pesantren Darul Ulum No. 10',
    employment_status: 'permanent',
    joined_date: '2023-01-15',
    device_user_id: '055',
    active: true,
    created_at: '2023-01-15T08:00:00Z',
    updated_at: '2026-10-22T08:00:00Z',
    primary_assignment: {
      id: 'asg-002',
      employee_id: 'emp-002',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'u-2',
      position_id: 'p-2',
      is_primary: true,
      effective_from: '2023-01-15',
      created_at: '2023-01-15T08:00:00Z',
      unit: { id: 'u-2', division_id: 'd-2', name: 'Kurikulum Diniyah', slug: 'diniyah', order_index: 2, active: true, created_at: '', updated_at: '' },
      division: { id: 'd-2', institution_id: '11111111-1111-1111-1111-111111111111', name: 'Akademik', slug: 'akademik', order_index: 2, active: true, created_at: '', updated_at: '' },
      position: { id: 'p-2', name: 'Guru Diniyah / Ustadz', code: 'GURU_DINIYAH', level: 5, approval_scope: 'unit', active: true, created_at: '', updated_at: '' },
    },
  },
  {
    id: 'emp-003',
    institution_id: '22222222-2222-2222-2222-222222222222',
    employee_code: 'TYB-AKH-2023-0018',
    nik: '3201011809920003',
    nip: '199209182023012001',
    full_name: 'Ustadzah Siti Aminah, S.Pd.I',
    title_prefix: 'Ustadzah',
    title_suffix: 'S.Pd.I',
    gender: 'P',
    birth_place: 'Bandung',
    birth_date: '1992-09-18',
    marital_status: 'single',
    religion: 'Islam',
    phone: '081512345678',
    email: 'siti.aminah@tibyan.sch.id',
    address: 'Asrama Pengajar Putri At Tibyan',
    employment_status: 'permanent',
    joined_date: '2023-07-01',
    device_user_id: '018',
    active: true,
    created_at: '2023-07-01T08:00:00Z',
    updated_at: '2026-10-22T08:00:00Z',
    primary_assignment: {
      id: 'asg-003',
      employee_id: 'emp-003',
      institution_id: '22222222-2222-2222-2222-222222222222',
      unit_id: 'u-3',
      position_id: 'p-3',
      is_primary: true,
      effective_from: '2023-07-01',
      created_at: '2023-07-01T08:00:00Z',
      unit: { id: 'u-3', division_id: 'd-3', name: 'Pengasuhan Santriwati', slug: 'pengasuhan-akhwat', order_index: 3, active: true, created_at: '', updated_at: '' },
      division: { id: 'd-3', institution_id: '22222222-2222-2222-2222-222222222222', name: 'Pendidikan & Kepengasuhan', slug: 'pendidikan-akhwat', order_index: 3, active: true, created_at: '', updated_at: '' },
      position: { id: 'p-3', name: 'Musyrifah / Pembina Asrama Putri', code: 'MUSYRIFAH', level: 5, approval_scope: 'unit', active: true, created_at: '', updated_at: '' },
    },
  },
  {
    id: 'emp-004',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-2024-0089',
    nik: '3201010411880004',
    nip: '198811042024011003',
    full_name: 'Bapak Hendra Gunawan',
    title_prefix: 'Bpk.',
    gender: 'L',
    birth_place: 'Jakarta',
    birth_date: '1988-11-04',
    marital_status: 'married',
    religion: 'Islam',
    phone: '081876543210',
    email: 'hendra.gunawan@tibyan.sch.id',
    address: 'Jl. Melati Blok C No. 4',
    employment_status: 'contract',
    joined_date: '2024-01-02',
    device_user_id: '089',
    active: true,
    created_at: '2024-01-02T08:00:00Z',
    updated_at: '2026-10-22T08:00:00Z',
    primary_assignment: {
      id: 'asg-004',
      employee_id: 'emp-004',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'u-4',
      position_id: 'p-4',
      is_primary: true,
      effective_from: '2024-01-02',
      created_at: '2024-01-02T08:00:00Z',
      unit: { id: 'u-4', division_id: 'd-4', name: 'Logistik & Pemeliharaan', slug: 'sarpras-ikhwan', order_index: 4, active: true, created_at: '', updated_at: '' },
      division: { id: 'd-4', institution_id: '11111111-1111-1111-1111-111111111111', name: 'Sarana & Prasarana', slug: 'sarpras', order_index: 5, active: true, created_at: '', updated_at: '' },
      position: { id: 'p-4', name: 'Staf Sarana & Prasarana', code: 'STAF_SARPRAS', level: 5, approval_scope: 'unit', active: true, created_at: '', updated_at: '' },
    },
  },
];

const MOCK_HISTORY: Record<string, EmployeeHistory[]> = {
  'emp-001': [
    {
      id: 'h-1',
      employee_id: 'emp-001',
      change_type: 'position_change',
      effective_date: '2024-01-01',
      reason: 'Promosi dari Staf TU menjadi Kepala Bagian Kepegawaian',
      after_json: { position: 'Kepala Bagian Kepegawaian' },
      before_json: { position: 'Staf Tata Usaha' },
      created_at: '2024-01-01T08:00:00Z',
      approver: { id: 'p-super', full_name: 'Dr. H. Muhammad Ilyas, M.A.' },
    },
    {
      id: 'h-2',
      employee_id: 'emp-001',
      change_type: 'new_hire',
      effective_date: '2022-08-01',
      reason: 'Pengangkatan awal sebagai pegawai tetap ponpes',
      after_json: { status: 'permanent' },
      created_at: '2022-08-01T08:00:00Z',
      approver: { id: 'p-super', full_name: 'Pimpinan Pesantren' },
    },
  ],
};

export function AdminEmployeesPage() {
  const { activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [employees, setEmployees] = useState<Employee[]>(INITIAL_EMPLOYEES);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [revealedNiks, setRevealedNiks] = useState<Record<string, boolean>>({});
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [activeTab, setActiveTab] = useState<'profile' | 'history'>('profile');
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Mask NIK (e.g. 320101******0001) unless revealed
  const formatNik = (nik: string, id: string) => {
    if (revealedNiks[id]) return nik;
    if (nik.length < 8) return '••••••••••••';
    return nik.substring(0, 6) + '******' + nik.substring(nik.length - 4);
  };

  const toggleNikReveal = (id: string) => {
    setRevealedNiks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Filtered employees according to active institution scope & search
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      // Tenant Isolation: filter by active institution
      if (activeInstitution && emp.institution_id !== activeInstitution.id) {
        return false;
      }

      if (statusFilter !== 'all' && emp.employment_status !== statusFilter) {
        return false;
      }

      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const matchesName = emp.full_name.toLowerCase().includes(term);
        const matchesCode = emp.employee_code.toLowerCase().includes(term);
        const matchesNik = emp.nik.includes(term);
        return matchesName || matchesCode || matchesNik;
      }

      return true;
    });
  }, [employees, activeInstitution, statusFilter, searchTerm]);

  const handleImportSuccess = (count: number) => {
    alert(`Berhasil mengimpor ${count} data pegawai ke dalam sistem staging!`);
    const newSimulatedEmp: Employee = {
      id: `emp-sim-${Date.now()}`,
      institution_id: activeInstitution?.id || '11111111-1111-1111-1111-111111111111',
      employee_code: `TYB-IMP-2026-${String(employees.length + 1).padStart(4, '0')}`,
      nik: `320101990000000${employees.length}`,
      full_name: 'Ustadz Baru (Hasil Import)',
      gender: 'L',
      birth_place: 'Bogor',
      birth_date: '1995-01-01',
      marital_status: 'single',
      religion: 'Islam',
      phone: '081299998888',
      email: `imported.${employees.length}@tibyan.sch.id`,
      address: 'Kampus Ponpes At Tibyan',
      employment_status: 'contract',
      joined_date: '2026-10-22',
      device_user_id: `${100 + employees.length}`,
      active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      primary_assignment: {
        id: `asg-sim-${Date.now()}`,
        employee_id: `emp-sim-${Date.now()}`,
        institution_id: activeInstitution?.id || '11111111-1111-1111-1111-111111111111',
        unit_id: 'u-1',
        position_id: 'p-1',
        is_primary: true,
        effective_from: '2026-10-22',
        created_at: new Date().toISOString(),
        unit: { id: 'u-1', name: 'Kurikulum & Pengajaran' },
        division: { id: 'd-1', name: 'Akademik' },
        position: { id: 'p-1', name: 'Guru Diniyah / Ustadz', code: 'GURU_DINIYAH' },
      },
    };
    setEmployees((prev) => [newSimulatedEmp, ...prev]);
  };

  return (
    <div className="space-y-6">
      {/* Title & Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark tracking-tight">
            {isAr ? 'دليل وبيانات الموظفين' : 'Direktori & Data Pegawai'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {activeInstitution?.name || 'Cabang Ikhwan'} • Canonical Employee Record & Mutasi
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="btn-secondary text-xs"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Massal XLSX</span>
          </button>
          <button
            onClick={() => alert('Formulir tambah pegawai baru akan muncul pada modal edit.')}
            className="btn-primary text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Pegawai</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="neu-card p-4 space-y-1">
          <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted uppercase font-bold">
            Total Pegawai
          </span>
          <div className="text-2xl font-bold text-appText dark:text-appText-dark">
            {filteredEmployees.length}
          </div>
        </div>
        <div className="neu-card p-4 space-y-1">
          <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted uppercase font-bold">
            Pegawai Tetap
          </span>
          <div className="text-2xl font-bold text-feedback-success">
            {filteredEmployees.filter((e) => e.employment_status === 'permanent').length}
          </div>
        </div>
        <div className="neu-card p-4 space-y-1">
          <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted uppercase font-bold">
            Pegawai Kontrak
          </span>
          <div className="text-2xl font-bold text-feedback-warning">
            {filteredEmployees.filter((e) => e.employment_status === 'contract').length}
          </div>
        </div>
        <div className="neu-card p-4 space-y-1">
          <span className="text-[10px] text-appText-muted dark:text-appText-darkMuted uppercase font-bold">
            Device P208 Terpetakan
          </span>
          <div className="text-2xl font-bold text-primary">
            {filteredEmployees.filter((e) => !!e.device_user_id).length}
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="neu-surface p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-appText-muted" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama, NIP, kode pegawai..."
            className="w-full pl-9 pr-4 py-2 rounded-xl text-xs bg-black/5 dark:bg-white/5 border border-transparent focus:border-primary outline-none text-appText dark:text-appText-dark"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-3.5 h-3.5 text-appText-muted" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl text-xs bg-black/5 dark:bg-white/5 border border-transparent text-appText dark:text-appText-dark outline-none cursor-pointer"
          >
            <option value="all">Semua Status</option>
            <option value="permanent">Pegawai Tetap</option>
            <option value="contract">Pegawai Kontrak</option>
            <option value="honorary">Honorer</option>
          </select>
        </div>
      </div>

      {/* Employee Data Table */}
      <div className="neu-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-appText dark:text-appText-dark">
            <thead className="bg-black/5 dark:bg-white/5 text-[11px] uppercase tracking-wider text-appText-muted border-b border-gray-200/70 dark:border-surface-darkElevated">
              <tr>
                <th className="p-4">Pegawai</th>
                <th className="p-4">NIK (Terproteksi)</th>
                <th className="p-4">Divisi & Unit</th>
                <th className="p-4">Jabatan</th>
                <th className="p-4">P208 ID</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-appText-muted">
                    Tidak ada pegawai yang sesuai dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-primary/5 transition-colors">
                    <td className="p-4">
                      <div className="font-bold">{emp.full_name}</div>
                      <div className="text-[11px] text-primary">{emp.employee_code}</div>
                    </td>
                    <td className="p-4 font-mono">
                      <div className="flex items-center gap-1.5">
                        <span>{formatNik(emp.nik, emp.id)}</span>
                        <button
                          onClick={() => toggleNikReveal(emp.id)}
                          className="text-appText-muted hover:text-primary p-0.5"
                          title="Buka / Masking NIK"
                        >
                          {revealedNiks[emp.id] ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="p-4">
                      <div>{emp.primary_assignment?.division?.name || '-'}</div>
                      <div className="text-[11px] text-appText-muted">
                        {emp.primary_assignment?.unit?.name || '-'}
                      </div>
                    </td>
                    <td className="p-4 font-medium">
                      {emp.primary_assignment?.position?.name || 'Staf / Pengajar'}
                    </td>
                    <td className="p-4">
                      <span className="font-mono px-2 py-0.5 rounded bg-black/5 dark:bg-white/5 text-[11px]">
                        {emp.device_user_id ? `PIN: ${emp.device_user_id}` : 'Belum Ada'}
                      </span>
                    </td>
                    <td className="p-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          emp.employment_status === 'permanent'
                            ? 'bg-feedback-success/10 text-feedback-success'
                            : 'bg-feedback-warning/10 text-feedback-warning'
                        }`}
                      >
                        {emp.employment_status === 'permanent' ? 'Tetap' : 'Kontrak'}
                      </span>
                    </td>
                    <td className="p-4 text-center">
                      <button
                        onClick={() => setSelectedEmployee(emp)}
                        className="btn-secondary text-[11px] px-2.5 py-1"
                      >
                        Detail & Mutasi
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee Detail Drawer / Modal */}
      {selectedEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="neu-surface max-w-2xl w-full p-6 space-y-5 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-200/70 dark:border-surface-darkElevated pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-primary text-white font-bold flex items-center justify-center">
                  {selectedEmployee.full_name.charAt(0)}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
                    {selectedEmployee.full_name}
                  </h2>
                  <span className="text-[10px] text-primary font-semibold">
                    {selectedEmployee.employee_code} • NIP: {selectedEmployee.nip || '-'}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedEmployee(null)}
                className="p-1.5 rounded-lg text-appText-muted hover:bg-black/5 dark:hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tab Selector */}
            <div className="flex items-center gap-2 border-b border-gray-200/70 dark:border-surface-darkElevated">
              <button
                onClick={() => setActiveTab('profile')}
                className={`px-4 py-2 text-xs font-bold border-b-2 transition-all ${
                  activeTab === 'profile'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-appText-muted hover:text-appText'
                }`}
              >
                Data Kepegawaian
              </button>
              <button
                onClick={() => setActiveTab('history')}
                className={`px-4 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === 'history'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-appText-muted hover:text-appText'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Riwayat Mutasi & Perubahan</span>
              </button>
            </div>

            {/* Tab Contents */}
            <div className="flex-1 overflow-y-auto space-y-4">
              {activeTab === 'profile' ? (
                <div className="space-y-4 text-xs">
                  <div className="neu-surface p-4 space-y-2">
                    <h3 className="font-bold text-[11px] uppercase tracking-wider text-primary">
                      Informasi Penugasan & Struktur
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-appText-muted text-[10px]">Divisi</span>
                        <div className="font-semibold">{selectedEmployee.primary_assignment?.division?.name}</div>
                      </div>
                      <div>
                        <span className="text-appText-muted text-[10px]">Unit Kerja</span>
                        <div className="font-semibold">{selectedEmployee.primary_assignment?.unit?.name}</div>
                      </div>
                      <div>
                        <span className="text-appText-muted text-[10px]">Jabatan</span>
                        <div className="font-semibold">{selectedEmployee.primary_assignment?.position?.name}</div>
                      </div>
                      <div>
                        <span className="text-appText-muted text-[10px]">ID Mesin Solution P208</span>
                        <div className="font-mono font-bold text-primary">
                          {selectedEmployee.device_user_id || 'Belum Dipetakan'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="neu-surface p-4 space-y-2">
                    <h3 className="font-bold text-[11px] uppercase tracking-wider text-primary">
                      Data Pribadi & Kontak
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-appText-muted text-[10px]">NIK</span>
                        <div className="font-mono font-semibold">{selectedEmployee.nik}</div>
                      </div>
                      <div>
                        <span className="text-appText-muted text-[10px]">TTL</span>
                        <div>{selectedEmployee.birth_place}, {selectedEmployee.birth_date}</div>
                      </div>
                      <div>
                        <span className="text-appText-muted text-[10px]">No Telepon</span>
                        <div>{selectedEmployee.phone}</div>
                      </div>
                      <div>
                        <span className="text-appText-muted text-[10px]">Email</span>
                        <div>{selectedEmployee.email}</div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <EmployeeHistoryTimeline
                  history={MOCK_HISTORY[selectedEmployee.id] || []}
                />
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-gray-200/70 dark:border-surface-darkElevated">
              <button
                onClick={() => setSelectedEmployee(null)}
                className="btn-secondary text-xs"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      <BulkImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={handleImportSuccess}
      />
    </div>
  );
}
