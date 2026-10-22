import { useState } from 'react';
import {
  Building2,
  FolderTree,
  ChevronDown,
  ChevronRight,
  Plus,
  Users,
  Layers,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

interface OrgDivisionNode {
  id: string;
  name: string;
  description: string;
  headName: string;
  units: {
    id: string;
    name: string;
    code: string;
    employeeCount: number;
    headName: string;
  }[];
}

const INITIAL_DIVISIONS: OrgDivisionNode[] = [
  {
    id: 'div-1',
    name: '1. Divisi Administrasi & Tata Usaha',
    description: 'Pengelolaan kepegawaian, surat-menyurat, legalitas, dan keuangan ponpes',
    headName: 'Ustadz Ahmad Fauzi, M.Pd.',
    units: [
      { id: 'u-101', name: 'Sub Bagian Kepegawaian & HR', code: 'TU_HR', employeeCount: 4, headName: 'Ustadz Ahmad Fauzi' },
      { id: 'u-102', name: 'Sub Bagian Keuangan & Kasir', code: 'TU_KEU', employeeCount: 3, headName: 'Ibu Ratna Dewi' },
      { id: 'u-103', name: 'Tata Usaha & Sekretariat', code: 'TU_SEKRET', employeeCount: 5, headName: 'Bpk. Ridwan Hakim' },
    ],
  },
  {
    id: 'div-2',
    name: '2. Divisi Akademik & Kurikulum',
    description: 'Penyusunan kurikulum diniyah, kurikulum umum, dan evaluasi pembelajaran santri',
    headName: 'Ustadz Dr. M. Syukri, M.A.',
    units: [
      { id: 'u-201', name: 'Unit Kurikulum Diniyah & Tahfidz', code: 'AKAD_TAHFIDZ', employeeCount: 18, headName: 'Ustadz Salman Faris' },
      { id: 'u-202', name: 'Unit Kurikulum Pelajaran Umum', code: 'AKAD_UMUM', employeeCount: 14, headName: 'Bpk. Irwan Santoso, M.Pd.' },
      { id: 'u-203', name: 'Unit Evaluasi & Penilaian (Ujian)', code: 'AKAD_EVAL', employeeCount: 4, headName: 'Ustadz Abdullah' },
    ],
  },
  {
    id: 'div-3',
    name: '3. Divisi Pendidikan & Kepengasuhan',
    description: 'Pembinaan akhlak, kedisiplinan santri, dan manajemen kehidupan asrama 24 jam',
    headName: 'Ustadz Muhammad Rizky, Lc.',
    units: [
      { id: 'u-301', name: 'Unit Asrama & Musyrif Harian', code: 'PND_ASRAMA', employeeCount: 22, headName: 'Ustadz Bilal Ramadhan' },
      { id: 'u-302', name: 'Unit Kedisiplinan & Keamanan Santri', code: 'PND_DISIPLIN', employeeCount: 6, headName: 'Ustadz Fajar' },
      { id: 'u-303', name: 'Unit Bimbingan Konseling Santri', code: 'PND_BK', employeeCount: 3, headName: 'Ustadz Zulkifli' },
    ],
  },
  {
    id: 'div-4',
    name: '4. Divisi Humas & Dakwah',
    description: 'Hubungan masyarakat, penerimaan santri baru, media sosial, dan dakwah yayasan',
    headName: 'Ustadz H. Farhan Kamil',
    units: [
      { id: 'u-401', name: 'Unit Media, Dokumentasi & IT', code: 'HUM_MEDIA', employeeCount: 4, headName: 'Mas Ilham' },
      { id: 'u-402', name: 'Unit Layanan Wali Santri & Tamu', code: 'HUM_WALI', employeeCount: 3, headName: 'Ustadzah Nurul' },
    ],
  },
  {
    id: 'div-5',
    name: '5. Divisi Sarana & Prasarana',
    description: 'Pemeliharaan gedung, sanitasi, dapur umum pesantren, dan logistik kebutuhan harian',
    headName: 'Bapak Hendra Gunawan',
    units: [
      { id: 'u-501', name: 'Unit Dapur & Konsumsi Santri', code: 'SAR_DAPUR', employeeCount: 12, headName: 'Ibu Aminah' },
      { id: 'u-502', name: 'Unit Pemeliharaan Gedung & Listrik', code: 'SAR_MAINT', employeeCount: 6, headName: 'Pak Joko' },
      { id: 'u-503', name: 'Unit Kebersihan & Sanitasi Lingkungan', code: 'SAR_BERSIH', employeeCount: 8, headName: 'Pak Hasan' },
    ],
  },
];

export function AdminOrganizationPage() {
  const { activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [expandedDivisions, setExpandedDivisions] = useState<Record<string, boolean>>({
    'div-1': true,
    'div-2': true,
  });

  const toggleDivision = (id: string) => {
    setExpandedDivisions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const totalUnits = INITIAL_DIVISIONS.reduce((acc, div) => acc + div.units.length, 0);
  const totalStaff = INITIAL_DIVISIONS.reduce(
    (acc, div) => acc + div.units.reduce((uAcc, u) => uAcc + u.employeeCount, 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Title & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark tracking-tight">
            {isAr ? 'الهيكل التنظيمي للمعهد' : 'Struktur Organisasi Yayasan'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {activeInstitution?.name || 'Cabang Ikhwan'} • 5 Divisi Utama, Unit Kerja, dan Hierarki Jabatan
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => alert('Fitur tambah unit kerja baru akan membuka modal form.')}
            className="btn-primary text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Unit / Departemen</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="neu-card p-4 space-y-1">
          <div className="flex items-center gap-2 text-primary font-bold text-xs">
            <Building2 className="w-4 h-4" />
            <span>Divisi Utama</span>
          </div>
          <div className="text-2xl font-bold text-appText dark:text-appText-dark">5 Divisi</div>
        </div>
        <div className="neu-card p-4 space-y-1">
          <div className="flex items-center gap-2 text-feedback-info font-bold text-xs">
            <Layers className="w-4 h-4" />
            <span>Unit / Departemen</span>
          </div>
          <div className="text-2xl font-bold text-appText dark:text-appText-dark">{totalUnits} Unit</div>
        </div>
        <div className="neu-card p-4 space-y-1">
          <div className="flex items-center gap-2 text-feedback-success font-bold text-xs">
            <Users className="w-4 h-4" />
            <span>Total Pos Terisi</span>
          </div>
          <div className="text-2xl font-bold text-feedback-success">{totalStaff} Pegawai</div>
        </div>
      </div>

      {/* Hierarchical Tree View */}
      <div className="neu-surface p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-gray-200/70 dark:border-surface-darkElevated pb-3">
          <div className="flex items-center gap-2 text-xs font-bold text-appText dark:text-appText-dark">
            <FolderTree className="w-4 h-4 text-primary" />
            <span>Struktur Hierarki Organisasi Ponpes At Tibyan</span>
          </div>
          <span className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
            Klik divisi untuk melihat unit kerja di bawahnya
          </span>
        </div>

        <div className="space-y-4">
          {INITIAL_DIVISIONS.map((division) => {
            const isExpanded = expandedDivisions[division.id];
            return (
              <div
                key={division.id}
                className="neu-card p-4 space-y-3 border border-gray-200/80 dark:border-surface-darkElevated"
              >
                {/* Division Header Row */}
                <div
                  onClick={() => toggleDivision(division.id)}
                  className="flex items-start justify-between cursor-pointer select-none"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-primary/10 text-primary">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                        {division.name}
                      </h3>
                      <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                        {division.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-right">
                    <div className="hidden sm:block">
                      <span className="text-[10px] text-appText-muted uppercase">Kepala Divisi</span>
                      <div className="text-xs font-semibold text-primary">{division.headName}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/5 dark:bg-white/5">
                      {division.units.length} Unit
                    </span>
                  </div>
                </div>

                {/* Sub-Units Tree Node */}
                {isExpanded && (
                  <div className="pt-3 border-t border-gray-100 dark:border-surface-darkElevated pl-6 space-y-2 border-l-2 border-primary/30 ml-4">
                    {division.units.map((unit) => (
                      <div
                        key={unit.id}
                        className="p-3 rounded-xl bg-black/5 dark:bg-white/5 flex items-center justify-between text-xs hover:bg-primary/5 transition-colors"
                      >
                        <div className="space-y-0.5">
                          <div className="font-bold text-appText dark:text-appText-dark flex items-center gap-2">
                            <span>{unit.name}</span>
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono">
                              {unit.code}
                            </span>
                          </div>
                          <div className="text-[11px] text-appText-muted">
                            Kepala Unit: <span className="font-medium">{unit.headName}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1 text-[11px] font-semibold text-appText-muted">
                            <Users className="w-3.5 h-3.5 text-primary" />
                            <span>{unit.employeeCount} Staf</span>
                          </div>
                          <button
                            onClick={() => alert(`Kelola anggota unit: ${unit.name}`)}
                            className="btn-secondary text-[10px] px-2.5 py-1"
                          >
                            Kelola
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
