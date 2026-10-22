export type DocumentVerificationStatus = 'pending' | 'verified' | 'rejected' | 'expired';

export interface DocumentCategory {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  is_required: boolean;
  has_expiry: boolean;
  default_expiry_reminder_days: number;
  allowed_mime_types: string[];
  max_size_bytes: number;
  created_at?: string;
  updated_at?: string;
}

export interface EmployeeDocument {
  id: string;
  employee_id: string;
  institution_id: string;
  category_id?: string | null;
  category_code: string;
  title: string;
  file_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  verification_status: DocumentVerificationStatus;
  verified_by?: string | null;
  verified_at?: string | null;
  rejection_reason?: string | null;
  expires_at?: string | null;
  expiry_reminder_days: number;
  is_latest: boolean;
  metadata?: Record<string, unknown>;
  created_by?: string | null;
  created_at: string;
  updated_at: string;

  // Joined / computed fields
  employee?: {
    id: string;
    full_name: string;
    employee_code: string;
  };
  verifier?: {
    id: string;
    full_name: string;
  };
  signed_url?: string;
  is_expiring_soon?: boolean;
  days_until_expiry?: number | null;
}

export interface DocumentUploadPayload {
  employee_id: string;
  institution_id: string;
  category_code: string;
  category_id?: string;
  title: string;
  file: File;
  expires_at?: string | null;
  expiry_reminder_days?: number;
}

export interface DocumentVerificationAction {
  document_id: string;
  action: 'verify' | 'reject';
  rejection_reason?: string;
}

export interface DocumentValidationResult {
  valid: boolean;
  error?: string;
}
