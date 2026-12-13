import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { isValidUuid, isTestEnv } from '../../utils/uuid';
import { formatInstitutionDisplayName } from '../../utils/institutionFormat';
import type { ReportFilterOptions } from '../../types/reports';
import { maskNik, maskBankAccount } from './reportExporter';
import { getStoredEmployees } from '../employees/initialEmployees';
import { localDocumentStorage } from '../documents/localDocumentStorage';
import { permissionService } from '../../services/permissionService';
import { scheduleService } from '../../services/scheduleService';
import { performanceService } from '../../services/performanceService';
import { recruitmentService } from '../../services/recruitmentService';
import { isDummyContract } from '../contracts/contractService';

export interface ReportResult {
  title: string;
  headers: string[];
  rows: (string | number)[][];
  totalCount: number;
}

interface RawEmployeeReportRow {
  id: string;
  employee_code: string;
  full_name: string;
  nik: string | null;
  bank_account?: {
    bank_name?: string | null;
    account_number?: string | null;
    account_no?: string | null;
  } | null;
  bank_name: string | null;
  bank_account_no: string | null;
  employment_status: string;
  joined_date: string;
  institutions?: { id: string; name: string; slug: string } | null;
  employee_assignments?: Array<{
    id: string;
    is_primary: boolean;
    units?: {
      id: string;
      name: string;
      divisions?: { id: string; name: string } | null;
    } | null;
    positions?: { id: string; name: string } | null;
  }> | null;
}

interface RawDocumentReportRow {
  id: string;
  category_code: string;
  title: string;
  status: string;
  expires_at: string | null;
  created_at: string;
  admin_notes: string | null;
  employees?: {
    id: string;
    employee_code: string;
    full_name: string;
    institutions?: { id: string; name: string } | null;
  } | null;
}

interface RawContractReportRow {
  id: string;
  contract_number: string;
  start_date: string;
  end_date: string | null;
  status: string;
  notes: string | null;
  employees?: {
    id: string;
    employee_code: string;
    full_name: string;
    institutions?: { id: string; name: string } | null;
  } | null;
}

interface RawLeaveReportRow {
  id: string;
  start_date: string;
  end_date: string;
  duration_days: number;
  status: string;
  reason: string;
  is_retroactive: boolean;
  created_at: string;
  leave_types?: { id: string; name: string; code: string } | null;
  employees?: {
    id: string;
    employee_code: string;
    full_name: string;
    institutions?: { id: string; name: string } | null;
    employee_assignments?: Array<{
      is_primary: boolean;
      units?: { name: string } | null;
    }> | null;
  } | null;
}

interface RawPayrollReportRow {
  id: string;
  paycheck_no: string;
  gross: number;
  deductions: number;
  net: number;
  status: string;
  published_at: string;
  payroll_periods?: {
    id: string;
    hijri_month: number;
    hijri_month_name: string;
    hijri_year: number;
    period_code: string;
  } | null;
  institutions?: { id: string; name: string; slug: string } | null;
  employees?: {
    id: string;
    employee_code: string;
    full_name: string;
    bank_account?: {
      bank_name?: string | null;
      account_number?: string | null;
      account_no?: string | null;
    } | null;
    bank_name: string | null;
    bank_account_no: string | null;
  } | null;
}

interface RawAuditReportRow {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  reason: string | null;
  ip_address: string | null;
  created_at: string;
  profiles?: {
    id: string;
    full_name: string;
    email: string;
  } | null;
}

// ==========================================
// FALLBACK DATA BUILDERS (OFFLINE / LOCAL)
// ==========================================

function getFallbackEmployeeReportRows(filter: ReportFilterOptions): RawEmployeeReportRow[] {
  const stored = getStoredEmployees();
  return stored
    .filter((emp) => {
      if (filter.institutionId && emp.institution_id !== filter.institutionId) {
        return false;
      }
      if (filter.status && emp.employment_status !== filter.status) {
        return false;
      }
      return true;
    })
    .map((emp) => {
      const isAkhwat = emp.institution_id === '22222222-2222-2222-2222-222222222222';
      return {
        id: emp.id,
        employee_code: emp.employee_code,
        full_name: emp.full_name,
        nik: emp.nik || null,
        bank_name: emp.bank_account?.bank_name || 'BSI (Bank Syariah Indonesia)',
        bank_account_no: emp.bank_account?.account_number || null,
        employment_status: emp.employment_status,
        joined_date: emp.joined_date,
        institutions: {
          id: emp.institution_id,
          name: isAkhwat ? 'Ponpes At Tibyan Akhwat' : 'Ponpes At Tibyan Ikhwan',
          slug: isAkhwat ? 'akhwat' : 'ikhwan',
        },
        employee_assignments: [
          {
            id: emp.primary_assignment?.id || `asg-${emp.id}`,
            is_primary: true,
            units: emp.primary_assignment?.unit
              ? {
                  id: emp.primary_assignment.unit.id,
                  name: emp.primary_assignment.unit.name,
                  divisions: emp.primary_assignment.division
                    ? {
                        id: emp.primary_assignment.division.id,
                        name: emp.primary_assignment.division.name,
                      }
                    : null,
                }
              : null,
            positions: emp.primary_assignment?.position
              ? {
                  id: emp.primary_assignment.position.id,
                  name: emp.primary_assignment.position.name,
                }
              : null,
          },
        ],
      };
    });
}

