import { supabase } from '../../lib/supabase';
import type { ReportFilterOptions } from '../../types/reports';
import { maskNik, maskBankAccount } from './reportExporter';

export interface ReportResult {
  title: string;
  headers: string[];
  rows: (string | number)[][] ;
  totalCount: number;
}

interface RawEmployeeReportRow {
  id: string;
  employee_code: string;
  full_name: string;
  nik: string | null;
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

export const reportService = {
  /**
   * 1. LAPORAN PEGAWAI (Employee Directory & Assignment Status)
   */
  async generateEmployeeReport(
    filter: ReportFilterOptions,
    isPrivileged = false
  ): Promise<ReportResult> {
    let query = supabase
      .from('employees')
      .select(`
        id,
        employee_code,
        full_name,
        nik,
        bank_name,
        bank_account_no,
        employment_status,
        joined_date,
        institutions (id, name, slug),
        employee_assignments (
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

    if (filter.institutionId) {
      query = query.eq('institution_id', filter.institutionId);
    }
    if (filter.status) {
      query = query.eq('employment_status', filter.status);
    }

    const { data, error } = await query;
    if (error) throw error;

    const list = (data || []) as unknown as RawEmployeeReportRow[];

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
          e.employee_code.toLowerCase().includes(q)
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
      const nikDisplay = isPrivileged && !filter.maskSensitiveData ? emp.nik || '-' : maskNik(emp.nik);
      const accDisplay =
        isPrivileged && !filter.maskSensitiveData
          ? emp.bank_account_no || '-'
          : maskBankAccount(emp.bank_account_no);

      return [
        idx + 1,
        emp.employee_code,
        emp.full_name,
        emp.institutions?.name || '-',
        primary?.units?.divisions?.name || '-',
        primary?.units?.name || '-',
        primary?.positions?.name || '-',
        emp.employment_status || '-',
        emp.joined_date || '-',
        nikDisplay,
        emp.bank_name || '-',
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
    let query = supabase
      .from('employee_documents')
      .select(`
        id,
        category_code,
        title,
        status,
        expires_at,
        created_at,
        admin_notes,
        employees (
          id,
          employee_code,
          full_name,
          institutions (id, name)
        )
      `)
      .order('created_at', { ascending: false });

    if (filter.institutionId) {
      query = query.eq('institution_id', filter.institutionId);
    }
    if (filter.status) {
      query = query.eq('status', filter.status);
    }
    if (filter.startDate) {
      query = query.gte('created_at', filter.startDate);
    }
    if (filter.endDate) {
      query = query.lte('created_at', filter.endDate);
    }

    const { data, error } = await query;
    if (error) throw error;

    let list = (data || []) as unknown as RawDocumentReportRow[];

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
      'Catatan Verifikasi',
    ];

    const rows: (string | number)[][] = list.map((doc, idx) => [
      idx + 1,
      doc.employees?.employee_code || '-',
      doc.employees?.full_name || '-',
      doc.employees?.institutions?.name || '-',
      doc.category_code,
      doc.title,
      doc.status,
      new Date(doc.created_at).toLocaleDateString('id-ID'),
      doc.expires_at || 'Tidak Kadaluarsa',
      doc.admin_notes || '-',
    ]);

    return {
      title: 'Laporan Kepatuhan Dokumen Pegawai',
      headers,
      rows,
      totalCount: rows.length,
    };
  },

  /**
   * 3. LAPORAN KONTRAK KERJA (Employment Contracts & Expiry Radar)
   */
  async generateContractReport(filter: ReportFilterOptions): Promise<ReportResult> {
    let query = supabase
      .from('employment_contracts')
      .select(`
        id,
        contract_number,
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

    if (filter.institutionId) {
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
    if (error) throw error;

    let list = (data || []) as unknown as RawContractReportRow[];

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
        c.employees?.institutions?.name || '-',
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
   * 4. LAPORAN IZIN & CUTI (Leave Requests, Durations & Statuses)
   */
  async generateLeaveReport(filter: ReportFilterOptions): Promise<ReportResult> {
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
          employee_assignments (
            is_primary,
            units (name)
          )
        )
      `)
      .order('created_at', { ascending: false });

    if (filter.institutionId) {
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
    if (error) throw error;

    let list = (data || []) as unknown as RawLeaveReportRow[];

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
        l.employees?.institutions?.name || '-',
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
          bank_name,
          bank_account_no
        )
      `)
      .order('created_at', { ascending: false });

    if (filter.institutionId) {
      query = query.eq('institution_id', filter.institutionId);
    }
    if (filter.periodId) {
      query = query.eq('period_id', filter.periodId);
    }
    if (filter.status) {
      query = query.eq('status', filter.status);
    }

    const { data, error } = await query;
    if (error) throw error;

    let list = (data || []) as unknown as RawPayrollReportRow[];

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
      const accDisplay =
        isPrivileged && !filter.maskSensitiveData
          ? p.employees?.bank_account_no || '-'
          : maskBankAccount(p.employees?.bank_account_no);

      return [
        idx + 1,
        p.paycheck_no,
        p.employees?.employee_code || '-',
        p.employees?.full_name || '-',
        p.institutions?.name || '-',
        p.payroll_periods ? `${p.payroll_periods.hijri_month_name} ${p.payroll_periods.hijri_year} H` : '-',
        p.gross,
        p.deductions,
        p.net,
        p.employees?.bank_name ? `${p.employees.bank_name} (${accDisplay})` : '-',
        p.status,
        new Date(p.published_at).toLocaleDateString('id-ID'),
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
      // Use status filter as action filter for audit
      query = query.eq('action', filter.status);
    }
    if (filter.startDate) {
      query = query.gte('created_at', filter.startDate);
    }
    if (filter.endDate) {
      query = query.lte('created_at', filter.endDate);
    }

    const { data, error } = await query;
    if (error) throw error;

    let list = (data || []) as unknown as RawAuditReportRow[];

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
      new Date(a.created_at).toLocaleString('id-ID'),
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
};
