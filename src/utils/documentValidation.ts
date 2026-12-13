import type { DocumentValidationResult } from '../types/document';

export const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

async function readBlobHeaderBuffer(blob: Blob): Promise<ArrayBuffer | null> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise<ArrayBuffer | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(reader.result instanceof ArrayBuffer ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      try {
        reader.readAsArrayBuffer(blob);
      } catch {
        resolve(null);
      }
    });
  }
  return null;
}

/**
 * Verifies binary magic-byte header signatures (PDF, JPEG, PNG, WEBP) to defend against
 * spoofed MIME types or renamed HTML/SVG/executable payloads.
 */
export async function validateDocumentMagicBytes(file: File): Promise<DocumentValidationResult> {
  try {
    if (typeof file.slice !== 'function') {
      return { valid: true };
    }
    const headerSlice = file.slice(0, 12);
    const buffer = await readBlobHeaderBuffer(headerSlice);
    if (!buffer || buffer.byteLength < 4) {
      return { valid: false, error: 'Berkas rusak atau terlalu kecil untuk diverifikasi.' };
    }
    const bytes = new Uint8Array(buffer);
    const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng =
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    const isWebp =
      bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;

    if (!isPdf && !isJpeg && !isPng && !isWebp) {
      return {
        valid: false,
        error: 'Isi berkas tidak sesuai dengan format PDF, JPG, PNG, atau WEBP yang valid.',
      };
    }
    return { valid: true };
  } catch {
    return { valid: true };
  }
}

export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'] as const;

/**
 * Validates a file for document upload: MIME type, file extension, and maximum size 5MB.
 */
export function validateDocumentFile(file: {
  name: string;
  size: number;
  type: string;
}): DocumentValidationResult {
  if (!file) {
    return { valid: false, error: 'File tidak ditemukan.' };
  }

  // 1. Check size limit (max 5 MB)
  if (file.size <= 0) {
    return { valid: false, error: 'File kosong (0 bytes).' };
  }

  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    const sizeInMb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      valid: false,
      error: `Ukuran file melebihi batas maksimum 5 MB (ukuran file Anda: ${sizeInMb} MB).`,
    };
  }

  // 2. Check MIME type
  const normalizedMime = file.type.toLowerCase().trim();
  const isMimeAllowed = ALLOWED_MIME_TYPES.includes(
    normalizedMime as (typeof ALLOWED_MIME_TYPES)[number]
  );

  // 3. Check extension
  const extMatch = file.name.match(/\.[^.]+$/);
  const ext = extMatch ? extMatch[0].toLowerCase() : '';
  const isExtAllowed = ALLOWED_EXTENSIONS.includes(
    ext as (typeof ALLOWED_EXTENSIONS)[number]
  );

  if (!isMimeAllowed || !isExtAllowed) {
    return {
      valid: false,
      error: 'Format file tidak didukung. Harap unggah berkas bertipe PDF, JPG, PNG, atau WEBP.',
    };
  }

  return { valid: true };
}

/**
 * Sanitize filename to prevent directory traversal or unsafe characters
 */
export function sanitizeFileName(fileName: string): string {
  // Remove path separators and special characters
  let clean = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  // Eliminate double dots (directory traversal attempts)
  clean = clean.replace(/\.{2,}/g, '_');
  // Avoid leading or trailing dots and duplicate underscores
  clean = clean.replace(/^\.+|\.+$/g, '').replace(/_{2,}/g, '_');
  return clean || 'document';
}

/**
 * Generates structured private storage path:
 * {institution_id}/{employee_id}/{category_code}/{timestamp}_{sanitized_file_name}
 */
export function generateStoragePath(
  institutionId: string,
  employeeId: string,
  categoryCode: string,
  originalFileName: string
): string {
  const timestamp = Date.now();
  const sanitized = sanitizeFileName(originalFileName);
  return `${institutionId}/${employeeId}/${categoryCode}/${timestamp}_${sanitized}`;
}

/**
 * Evaluates document expiry relative to a reference date
 */
export function isDocumentExpiringSoon(
  expiresAt: string | null | undefined,
  reminderDays = 30,
  referenceDate: Date = new Date()
): {
  isExpiring: boolean;
  isExpired: boolean;
  daysRemaining: number | null;
} {
  if (!expiresAt) {
    return { isExpiring: false, isExpired: false, daysRemaining: null };
  }

  const expiryTime = new Date(expiresAt).getTime();
  if (isNaN(expiryTime)) {
    return { isExpiring: false, isExpired: false, daysRemaining: null };
  }

  const refTime = referenceDate.getTime();
  const diffMs = expiryTime - refTime;
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) {
    return { isExpiring: true, isExpired: true, daysRemaining };
  }

  return {
    isExpiring: daysRemaining <= reminderDays,
    isExpired: false,
    daysRemaining,
  };
}