function getFallbackDocumentReportRows(filter: ReportFilterOptions): RawDocumentReportRow[] {
  const localDocs = localDocumentStorage.getDocuments({
    institutionId: filter.institutionId,
  });

  if (localDocs.length > 0) {
    return localDocs.map((doc) => ({
      id: doc.id,
      category_code: doc.category_code,
      title: doc.title,
      status: doc.verification_status,
      expires_at: doc.expires_at || null,
      created_at: doc.created_at,
      admin_notes: doc.rejection_reason || null,
      employees: doc.employee
        ? {
            id: doc.employee.id,
            employee_code: doc.employee.employee_code,
            full_name: doc.employee.full_name,
            institutions: {
              id: doc.institution_id,
              name:
                doc.institution_id === '22222222-2222-2222-2222-222222222222'
                  ? 'Ponpes At Tibyan Akhwat'
                  : 'Ponpes At Tibyan Ikhwan',
            },
          }
        : null,
    }));
  }

  // Fallback to synthesizing compliance records from registered employees
  const employees = getStoredEmployees();
  const rows: RawDocumentReportRow[] = [];

  employees
    .filter((emp) => !filter.institutionId || emp.institution_id === filter.institutionId)
    .slice(0, 60)
    .forEach((emp, idx) => {
      const isAkhwat = emp.institution_id === '22222222-2222-2222-2222-222222222222';
      const instName = isAkhwat ? 'Ponpes At Tibyan Akhwat' : 'Ponpes At Tibyan Ikhwan';

      // 1. KTP & KK
      rows.push({
        id: `doc-${emp.id}-ktp`,
        category_code: 'ktp_kk',
        title: `KTP & Kartu Keluarga — ${emp.full_name}`,
        status: idx % 5 === 0 ? 'pending_verification' : 'verified',
        expires_at: null,
        created_at: emp.created_at || '2026-01-10T08:00:00Z',
        admin_notes: idx % 5 === 0 ? 'Menunggu verifikasi fisik berkas' : 'Terverifikasi lengkap oleh HRD',
        employees: {
          id: emp.id,
          employee_code: emp.employee_code,
          full_name: emp.full_name,
          institutions: { id: emp.institution_id, name: instName },
        },
      });

      // 2. Ijazah
      if (emp.education) {
        rows.push({
          id: `doc-${emp.id}-ijazah`,
          category_code: 'ijazah',
          title: `Ijazah Terakhir (${emp.education}) — ${emp.full_name}`,
          status: 'verified',
          expires_at: null,
          created_at: emp.created_at || '2026-01-10T08:00:00Z',
          admin_notes: 'Legalisir asli terarsip di Tata Usaha',
          employees: {
            id: emp.id,
            employee_code: emp.employee_code,
            full_name: emp.full_name,
            institutions: { id: emp.institution_id, name: instName },
          },
        });
      }
    });

  return rows;
}

function getFallbackContractReportRows(filter: ReportFilterOptions): RawContractReportRow[] {
  const employees = getStoredEmployees();
  return employees
    .filter((emp) => {
      if (filter.institutionId && emp.institution_id !== filter.institutionId) return false;
      return true;
    })
    .map((emp) => {
      const isPermanent = emp.employment_status === 'permanent';
      const isAkhwat = emp.institution_id === '22222222-2222-2222-2222-222222222222';
      const cleanCode = emp.employee_code.replace(/[^a-zA-Z0-9]/g, '');
      const contractNumber = emp.sk_number || `SK/ATB/${isAkhwat ? 'AKH' : 'IKH'}/2025/${cleanCode}`;
      const startDate = emp.sk_date || emp.joined_date || '2025-06-30';
      const endDate = isPermanent ? null : '2027-06-30';

      return {
        id: `cnt-${emp.id}`,
        contract_number: contractNumber,
        start_date: startDate,
        end_date: endDate,
        status: emp.active ? 'active' : 'expired',
        notes: isPermanent ? 'Pegawai Tetap Yayasan' : 'Kontrak Kerja Perjanjian Waktu Tertentu',
        employees: {
          id: emp.id,
          employee_code: emp.employee_code,
          full_name: emp.full_name,
          institutions: {
            id: emp.institution_id,
            name: isAkhwat ? 'Ponpes At Tibyan Akhwat' : 'Ponpes At Tibyan Ikhwan',
          },
        },
      };
    });
}

