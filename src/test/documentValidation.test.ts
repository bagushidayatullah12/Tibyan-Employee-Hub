import { describe, it, expect } from 'vitest';
import {
  validateDocumentFile,
  sanitizeFileName,
  generateStoragePath,
  isDocumentExpiringSoon,
  MAX_DOCUMENT_SIZE_BYTES,
} from '../utils/documentValidation';

describe('Document Validation Utilities', () => {
  describe('validateDocumentFile', () => {
    it('accepts valid PDF file within 5 MB', () => {
      const file = {
        name: 'ijazah_s1_syariah.pdf',
        size: 2 * 1024 * 1024, // 2 MB
        type: 'application/pdf',
      };
      const result = validateDocumentFile(file);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('accepts valid JPEG, PNG, and WEBP image files', () => {
      const jpg = {
        name: 'foto_ktp.jpg',
        size: 1.5 * 1024 * 1024,
        type: 'image/jpeg',
      };
      const png = {
        name: 'scan_kk.png',
        size: 3 * 1024 * 1024,
        type: 'image/png',
      };
      const webp = {
        name: 'kartu_bpjs.webp',
        size: 500 * 1024,
        type: 'image/webp',
      };

      expect(validateDocumentFile(jpg).valid).toBe(true);
      expect(validateDocumentFile(png).valid).toBe(true);
      expect(validateDocumentFile(webp).valid).toBe(true);
    });

    it('rejects files larger than 5 MB', () => {
      const oversized = {
        name: 'scan_dokumen_besar.pdf',
        size: MAX_DOCUMENT_SIZE_BYTES + 1024, // 5 MB + 1 KB
        type: 'application/pdf',
      };
      const result = validateDocumentFile(oversized);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('melebihi batas maksimum 5 MB');
    });

    it('rejects empty (0 bytes) files', () => {
      const empty = {
        name: 'empty.pdf',
        size: 0,
        type: 'application/pdf',
      };
      const result = validateDocumentFile(empty);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('File kosong');
    });

    it('rejects disallowed executable or script file types', () => {
      const exe = {
        name: 'payload.exe',
        size: 1024,
        type: 'application/x-msdownload',
      };
      const html = {
        name: 'evil.html',
        size: 1024,
        type: 'text/html',
      };
      const zip = {
        name: 'arsip.zip',
        size: 2048,
        type: 'application/zip',
      };

      expect(validateDocumentFile(exe).valid).toBe(false);
      expect(validateDocumentFile(html).valid).toBe(false);
      expect(validateDocumentFile(zip).valid).toBe(false);
    });

    it('rejects MIME type mismatch with file extension', () => {
      // Trying to trick parser with php script disguised as pdf
      const spoofed = {
        name: 'shell.php',
        size: 1024,
        type: 'application/pdf',
      };
      const result = validateDocumentFile(spoofed);
      expect(result.valid).toBe(false);
    });
  });

  describe('sanitizeFileName and generateStoragePath', () => {
    it('sanitizes unsafe characters and directory traversal attempts', () => {
      const malicious = '../../etc/passwd..document#123!.pdf';
      const clean = sanitizeFileName(malicious);
      expect(clean).not.toContain('..');
      expect(clean).not.toContain('/');
      expect(clean).not.toContain('#');
      expect(clean).not.toContain('!');
    });

    it('generates consistent storage path format: institution_id/employee_id/category/timestamp_filename', () => {
      const instId = 'inst-ikhwan-01';
      const empId = 'emp-ustadz-01';
      const catCode = 'ijazah';
      const fileName = 'ijazah sarjana.pdf';

      const path = generateStoragePath(instId, empId, catCode, fileName);
      expect(path.startsWith('inst-ikhwan-01/emp-ustadz-01/ijazah/')).toBe(true);
      expect(path.endsWith('.pdf')).toBe(true);
      expect(path).not.toContain(' ');
    });
  });

  describe('isDocumentExpiringSoon', () => {
    const fixedToday = new Date('2026-10-22T00:00:00Z');

    it('returns not expiring when document has no expiry date', () => {
      const res = isDocumentExpiringSoon(null, 30, fixedToday);
      expect(res.isExpiring).toBe(false);
      expect(res.daysRemaining).toBeNull();
    });

    it('detects documents expiring in less than configured reminder days', () => {
      // Expiry on 2026-11-05 (14 days remaining)
      const res = isDocumentExpiringSoon('2026-11-05T00:00:00Z', 30, fixedToday);
      expect(res.isExpiring).toBe(true);
      expect(res.isExpired).toBe(false);
      expect(res.daysRemaining).toBe(14);
    });

    it('detects already expired documents', () => {
      // Expiry on 2026-10-10 (-12 days)
      const res = isDocumentExpiringSoon('2026-10-10T00:00:00Z', 30, fixedToday);
      expect(res.isExpiring).toBe(true);
      expect(res.isExpired).toBe(true);
      expect(res.daysRemaining).toBeLessThan(0);
    });

    it('considers documents beyond reminder threshold as safe', () => {
      // Expiry on 2027-05-01 (> 180 days)
      const res = isDocumentExpiringSoon('2027-05-01T00:00:00Z', 30, fixedToday);
      expect(res.isExpiring).toBe(false);
      expect(res.isExpired).toBe(false);
      expect(res.daysRemaining).toBeGreaterThan(30);
    });
  });
});
