import * as XLSX from 'xlsx';
import { createTabularReportPdf } from '@/utils/pdfGenerator';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { sanitizeCsvFormula } from '../../utils/security';

/**
 * Masks sensitive Indonesian NIK (Nomor Induk Kependudukan - 16 digits)
 * Example: 3201012345670001 -> 3201**********01
 */
export function maskNik(nik?: string | null): string {
  if (!nik) return '-';
  const clean = String(nik).trim();
  if (clean.length < 8) return '****';
  const prefix = clean.slice(0, 4);
  const suffix = clean.slice(-2);
  const maskedLength = Math.max(0, clean.length - 6);
  return `${prefix}${'*'.repeat(maskedLength)}${suffix}`;
}

/**
 * Masks bank account number
 * Example: 7123456789 -> ****-****-6789
 */
export function maskBankAccount(accountNo?: string | null): string {
  if (!accountNo) return '-';
  const clean = String(accountNo).trim();
  if (clean.length <= 4) return '****';
  const suffix = clean.slice(-4);
  return `****-****-${suffix}`;
}

/**
 * Generates official Excel (.xlsx) file buffer from headers and data rows
 * Sanitizes formula injection while preserving clean numbers and dates
 */
export function exportToExcel(
  sheetTitle: string,
  headers: string[],
  dataRows: (string | number)[][]
): Uint8Array {
  const wb = XLSX.utils.book_new();

  // Sanitize headers and any cell strings starting with dangerous formula triggers (=, +, -, @)
  const sanitizedHeaders = headers.map((header) => sanitizeCsvFormula(header));
  const sanitizedRows = dataRows.map((row) =>
    row.map((cell) => (typeof cell === 'string' ? sanitizeCsvFormula(cell) : cell))
  );

  // Combine headers and rows
  const aoaData = [sanitizedHeaders, ...sanitizedRows];
  const ws = XLSX.utils.aoa_to_sheet(aoaData);

  // Auto-estimate column widths based on maximum character length
  const colWidths = headers.map((header, colIdx) => {
    let maxLen = header.length;
    dataRows.forEach((row) => {
      const cellVal = row[colIdx];
      if (cellVal !== undefined && cellVal !== null) {
        maxLen = Math.max(maxLen, String(cellVal).length);
      }
    });
    return { wch: Math.min(50, Math.max(12, maxLen + 2)) };
  });

  ws['!cols'] = colWidths;

  const cleanSheetName = sheetTitle.slice(0, 31).replace(/[:\\/?*[\]]/g, '');
  XLSX.utils.book_append_sheet(wb, ws, cleanSheetName || 'Laporan');

  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Uint8Array(buffer);
}

/**
 * Generates RFC 4180 compliant CSV string with UTF-8 BOM for perfect Excel compatibility
 * Immunized against Formula Injection (CWE-1236)
 */
export function exportToCsv(
  headers: string[],
  dataRows: (string | number)[][]
): string {
  const escapeCell = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return '';
    // Prepend single quote if string starts with formula trigger (=, +, -, @, \t, \r)
    const str = typeof val === 'string' ? sanitizeCsvFormula(val) : String(val);
    // If contains quote, comma, or newline, escape and quote
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [];

  // Header line
  lines.push(headers.map(escapeCell).join(','));

  // Data lines
  dataRows.forEach((row) => {
    lines.push(row.map(escapeCell).join(','));
  });

  // \uFEFF is UTF-8 Byte Order Mark for Excel
  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Exports multi-page official A4 PDF document bytes for reports.
 */
export function exportToPdf(
  reportTitle: string,
  headers: string[],
  dataRows: (string | number)[][],
  subtitle?: string
): Uint8Array {
  return createTabularReportPdf({
    title: reportTitle,
    subtitle,
    headers,
    rows: dataRows,
  });
}

/**
 * Triggers native browser download (or Android APK FileProvider save & open intent) for generated files.
 */
export function triggerBrowserDownload(
  content: Uint8Array | string,
  fileName: string,
  mimeType: string
): void {
  if (capacitorPushBridge.saveAndOpenNativeDocument(content, fileName, mimeType)) {
    return;
  }

  const blob =
    content instanceof Uint8Array
      ? new Blob([content.buffer as ArrayBuffer], { type: mimeType })
      : new Blob([content], { type: `${mimeType};charset=utf-8` });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
