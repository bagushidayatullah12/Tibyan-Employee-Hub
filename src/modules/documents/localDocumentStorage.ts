import type {
  EmployeeDocument,
  DocumentCategory,
  DocumentUploadPayload,
  DocumentVerificationStatus,
} from '../../types/document';
import {
  sanitizeFileName,
  generateStoragePath,
  isDocumentExpiringSoon,
} from '../../utils/documentValidation';
import { getStoredEmployees } from '../employees/initialEmployees';

export const LOCAL_DOCS_STORAGE_KEY = 'tibyan_stored_documents_v2';
const IDB_DATABASE_NAME = 'tibyan_documents_db';
const IDB_STORE_NAME = 'files';

const DUMMY_FILE_NAMES = new Set(['ktp_abdullah.pdf', 'ijazah_s1.pdf', 'syahadah_30juz.pdf']);
const DUMMY_DOC_IDS = new Set([
  'eeeeee01-0000-0000-0000-000000000001',
  'eeeeee02-0000-0000-0000-000000000002',
  'eeeeee03-0000-0000-0000-000000000003',
]);

/**
 * Filter out legacy/sample dummy document fixtures so system starts empty by default
 */
export function isDummyDocument(doc: Partial<EmployeeDocument>): boolean {
  if (doc.id && (DUMMY_DOC_IDS.has(doc.id) || doc.id.startsWith('eeeeee') || doc.id.startsWith('doc-dummy-'))) {
    return true;
  }
  if (doc.file_name && DUMMY_FILE_NAMES.has(doc.file_name.toLowerCase())) {
    return true;
  }
  if (doc.file_path && (
    doc.file_path.includes('ktp_abdullah.pdf') ||
    doc.file_path.includes('ijazah_s1.pdf') ||
    doc.file_path.includes('syahadah_30juz.pdf')
  )) {
    return true;
  }
  if (doc.title && (
    doc.title.includes('KTP Abdullah Halim') ||
    doc.title.includes('Ijazah S1 UIN Syarif Hidayatullah') ||
    doc.title.includes('Syahadah Tahfizh 30 Juz')
  )) {
    return true;
  }
  return false;
}

export const DEFAULT_DOCUMENT_CATEGORIES: DocumentCategory[] = [
  {
    id: 'cat-1',
    code: 'ktp_kk',
    name: 'KTP & Kartu Keluarga',
    is_required: true,
    has_expiry: false,
    default_expiry_reminder_days: 0,
    allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    max_size_bytes: 5242880,
  },
  {
    id: 'cat-2',
    code: 'ijazah',
    name: 'Ijazah & Transkrip',
    is_required: true,
    has_expiry: false,
    default_expiry_reminder_days: 0,
    allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    max_size_bytes: 5242880,
  },
  {
    id: 'cat-3',
    code: 'sertifikat_syahadah',
    name: 'Sertifikat & Syahadah',
    is_required: false,
    has_expiry: false,
    default_expiry_reminder_days: 0,
    allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    max_size_bytes: 5242880,
  },
  {
    id: 'cat-4',
    code: 'sk_pengangkatan',
    name: 'Surat Keputusan (SK)',
    is_required: false,
    has_expiry: true,
    default_expiry_reminder_days: 30,
    allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    max_size_bytes: 5242880,
  },
  {
    id: 'cat-5',
    code: 'surat_sehat',
    name: 'Surat Keterangan Sehat',
    is_required: false,
    has_expiry: true,
    default_expiry_reminder_days: 30,
    allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    max_size_bytes: 5242880,
  },
  {
    id: 'cat-6',
    code: 'kontrak_kerja',
    name: 'Kontrak Kerja',
    is_required: false,
    has_expiry: true,
    default_expiry_reminder_days: 90,
    allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    max_size_bytes: 5242880,
  },
];

// In-memory binary cache to ensure fast sync operations and fallback if IndexedDB is unavailable
const memoryBlobCache = new Map<string, Blob>();

/**
 * Open or initialize IndexedDB for binary document storage
 */
function openDocumentDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_DATABASE_NAME, 1);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: 'filePath' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export const localDocumentStorage = {
  /**
   * Save a binary file (Blob / File) into IndexedDB and memory cache
   */
  async saveFile(filePath: string, file: Blob | File): Promise<void> {
    memoryBlobCache.set(filePath, file);

    const db = await openDocumentDB();
    if (!db) return;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
        const store = tx.objectStore(IDB_STORE_NAME);
        store.put({
          filePath,
          blob: file,
          name: file instanceof File ? file.name : 'document',
          type: file.type,
          size: file.size,
          updatedAt: new Date().toISOString(),
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },

  /**
   * Retrieve binary file from memory cache or IndexedDB
   */
  async getFile(filePath: string): Promise<Blob | null> {
    if (memoryBlobCache.has(filePath)) {
      return memoryBlobCache.get(filePath) || null;
    }

    const db = await openDocumentDB();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_NAME, 'readonly');
        const store = tx.objectStore(IDB_STORE_NAME);
        const req = store.get(filePath);

        req.onsuccess = () => {
          if (req.result && req.result.blob) {
            const blob = req.result.blob as Blob;
            memoryBlobCache.set(filePath, blob);
            resolve(blob);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },

  /**
   * Delete binary file from IndexedDB and memory cache
   */
  async deleteFile(filePath: string): Promise<void> {
    memoryBlobCache.delete(filePath);

    const db = await openDocumentDB();
    if (!db) return;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
        const store = tx.objectStore(IDB_STORE_NAME);
        store.delete(filePath);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },

  /**
   * Retrieve active document categories
   */
  getCategories(): DocumentCategory[] {
    return DEFAULT_DOCUMENT_CATEGORIES;
  },

  /**
   * Get all stored documents from localStorage, with joined employee metadata
   */
  getDocuments(filter: {
    employeeId?: string;
    institutionId?: string;
    status?: DocumentVerificationStatus;
    categoryCode?: string;
  } = {}): EmployeeDocument[] {
    let list: EmployeeDocument[] = [];

    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(LOCAL_DOCS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const clean = parsed.filter((item) => !isDummyDocument(item));
            if (clean.length !== parsed.length) {
              this.persistDocuments(clean);
            }
            list = clean;
          }
        }
      } catch {
        list = [];
      }
    }

    const allEmployees = getStoredEmployees();

    // Map and enrich with employee details & expiry calculation
    const enriched = list.map((doc) => {
      const expiry = isDocumentExpiringSoon(doc.expires_at, doc.expiry_reminder_days);
      const matchedEmp = allEmployees.find((e) => e.id === doc.employee_id);

      return {
        ...doc,
        employee: doc.employee || (matchedEmp ? {
          id: matchedEmp.id,
          full_name: matchedEmp.full_name,
          employee_code: matchedEmp.employee_code,
        } : undefined),
        is_expiring_soon: expiry.isExpiring,
        days_until_expiry: expiry.daysRemaining,
      };
    });

    return enriched.filter((doc) => {
      if (filter.employeeId && doc.employee_id !== filter.employeeId) {
        return false;
      }
      if (filter.institutionId && doc.institution_id !== filter.institutionId) {
        return false;
      }
      if (filter.status && doc.verification_status !== filter.status) {
        return false;
      }
      if (filter.categoryCode && doc.category_code !== filter.categoryCode) {
        return false;
      }
      return true;
    }).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  /**
   * Save newly uploaded document record into local metadata store
   */
  async saveDocument(
    payload: DocumentUploadPayload,
    actorProfileId?: string
  ): Promise<EmployeeDocument> {
    const storagePath = generateStoragePath(
      payload.institution_id,
      payload.employee_id,
      payload.category_code,
      payload.file.name
    );

    // 1. Save binary file into IndexedDB
    await this.saveFile(storagePath, payload.file);

    // 2. Resolve employee metadata
    const allEmployees = getStoredEmployees();
    const matchedEmp = allEmployees.find((e) => e.id === payload.employee_id);

    const nowIso = new Date().toISOString();
    const newDoc: EmployeeDocument = {
      id: `doc-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      employee_id: payload.employee_id,
      institution_id: payload.institution_id,
      category_id: payload.category_id || null,
      category_code: payload.category_code,
      title: payload.title.trim(),
      file_path: storagePath,
      file_name: sanitizeFileName(payload.file.name),
      mime_type: payload.file.type,
      size_bytes: payload.file.size,
      verification_status: 'pending',
      expires_at: payload.expires_at || null,
      expiry_reminder_days: payload.expiry_reminder_days || 30,
      is_latest: true,
      created_by: actorProfileId || null,
      created_at: nowIso,
      updated_at: nowIso,
      employee: matchedEmp ? {
        id: matchedEmp.id,
        full_name: matchedEmp.full_name,
        employee_code: matchedEmp.employee_code,
      } : undefined,
    };

    const current = this.getDocuments();
    const updated = [newDoc, ...current];
    this.persistDocuments(updated);

    return newDoc;
  },

  /**
   * Update an existing document record
   */
  updateDocument(
    documentId: string,
    updates: Partial<EmployeeDocument>
  ): EmployeeDocument | null {
    const current = this.getDocuments();
    let updatedDoc: EmployeeDocument | null = null;

    const newList = current.map((doc) => {
      if (doc.id === documentId) {
        updatedDoc = {
          ...doc,
          ...updates,
          updated_at: new Date().toISOString(),
        };
        return updatedDoc;
      }
      return doc;
    });

    if (updatedDoc) {
      this.persistDocuments(newList);
    }

    return updatedDoc;
  },

  /**
   * Delete a document and its stored file
   */
  async deleteDocument(documentId: string, filePath?: string): Promise<void> {
    const current = this.getDocuments();
    const docToDelete = current.find((d) => d.id === documentId);
    const path = filePath || docToDelete?.file_path;

    if (path) {
      await this.deleteFile(path);
    }

    const filtered = current.filter((d) => d.id !== documentId);
    this.persistDocuments(filtered);
  },

  /**
   * Generate an accessible signed/blob URL for local viewing
   */
  async createSignedUrl(filePath: string): Promise<string> {
    const blob = await this.getFile(filePath);
    if (blob) {
      if (typeof window !== 'undefined' && window.URL && window.URL.createObjectURL) {
        return window.URL.createObjectURL(blob);
      }
    }
    // Return a safe placeholder data URI if no blob exists
    return `data:text/plain;charset=utf-8,Berkas dokumen (${encodeURIComponent(filePath)})`;
  },

  /**
   * Persist list of documents to localStorage
   */
  persistDocuments(docs: EmployeeDocument[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(LOCAL_DOCS_STORAGE_KEY, JSON.stringify(docs));
    } catch {
      // Ignore storage write error
    }
  },
};
