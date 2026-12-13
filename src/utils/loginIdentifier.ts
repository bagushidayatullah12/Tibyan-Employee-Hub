/**
 * Pure utilities for normalizing, inspecting, and resolving login identifiers
 * (email / username / institution domain recovery) across Web, Chrome Autofill,
 * PWA, and Android APK builds without leaking privileged directories.
 */

export const OFFICIAL_INSTITUTE_EMAIL_DOMAINS = [
  'attibyan.sch.id',
  'tibyan.sch.id',
] as const;

export type LoginDomainIssue =
  | 'incomplete_institute_domain'
  | 'missing_tld'
  | null;

export type AuthFailureCategory =
  | 'network'
  | 'timeout'
  | 'rate_limit'
  | 'unconfirmed'
  | 'invalid_credentials'
  | 'unknown';

export interface LoginIdentifierAnalysis {
  cleaned: string;
  hasAt: boolean;
  localPart: string;
  domainPart: string;
  incompleteDomainIssue: LoginDomainIssue;
  suggestedEmail: string | null;
  preferredDomain: (typeof OFFICIAL_INSTITUTE_EMAIL_DOMAINS)[number] | null;
  missingDotInCombinedLocalPart: boolean;
}

export interface ClassifiedAuthFailure {
  category: AuthFailureCategory;
  isFatalStopLoop: boolean;
  userMessage: string;
}

const INVISIBLE_UNICODE_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

/**
 * Strips invisible copy-paste/autofill Unicode characters and fixes accidental
 * spaces introduced by mobile keyboards inside email addresses.
 */
export function sanitizeLoginIdentifier(raw: string): string {
  const withoutInvisible = (raw || '').replace(INVISIBLE_UNICODE_REGEX, '').trim();
  if (!withoutInvisible) return '';

  if (withoutInvisible.includes('@')) {
    // Emails never contain whitespace; mobile keyboards/autofill often insert spaces around '.' or '@'.
    return withoutInvisible.replace(/\s+/g, '');
  }

  return withoutInvisible.replace(/\s+/g, ' ');
}

/**
 * Replaces underscore/hyphen/space separators in a local-part candidate with canonical dots.
 */
