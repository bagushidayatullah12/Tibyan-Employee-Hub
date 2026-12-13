// src/services/sopService.ts
// Service layer untuk direktori Standar Operasional Prosedur (SOP) Kerja Pegawai Yayasan Ponpes At Tibyan
// Bersifat transparan: SELURUH pegawai dapat melihat semua SOP Kerja lintas unit, jabatan, dan pegawai.

import {
  supabase,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
} from '../lib/supabase';
import { isValidUuid, isTestEnv } from '../utils/uuid';
import { isDevProxyCircuitOpen } from '../utils/devLocalNetworkGuard';
import { cloudSyncService } from './cloudSyncService';
import type {
  WorkSopRecord,
  CreateSopPayload,
  SopFilterOptions,
  SopStats,
} from '../types/sop';

export const SOP_STORAGE_KEY = 'tibyan_work_sops_v1';
const LEGACY_MOCK_SOP_IDS = new Set(['sop-001', 'sop-002', 'sop-003']);

const useLiveSopMode = (): boolean =>
  !import.meta.env.DEV || (isSupabaseConfigured() && !isTestEnv());

export const INITIAL_WORK_SOPS: WorkSopRecord[] = import.meta.env.DEV ? [
  {
    id: 'sop-001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    sop_code: 'SOP-TAH-001',
    title: 'Standar Operasional Halaqah Tahfidz & Mutabaah Al-Qur`an',
    category: 'akademik_tahfidz',
    target_scope: 'position',
    division_name: 'Bidang Kurikulum & Akademik',
    unit_name: 'Unit Tahfidz Al-Qur`an',
    position_name: 'Guru / Pembina Tahfidz',
    version: '1.2',
    effective_date: '2026-07-01',
    summary: 'Panduan tata cara pelaksanaan halaqah Al-Qur`an ba`da shubuh dan ba`da ashar, metode talaqqi, pencatatan mutabaah ziadah, dan muraja`ah santri.',
    steps_json: [
      {
        step_number: 1,
        title: 'Kehadiran & Pembukaan Halaqah Tepat Waktu',
        description: 'Ustadz pengampu wajib hadir di masjid 10 menit sebelum adzan dan membuka halaqah doa tepat waktu.',
        pic_role: 'Guru Tahfidz',
        is_mandatory: true,
      },
      {
        step_number: 2,
        title: 'Pemeriksaan Adab & Wudhu Santri',
        description: 'Memastikan seluruh santri anggota halaqah dalam keadaan suci berwudhu, berbusana rapi, dan memegang mushaf dengan adab.',
        pic_role: 'Guru Tahfidz',
        is_mandatory: true,
      },
      {
        step_number: 3,
        title: 'Simaan Setoran Ziadah Baru',
        description: 'Menyimak setoran hafalan baru santri minimal 1 halaman per hari dengan tajwid dan makharijul huruf yang mutqin.',
        pic_role: 'Guru Tahfidz',
        is_mandatory: true,
      },
      {
        step_number: 4,
        title: 'Pencatatan Buku Mutabaah Santri',
        description: 'Mencatat nilai kelancaran, halaman, dan tanggal pada buku saku mutabaah santri serta rekap bulanan madrasah.',
        pic_role: 'Guru Tahfidz',
        is_mandatory: true,
      },
      {
        step_number: 5,
        title: 'Penutupan & Doa Kafaratul Majelis',
        description: 'Menutup halaqah bersama dengan nasihat adab singkat dan doa kafaratul majelis.',
        pic_role: 'Guru Tahfidz',
        is_mandatory: false,
      },
    ],
    status: 'active',
    created_by_name: 'Admin HR At Tibyan',
    created_at: '2026-07-01T08:00:00Z',
    updated_at: '2026-10-15T09:00:00Z',
  },
  {
    id: 'sop-002',
    institution_id: '11111111-1111-1111-1111-111111111111',
    sop_code: 'SOP-ASR-002',
    title: 'SOP Kepengasuhan, Shalat Berjamaah, dan Ronda Malam Asrama',
    category: 'kepengasuhan_asrama',
    target_scope: 'division',
    division_name: 'Bidang Kepengasuhan & Asrama',
    unit_name: 'Unit Musyrif Asrama Putra',
    position_name: 'Musyrif Asrama',
    version: '1.1',
    effective_date: '2026-07-01',
    summary: 'Prosedur pendampingan santri di asrama, pengawalan disiplin shalat 5 waktu berjamaah di masjid, dan jadwal patroli malam santri.',
    steps_json: [
      {
        step_number: 1,
        title: 'Membangunkan Santri Qiyamul Lail & Shubuh',
        description: 'Membangunkan santri pukul 03:45 WIB secara bertahap dan santun, memastikan santri wudhu dan berjalan ke masjid.',
        pic_role: 'Musyrif Piket',
        is_mandatory: true,
      },
      {
        step_number: 2,
        title: 'Absensi Jamaah Masjid di Shaf Terdepan',
        description: 'Musyrif mendampingi santri mengisi shaf shalat dan mendata santri yang sakit di kamar asrama.',
        pic_role: 'Musyrif Jaga',
        is_mandatory: true,
      },
      {
        step_number: 3,
        title: 'Inspeksi Kerapian Kamar & Lemari Santri',
        description: 'Pemeriksaan kebersihan kamar, kasur rapi, dan tidak ada barang terlarang pada pukul 07:00 WIB.',
        pic_role: 'Musyrif Kamar',
        is_mandatory: true,
      },
      {
        step_number: 4,
        title: 'Pemberian Obat bagi Santri Sakit',
        description: 'Mengantar santri sakit ke pos kesehatan pesantren (Puskestren) dan melaporkan kondisi ke orang tua/wali.',
        pic_role: 'Musyrif Kesehatan',
        is_mandatory: true,
      },
      {
        step_number: 5,
        title: 'Ronda Malam & Pemadaman Lampu Pukul 22:00',
        description: 'Memastikan semua santri tidur pada jam istirahat, mengunci gerbang asrama, dan ronda keliling blok kamar.',
        pic_role: 'Musyrif Ronda',
        is_mandatory: true,
      },
    ],
    status: 'active',
    created_by_name: 'Admin HR At Tibyan',
    created_at: '2026-07-01T08:00:00Z',
    updated_at: '2026-10-20T10:00:00Z',
  },
  {
    id: 'sop-003',
    institution_id: '11111111-1111-1111-1111-111111111111',
    sop_code: 'SOP-ADM-003',
    title: 'SOP Presensi Mesin Solution P208 dan Izin Dispensasi Pegawai',
    category: 'kedisiplinan_umum',
    target_scope: 'all',
    version: '2.0',
    effective_date: '2026-08-01',
    summary: 'Tata tertib scan sidik jari pada mesin Solution P208 di setiap cabang, jam kerja, keterlambatan, dan pengajuan izin via portal mandiri.',
    steps_json: [
      {
        step_number: 1,
        title: 'Scan Sidik Jari Datang & Pulang',
        description: 'Seluruh pegawai wajib melakukan scan sidik jari pada mesin Solution P208 saat masuk dan keluar kantor/pesantren.',
        pic_role: 'Seluruh Pegawai',
        is_mandatory: true,
      },
      {
        step_number: 2,
        title: 'Tenggat Waktu Keterlambatan (Grace Period)',
        description: 'Toleransi keterlambatan maksimal 15 menit. Lebih dari 15 menit tanpa izin resmi tercatat sebagai terlambat pada rekapan.',
        pic_role: 'Seluruh Pegawai',
        is_mandatory: true,
      },
      {
        step_number: 3,
        title: 'Pengajuan Dispensasi / Izin Melalui Portal',
        description: 'Jika berhalangan scan karena tugas luar/sakit, pegawai wajib mengajukan permohonan dispensasi melalui portal mandiri.',
        pic_role: 'Pegawai Bersangkutan',
        is_mandatory: true,
      },
      {
        step_number: 4,
        title: 'Verifikasi & Persetujuan Kepala Divisi / Admin HR',
        description: 'Kepala Divisi atau Admin HR memverifikasi alasan dispensasi sebelum data presensi disinkronkan ke payroll.',
        pic_role: 'Kepala Divisi / Admin HR',
        is_mandatory: true,
      },
    ],
    status: 'active',
    created_by_name: 'Admin HR At Tibyan',
    created_at: '2026-08-01T07:30:00Z',
    updated_at: '2026-10-25T14:00:00Z',
  },
  {
    id: 'sop-004',
    institution_id: '11111111-1111-1111-1111-111111111111',
    sop_code: 'SOP-SRP-004',
    title: 'SOP Perawatan Berkala Fasilitas, Kelistrikan, dan Air Bersih',
    category: 'keuangan_sarpras',
    target_scope: 'division',
    division_name: 'Bidang Sarana Prasarana & Logistik',
    unit_name: 'Unit Pemeliharaan Sarana',
    position_name: 'Staf Teknisi Sarpras',
    version: '1.0',
    effective_date: '2026-07-15',
    summary: 'Standar checklist inspeksi mingguan kelistrikan gedung asrama, pompa air tandon, genset darurat, dan sarana ibadah masjid.',
    steps_json: [
      {
        step_number: 1,
        title: 'Inspeksi Debit & Kebersihan Tandon Air Santri',
        description: 'Pengecekan otomatis radar pompa air dan filter tandon setiap hari Senin dan Kamis pukul 08:00 WIB.',
        pic_role: 'Teknisi Air',
        is_mandatory: true,
      },
      {
        step_number: 2,
        title: 'Pemeriksaan Panel MCB & Kabel Listrik Asrama',
        description: 'Memastikan tidak ada kabel terkelupas, pembebanan lebih pada terminal kamar santri, dan fungsi grounding penangkal petir.',
        pic_role: 'Teknisi Listrik',
        is_mandatory: true,
      },
      {
        step_number: 3,
        title: 'Uji Coba Running Genset Darurat Mingguan',
        description: 'Menyalakan genset tanpa beban selama 15 menit setiap hari Sabtu untuk menjaga aki dan pasokan solar.',
        pic_role: 'Koordinator Sarpras',
        is_mandatory: true,
      },
      {
        step_number: 4,
        title: 'Pencatatan Logbook Pemeliharaan Sarpras',
        description: 'Seluruh temuan kerusakan dan pergantian spare part wajib dicatat pada logbook harian dan dilaporkan ke bendahara.',
        pic_role: 'Staf Sarpras',
        is_mandatory: true,
      },
    ],
    status: 'active',
    created_by_name: 'Admin HR At Tibyan',
    created_at: '2026-07-15T09:00:00Z',
    updated_at: '2026-10-28T16:00:00Z',
  },
  {
    id: 'sop-005',
    institution_id: '22222222-2222-2222-2222-222222222222',
    sop_code: 'SOP-AKH-005',
    title: 'SOP Kunjungan Orang Tua & Wali Santriwati Kampus Akhwat',
    category: 'administrasi_tu',
    target_scope: 'all',
    division_name: 'Bidang Tata Usaha & Humas',
    version: '1.3',
    effective_date: '2026-08-15',
    summary: 'Prosedur penerimaan tamu, jadwal sambangan wali santriwati, protokol hijab syari komplek akhwat, dan penitipan bekal.',
    steps_json: [
      {
        step_number: 1,
        title: 'Verifikasi Identitas di Pos Keamanan Gerbang Akhwat',
        description: 'Wali santriwati wajib menunjukkan kartu mahram resmi pondok dan mengisi buku registrasi tamu digital.',
        pic_role: 'Satpam / Penjaga Gerbang',
        is_mandatory: true,
      },
      {
        step_number: 2,
        title: 'Penerimaan di Ruang Tamu Khusus Luar Asrama',
        description: 'Pertemuan santriwati dengan orang tua hanya diperkenankan di aula ruang tamu yang telah ditentukan, dilarang masuk ke blok kamar asrama.',
        pic_role: 'Petugas Ruang Tamu',
        is_mandatory: true,
      },
      {
        step_number: 3,
        title: 'Pemeriksaan Barang & Makanan Bawaan',
        description: 'Memastikan barang titipan tidak mengandung gadget non-edukatif, media terlarang, atau makanan kadaluarsa.',
        pic_role: 'Musyrifah Asrama',
        is_mandatory: true,
      },
      {
        step_number: 4,
        title: 'Pelepasan Santriwati Kembali ke Halaqah',
        description: 'Waktu berkunjung dibatasi maksimal sampai pukul 17:00 WIB menjelang persiapan shalat maghrib.',
        pic_role: 'Musyrifah Piket',
        is_mandatory: true,
      },
    ],
    status: 'active',
    created_by_name: 'Admin HR At Tibyan',
    created_at: '2026-08-15T10:00:00Z',
    updated_at: '2026-10-29T11:00:00Z',
  },
] : [];

