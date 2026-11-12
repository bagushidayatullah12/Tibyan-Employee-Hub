// src/utils/employeeNameFormat.ts
// Centralized, pure, and anti-duplication formatting utility for employee names with academic and honorific titles

export interface EmployeeNameLike {
  full_name?: string | null;
  name?: string | null;
  title_prefix?: string | null;
  title_suffix?: string | null;
}

/**
 * Normalizes title string for duplicate checking (strips dots, commas, spaces and lowercases).
 * Example: 'S.Pd.I' -> 'spdi', 'M.Sos.' -> 'msos'
 */
function cleanTitleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Formats an employee's full name with title prefix (gelar depan) and title suffix (gelar belakang).
 * Guaranteed to be idempotent and prevents duplicated titles (e.g. if the seed database
 * already had titles included in full_name or if user stored titles separately).
 *
 * Examples:
 * - { full_name: 'SUHENDRI', title_suffix: 'S.Pd.I, M.Sos.' } -> 'SUHENDRI, S.Pd.I, M.Sos.'
 * - { full_name: 'SUHENDRI, S.Pd.I, M.Sos.', title_suffix: 'S.Pd.I, M.Sos.' } -> 'SUHENDRI, S.Pd.I, M.Sos.'
 * - { full_name: 'FAISAL', title_prefix: 'Ust.', title_suffix: 'M.Pd.' } -> 'Ust. FAISAL, M.Pd.'
 */
export function formatEmployeeNameWithTitles(
  emp: EmployeeNameLike | null | undefined,
  fallback = '-'
): string {
  if (!emp) return fallback;

  const rawName = (emp.full_name || emp.name || '').trim();
  if (!rawName) return fallback;

  const prefix = (emp.title_prefix || '').trim();
  const suffix = (emp.title_suffix || '').trim();

  let formatted = rawName;

  // 1. Handle Prefix (e.g. 'Ust.', 'Dr.', 'Prof.')
  if (prefix) {
    const cleanPrefix = cleanTitleKey(prefix);
    const firstWord = rawName.split(/\s+/)[0] || '';
    const cleanFirstWord = cleanTitleKey(firstWord);

    // If rawName does NOT already start with the prefix, prepend it
    const alreadyHasPrefix =
      cleanFirstWord === cleanPrefix ||
      (cleanPrefix.length >= 3 && cleanFirstWord.startsWith(cleanPrefix)) ||
      rawName.toLowerCase().startsWith(prefix.toLowerCase());

    if (!alreadyHasPrefix) {
      formatted = `${prefix} ${formatted}`;
    }
  }

  // 2. Handle Suffix (e.g. 'S.Pd.I, M.Sos.', 'Lc.', 'M.Ag.')
  if (suffix) {
    const targetDegrees = suffix
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);

    // Parse existing degrees if rawName contains commas (e.g. 'NAME, S.Pd.I, M.Sos.')
    if (formatted.includes(',')) {
      const parts = formatted.split(',').map((p) => p.trim());
      // parts[0] is the person's name, parts[1..] are existing degrees
      const existingDegrees = parts.slice(1);
      const existingCleanKeys = existingDegrees.map(cleanTitleKey);

      const missingDegrees = targetDegrees.filter((deg) => {
        const cleanDeg = cleanTitleKey(deg);
        return cleanDeg && !existingCleanKeys.includes(cleanDeg);
      });

      if (missingDegrees.length > 0) {
        formatted = `${formatted.replace(/[\s,]+$/, '')}, ${missingDegrees.join(', ')}`;
      }
    } else {
      // Formatted name does not contain any commas at all -> purely name without suffix
      formatted = `${formatted}, ${targetDegrees.join(', ')}`;
    }
  }

  return formatted;
}

/**
 * Strips title_prefix and title_suffix from a full_name string to extract the raw base name.
 * Useful when only the KTP base legal name is required.
 */
export function extractBaseEmployeeName(
  fullName: string,
  titlePrefix?: string | null,
  titleSuffix?: string | null
): string {
  let base = (fullName || '').trim();
  if (!base) return '';

  // 1. If string contains commas and has suffix, extract the part before the degrees
  if (titleSuffix && base.includes(',')) {
    const parts = base.split(',').map((p) => p.trim());
    const targetDegrees = titleSuffix.split(',').map((d) => d.trim()).filter(Boolean);
    const targetKeys = targetDegrees.map(cleanTitleKey);

    // Check if subsequent parts match the suffix degrees
    const degreeParts = parts.slice(1).map(cleanTitleKey);
    const hasAnyDegree = degreeParts.some((dp) => targetKeys.includes(dp));

    if (hasAnyDegree) {
      base = parts[0];
    }
  }

  // 2. Strip prefix if present
  if (titlePrefix) {
    const pTrim = titlePrefix.trim();
    const cleanPrefix = cleanTitleKey(pTrim);
    const firstWord = base.split(/\s+/)[0] || '';
    const cleanFirstWord = cleanTitleKey(firstWord);

    if (cleanFirstWord === cleanPrefix || base.toLowerCase().startsWith(pTrim.toLowerCase())) {
      const rest = base.slice(firstWord.length).trim();
      base = rest;
    }
  }

  return base.replace(/[\s,]+$/, '').trim();
}
