export type VerifiableDocType = 'paycheck' | 'letter';

export type VerificationStatus =
  | 'valid'
  | 'cancelled'
  | 'expired'
  | 'revoked'
  | 'pending'
  | 'draft'
  | 'hash_mismatch'
  | 'not_found';

export type OfficialLetterType =
  | 'sk_aktif'
  | 'sk_tugas'
  | 'sk_pengangkatan'
  | 'sk_mutasi'
  | 'sk_selesai_tugas'
  | 'surat_rekomendasi';

export type OfficialLetterStatus =
  | 'requested'
  | 'issued'
  | 'rejected'
  | 'revoked'
  | 'expired';

export interface OfficialLetterRecord {
  id: string;
  institution_id: string;
  institution_name?: string;
  employee_id: string;
  employee_name?: string;
  employee_code?: string;
  employee_nip?: string | null;
  position_title?: string;
  unit_name?: string;
  letter_no: string;
  letter_type: OfficialLetterType;
  title: string;
  purpose: string;
  period_label: string;
  status: OfficialLetterStatus;
  verification_hash: string;
  signer_name?: string | null;
  signer_title?: string | null;
  notes?: string | null;
  rejection_reason?: string | null;
  requested_by?: string | null;
  issued_by?: string | null;
  issued_at?: string | null;
  valid_until?: string | null;
  revoked_by?: string | null;
  revoked_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentVerificationResult {
  found: boolean;
  status: VerificationStatus;
  doc_type: VerifiableDocType;
  doc_no: string;
  letter_type?: OfficialLetterType;
  title?: string;
  holder_initials?: string;
  institution_name?: string;
  period_label?: string;
  signer_name?: string | null;
  signer_title?: string | null;
  issued_at?: string | null;
  valid_until?: string | null;
  hash_verified?: boolean;
  message: string;
}

export interface RequestOfficialLetterInput {
  employee_id: string;
  institution_id: string;
  employee_name?: string;
  employee_code?: string;
  employee_nip?: string | null;
  position_title?: string;
  unit_name?: string;
  letter_type: OfficialLetterType;
  purpose: string;
  period_label?: string;
  notes?: string;
}

export interface IssueOfficialLetterInput {
  employee_id: string;
  institution_id: string;
  employee_name?: string;
  employee_code?: string;
  employee_nip?: string | null;
  position_title?: string;
  unit_name?: string;
  letter_type: OfficialLetterType;
  title?: string;
  purpose: string;
  period_label?: string;
  signer_name: string;
  signer_title: string;
  valid_until?: string | null;
  notes?: string;
  actor_employee_id?: string | null;
  actor_role?: string | null;
}