class SopService {
  private getStoredSops(): WorkSopRecord[] {
    const liveMode = useLiveSopMode();
    try {
      const raw = localStorage.getItem(SOP_STORAGE_KEY);
      if (!raw) {
        if (liveMode || !import.meta.env.DEV) {
          return [];
        }
        localStorage.setItem(SOP_STORAGE_KEY, JSON.stringify(INITIAL_WORK_SOPS));
        return INITIAL_WORK_SOPS;
      }
      const parsed = JSON.parse(raw) as WorkSopRecord[];
      if (liveMode && Array.isArray(parsed)) {
        const cleaned = parsed.filter(
          (r) => r && r.id && !LEGACY_MOCK_SOP_IDS.has(String(r.id).toLowerCase())
        );
        if (cleaned.length !== parsed.length) {
          localStorage.setItem(SOP_STORAGE_KEY, JSON.stringify(cleaned));
        }
        return cleaned;
      }
      return parsed;
    } catch {
      return liveMode || !import.meta.env.DEV ? [] : INITIAL_WORK_SOPS;
    }
  }

  private saveStoredSops(
    sops: WorkSopRecord[],
    options?: { skipCloudSync?: boolean }
  ): void {
    try {
      const serialized = JSON.stringify(sops);
      const prev = localStorage.getItem(SOP_STORAGE_KEY);
      if (prev !== serialized) {
        localStorage.setItem(SOP_STORAGE_KEY, serialized);
        window.dispatchEvent(new CustomEvent('tibyan:work-sops-updated', { detail: sops }));
      }
      if (!options?.skipCloudSync) {
        cloudSyncService
          .setCloudConfig('work_sops', sops, 'Sinkronisasi SOP Kerja Pegawai')
          .catch(() => {});
      }
    } catch {
      // ignore storage error
    }
  }