function getFallbackLeaveReportRows(filter: ReportFilterOptions): RawLeaveReportRow[] {
  const pRequests = permissionService.getPermissions(
    filter.institutionId ? { institutionId: filter.institutionId } : undefined
  );

  return pRequests.map((p) => ({
    id: p.id,
    start_date: p.date,
    end_date: p.date,
    duration_days: 1,
    status: p.status,
    reason: p.reason,
    is_retroactive: false,
    created_at: p.created_at || new Date().toISOString(),
    leave_types: {
      id: `lt-${p.permission_type}`,
      code: p.permission_type,
      name:
        p.permission_type === 'leave_office'
          ? 'Izin Meninggalkan Kantor'
          : p.permission_type === 'leave_campus'
          ? 'Izin Meninggalkan Komplek Pesantren'
          : p.permission_type === 'skip_fingerprint'
          ? 'Izin Tidak Presensi Fingerprint'
          : 'Izin Terlambat Fingerprint',
    },
    employees: {
      id: p.employee_id,
      employee_code: p.employee_code,
      full_name: p.employee_name,
      institutions: {
        id: p.institution_id,
        name: p.institution_name || 'Ponpes At Tibyan Ikhwan',
      },
      employee_assignments: [
        {
          is_primary: true,
          units: {
            name: p.unit_name || 'Umum',
          },
        },
      ],
    },
  }));
}

function getFallbackPayrollReportRows(filter: ReportFilterOptions): RawPayrollReportRow[] {
  const employees = getStoredEmployees();
  const hijriMonthName = "Syawwal";
  const hijriYear = 1447;
  const hijriMonth = 10;

  return employees
    .filter((emp) => {
      if (filter.institutionId && emp.institution_id !== filter.institutionId) return false;
      return true;
    })
    .slice(0, 80)
    .map((emp, idx) => {
      const isAkhwat = emp.institution_id === '22222222-2222-2222-2222-222222222222';
      const instName = isAkhwat ? 'Ponpes At Tibyan Akhwat' : 'Ponpes At Tibyan Ikhwan';
      const instSlug = isAkhwat ? 'akhwat' : 'ikhwan';
      const seq = String(idx + 1).padStart(4, '0');
      const paycheckNo = `SLIP/${isAkhwat ? 'AKH' : 'IKH'}/144710/${seq}`;
      const isGuru = emp.personnel_status === 'Guru';
      const gross = isGuru ? 4500000 : 3800000;
      const deductions = 250000;
      const net = gross - deductions;

      return {
        id: `pc-${emp.id}`,
        paycheck_no: paycheckNo,
        gross,
        deductions,
        net,
        status: 'published',
        published_at: '2026-04-15T08:00:00Z',
        payroll_periods: {
          id: 'period-1447-10',
          hijri_month: hijriMonth,
          hijri_month_name: hijriMonthName,
          hijri_year: hijriYear,
          period_code: '1447-10',
        },
        institutions: {
          id: emp.institution_id,
          name: instName,
          slug: instSlug,
        },
        employees: {
          id: emp.id,
          employee_code: emp.employee_code,
          full_name: emp.full_name,
          bank_name: emp.bank_account?.bank_name || 'BSI',
          bank_account_no: emp.bank_account?.account_number || '7123456789',
        },
      };
    });
}

const LEGACY_MOCK_REPORT_AUDIT_IDS = new Set([
  'aud-001',
  'aud-002',
  'aud-003',
  'aud-004',
  'aud-005',
  'aud-006',
  'aud-007',
  'aud-008',
]);

function getFallbackAuditReportRows(): RawAuditReportRow[] {
  const isLive = !import.meta.env.DEV || (isSupabaseConfigured() && !isTestEnv());
  let localEntries: RawAuditReportRow[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('tibyan_audit_logs');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          localEntries = isLive
            ? parsed.filter((e: RawAuditReportRow) => e?.id && !LEGACY_MOCK_REPORT_AUDIT_IDS.has(e.id.toLowerCase()))
            : parsed;
        }
      }
    } catch {
      // ignore
    }
  }

  if (localEntries.length > 0 || isLive) {
    return localEntries;
  }

  return [
    {
      id: 'aud-001',
      action: 'LOGIN_SUCCESS',
      entity_type: 'auth_session',
      entity_id: 'sess-admin-01',
      reason: 'Autentikasi sesi administrator berhasil via credentials',
      ip_address: '192.168.1.10',
      created_at: new Date(Date.now() - 3600000).toISOString(),
      profiles: {
        id: 'usr-admin-1',
        full_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
        email: 'aminal.fahri@tibyan.sch.id',
      },
    },
    {
      id: 'aud-002',
      action: 'REPORT_EXPORT',
      entity_type: 'report_engine',
      entity_id: 'rep-emp-01',
      reason: 'Ekspor laporan data pegawai format Excel & PDF resmi',
      ip_address: '192.168.1.10',
      created_at: new Date(Date.now() - 7200000).toISOString(),
      profiles: {
        id: 'usr-admin-1',
        full_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
        email: 'aminal.fahri@tibyan.sch.id',
      },
    },
    {
      id: 'aud-003',
      action: 'USER_ROLE_ASSIGNMENT',
      entity_type: 'user_management',
      entity_id: 'usr-002',
      reason: 'Konfigurasi perangkapan peran multi-role oleh Super Admin',
      ip_address: '192.168.1.1',
      created_at: new Date(Date.now() - 86400000).toISOString(),
      profiles: {
        id: 'usr-super-1',
        full_name: 'Super Admin Pesantren',
        email: 'superadmin@tibyan.sch.id',
      },
    },
  ];
}

