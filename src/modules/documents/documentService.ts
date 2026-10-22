import { supabase } from '../../lib/supabase';
import type {
  EmployeeDocument,
  DocumentCategory,
  DocumentUploadPayload,
  DocumentVerificationStatus,
} from '../../types/document';
import {
  validateDocumentFile,
  generateStoragePath,
  isDocumentExpiringSoon,
} from '../../utils/documentValidation';

interface RawDocumentRow {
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
  employees?: {
    id: string;
    full_name: string;
    employee_code: string;
  } | null;
  profiles?: {
    id: string;
    full_name: string;
  } | null;
}

export const documentService = {
  /**
   * Get all active document categories
   */
  async getCategories(): Promise<DocumentCategory[]> {
    const { data, error } = await supabase
      .from('document_categories')
      .select('*')
      .order('name');

    if (error) throw error;
    return (data as DocumentCategory[]) || [];
  },

  /**
   * Get documents with joined employee and verifier metadata
   */
  async getDocuments(filter: {
    employeeId?: string;
    institutionId?: string;
    status?: DocumentVerificationStatus;
    categoryCode?: string;
  } = {}): Promise<EmployeeDocument[]> {
    let query = supabase
      .from('employee_documents')
      .select(`
        *,
        employees (
          id,
          full_name,
          employee_code
        ),
        profiles:verified_by (
          id,
          full_name
        )
      `)
      .order('created_at', { ascending: false });

    if (filter.employeeId) {
      query = query.eq('employee_id', filter.employeeId);
    }
    if (filter.institutionId) {
      query = query.eq('institution_id', filter.institutionId);
    }
    if (filter.status) {
      query = query.eq('verification_status', filter.status);
    }
    if (filter.categoryCode) {
      query = query.eq('category_code', filter.categoryCode);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rows = (data as unknown as RawDocumentRow[]) || [];
    return rows.map((row) => {
      const expiry = isDocumentExpiringSoon(row.expires_at, row.expiry_reminder_days);
      return {
        ...row,
        employee: row.employees || undefined,
        verifier: row.profiles || undefined,
        is_expiring_soon: expiry.isExpiring,
        days_until_expiry: expiry.daysRemaining,
      };
    });
  },

  /**
   * Upload file to private Supabase storage and create document record
   */
  async uploadDocument(
    payload: DocumentUploadPayload,
    actorProfileId?: string
  ): Promise<EmployeeDocument> {
    // 1. Client-side MIME and Size check
    const validation = validateDocumentFile(payload.file);
    if (!validation.valid) {
      throw new Error(validation.error || 'File tidak valid.');
    }

    // 2. Generate private storage path
    const storagePath = generateStoragePath(
      payload.institution_id,
      payload.employee_id,
      payload.category_code,
      payload.file.name
    );

    // 3. Upload to private Supabase Storage bucket 'employee-documents'
    const { error: storageError } = await supabase.storage
      .from('employee-documents')
      .upload(storagePath, payload.file, {
        contentType: payload.file.type,
        upsert: false,
      });

    if (storageError) {
      throw new Error(`Gagal mengunggah berkas ke storage: ${storageError.message}`);
    }

    // 4. Insert metadata record in employee_documents
    const insertPayload = {
      employee_id: payload.employee_id,
      institution_id: payload.institution_id,
      category_id: payload.category_id || null,
      category_code: payload.category_code,
      title: payload.title.trim(),
      file_path: storagePath,
      file_name: payload.file.name,
      mime_type: payload.file.type,
      size_bytes: payload.file.size,
      verification_status: 'pending' as DocumentVerificationStatus,
      expires_at: payload.expires_at || null,
      expiry_reminder_days: payload.expiry_reminder_days || 30,
      created_by: actorProfileId || null,
    };

    const { data, error: dbError } = await supabase
      .from('employee_documents')
      .insert([insertPayload])
      .select()
      .single();

    if (dbError) {
      // Cleanup storage file if DB insert fails to avoid orphaned files
      await supabase.storage.from('employee-documents').remove([storagePath]);
      throw dbError;
    }

    return data as EmployeeDocument;
  },

  /**
   * Generate short-lived signed URL for authorized download/preview
   * and log download action in audit trail
   */
  async createSignedUrl(
    filePath: string,
    expiresInSeconds = 60,
    documentId?: string,
    actorProfileId?: string
  ): Promise<string> {
    const { data, error } = await supabase.storage
      .from('employee-documents')
      .createSignedUrl(filePath, expiresInSeconds);

    if (error) {
      throw new Error(`Gagal membuat signed URL: ${error.message}`);
    }

    // Record audit event for document download
    if (documentId && actorProfileId) {
      await supabase.from('audit_logs').insert([
        {
          actor_id: actorProfileId,
          action: 'DOCUMENT_DOWNLOAD',
          entity_type: 'employee_documents',
          entity_id: documentId,
          reason: `Download dokumen via short-lived signed URL (${expiresInSeconds}s)`,
        },
      ]);
    }

    return data.signedUrl;
  },

  /**
   * Verify document (approve verification)
   */
  async verifyDocument(
    documentId: string,
    verifierProfileId: string
  ): Promise<EmployeeDocument> {
    const { data, error } = await supabase
      .from('employee_documents')
      .update({
        verification_status: 'verified',
        verified_by: verifierProfileId,
        verified_at: new Date().toISOString(),
        rejection_reason: null,
      })
      .eq('id', documentId)
      .select()
      .single();

    if (error) throw error;
    return data as EmployeeDocument;
  },

  /**
   * Reject document verification with reason
   */
  async rejectDocument(
    documentId: string,
    verifierProfileId: string,
    reason: string
  ): Promise<EmployeeDocument> {
    if (!reason || reason.trim() === '') {
      throw new Error('Alasan penolakan dokumen wajib diisi.');
    }

    const { data, error } = await supabase
      .from('employee_documents')
      .update({
        verification_status: 'rejected',
        verified_by: verifierProfileId,
        verified_at: new Date().toISOString(),
        rejection_reason: reason.trim(),
      })
      .eq('id', documentId)
      .select()
      .single();

    if (error) throw error;
    return data as EmployeeDocument;
  },

  /**
   * Replace existing document with a new file (re-upload)
   */
  async replaceDocument(
    documentId: string,
    newFile: File,
    institutionId: string,
    employeeId: string,
    categoryCode: string
  ): Promise<EmployeeDocument> {
    // 1. Validate file
    const validation = validateDocumentFile(newFile);
    if (!validation.valid) {
      throw new Error(validation.error || 'File tidak valid.');
    }

    // 2. Upload new file
    const newStoragePath = generateStoragePath(
      institutionId,
      employeeId,
      categoryCode,
      newFile.name
    );

    const { error: storageError } = await supabase.storage
      .from('employee-documents')
      .upload(newStoragePath, newFile, {
        contentType: newFile.type,
      });

    if (storageError) {
      throw new Error(`Gagal mengunggah berkas pengganti: ${storageError.message}`);
    }

    // 3. Update document record, reset verification to pending
    const { data, error: dbError } = await supabase
      .from('employee_documents')
      .update({
        file_path: newStoragePath,
        file_name: newFile.name,
        mime_type: newFile.type,
        size_bytes: newFile.size,
        verification_status: 'pending',
        rejection_reason: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', documentId)
      .select()
      .single();

    if (dbError) throw dbError;
    return data as EmployeeDocument;
  },

  /**
   * Delete document
   */
  async deleteDocument(documentId: string, filePath: string): Promise<void> {
    // Remove from storage
    await supabase.storage.from('employee-documents').remove([filePath]);

    // Delete DB record
    const { error } = await supabase
      .from('employee_documents')
      .delete()
      .eq('id', documentId);

    if (error) throw error;
  },
};