export function normalizeLocalPartSeparators(localPart: string): string {
  return localPart
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

function inferTruncatedInstituteDomain(
  rawDomain: string
): {
  primary: (typeof OFFICIAL_INSTITUTE_EMAIL_DOMAINS)[number];
  secondary: (typeof OFFICIAL_INSTITUTE_EMAIL_DOMAINS)[number];
  isExactOfficial: boolean;
} | null {
  const domain = rawDomain.trim().toLowerCase();
  if (!domain) return null;

  if (domain === 'attibyan.sch.id') {
    return { primary: 'attibyan.sch.id', secondary: 'tibyan.sch.id', isExactOfficial: true };
  }
  if (domain === 'tibyan.sch.id') {
    return { primary: 'tibyan.sch.id', secondary: 'attibyan.sch.id', isExactOfficial: true };
  }

  const normalizedHost = domain.replace(/-/g, '');
  const looksLikeAtTibyan =
    normalizedHost === 'attibyan' ||
    normalizedHost.startsWith('attibyan.') ||
    normalizedHost === 'atibyan' ||
    normalizedHost.startsWith('atibyan.');
  if (looksLikeAtTibyan) {
    return { primary: 'attibyan.sch.id', secondary: 'tibyan.sch.id', isExactOfficial: false };
  }

  const looksLikeTibyan =
    normalizedHost === 'tibyan' || normalizedHost.startsWith('tibyan.');
  if (looksLikeTibyan) {
    return { primary: 'tibyan.sch.id', secondary: 'attibyan.sch.id', isExactOfficial: false };
  }

  return null;
}

/**
 * Inspects a user-entered or browser-autofilled identifier to detect truncated
 * institute domains (e.g. `@attibyan.sc`) or dotless combined usernames.
 */
export function analyzeLoginIdentifier(raw: string): LoginIdentifierAnalysis {
  const cleaned = sanitizeLoginIdentifier(raw);
  const atIndex = cleaned.indexOf('@');

  if (atIndex === -1) {
    const lower = cleaned.toLowerCase();
    const missingDotInCombinedLocalPart = /^[a-z]{11,}(?:\.\d{2,4})?$/.test(lower);
    return {
      cleaned,
      hasAt: false,
      localPart: cleaned,
      domainPart: '',
      incompleteDomainIssue: null,
      suggestedEmail: null,
      preferredDomain: null,
      missingDotInCombinedLocalPart,
    };
  }

  const localPart = cleaned.slice(0, atIndex);
  const domainPart = cleaned.slice(atIndex + 1).toLowerCase();
  const normalizedLocal = localPart.toLowerCase();
  const separatorFixedLocal = normalizeLocalPartSeparators(normalizedLocal);
  const effectiveSuggestedLocal = separatorFixedLocal || normalizedLocal;

  const missingDotInCombinedLocalPart = /^[a-z]{11,}(?:\.\d{2,4})?$/.test(
    effectiveSuggestedLocal
  );

  const instituteMatch = inferTruncatedInstituteDomain(domainPart);
  if (instituteMatch && !instituteMatch.isExactOfficial && effectiveSuggestedLocal) {
    return {
      cleaned,
      hasAt: true,
      localPart,
      domainPart,
      incompleteDomainIssue: 'incomplete_institute_domain',
      suggestedEmail: `${effectiveSuggestedLocal}@${instituteMatch.primary}`,
      preferredDomain: instituteMatch.primary,
      missingDotInCombinedLocalPart,
    };
  }

  if (
    domainPart &&
    (!domainPart.includes('.') || domainPart.startsWith('.') || domainPart.endsWith('.'))
  ) {
    return {
      cleaned,
      hasAt: true,
      localPart,
      domainPart,
      incompleteDomainIssue: 'missing_tld',
      suggestedEmail: null,
      preferredDomain: null,
      missingDotInCombinedLocalPart,
    };
  }

  return {
    cleaned,
    hasAt: true,
    localPart,
    domainPart,
    incompleteDomainIssue: null,
    suggestedEmail: null,
    preferredDomain: instituteMatch?.primary ?? null,
    missingDotInCombinedLocalPart,
  };
}

/**
 * Checks whether a candidate email has a valid syntactic local@domain.tld structure
 * before attempting a remote Supabase Auth network request.
 */
export function isSyntacticallyValidAuthEmail(email: string): boolean {
  const value = email.trim().toLowerCase();
  const atIndex = value.indexOf('@');
  if (atIndex <= 0 || atIndex !== value.lastIndexOf('@')) return false;
  const domain = value.slice(atIndex + 1);
  if (!domain || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) {
    return false;
  }
  const tld = domain.slice(domain.lastIndexOf('.') + 1);
  return tld.length >= 2 && !/\s/.test(value);
}

/**
 * Generates ordered, deduplicated authentication email candidates for production
 * and development logins, handling truncated institute domains, username-only input,
 * and separator normalization (`_` / `-` / space -> `.`).
 */
export function buildProductionCandidateEmails(
  rawIdentifier: string,
  configuredDomain?: string
): string[] {
  const analysis = analyzeLoginIdentifier(rawIdentifier);
  if (!analysis.cleaned) return [];

  const candidates: string[] = [];
  const pushCandidate = (candidate?: string | null) => {
    const val = (candidate || '').trim().toLowerCase();
    if (!val || !isSyntacticallyValidAuthEmail(val)) return;
    if (!candidates.includes(val)) {
      candidates.push(val);
    }
  };

  if (analysis.hasAt) {
    const rawLower = analysis.cleaned.toLowerCase();
    const localLower = analysis.localPart.toLowerCase();
    const dotLocal = normalizeLocalPartSeparators(localLower);
    const instituteMatch = inferTruncatedInstituteDomain(analysis.domainPart);

    if (instituteMatch && !instituteMatch.isExactOfficial) {
      // Try repaired official domains first so truncated domains like `@attibyan.sc`
      // succeed on the first network call instead of wasting a round-trip on an invalid TLD.
      pushCandidate(`${localLower}@${instituteMatch.primary}`);
      if (dotLocal && dotLocal !== localLower) {
        pushCandidate(`${dotLocal}@${instituteMatch.primary}`);
      }
      pushCandidate(`${localLower}@${instituteMatch.secondary}`);
      if (dotLocal && dotLocal !== localLower) {
        pushCandidate(`${dotLocal}@${instituteMatch.secondary}`);
      }
      return candidates;
    }

    pushCandidate(rawLower);
    if (dotLocal && dotLocal !== localLower && analysis.domainPart) {
      pushCandidate(`${dotLocal}@${analysis.domainPart}`);
    }

    if (instituteMatch && instituteMatch.isExactOfficial) {
      pushCandidate(`${localLower}@${instituteMatch.secondary}`);
      if (dotLocal && dotLocal !== localLower) {
        pushCandidate(`${dotLocal}@${instituteMatch.secondary}`);
      }
    }

    return candidates;
  }

  // Username without `@`: resolve against both official Yayasan domains.
  const localVariants = [
    analysis.cleaned.toLowerCase().replace(/\s+/g, '.'),
    normalizeLocalPartSeparators(analysis.cleaned),
    analysis.cleaned.toLowerCase().replace(/\s+/g, ''),
  ].filter(Boolean);

  const normalizedConfigDomain = (configuredDomain || '').trim().toLowerCase();
  const orderedDomains: string[] = [];
  if (
    normalizedConfigDomain &&
    normalizedConfigDomain !== 'tibyan.sch.id' &&
    normalizedConfigDomain !== 'attibyan.sch.id'
  ) {
    orderedDomains.push(normalizedConfigDomain);
  }
  // Prioritize canonical `@attibyan.sch.id` (used by seeded employee & admin accounts),
  // followed by `@tibyan.sch.id` legacy/demo domain.
  orderedDomains.push('attibyan.sch.id', 'tibyan.sch.id');

  for (const domain of orderedDomains) {
    for (const local of localVariants) {
      pushCandidate(`${local}@${domain}`);
    }
  }

  return candidates;
}

/**
 * Classifies an auth exception thrown by `authService.signInWithEmail` so network,
 * timeout, rate-limit, and malformed-autofill issues are surfaced honestly instead
 * of being masked as "wrong email or password".
 */
export function classifyAuthFailure(
  error: unknown,
  analysis: LoginIdentifierAnalysis,
  locale: 'id' | 'ar' = 'id'
): ClassifiedAuthFailure {
  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { message?: unknown; status?: unknown; code?: unknown; name?: unknown })
      : null;
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : String(error || '');
  const lower = rawMessage.toLowerCase();
  const status = typeof errObj?.status === 'number' ? errObj.status : 0;
  const isAr = locale === 'ar';

  if (
    lower.includes('timeout') ||
    lower.includes('batas waktu habis') ||
    lower.includes('timed out') ||
    errObj?.name === 'AbortError'
  ) {
    return {
      category: 'timeout',
      isFatalStopLoop: true,
      userMessage: isAr
        ? 'انتهت مهلة الاتصال بخادم المصادقة. يرجى التحقق من اتصال الإنترنت لديك والمحاولة مرة أخرى.'
        : 'Koneksi ke server autentikasi habis waktu (Timeout). Periksa kualitas sinyal seluler/Wi-Fi Anda lalu coba masuk kembali.',
    };
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('dev_proxy_unavailable') ||
    lower.includes('supabase_proxy_unavailable')
  ) {
    return {
      category: 'network',
      isFatalStopLoop: true,
      userMessage: isAr
        ? 'تعذر الاتصال بخادم المصادقة. تأكد من اتصالك بالإنترنت ثم حاول مرة أخرى.'
        : 'Tidak dapat terhubung ke server autentikasi. Pastikan koneksi internet Anda aktif lalu coba lagi.',
    };
  }

  if (
    status === 429 ||
    lower.includes('too many requests') ||
    lower.includes('rate limit') ||
    lower.includes('over_request_limit')
  ) {
    return {
      category: 'rate_limit',
      isFatalStopLoop: true,
      userMessage: isAr
        ? 'تم تجاوز الحد المسموح به لمحاولات تسجيل الدخول. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.'
        : 'Terlalu banyak percobaan login dalam waktu singkat. Tunggu beberapa saat sebelum mencoba masuk kembali.',
    };
  }

  if (lower.includes('email not confirmed') || lower.includes('not confirmed')) {
    return {
      category: 'unconfirmed',
      isFatalStopLoop: true,
      userMessage: isAr
        ? 'البريد الإلكتروني لهذا الحساب غير مؤكد بعد. يرجى التواصل مع مسؤول الموارد البشرية لتفعيله.'
        : 'Email akun belum terkonfirmasi. Hubungi Admin HR untuk aktivasi akun Anda.',
    };
  }

  if (
    status === 400 ||
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_credentials') ||
    lower.includes('invalid grant')
  ) {
    let hintSuffix: string;
    if (analysis.incompleteDomainIssue === 'incomplete_institute_domain' && analysis.suggestedEmail) {
      hintSuffix = isAr
        ? ` لاحظ أن النطاق (${analysis.domainPart}) يبدو غير مكتمل؛ استخدم البريد الكامل مثل ${analysis.suggestedEmail}.`
        : ` Terdeteksi akhiran domain tidak lengkap (@${analysis.domainPart}). Pastikan email lengkap memakai @${analysis.preferredDomain || 'attibyan.sch.id'} dan periksa data Chrome Autofill.`;
    } else if (analysis.missingDotInCombinedLocalPart) {
      hintSuffix = isAr
        ? ' تأكد من وجود النقطة الفاصلة بين كلمات الاسم في البريد (مثل nama.anda.040@attibyan.sch.id) ومن عدم حفظ بيانات قديمة في Chrome Autofill.'
        : ' Pastikan ejaan memakai titik pemisah nama & kode (contoh: nama.anda.040@attibyan.sch.id) dan periksa bila Chrome Autofill mengisi email yang tersimpan keliru.';
    } else {
      hintSuffix = isAr
        ? ' تأكد من صحة البريد الإلكتروني الكامل (@attibyan.sch.id) وكلمة المرور أو تواصل مع مسؤول الموارد البشرية.'
        : ' Pastikan data akun (termasuk tanda titik nama, domain @attibyan.sch.id, dan kata sandi) yang Anda masukkan atau diisi Autofill sudah benar, atau hubungi Admin HR.';
    }

    return {
      category: 'invalid_credentials',
      isFatalStopLoop: false,
      userMessage: isAr
        ? `البريد الإلكتروني أو كلمة المرور غير صالحة.${hintSuffix}`
        : `Email atau kata sandi tidak valid.${hintSuffix}`,
    };
  }

  return {
    category: 'unknown',
    isFatalStopLoop: false,
    userMessage: isAr
      ? 'البريد الإلكتروني أو كلمة المرور غير صالحة. تأكد من صحة بيانات الحساب أو تواصل مع مسؤول الموارد البشرية.'
      : 'Email atau kata sandi tidak valid. Pastikan data akun yang Anda masukkan benar, atau hubungi Admin HR.',
  };
}