export const reportService = {
  /**
   * 1. LAPORAN PEGAWAI (Employee Directory & Assignment Status)
   */
  async generateEmployeeReport(
    filter: ReportFilterOptions,
    isPrivileged = false
  ): Promise<ReportResult> {
    let list: RawEmployeeReportRow[];

    if (!isSupabaseConfigured()) {
      list = getFallbackEmployeeReportRows(filter);
    } else {
      try {
        let query = supabase
          .from('employees')
          .select(`
            id,
            employee_code,
            full_name,
            nik,
            bank_account,
            employment_status,
            joined_date,
            institutions (id, name, slug),
            employee_assignments!employee_assignments_employee_id_fkey (
              id,
              is_primary,
              units (
                id,
                name,
                divisions (id, name)
              ),
              positions (id, name)
            )
          `)
          .order('full_name');

        if (filter.institutionId && isValidUuid(filter.institutionId)) {
          query = query.eq('institution_id', filter.institutionId);
        }
        if (filter.status) {
          query = query.eq('employment_status', filter.status);
        }

        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          list = data as unknown as RawEmployeeReportRow[];
        } else {
          list = getFallbackEmployeeReportRows(filter);
        }
      } catch {
        list = getFallbackEmployeeReportRows(filter);
      }
    }

    // In-memory filters for joined assignments
    let filtered = list;
    if (filter.divisionId || filter.unitId || filter.positionId) {
      filtered = filtered.filter((emp) => {
        const primary =
          emp.employee_assignments?.find((a) => a.is_primary) ||
          emp.employee_assignments?.[0];
        if (!primary) return false;
        if (filter.unitId && primary.units?.id !== filter.unitId) return false;
        if (filter.divisionId && primary.units?.divisions?.id !== filter.divisionId) return false;
        if (filter.positionId && primary.positions?.id !== filter.positionId) return false;
        return true;
      });
    }

    if (filter.search) {
      const q = filter.search.toLowerCase();
      filtered = filtered.filter(
        (e) =>
          e.full_name.toLowerCase().includes(q) ||
          e.employee_code.toLowerCase().includes(q) ||
          (e.nik && e.nik.toLowerCase().includes(q))
      );
    }

    const headers = [
      'No',
      'NIP / Kode',
      'Nama Lengkap',
      'Cabang',
      'Divisi',
      'Unit / Departemen',
      'Jabatan',
      'Status Ketenagakerjaan',
      'Tanggal Bergabung',
      'NIK KTP',
      'Bank',
      'Nomor Rekening',
    ];

    const rows: (string | number)[][] = filtered.map((emp, idx) => {
      const primary =
        emp.employee_assignments?.find((a) => a.is_primary) ||
        emp.employee_assignments?.[0];
      const bankName = emp.bank_name ?? emp.bank_account?.bank_name ?? null;
      const bankAccNo =
        emp.bank_account_no ?? emp.bank_account?.account_number ?? emp.bank_account?.account_no ?? null;
      const nikDisplay = isPrivileged && !filter.maskSensitiveData ? emp.nik || '-' : maskNik(emp.nik);
      const accDisplay =
        isPrivileged && !filter.maskSensitiveData
          ? bankAccNo || '-'
          : maskBankAccount(bankAccNo);

      return [
        idx + 1,
        emp.employee_code,
        emp.full_name,
        formatInstitutionDisplayName(emp.institutions?.name) || '-',
        primary?.units?.divisions?.name || '-',
        primary?.units?.name || '-',
        primary?.positions?.name || '-',
        emp.employment_status || '-',
        emp.joined_date || '-',
        nikDisplay,
        bankName || '-',
        accDisplay,
      ];
    });

    return {
      title: 'Laporan Data Pegawai',
      headers,
      rows,
      totalCount: rows.length,
    };
  },

  /**
   * 2. LAPORAN DOKUMEN PEGAWAI (Documents & Verification Compliance)
   */
  async generateDocumentReport(filter: ReportFilterOptions): Promise<ReportResult> {
    let list: RawDocumentReportRow[];

    if (!isSupabaseConfigured()) {
      list = getFallbackDocumentReportRows(filter);
    } else {
      try {
        let query = supabase
          .from('employee_documents')
          .select(`
            id,
            category_code,
            title,
            verification_status,
            expires_at,
            created_at,
            rejection_reason,
            employees (
              id,
              employee_code,
              full_name,
              institutions (id, name)
            )
          `)
          .order('created_at', { ascending: false });

        if (filter.institutionId && isValidUuid(filter.institutionId)) {
          query = query.eq('institution_id', filter.institutionId);
        }
        if (filter.status) {
          query = query.eq('verification_status', filter.status);
        }
        if (filter.startDate) {
          query = query.gte('created_at', filter.startDate);
        }
        if (filter.endDate) {
          query = query.lte('created_at', filter.endDate);
        }

        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          list = (
            data as unknown as Array<
              Omit<RawDocumentReportRow, 'status' | 'admin_notes'> & {
                verification_status?: string;
                rejection_reason?: string | null;
              }
            >
          ).map((row) => ({
            ...row,
            status: row.verification_status || '-',
            admin_notes: row.rejection_reason ?? null,
          }));
        } else {
          list = getFallbackDocumentReportRows(filter);
        }
      } catch {
        list = getFallbackDocumentReportRows(filter);
      }
    }

    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          (d.employees?.full_name && d.employees.full_name.toLowerCase().includes(q)) ||
          (d.employees?.employee_code && d.employees.employee_code.toLowerCase().includes(q))
      );
    }

    const headers = [
      'No',
      'NIP',
      'Nama Pegawai',
      'Cabang',
      'Kategori Dokumen',
      'Judul Dokumen',
      'Status Verifikasi',
      'Tanggal Unggah',
      'Tanggal Kadaluarsa',
      'Catatan Admin',
    ];

    const rows: (string | number)[][] = list.map((d, idx) => [
      idx + 1,
      d.employees?.employee_code || '-',
      d.employees?.full_name || '-',
      formatInstitutionDisplayName(d.employees?.institutions?.name) || '-',
      d.category_code,
      d.title,
      d.status,
      d.created_at ? new Date(d.created_at).toLocaleDateString('id-ID') : '-',
      d.expires_at ? new Date(d.expires_at).toLocaleDateString('id-ID') : 'Permanen / Tidak Ada',
      d.admin_notes || '-',
    ]);

    return {
      title: 'Laporan Kepatuhan Dokumen Pegawai',
      headers,
      rows,
      totalCount: rows.length,
    };
  },

  /**
   * 3. LAPORAN KONTRAK KERJA PEGAWAI (Employment Contracts & Expiry Reminders)
   */
  async generateContractReport(filter: ReportFilterOptions): Promise<ReportResult> {
    let list: RawContractReportRow[];

    if (!isSupabaseConfigured()) {
      list = getFallbackContractReportRows(filter);
    } else {
      try {
        let query = supabase
          .from('employment_contracts')
          .select(`
            id,
            contract_no,
            start_date,
            end_date,
            status,
            notes,
            employees (
              id,
              employee_code,
              full_name,
              institutions (id, name)
            )
          `)
          .order('end_date', { ascending: true });

        if (filter.institutionId && isValidUuid(filter.institutionId)) {
          query = query.eq('institution_id', filter.institutionId);
        }
        if (filter.status) {
          query = query.eq('status', filter.status);
        }
        if (filter.startDate) {
          query = query.gte('start_date', filter.startDate);
        }
        if (filter.endDate) {
          query = query.lte('end_date', filter.endDate);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          const valid = (
            data as unknown as Array<
              Omit<RawContractReportRow, 'contract_number'> & {
                contract_no?: string;
                contract_number?: string;
              }
            >
          )
            .map((row) => ({
              ...row,
              contract_number: row.contract_no || row.contract_number || '-',
            }))
            .filter(
              (c) => !isDummyContract({ id: c.id, contract_no: c.contract_number })
            );
          if (valid.length > 0) {
            list = valid;
          } else {
            list = getFallbackContractReportRows(filter);
          }
        } else {
          list = getFallbackContractReportRows(filter);
        }
      } catch {
        list = getFallbackContractReportRows(filter);
      }
    }

    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(
        (c) =>
          c.contract_number.toLowerCase().includes(q) ||
          (c.employees?.full_name && c.employees.full_name.toLowerCase().includes(q)) ||
          (c.employees?.employee_code && c.employees.employee_code.toLowerCase().includes(q))
      );
    }

    const headers = [
      'No',
      'NIP',
      'Nama Pegawai',
      'Cabang',
      'Nomor Kontrak',
      'Tanggal Mulai',
      'Tanggal Selesai',
      'Sisa Masa (Hari)',
      'Status Kontrak',
      'Catatan',
    ];

    const today = new Date();

    const rows: (string | number)[][] = list.map((c, idx) => {
      let daysRemaining: number | string = '-';
      if (c.end_date) {
        const end = new Date(c.end_date);
        const diffMs = end.getTime() - today.getTime();
        daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      }

      return [
        idx + 1,
        c.employees?.employee_code || '-',
        c.employees?.full_name || '-',
        formatInstitutionDisplayName(c.employees?.institutions?.name) || '-',
        c.contract_number,
        c.start_date,
        c.end_date || 'Permanen',
        daysRemaining,
        c.status,
        c.notes || '-',
      ];
    });

    return {
      title: 'Laporan Kontrak Kerja Pegawai',
      headers,
      rows,
      totalCount: rows.length,
    };
  },

  /**
   * 4. LAPORAN REKAPITULASI IZIN & CUTI (Leave & Permissions Tracker)
   */
  async generateLeaveReport(filter: ReportFilterOptions): Promise<ReportResult> {
    let list: RawLeaveReportRow[];

    if (!isSupabaseConfigured()) {
      list = getFallbackLeaveReportRows(filter);
    } else {
      try {
        let query = supabase
          .from('leave_requests')
          .select(`
            id,
            start_date,
            end_date,
            duration_days,
            status,
            reason,
            is_retroactive,
            created_at,
            leave_types (id, name, code),
            employees (
              id,
              employee_code,
              full_name,
              institutions (id, name),
              employee_assignments!employee_assignments_employee_id_fkey (
                is_primary,
                units (name)
              )
            )
          `)
          .order('created_at', { ascending: false });

        if (filter.institutionId && isValidUuid(filter.institutionId)) {
          query = query.eq('institution_id', filter.institutionId);
        }
        if (filter.status) {
          query = query.eq('status', filter.status);
        }
        if (filter.startDate) {
          query = query.gte('start_date', filter.startDate);
        }
        if (filter.endDate) {
          query = query.lte('end_date', filter.endDate);
        }

        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          list = data as unknown as RawLeaveReportRow[];
        } else {
          list = getFallbackLeaveReportRows(filter);
        }
      } catch {
        list = getFallbackLeaveReportRows(filter);
      }
    }

    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(
        (l) =>
          (l.employees?.full_name && l.employees.full_name.toLowerCase().includes(q)) ||
          (l.employees?.employee_code && l.employees.employee_code.toLowerCase().includes(q)) ||
          l.reason.toLowerCase().includes(q)
      );
    }

    const headers = [
      'No',
      'NIP',
      'Nama Pegawai',
      'Cabang',
      'Unit',
      'Tipe Izin / Cuti',
      'Tanggal Mulai',
      'Tanggal Selesai',
      'Durasi (Hari)',
      'Status Approval',
      'Retroaktif',
      'Alasan',
    ];

    const rows: (string | number)[][] = list.map((l, idx) => {
      const primary =
        l.employees?.employee_assignments?.find((a) => a.is_primary) ||
        l.employees?.employee_assignments?.[0];
      return [
        idx + 1,
        l.employees?.employee_code || '-',
        l.employees?.full_name || '-',
        formatInstitutionDisplayName(l.employees?.institutions?.name) || '-',
        primary?.units?.name || '-',
        l.leave_types?.name || '-',
        l.start_date,
        l.end_date,
        l.duration_days,
        l.status,
        l.is_retroactive ? 'Ya' : 'Tidak',
        l.reason || '-',
      ];
    });

    return {
      title: 'Laporan Rekapitulasi Izin & Cuti',
      headers,
      rows,
      totalCount: rows.length,
    };
  },

  /**
   * 5. LAPORAN PAYROLL (Payroll Periods, Gross, Deductions, and Net Pay)
   */
  async generatePayrollReport(
    filter: ReportFilterOptions,
    isPrivileged = false
  ): Promise<ReportResult> {
    let list: RawPayrollReportRow[];

    if (!isSupabaseConfigured()) {
      list = getFallbackPayrollReportRows(filter);
    } else {
      try {
        let query = supabase
          .from('paychecks')
          .select(`
            id,
            paycheck_no,
            gross,
            deductions,
            net,
            status,
            published_at,
            payroll_periods (
              id,
              hijri_month,
              hijri_month_name,
              hijri_year,
              period_code
            ),
            institutions (id, name, slug),
            employees (
              id,
              employee_code,
              full_name,
              bank_account
            )
          `)
          .order('created_at', { ascending: false });

        if (filter.institutionId && isValidUuid(filter.institutionId)) {
          query = query.eq('institution_id', filter.institutionId);
        }
        if (filter.periodId) {
          query = query.eq('period_id', filter.periodId);
        }
        if (filter.status) {
          query = query.eq('status', filter.status);
        }

        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          list = data as unknown as RawPayrollReportRow[];
        } else {
          list = getFallbackPayrollReportRows(filter);
        }
      } catch {
        list = getFallbackPayrollReportRows(filter);
      }
    }

    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(
        (p) =>
          p.paycheck_no.toLowerCase().includes(q) ||
          (p.employees?.full_name && p.employees.full_name.toLowerCase().includes(q)) ||
          (p.employees?.employee_code && p.employees.employee_code.toLowerCase().includes(q))
      );
    }

    const headers = [
      'No',
      'Nomor Slip Gaji',
      'NIP',
      'Nama Pegawai',
      'Cabang',
      'Periode Hijriah',
      'Gaji Bruto (Rp)',
      'Total Potongan (Rp)',
      'Gaji Bersih / Net (Rp)',
      'Rekening Bank',
      'Status Slip',
      'Tanggal Rilis',
    ];

    const rows: (string | number)[][] = list.map((p, idx) => {
      const bankName = p.employees?.bank_name ?? p.employees?.bank_account?.bank_name ?? null;
      const bankAccNo =
        p.employees?.bank_account_no ??
        p.employees?.bank_account?.account_number ??
        p.employees?.bank_account?.account_no ??
        null;
      const accDisplay =
        isPrivileged && !filter.maskSensitiveData
          ? bankAccNo || '-'
          : maskBankAccount(bankAccNo);

      return [
        idx + 1,
        p.paycheck_no,
        p.employees?.employee_code || '-',
        p.employees?.full_name || '-',
        formatInstitutionDisplayName(p.institutions?.name) || '-',
        p.payroll_periods ? `${p.payroll_periods.hijri_month_name} ${p.payroll_periods.hijri_year} H` : '-',
        p.gross,
        p.deductions,
        p.net,
        bankName ? `${bankName} (${accDisplay})` : '-',
        p.status,
        p.published_at ? new Date(p.published_at).toLocaleDateString('id-ID') : '-',
      ];
    });

    return {
      title: 'Laporan Rekapitulasi Penggajian & Paycheck',
      headers,
      rows,
      totalCount: rows.length,
    };
  },

  /**
   * 6. LAPORAN AUDIT LOG (Immutable Security & Mutation Audit Trail)
   */
  async generateAuditReport(filter: ReportFilterOptions): Promise<ReportResult> {
    let list: RawAuditReportRow[];

    if (!isSupabaseConfigured()) {
      list = getFallbackAuditReportRows();
    } else {
      try {
        let query = supabase
          .from('audit_logs')
          .select(`
            id,
            action,
            entity_type,
            entity_id,
            reason,
            ip_address,
            created_at,
            profiles:actor_id (
              id,
              full_name,
              email
            )
          `)
          .order('created_at', { ascending: false });

        if (filter.status) {
          query = query.eq('action', filter.status);
        }
        if (filter.startDate) {
          query = query.gte('created_at', filter.startDate);
        }
        if (filter.endDate) {
          query = query.lte('created_at', filter.endDate);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          list = data as unknown as RawAuditReportRow[];
        } else {
          list = getFallbackAuditReportRows();
        }
      } catch {
        list = getFallbackAuditReportRows();
      }
    }

    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(
        (a) =>
          a.action.toLowerCase().includes(q) ||
          a.entity_type.toLowerCase().includes(q) ||
          (a.reason && a.reason.toLowerCase().includes(q)) ||
          (a.profiles?.full_name && a.profiles.full_name.toLowerCase().includes(q))
      );
    }

    const headers = [
      'No',
      'Waktu Audit (WIB)',
      'Aktor Pelaksana',
      'Aksi Sistem',
      'Tipe Entitas',
      'ID Entitas',
      'Alasan / Catatan Sistem',
      'Alamat IP',
    ];

    const rows: (string | number)[][] = list.map((a, idx) => [
      idx + 1,
      a.created_at ? new Date(a.created_at).toLocaleString('id-ID') : '-',
      a.profiles?.full_name || 'Sistem Otomatis',
      a.action,
      a.entity_type,
      a.entity_id,
      a.reason || '-',
      a.ip_address || '-',
    ]);

    return {
      title: 'Laporan Audit Trail & Log Keamanan',
      headers,
      rows,
      totalCount: rows.length,
    };
  },

  /**
   * 7. ATTENDANCE REPORT (Rekap Harian Presensi & Keterlambatan)
   */
  async generateAttendanceReport(filter: ReportFilterOptions): Promise<ReportResult> {
    const targetDate = filter.startDate || new Date().toISOString().split('T')[0];
    let rowsData = await scheduleService.getDailyAttendanceReport({
      date: targetDate,
      institutionId: filter.institutionId || undefined,
      unitId: filter.unitId || undefined,
      statusFilter: (filter.status as Parameters<typeof scheduleService.getDailyAttendanceReport>[0]['statusFilter']) || 'all',
    });

    if (filter.search) {
      const q = filter.search.toLowerCase();
      rowsData = rowsData.filter(
        (r) =>
          r.employeeName.toLowerCase().includes(q) ||
          r.employeeCode.toLowerCase().includes(q) ||
          r.unitName.toLowerCase().includes(q) ||
          r.status.toLowerCase().includes(q)
      );
    }

    const headers = [
      'No',
      'Tanggal',
      'Kode Pegawai',
      'Nama Pegawai',
      'Cabang',
      'Unit Kerja',
      'Shift',
      'Jam Masuk',
      'Jam Pulang',
      'Status Kehadiran',
      'Terlambat (Menit)',
      'Lembur (Menit)',
      'Catatan',
    ];

    const rows: (string | number)[][] = rowsData.map((r, idx) => [
      idx + 1,
      r.date,
      r.employeeCode,
      r.employeeName,
      r.branch === 'akhwat' ? 'Akhwat' : 'Ikhwan',
      r.unitName,
      r.shiftName,
      r.checkInTime || '-',
      r.checkOutTime || '-',
      r.status.toUpperCase(),
      r.lateMinutes,
      r.overtimeMinutes,
      r.notes || '-',
    ]);

    return {
      title: `Laporan Presensi Harian (${targetDate})`,
      headers,
      rows,
      totalCount: rows.length,
    };
  },

  /**
   * 8. PERFORMANCE EVALUATION REPORT (Rekap Penilaian Kinerja & Grade)
   */
  async generatePerformanceReport(filter: ReportFilterOptions): Promise<ReportResult> {
    const [cycles, reviews] = await Promise.all([
      performanceService.getCycles(filter.institutionId || undefined),
      performanceService.getReviews({
        status: filter.status || undefined,
      }),
    ]);

    const cycleNameById = new Map(cycles.map((c) => [c.id, c.name]));

    let list = reviews;
    if (filter.institutionId) {
      list = list.filter((r) => r.institution_id === filter.institutionId);
    }
    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(
        (r) =>
          (r.employee?.full_name || '').toLowerCase().includes(q) ||
          (r.employee?.employee_code || '').toLowerCase().includes(q) ||
          (r.grade || '').toLowerCase().includes(q)
      );
    }

    const headers = [
      'No',
      'Kode Pegawai',
      'Nama Pegawai',
      'Siklus Penilaian',
      'Skor Total',
      'Predikat',
      'Status Review',
      'Rekomendasi Keputusan',
      'Tanggal Rilis',
    ];

    const rows: (string | number)[][] = list.map((r, idx) => [
      idx + 1,
      r.employee?.employee_code || r.employee_id.slice(0, 8),
      r.employee?.full_name || 'Pegawai Yayasan',
      cycleNameById.get(r.cycle_id) || r.cycle_id,
      r.total_score,
      r.grade,
      r.status.toUpperCase(),
      r.recommendations_json.length > 0 ? r.recommendations_json.join(', ') : '-',
      r.released_at ? new Date(r.released_at).toLocaleDateString('id-ID') : '-',
    ]);

    return {
      title: 'Laporan Penilaian Kinerja Pegawai',
      headers,
      rows,
      totalCount: rows.length,
    };
  },

  /**
   * 9. RECRUITMENT PIPELINE REPORT (Rekap Pelamar & Konversi Kandidat)
   */
  async generateRecruitmentReport(filter: ReportFilterOptions): Promise<ReportResult> {
    let apps = await recruitmentService.getApplications({
      institutionId: filter.institutionId || undefined,
      status: (filter.status as Parameters<typeof recruitmentService.getApplications>[0] extends { status?: infer S } ? S : never) || undefined,
      search: filter.search,
    });

    if (filter.startDate) {
      apps = apps.filter((a) => a.created_at.slice(0, 10) >= filter.startDate!);
    }
    if (filter.endDate) {
      apps = apps.filter((a) => a.created_at.slice(0, 10) <= filter.endDate!);
    }

    const maskContact = filter.maskSensitiveData !== false;

    const headers = [
      'No',
      'No. Lamaran',
      'Nama Pelamar',
      'Kontak',
      'Posisi Dilamar',
      'Cabang',
      'Tahap Seleksi',
      'Status',
      'Skor Wawancara',
      'Skor Praktik',
      'Tanggal Melamar',
    ];

    const rows: (string | number)[][] = apps.map((a, idx) => [
      idx + 1,
      a.application_no,
      a.applicant_name,
      maskContact
        ? `${a.phone.slice(0, 4)}****${a.phone.slice(-2)}`
        : `${a.email} (${a.phone})`,
      a.job?.title || a.job_id,
      a.branch_preference === 'akhwat' ? 'Akhwat' : 'Ikhwan',
      a.pipeline_stage.toUpperCase(),
      a.status.toUpperCase(),
      a.interview_score ?? '-',
      a.practical_score ?? '-',
      new Date(a.created_at).toLocaleDateString('id-ID'),
    ]);

    return {
      title: 'Laporan Rekrutmen & Pipeline Kandidat',
      headers,
      rows,
      totalCount: rows.length,
    };
  },
};
