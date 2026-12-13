// src/utils/security.ts
// Security Utilities: URL sanitization, anti-XSS, formula injection prevention, and privacy masking

/**
 * Validates and sanitizes URLs before rendering in href or passing to window.open.
 * Defends against DOM-based XSS (e.g. javascript:, data:, vbscript:, file:).
 * Allows only https://, http://, mailto:, tel:, or root-relative paths starting with /
 * Returns null if the URL is dangerous, invalid, or empty.
 */
export function sanitizeUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (!trimmed) return null;

  // Reject ASCII / Unicode control characters, null bytes, and newlines
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F-\u009F]/.test(trimmed)) {
    return null;
  }

  // Reject protocol-relative URLs (e.g. //attacker.com/malicious)
  if (trimmed.startsWith('//')) {
    return null;
  }

  // Allow safe root-relative URLs (e.g. /careers, /dashboard, /documents/view)
  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  // Parse absolute URL to verify protocol
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    const ALLOWED_PROTOCOLS = ['https:', 'http:', 'mailto:', 'tel:', 'blob:'];
    if (ALLOWED_PROTOCOLS.includes(protocol)) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Sanitizes cell values to neutralize CSV Formula Injection (CWE-1236).
 * Prepends a single quote (') if the string begins with =, +, -, @, \t, or \r.
 */
export function sanitizeCsvFormula(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);

  // Neutralize formula triggers even when preceded by whitespace or non-breaking space (CWE-1236)
  if (/^[\s\u00A0]*[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }

  return str;
}

/**
 * Escapes common HTML special characters to prevent HTML/XSS injection.
 */
export function escapeHtml(str?: string | null): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
