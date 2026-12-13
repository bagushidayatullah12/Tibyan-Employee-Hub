import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import * as supabaseModule from '../../lib/supabase';
import { resolveLiveEmployeeUuid, isTestEnv, isValidUuid } from '../../utils/uuid';

async function canUseAuthenticatedCloud(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const checker = supabaseModule.hasAuthenticatedSupabaseSession;
    if (typeof checker === 'function') {
      return await checker();
    }
  } catch {
    // Partial test mocks of lib/supabase may omit hasAuthenticatedSupabaseSession
  }
  return true;
}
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
  sanitizeFileName,
} from '../../utils/documentValidation';
import { localDocumentStorage, isDummyDocument } from './localDocumentStorage';
import { getStoredEmployees } from '../employees/initialEmployees';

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
   * Get all active document categories (remote or local fallback)
   */
  async getCategories(): Promise<DocumentCategory[]> {
    if (await canUseAuthenticatedCloud()) {
      try {
        const { data, error } = await supabase
          .from('document_categories')
          .select('*')
          .order('name');

        if (!error && Array.isArray(data) && data.length > 0) {
          return data as DocumentCategory[];
        }
      } catch {
        // Ignore network error and fall back to local categories
      }
    }
    return localDocumentStorage.getCategories();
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
    const localDocs = localDocumentStorage.getDocuments(filter);

    if (!(await canUseAuthenticatedCloud())) {
      return localDocs;
    }

    try {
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
        const targetUuid = await resolveLiveEmployeeUuid(filter.employeeId);
        if (!targetUuid && !isTestEnv()) {
          return localDocs;
        }
        query = query.eq('employee_id', targetUuid || filter.employeeId);
      }
      if (filter.institutionId && isValidUuid(filter.institutionId)) {
        query = query.eq('institution_id', filter.institutionId);
      }
      if (filter.status) {
        query = query.eq('verification_status', filter.status);
      }
      if (filter.categoryCode) {
        query = query.eq('category_code', filter.categoryCode);
      }

      const { data, error } = await query;
      if (error) {
        return localDocs;
      }

      const rows = (data as unknown as RawDocumentRow[]) || [];
      const remoteDocs: EmployeeDocument[] = rows
        .filter((row) => !isDummyDocument(row))
        .map((row) => {
        const expiry = isDocumentExpiringSoon(row.expires_at, row.expiry_reminder_days);
        return {
          ...row,
          employee: row.employees || undefined,
          verifier: row.profiles || undefined,
          is_expiring_soon: expiry.isExpiring,
          days_until_expiry: expiry.daysRemaining,
        };
      });

      // Merge remote and local documents, avoiding duplicate IDs
      const localOnly = localDocs.filter((ld) => !remoteDocs.some((rd) => rd.id === ld.id));
      return [...remoteDocs, ...localOnly].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    } catch {
      return localDocs;
    }
  },

  /**
   * Upload file to Supabase storage and create document record,
   * with seamless offline local storage fallback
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

    // 2. If Supabase is not configured or has no live auth session (e.g. demo mode / offline),
    // save directly to IndexedDB & local storage without network error
    if (!(await canUseAuthenticatedCloud())) {
      return await localDocumentStorage.saveDocument(payload, actorProfileId);
    }

    // 3. When Supabase is configured, attempt upload to Supabase Storage
    try {
      const storagePath = generateStoragePath(
        payload.institution_id,
        payload.employee_id,
        payload.category_code,
        payload.file.name
      );

      const { error: storageError } = await supabase.storage
        .from('employee-documents')
        .upload(storagePath, payload.file, {
          contentType: payload.file.type,
          upsert: false,
        });

      if (storageError) {
        // Catch invalid token, Invalid Compact JWS, 401, or offline errors and fallback
        console.warn(
          'Supabase storage upload error, fallback to local storage:',
          storageError.message
        );
        return await localDocumentStorage.saveDocument(payload, actorProfileId);
      }

      // 4. Insert metadata record in employee_documents
      const resolvedEmpUuid = await resolveLiveEmployeeUuid(payload.employee_id);
      const insertPayload = {
        employee_id: resolvedEmpUuid || payload.employee_id,
        institution_id: payload.institution_id,
        category_id: payload.category_id || null,
        category_code: payload.category_code,
        title: payload.title.trim(),
        file_path: storagePath,
        file_name: sanitizeFileName(payload.file.name),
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
        console.warn('Supabase DB insert error, fallback to local storage:', dbError.message);
        return await localDocumentStorage.saveDocument(payload, actorProfileId);
      }

      // Also cache binary file in IndexedDB for fast offline access
      await localDocumentStorage.saveFile(storagePath, payload.file);

      const result = data as EmployeeDocument;
      const allEmps = getStoredEmployees();
      const matched = allEmps.find((e) => e.id === result.employee_id);
      if (matched) {
        result.employee = {
          id: matched.id,
          full_name: matched.full_name,
          employee_code: matched.employee_code,
        };
      }

      return result;
    } catch (err) {
      console.warn('Supabase upload exception, fallback to local storage:', err);
      return await localDocumentStorage.saveDocument(payload, actorProfileId);
    }
  },

  /**
   * Generate short-lived signed URL or local blob URL for authorized download/preview
   * and log download action in audit trail
   */
  async createSignedUrl(
    filePath: string,
    expiresInSeconds = 60,
    documentId?: string,
    actorProfileId?: string
  ): Promise<string> {
    // 1. Check if the file is cached locally in IndexedDB first
    const localBlob = await localDocumentStorage.getFile(filePath);
    if (localBlob) {
      return await localDocumentStorage.createSignedUrl(filePath);
    }

    // 2. If Supabase is configured with a live auth session, request short-lived signed URL
    if (await canUseAuthenticatedCloud()) {
      try {
        const { data, error } = await supabase.storage
          .from('employee-documents')
          .createSignedUrl(filePath, expiresInSeconds);

        if (!error && data?.signedUrl) {
          if (documentId && actorProfileId) {
            try {
              await supabase.from('audit_logs').insert([
                {
                  actor_id: actorProfileId,
                  action: 'DOCUMENT_DOWNLOAD',
                  entity_type: 'employee_documents',
                  entity_id: documentId,
                  reason: `Download dokumen via short-lived signed URL (${expiresInSeconds}s)`,
                },
              ]);
            } catch {
              // Ignore audit logging error
            }
          }
          return data.signedUrl;
        }
      } catch {
        // Fallback to local
      }
    }

    // 3. Fallback to local signed URL generator
    return await localDocumentStorage.createSignedUrl(filePath);
  },

  /**
   * Verify document (approve verification)
   */
  async verifyDocument(
    documentId: string,
    verifierProfileId: string
  ): Promise<EmployeeDocument> {
    const localUpdated = localDocumentStorage.updateDocument(documentId, {
      verification_status: 'verified',
      verified_by: verifierProfileId,
      verified_at: new Date().toISOString(),
      rejection_reason: null,
    });

    if (await canUseAuthenticatedCloud()) {
      try {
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

        if (!error && data) {
          return data as EmployeeDocument;
        }
      } catch {
        // Ignore Supabase error if local succeeded
      }
    }

    if (localUpdated) {
      return localUpdated;
    }

    throw new Error('Dokumen tidak ditemukan.');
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

    const localUpdated = localDocumentStorage.updateDocument(documentId, {
      verification_status: 'rejected',
      verified_by: verifierProfileId,
      verified_at: new Date().toISOString(),
      rejection_reason: reason.trim(),
    });

    if (await canUseAuthenticatedCloud()) {
      try {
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

        if (!error && data) {
          return data as EmployeeDocument;
        }
      } catch {
        // Ignore Supabase error if local succeeded
      }
    }

    if (localUpdated) {
      return localUpdated;
    }

    throw new Error('Dokumen tidak ditemukan.');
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
    const validation = validateDocumentFile(newFile);
    if (!validation.valid) {
      throw new Error(validation.error || 'File tidak valid.');
    }

    const newStoragePath = generateStoragePath(
      institutionId,
      employeeId,
      categoryCode,
      newFile.name
    );

    // Save locally
    await localDocumentStorage.saveFile(newStoragePath, newFile);
    const localUpdated = localDocumentStorage.updateDocument(documentId, {
      file_path: newStoragePath,
      file_name: sanitizeFileName(newFile.name),
      mime_type: newFile.type,
      size_bytes: newFile.size,
      verification_status: 'pending',
      rejection_reason: null,
      updated_at: new Date().toISOString(),
    });

    if (await canUseAuthenticatedCloud()) {
      try {
        await supabase.storage
          .from('employee-documents')
          .upload(newStoragePath, newFile, {
            contentType: newFile.type,
          });

        const { data, error: dbError } = await supabase
          .from('employee_documents')
          .update({
            file_path: newStoragePath,
            file_name: sanitizeFileName(newFile.name),
            mime_type: newFile.type,
            size_bytes: newFile.size,
            verification_status: 'pending',
            rejection_reason: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', documentId)
          .select()
          .single();

        if (!dbError && data) {
          return data as EmployeeDocument;
        }
      } catch {
        // Fallback to localUpdated
      }
    }

    if (localUpdated) {
      return localUpdated;
    }

    throw new Error('Gagal memperbarui berkas dokumen.');
  },

  /**
   * Delete document
   */
  async deleteDocument(documentId: string, filePath: string): Promise<void> {
    await localDocumentStorage.deleteDocument(documentId, filePath);

    if (await canUseAuthenticatedCloud()) {
      try {
        await supabase.storage.from('employee-documents').remove([filePath]);
        await supabase
          .from('employee_documents')
          .delete()
          .eq('id', documentId);
      } catch {
        // Ignore Supabase error if already deleted locally
      }
    }
  },
};