  /**
   * Mengambil daftar SOP Kerja.
   * TRANSPARAN: Seluruh pegawai maupun Admin HR dapat mengakses seluruh SOP Kerja
   */
  async getSopRecords(filters?: SopFilterOptions): Promise<WorkSopRecord[]> {
    let sops = this.getStoredSops();

    if (
      isSupabaseConfigured() &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      (await hasAuthenticatedSupabaseSession())
    ) {
      try {
        let query = supabase.from('work_sops').select('*').order('sop_code', { ascending: true });

        if (
          filters?.institutionId &&
          filters.institutionId !== 'all' &&
          isValidUuid(filters.institutionId)
        ) {
          query = query.eq('institution_id', filters.institutionId);
        }
        if (filters?.category && filters.category !== 'all') {
          query = query.eq('category', filters.category);
        }
        if (filters?.targetScope && filters.targetScope !== 'all') {
          query = query.eq('target_scope', filters.targetScope);
        }
        if (filters?.status && filters.status !== 'all') {
          query = query.eq('status', filters.status);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          const isUnfiltered =
            (!filters?.institutionId || filters.institutionId === 'all') &&
            (!filters?.category || filters.category === 'all') &&
            (!filters?.targetScope || filters.targetScope === 'all') &&
            (!filters?.status || filters.status === 'all');
          if (data.length > 0 || isUnfiltered) {
            sops = data as WorkSopRecord[];
            if (isUnfiltered) {
              this.saveStoredSops(sops, { skipCloudSync: true });
            }
          }
        }
      } catch {
        // Fallback to local
      }
    }

    if (!filters) return sops;

    return sops.filter((item) => {
      if (filters.institutionId && filters.institutionId !== 'all' && item.institution_id !== filters.institutionId) {
        return false;
      }
      if (filters.category && filters.category !== 'all' && item.category !== filters.category) {
        return false;
      }
      if (filters.targetScope && filters.targetScope !== 'all' && item.target_scope !== filters.targetScope) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && item.status !== filters.status) {
        return false;
      }
      if (filters.search) {
        const q = filters.search.toLowerCase();
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchCode = item.sop_code.toLowerCase().includes(q);
        const matchSummary = item.summary.toLowerCase().includes(q);
        const matchDiv = (item.division_name || '').toLowerCase().includes(q);
        const matchPos = (item.position_name || '').toLowerCase().includes(q);
        const matchEmp = (item.target_employee_name || '').toLowerCase().includes(q);
        if (!matchTitle && !matchCode && !matchSummary && !matchDiv && !matchPos && !matchEmp) {
          return false;
        }
      }
      return true;
    });
  }

  /**
   * Membuat SOP Kerja baru (Khusus Admin HR / Super Admin)
   */
  async createSopRecord(payload: CreateSopPayload): Promise<WorkSopRecord> {
    const newRecord: WorkSopRecord = {
      id: `sop-${Date.now()}`,
      institution_id: payload.institution_id,
      sop_code: payload.sop_code.toUpperCase().trim(),
      title: payload.title.trim(),
      category: payload.category,
      target_scope: payload.target_scope,
      division_name: payload.division_name,
      unit_name: payload.unit_name,
      position_name: payload.position_name,
      target_employee_id: payload.target_employee_id || null,
      target_employee_name: payload.target_employee_name || null,
      version: payload.version || '1.0',
      effective_date: payload.effective_date,
      summary: payload.summary,
      steps_json: payload.steps_json || [],
      document_url: payload.document_url,
      document_name: payload.document_name,
      status: payload.status || 'active',
      created_by_name: payload.created_by_name || 'Admin HR At Tibyan',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const current = this.getStoredSops();
    const updated = [newRecord, ...current];
    this.saveStoredSops(updated);

    if (
      isSupabaseConfigured() &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      (await hasAuthenticatedSupabaseSession())
    ) {
      try {
        await supabase.from('work_sops').insert([newRecord]);
      } catch {
        // preserved
      }
    }

    return newRecord;
  }

  /**
   * Mengupdate SOP Kerja (Khusus Admin HR / Super Admin)
   */
  async updateSopRecord(id: string, payload: Partial<CreateSopPayload>): Promise<WorkSopRecord> {
    const current = this.getStoredSops();
    const index = current.findIndex((s) => s.id === id);
    if (index === -1) throw new Error('Data SOP Kerja tidak ditemukan');

    const updatedRecord: WorkSopRecord = {
      ...current[index],
      ...payload,
      sop_code: payload.sop_code ? payload.sop_code.toUpperCase().trim() : current[index].sop_code,
      updated_at: new Date().toISOString(),
    };

    current[index] = updatedRecord;
    this.saveStoredSops(current);

    if (
      isSupabaseConfigured() &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      (await hasAuthenticatedSupabaseSession())
    ) {
      try {
        await supabase.from('work_sops').update(updatedRecord).eq('id', id);
      } catch {
        // preserved
      }
    }

    return updatedRecord;
  }

  /**
   * Menghapus SOP Kerja (Khusus Admin HR / Super Admin)
   */
  async deleteSopRecord(id: string): Promise<void> {
    const current = this.getStoredSops();
    const filtered = current.filter((s) => s.id !== id);
    this.saveStoredSops(filtered);

    if (
      isSupabaseConfigured() &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      (await hasAuthenticatedSupabaseSession())
    ) {
      try {
        await supabase.from('work_sops').delete().eq('id', id);
      } catch {
        // preserved
      }
    }
  }

  /**
   * Menghitung statistik SOP Kerja
   */
  getSopStats(sops: WorkSopRecord[]): SopStats {
    let activeCount = 0;
    let akademikCount = 0;
    let asramaCount = 0;
    let tuCount = 0;
    let sarprasCount = 0;
    let kedisiplinanCount = 0;

    for (const s of sops) {
      if (s.status === 'active') activeCount++;
      if (s.category === 'akademik_tahfidz') akademikCount++;
      else if (s.category === 'kepengasuhan_asrama') asramaCount++;
      else if (s.category === 'administrasi_tu') tuCount++;
      else if (s.category === 'keuangan_sarpras') sarprasCount++;
      else if (s.category === 'kedisiplinan_umum') kedisiplinanCount++;
    }

    return {
      totalSop: sops.length,
      activeCount,
      akademikCount,
      asramaCount,
      tuCount,
      sarprasCount,
      kedisiplinanCount,
    };
  }
}

export const sopService = new SopService();
