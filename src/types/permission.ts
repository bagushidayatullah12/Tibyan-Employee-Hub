/**
 * Tipe Data dan Kontrak Modul Izin Kerja Pegawai
 * Pondok Pesantren At-Tibyan
 *
 * 4 Jenis Izin Resmi & Matriks Otorisasi:
 * 1. Izin Meninggalkan Kantor (leave_office) -> Butuh approval Kepala Divisi saja.
 * 2. Izin Meninggalkan Komplek Pesantren (leave_campus) -> Butuh approval Kepala Divisi dan Admin HR.
 *    (Didukung opsi izin tidak presensi fingerprint Solution P208).
 * 3. Izin Tidak Presensi Fingerprint (skip_fingerprint) -> Butuh approval Admin HR saja.
 * 4. Izin Terlambat Presensi Fingerprint (late_fingerprint) -> Butuh approval Admin HR saja.
 */

export type PermissionTypeCode =
  | 'leave_office'
  | 'leave_campus'
  | 'skip_fingerprint'
  | 'late_fingerprint';

export type PermissionStatus =
  | 'pending'
  | 'pending_hr' // Kadiv has approved, waiting for HR
  | 'pending_kadiv' // HR has approved, waiting for Kadiv
  | 'approved'
  | 'rejected'
  | 'cancelled';

export type ApproverRequirement = 'kadiv_only' | 'kadiv_and_hr' | 'hr_only';

export interface PermissionTypeMetadata {
  code: PermissionTypeCode;
  labelId: string;
  labelAr: string;
  shortLabel: string;
  descriptionId: string;
  iconName: string;
  badgeColor: string;
  requiresTimeRange: boolean; // e.g. start_time & end_time
  requiresArrivalTime?: boolean; // for late fingerprint
  approverRequirement: ApproverRequirement;
  approverLabel: string;
}

export const PERMISSION_TYPES_METADATA: Record<PermissionTypeCode, PermissionTypeMetadata> = {
  leave_office: {
    code: 'leave_office',
    labelId: 'Izin Meninggalkan Kantor',
    labelAr: 'إذن مغادرة المكتب',
    shortLabel: 'Keluar Kantor',
    descriptionId: 'Izin keluar area kantor pada jam kerja untuk urusan kedinasan atau keperluan mendesak.',
    iconName: 'Building2',
    badgeColor: 'border-border-subtle text-text-primary bg-transparent',
    requiresTimeRange: true,
    approverRequirement: 'kadiv_only',
    approverLabel: 'Kepala Divisi Saja',
  },
  leave_campus: {
    code: 'leave_campus',
    labelId: 'Izin Meninggalkan Komplek Pesantren',
    labelAr: 'إذن مغادرة مجمع المعهد',
    shortLabel: 'Keluar Komplek',
    descriptionId: 'Izin keluar dari komplek ponpes bagi ustadz/asatidzah/musyrif mukim atau piket.',
    iconName: 'School',
    badgeColor: 'border-border-subtle text-text-primary bg-transparent',
    requiresTimeRange: true,
    approverRequirement: 'kadiv_and_hr',
    approverLabel: 'Kepala Divisi & Admin HR',
  },
  skip_fingerprint: {
    code: 'skip_fingerprint',
    labelId: 'Izin Tidak Presensi Fingerprint',
    labelAr: 'إذن عدم تسجيل بصمة الحضور',
    shortLabel: 'Tidak Fingerprint',
    descriptionId: 'Izin dispensasi tidak dapat melakukan presensi mesin karena tugas luar atau dispensasi resmi.',
    iconName: 'Fingerprint',
    badgeColor: 'border-border-subtle text-text-primary bg-transparent',
    requiresTimeRange: false,
    approverRequirement: 'hr_only',
    approverLabel: 'Admin HR Saja',
  },
  late_fingerprint: {
    code: 'late_fingerprint',
    labelId: 'Izin Terlambat Presensi Fingerprint',
    labelAr: 'إذن التأخر عن تسجيل البصمة',
    shortLabel: 'Terlambat Presensi',
    descriptionId: 'Izin keterlambatan presensi pagi karena kendala perjalanan atau tugas kedinasan mendadak.',
    iconName: 'ClockAlert',
    badgeColor: 'border-border-subtle text-text-primary bg-transparent',
    requiresTimeRange: false,
    requiresArrivalTime: true,
    approverRequirement: 'hr_only',
    approverLabel: 'Admin HR Saja',
  },
};

export interface PermissionRequest {
  id: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  institution_id: string;
  institution_name?: string;
  division_id: string;
  division_name: string;
  unit_id?: string;
  unit_name?: string;
  position_name?: string;
  permission_type: PermissionTypeCode;
  date: string; // YYYY-MM-DD
  start_time?: string | null; // HH:mm
  end_time?: string | null; // HH:mm
  reason: string;
  status: PermissionStatus;

  // Opsi dispensasi fingerprint untuk izin keluar komplek pesantren
  also_skip_fingerprint?: boolean;

  // Final/Summary Approver
  approver_id?: string | null;
  approver_name?: string | null;
  approver_role?: string | null;
  approver_division_id?: string | null;
  approver_notes?: string | null;
  action_at?: string | null;

  // Persetujuan Berjenjang (Kepala Divisi & Admin HR)
  kadiv_approver_id?: string | null;
  kadiv_approver_name?: string | null;
  kadiv_action_at?: string | null;
  kadiv_notes?: string | null;
  kadiv_status?: 'pending' | 'approved' | 'rejected' | null;

  hr_approver_id?: string | null;
  hr_approver_name?: string | null;
  hr_action_at?: string | null;
  hr_notes?: string | null;
  hr_status?: 'pending' | 'approved' | 'rejected' | null;

  created_at: string;
  updated_at: string;
}

export interface CreatePermissionPayload {
  employee_id: string;
  employee_code: string;
  employee_name: string;
  institution_id: string;
  institution_name?: string;
  division_id: string;
  division_name: string;
  unit_id?: string;
  unit_name?: string;
  position_name?: string;
  permission_type: PermissionTypeCode;
  date: string;
  start_time?: string | null;
  end_time?: string | null;
  reason: string;
  also_skip_fingerprint?: boolean;
}

export interface ApprovalPermissionPayload {
  request_id: string;
  decision: 'approved' | 'rejected';
  approver_id: string;
  approver_name: string;
  approver_role: string;
  approver_division_id?: string;
  notes?: string;
}
