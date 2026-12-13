import type { Institution } from '../types/auth';

const VERBOSE_IKHWAN_BRANCH_PATTERN = /^pondok\s+pesantren\s+at[\s-]+tibyan\s*\(\s*ikhwan\s*\)$/i;

/**
 * Menyeragamkan label cabang "Pondok Pesantren At-Tibyan (Ikhwan)" menjadi "Ponpes At Tibyan"
 * tanpa mengubah identitas branch_type/slug di latar belakang.
 */
export function formatInstitutionDisplayName(name?: string | null): string {
  if (!name) return '';
  const trimmed = name.trim();
  if (!trimmed) return '';
  if (VERBOSE_IKHWAN_BRANCH_PATTERN.test(trimmed)) {
    return 'Ponpes At Tibyan';
  }
  return trimmed;
}

/**
 * Mengembalikan salinan record institusi dengan nama tampilan yang sudah dinormalisasi.
 */
export function normalizeInstitutionRecord<T extends { name?: string | null }>(institution: T): T {
  const formattedName = formatInstitutionDisplayName(institution.name);
  if (!formattedName || formattedName === institution.name) {
    return institution;
  }
  return {
    ...institution,
    name: formattedName,
  };
}

/**
 * Menentukan badge singkat cabang (Ikhwan / Akhwat / At Tibyan) secara konsisten dari nama maupun metadata cabang.
 */
export function resolveInstitutionBranchBadge(
  institution: Partial<Pick<Institution, 'name' | 'branch_type' | 'slug'>> | null | undefined,
  isAr: boolean
): string {
  const hint = `${institution?.name || ''} ${institution?.branch_type || ''} ${institution?.slug || ''}`.toLowerCase();
  if (hint.includes('ikhwan')) return isAr ? 'بنين' : 'Ikhwan';
  if (hint.includes('akhwat')) return isAr ? 'بنات' : 'Akhwat';
  return isAr ? 'التبيان' : 'At Tibyan';
}
