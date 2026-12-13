import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import * as supabaseModule from '@/lib/supabase';
import { isValidUuid, resolveLiveEmployeeUuid } from '@/utils/uuid';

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
import { createOfficialLetterPdf } from '@/utils/pdfGenerator';
import { triggerBrowserDownload } from '@/modules/reports/reportExporter';
import type {
  DocumentVerificationResult,
  IssueOfficialLetterInput,
  OfficialLetterRecord,
  OfficialLetterStatus,
  OfficialLetterType,
  RequestOfficialLetterInput,
  VerifiableDocType,
} from '@/types/verification';

const LOCAL_LETTERS_KEY = 'tibyan_official_letters_v1';
const LOCAL_PAYCHECKS_KEY = 'tibyan_local_paychecks_v1';
const LOCAL_PERIODS_KEY = 'tibyan_local_payroll_periods_v1';

const INSTITUTION_NAME_MAP: Record<string, string> = {
  '11111111-1111-1111-1111-111111111111': 'Ponpes At Tibyan Ikhwan',
  '22222222-2222-2222-2222-222222222222': 'Ponpes At Tibyan Akhwat',
};

const LETTER_TYPE_META: Record<
  OfficialLetterType,
  { code: string; label: string; defaultTitle: string }
> = {
  sk_aktif: {
    code: 'AKT',
    label: 'Surat Keterangan Aktif Bekerja',
    defaultTitle: 'Surat Keterangan Aktif Mengajar / Bekerja',
  },
  sk_tugas: {
    code: 'TGS',
    label: 'Surat Tugas Resmi',
    defaultTitle: 'Surat Tugas Kedinasan Pegawai',
  },
  sk_pengangkatan: {
    code: 'ANG',
    label: 'SK Pengangkatan Pegawai',
    defaultTitle: 'Surat Keputusan Pengangkatan Pegawai',
  },
  sk_mutasi: {
    code: 'MUT',
    label: 'SK Mutasi Unit / Jabatan',
    defaultTitle: 'Surat Keputusan Mutasi Penugasan',
  },
  sk_selesai_tugas: {
    code: 'SLS',
    label: 'Surat Keterangan Pengalaman Kerja',
    defaultTitle: 'Surat Keterangan Purna Tugas / Pengalaman Kerja',
  },
  surat_rekomendasi: {
    code: 'REK',
    label: 'Surat Rekomendasi Kedinasan',
    defaultTitle: 'Surat Rekomendasi Resmi Yayasan',
  },
};

export function getOfficialLetterTypeOptions(): Array<{
  value: OfficialLetterType;
  label: string;
  defaultTitle: string;
}> {
  return (Object.keys(LETTER_TYPE_META) as OfficialLetterType[]).map((key) => ({
    value: key,
    label: LETTER_TYPE_META[key].label,
    defaultTitle: LETTER_TYPE_META[key].defaultTitle,
  }));
}

export function getLetterTypeLabel(type: OfficialLetterType): string {
  return LETTER_TYPE_META[type]?.label || 'Surat Resmi';
}

export function resolveInstitutionName(institutionId?: string | null): string {
  if (!institutionId) return 'Yayasan Ponpes At Tibyan';
  return INSTITUTION_NAME_MAP[institutionId] || 'Yayasan Ponpes At Tibyan';
}

/**
 * Masks personal full name to first-letter initials (e.g. "Ahmad Fulan" -> "A*** F***").
 * Guarantees public QR verification never leaks PII.
 */
export function maskHolderName(fullName?: string | null): string {
  const clean = (fullName || '').trim();
  if (!clean) return 'P***';
  return clean
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}***`)
    .join(' ');
}

export function generateLetterVerificationHash(letterNo: string): string {
  let acc = 0x811c9dc5;
  for (let i = 0; i < letterNo.length; i += 1) {
    acc ^= letterNo.charCodeAt(i);
    acc = Math.imul(acc, 0x01000193);
  }
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const rand = new Uint32Array(1);
    globalThis.crypto.getRandomValues(rand);
    acc ^= rand[0];
    acc = Math.imul(acc, 0x01000193);
  }
  const suffix = (acc >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
  return `VER-LTR-${suffix}`;
}

export function generateLetterNumber(institutionId: string, letterType: OfficialLetterType): string {
  const branch = institutionId.startsWith('2222') ? 'AKH' : 'IKH';
  const code = LETTER_TYPE_META[letterType]?.code || 'DOC';
  const year = new Date().getFullYear();
  const serial = Math.floor(1000 + Math.random() * 9000);
  return `SK-${branch}-${code}-${year}-${serial}`;
}

export function buildLetterQrUrl(letterNo: string, verificationHash: string): string {
  const origin =
    typeof window !== 'undefined' &&
    window.location?.origin &&
    window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://tibyan-employee-hub.vercel.app';
  return `${origin}/verify/letter/${encodeURIComponent(letterNo)}?v=${encodeURIComponent(verificationHash)}`;
}

function readLocalLetters(): OfficialLetterRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_LETTERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfficialLetterRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalLetters(rows: OfficialLetterRecord[]): void {
  try {
    localStorage.setItem(LOCAL_LETTERS_KEY, JSON.stringify(rows));
  } catch {
    // ignore storage quota errors
  }
}

function mapSupabaseLetterRow(row: Record<string, unknown>): OfficialLetterRecord {
  const emp = (row.employees as Record<string, unknown> | undefined) ?? undefined;
  const inst = (row.institutions as Record<string, unknown> | undefined) ?? undefined;
  const instId = String(row.institution_id || '');
  return {
    id: String(row.id || ''),
    institution_id: instId,
    institution_name:
      typeof inst?.name === 'string' ? inst.name : resolveInstitutionName(instId),
    employee_id: String(row.employee_id || ''),
    employee_name: typeof emp?.full_name === 'string' ? emp.full_name : undefined,
    employee_code: typeof emp?.employee_code === 'string' ? emp.employee_code : undefined,
    employee_nip: typeof emp?.nip === 'string' ? emp.nip : null,
    letter_no: String(row.letter_no || ''),
    letter_type: (row.letter_type as OfficialLetterType) || 'sk_aktif',
    title: String(row.title || 'Surat Keterangan Resmi'),
    purpose: String(row.purpose || ''),
    period_label: String(row.period_label || ''),
    status: (row.status as OfficialLetterStatus) || 'requested',
    verification_hash: String(row.verification_hash || ''),
    signer_name: typeof row.signer_name === 'string' ? row.signer_name : null,
    signer_title: typeof row.signer_title === 'string' ? row.signer_title : null,
    notes: typeof row.notes === 'string' ? row.notes : null,
    rejection_reason:
      typeof row.rejection_reason === 'string' ? row.rejection_reason : null,
    requested_by: typeof row.requested_by === 'string' ? row.requested_by : null,
    issued_by: typeof row.issued_by === 'string' ? row.issued_by : null,
    issued_at: typeof row.issued_at === 'string' ? row.issued_at : null,
    valid_until: typeof row.valid_until === 'string' ? row.valid_until : null,
    revoked_by: typeof row.revoked_by === 'string' ? row.revoked_by : null,
    revoked_at: typeof row.revoked_at === 'string' ? row.revoked_at : null,
    created_at: String(row.created_at || new Date().toISOString()),
    updated_at: String(row.updated_at || new Date().toISOString()),
  };
}

function normalizeLocalDocStatus(letter: OfficialLetterRecord): DocumentVerificationResult['status'] {
  if (letter.status === 'revoked' || letter.status === 'rejected') return 'revoked';
  if (letter.status === 'expired') return 'expired';
  if (letter.valid_until) {
    const today = new Date().toISOString().slice(0, 10);
    if (letter.valid_until < today) return 'expired';
  }
  return letter.status === 'issued' ? 'valid' : 'pending';
}

function verifyAgainstLocalStores(
  docType: VerifiableDocType,
  rawDocNo: string,
  rawHash?: string
): DocumentVerificationResult {
  const docNo = rawDocNo.trim().toUpperCase();
  const hash = (rawHash || '').trim().toUpperCase();

  if (!docNo) {
    return {
      found: false,
      status: 'not_found',
      doc_type: docType,
      doc_no: '',
      message: 'Masukkan nomor dokumen yang ingin diverifikasi.',
    };
  }

  if (docType === 'letter') {
    const letters = readLocalLetters();
    const matched = letters.find((item) => item.letter_no.toUpperCase() === docNo);
    if (!matched) {
      return {
        found: false,
        status: 'not_found',
        doc_type: 'letter',
        doc_no: docNo,
        message: 'Surat keterangan resmi dengan nomor tersebut tidak ditemukan.',
      };
    }
    if (hash && matched.verification_hash.toUpperCase() !== hash) {
      return {
        found: false,
        status: 'hash_mismatch',
        doc_type: 'letter',
        doc_no: matched.letter_no,
        message: 'Kode verifikasi QR tidak cocok dengan arsip surat resmi.',
      };
    }

    const effective = normalizeLocalDocStatus(matched);
    return {
      found: true,
      status: effective,
      doc_type: 'letter',
      doc_no: matched.letter_no,
      letter_type: matched.letter_type,
      title: matched.title,
      holder_initials: maskHolderName(matched.employee_name),
      institution_name:
        matched.institution_name || resolveInstitutionName(matched.institution_id),
      period_label: matched.period_label,
      signer_name: effective === 'valid' ? matched.signer_name : null,
      signer_title: effective === 'valid' ? matched.signer_title : null,
      issued_at: matched.issued_at || matched.created_at,
      valid_until: matched.valid_until || null,
      hash_verified: Boolean(hash && matched.verification_hash.toUpperCase() === hash),
      message:
        effective === 'valid'
          ? 'Surat keterangan resmi terdaftar sah dan aktif.'
          : effective === 'expired'
            ? 'Masa berlaku surat keterangan ini telah berakhir.'
            : effective === 'revoked'
              ? 'Surat keterangan ini telah dicabut atau tidak berlaku.'
              : 'Surat keterangan masih menunggu penerbitan HR.',
    };
  }

  // Local paycheck verification (strictly masks holder & omits all monetary amounts)
  try {
    const rawPaychecks = localStorage.getItem(LOCAL_PAYCHECKS_KEY);
    const paychecks = rawPaychecks ? (JSON.parse(rawPaychecks) as Array<Record<string, unknown>>) : [];
    const matched = paychecks.find(
      (pc) => String(pc.paycheck_no || '').toUpperCase() === docNo
    );

    if (!matched) {
      return {
        found: false,
        status: 'not_found',
        doc_type: 'paycheck',
        doc_no: docNo,
        message: 'Slip gaji dengan nomor tersebut tidak ditemukan.',
      };
    }

    const storedHash = String(matched.verification_hash || '').toUpperCase();
    if (hash && storedHash !== hash) {
      return {
        found: false,
        status: 'hash_mismatch',
        doc_type: 'paycheck',
        doc_no: String(matched.paycheck_no),
        message: 'Kode verifikasi digital tidak cocok dengan slip gaji.',
      };
    }

    let periodLabel = 'Periode Terdaftar';
    try {
      const rawPeriods = localStorage.getItem(LOCAL_PERIODS_KEY);
      const periods = rawPeriods ? (JSON.parse(rawPeriods) as Array<Record<string, unknown>>) : [];
      const period = periods.find((p) => p.id === matched.period_id);
      if (period?.hijri_month_name && period?.hijri_year) {
        periodLabel = `${String(period.hijri_month_name)} ${String(period.hijri_year)} H`;
      } else if (period?.period_code) {
        periodLabel = String(period.period_code);
      }
    } catch {
      // ignore period parse failure
    }

    const rawStatus = String(matched.status || 'published');
    const effective: DocumentVerificationResult['status'] =
      rawStatus === 'cancelled'
        ? 'cancelled'
        : rawStatus === 'published' || rawStatus === 'locked' || rawStatus === 'reissued'
          ? 'valid'
          : 'draft';

    const holderName =
      typeof matched.employee_name === 'string'
        ? matched.employee_name
        : typeof matched.employees === 'object' &&
            matched.employees !== null &&
            typeof (matched.employees as Record<string, unknown>).full_name === 'string'
          ? String((matched.employees as Record<string, unknown>).full_name)
          : undefined;

    return {
      found: true,
      status: effective,
      doc_type: 'paycheck',
      doc_no: String(matched.paycheck_no),
      title: 'Slip Gaji Resmi Elektronik',
      holder_initials: maskHolderName(holderName),
      institution_name: resolveInstitutionName(
        typeof matched.institution_id === 'string' ? matched.institution_id : null
      ),
      period_label: periodLabel,
      issued_at: String(matched.published_at || matched.created_at || new Date().toISOString()),
      hash_verified: Boolean(hash && storedHash === hash),
      message:
        effective === 'valid'
          ? 'Dokumen slip gaji terdaftar sah di sistem Yayasan Ponpes At Tibyan.'
          : effective === 'cancelled'
            ? 'Dokumen slip gaji ini telah dibatalkan atau digantikan edisi baru.'
            : 'Dokumen masih berstatus draf internal.',
    };
  } catch {
    return {
      found: false,
      status: 'not_found',
      doc_type: 'paycheck',
      doc_no: docNo,
      message: 'Dokumen slip gaji tidak ditemukan.',
    };
  }
}

export const verificationService = {
  /**
   * Verifies either a paycheck or official letter cleanly via Supabase public RPC,
   * falling back safely to local verification stores during offline/demo operation.
   * NEVER exposes net/gross salary, NIK, or raw employee email/phone.
   */
  async verifyDocument(
    docType: VerifiableDocType,
    docNo: string,
    hash?: string
  ): Promise<DocumentVerificationResult> {
    const cleanNo = docNo.trim();
    const cleanHash = (hash || '').trim();
    if (!cleanNo) {
      return {
        found: false,
        status: 'not_found',
        doc_type: docType,
        doc_no: '',
        message: 'Nomor dokumen wajib diisi untuk verifikasi.',
      };
    }

    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase.rpc('verify_document_authenticity', {
          p_doc_type: docType,
          p_doc_no: cleanNo,
          p_hash: cleanHash || null,
        });
        if (!error && data && typeof data === 'object') {
          const res = data as DocumentVerificationResult;
          if (res.found || res.status === 'hash_mismatch') {
            return res;
          }
          // If RPC returned not_found cleanly and local store has nothing, honor RPC result;
          // if local store holds demo records, allow checking local store seamlessly.
          const localCheck = verifyAgainstLocalStores(docType, cleanNo, cleanHash);
          if (localCheck.found || localCheck.status === 'hash_mismatch') {
            return localCheck;
          }
          return res;
        }
      } catch {
        // Network offline or RPC unavailable — fall back cleanly to local cache
      }
    }

    return verifyAgainstLocalStores(docType, cleanNo, cleanHash);
  },

  async getOfficialLetters(filters?: {
    institutionId?: string;
    employeeId?: string;
    status?: OfficialLetterStatus | 'all';
  }): Promise<OfficialLetterRecord[]> {
    const applyFilters = (rows: OfficialLetterRecord[]) =>
      rows
        .filter((item) => {
          if (
            filters?.institutionId &&
            filters.institutionId !== 'all' &&
            item.institution_id !== filters.institutionId
          ) {
            return false;
          }
          if (filters?.employeeId && item.employee_id !== filters.employeeId) {
            return false;
          }
          if (filters?.status && filters.status !== 'all' && item.status !== filters.status) {
            return false;
          }
          return true;
        })
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

    if (await canUseAuthenticatedCloud()) {
      try {
        let query = supabase
          .from('official_letters')
          .select('*, employees(full_name, employee_code, nip), institutions(name)')
          .order('created_at', { ascending: false });

        if (
          filters?.institutionId &&
          filters.institutionId !== 'all' &&
          isValidUuid(filters.institutionId)
        ) {
          query = query.eq('institution_id', filters.institutionId);
        }
        if (filters?.employeeId) {
          const targetUuid = await resolveLiveEmployeeUuid(filters.employeeId);
          if (targetUuid && isValidUuid(targetUuid)) {
            query = query.eq('employee_id', targetUuid);
          }
        }
        if (filters?.status && filters.status !== 'all') {
          query = query.eq('status', filters.status);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          const remote = data.map((row) =>
            mapSupabaseLetterRow(row as Record<string, unknown>)
          );
          const localOnly = readLocalLetters().filter(
            (loc) => !remote.some((r) => r.letter_no === loc.letter_no)
          );
          return applyFilters([...remote, ...localOnly]);
        }
      } catch {
        // fallback below
      }
    }

    return applyFilters(readLocalLetters());
  },

  async requestOfficialLetter(
    input: RequestOfficialLetterInput,
    requestedByProfileId?: string | null
  ): Promise<OfficialLetterRecord> {
    const now = new Date().toISOString();
    const letterNo = generateLetterNumber(input.institution_id, input.letter_type);
    const verificationHash = generateLetterVerificationHash(letterNo);
    const title = LETTER_TYPE_META[input.letter_type]?.defaultTitle || 'Surat Keterangan Resmi';

    const localRecord: OfficialLetterRecord = {
      id: `ltr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      institution_id: input.institution_id,
      institution_name: resolveInstitutionName(input.institution_id),
      employee_id: input.employee_id,
      employee_name: input.employee_name,
      employee_code: input.employee_code,
      employee_nip: input.employee_nip,
      position_title: input.position_title,
      unit_name: input.unit_name,
      letter_no: letterNo,
      letter_type: input.letter_type,
      title,
      purpose: input.purpose.trim(),
      period_label: (input.period_label || `Tahun ${new Date().getFullYear()}`).trim(),
      status: 'requested',
      verification_hash: verificationHash,
      notes: input.notes?.trim() || null,
      requested_by: requestedByProfileId || null,
      created_at: now,
      updated_at: now,
    };

    if (await canUseAuthenticatedCloud()) {
      try {
        const { data, error } = await supabase
          .from('official_letters')
          .insert({
            institution_id: input.institution_id,
            employee_id: input.employee_id,
            letter_no: letterNo,
            letter_type: input.letter_type,
            title,
            purpose: localRecord.purpose,
            period_label: localRecord.period_label,
            status: 'requested',
            verification_hash: verificationHash,
            notes: localRecord.notes,
            requested_by: requestedByProfileId || null,
          })
          .select('*, employees(full_name, employee_code, nip), institutions(name)')
          .single();

        if (!error && data) {
          return {
            ...localRecord,
            ...mapSupabaseLetterRow(data as Record<string, unknown>),
          };
        }
      } catch {
        // Fallback to local store
      }
    }

    const existing = readLocalLetters();
    writeLocalLetters([localRecord, ...existing]);
    return localRecord;
  },

  async issueOfficialLetterDirect(
    input: IssueOfficialLetterInput,
    issuedByProfileId?: string | null
  ): Promise<OfficialLetterRecord> {
    if (
      input.actor_role !== 'super_admin' &&
      input.actor_employee_id &&
      input.employee_id === input.actor_employee_id
    ) {
      throw new Error(
        'Kebijakan tata kelola melarang penerbitan surat resmi secara langsung untuk diri sendiri (anti-self-approval).'
      );
    }

    const now = new Date().toISOString();
    const letterNo = generateLetterNumber(input.institution_id, input.letter_type);
    const verificationHash = generateLetterVerificationHash(letterNo);
    const title =
      input.title?.trim() ||
      LETTER_TYPE_META[input.letter_type]?.defaultTitle ||
      'Surat Keterangan Resmi';

    const localRecord: OfficialLetterRecord = {
      id: `ltr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      institution_id: input.institution_id,
      institution_name: resolveInstitutionName(input.institution_id),
      employee_id: input.employee_id,
      employee_name: input.employee_name,
      employee_code: input.employee_code,
      employee_nip: input.employee_nip,
      position_title: input.position_title,
      unit_name: input.unit_name,
      letter_no: letterNo,
      letter_type: input.letter_type,
      title,
      purpose: input.purpose.trim(),
      period_label: (input.period_label || `Tahun ${new Date().getFullYear()}`).trim(),
      status: 'issued',
      verification_hash: verificationHash,
      signer_name: input.signer_name.trim(),
      signer_title: input.signer_title.trim(),
      notes: input.notes?.trim() || null,
      issued_by: issuedByProfileId || null,
      issued_at: now,
      valid_until: input.valid_until || null,
      created_at: now,
      updated_at: now,
    };

    if (await canUseAuthenticatedCloud()) {
      try {
        const { data, error } = await supabase
          .from('official_letters')
          .insert({
            institution_id: input.institution_id,
            employee_id: input.employee_id,
            letter_no: letterNo,
            letter_type: input.letter_type,
            title,
            purpose: localRecord.purpose,
            period_label: localRecord.period_label,
            status: 'issued',
            verification_hash: verificationHash,
            signer_name: localRecord.signer_name,
            signer_title: localRecord.signer_title,
            notes: localRecord.notes,
            issued_by: issuedByProfileId || null,
            issued_at: now,
            valid_until: input.valid_until || null,
          })
          .select('*, employees(full_name, employee_code, nip), institutions(name)')
          .single();

        if (!error && data) {
          return {
            ...localRecord,
            ...mapSupabaseLetterRow(data as Record<string, unknown>),
          };
        }
      } catch {
        // Fallback to local store
      }
    }

    const existing = readLocalLetters();
    writeLocalLetters([localRecord, ...existing]);
    return localRecord;
  },

  async approveAndIssueLetter(
    letterId: string,
    signerName: string,
    signerTitle: string,
    validUntil?: string | null,
    issuedByProfileId?: string | null
  ): Promise<OfficialLetterRecord> {
    const now = new Date().toISOString();
    if (!letterId.startsWith('ltr-') && (await canUseAuthenticatedCloud())) {
      const { data, error } = await supabase
        .from('official_letters')
        .update({
          status: 'issued',
          signer_name: signerName.trim(),
          signer_title: signerTitle.trim(),
          valid_until: validUntil || null,
          issued_by: issuedByProfileId || null,
          issued_at: now,
          rejection_reason: null,
        })
        .eq('id', letterId)
        .select('*, employees(full_name, employee_code, nip), institutions(name)')
        .single();
      if (!error && data) {
        return mapSupabaseLetterRow(data as Record<string, unknown>);
      }
    }

    const letters = readLocalLetters();
    const updatedList = letters.map((item) =>
      item.id === letterId
        ? {
            ...item,
            status: 'issued' as const,
            signer_name: signerName.trim(),
            signer_title: signerTitle.trim(),
            valid_until: validUntil || null,
            issued_by: issuedByProfileId || null,
            issued_at: now,
            rejection_reason: null,
            updated_at: now,
          }
        : item
    );
    writeLocalLetters(updatedList);
    const updated = updatedList.find((i) => i.id === letterId);
    if (!updated) throw new Error('Surat tidak ditemukan.');
    return updated;
  },

  async rejectOfficialLetter(letterId: string, reason: string): Promise<OfficialLetterRecord> {
    const now = new Date().toISOString();
    if (!letterId.startsWith('ltr-') && (await canUseAuthenticatedCloud())) {
      const { data, error } = await supabase
        .from('official_letters')
        .update({
          status: 'rejected',
          rejection_reason: reason.trim(),
        })
        .eq('id', letterId)
        .select('*, employees(full_name, employee_code, nip), institutions(name)')
        .single();
      if (!error && data) {
        return mapSupabaseLetterRow(data as Record<string, unknown>);
      }
    }

    const letters = readLocalLetters();
    const updatedList = letters.map((item) =>
      item.id === letterId
        ? {
            ...item,
            status: 'rejected' as const,
            rejection_reason: reason.trim(),
            updated_at: now,
          }
        : item
    );
    writeLocalLetters(updatedList);
    const updated = updatedList.find((i) => i.id === letterId);
    if (!updated) throw new Error('Surat tidak ditemukan.');
    return updated;
  },

  async revokeOfficialLetter(
    letterId: string,
    reason: string,
    revokedByProfileId?: string | null
  ): Promise<OfficialLetterRecord> {
    const now = new Date().toISOString();
    if (!letterId.startsWith('ltr-') && (await canUseAuthenticatedCloud())) {
      const { data, error } = await supabase
        .from('official_letters')
        .update({
          status: 'revoked',
          rejection_reason: reason.trim(),
          revoked_by: revokedByProfileId || null,
          revoked_at: now,
        })
        .eq('id', letterId)
        .select('*, employees(full_name, employee_code, nip), institutions(name)')
        .single();
      if (!error && data) {
        return mapSupabaseLetterRow(data as Record<string, unknown>);
      }
    }

    const letters = readLocalLetters();
    const updatedList = letters.map((item) =>
      item.id === letterId
        ? {
            ...item,
            status: 'revoked' as const,
            rejection_reason: reason.trim(),
            revoked_by: revokedByProfileId || null,
            revoked_at: now,
            updated_at: now,
          }
        : item
    );
    writeLocalLetters(updatedList);
    const updated = updatedList.find((i) => i.id === letterId);
    if (!updated) throw new Error('Surat tidak ditemukan.');
    return updated;
  },

  downloadOfficialLetterPdf(letter: OfficialLetterRecord): void {
    const qrUrl = buildLetterQrUrl(letter.letter_no, letter.verification_hash);
    const issuedLabel = letter.issued_at
      ? new Date(letter.issued_at).toLocaleDateString('id-ID', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
      : new Date(letter.created_at).toLocaleDateString('id-ID', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        });

    const bytes = createOfficialLetterPdf({
      letterNo: letter.letter_no,
      letterTitle: letter.title,
      institutionName:
        letter.institution_name || resolveInstitutionName(letter.institution_id),
      employeeName: letter.employee_name || 'Pegawai Yayasan At Tibyan',
      employeeCode:
        letter.employee_nip || letter.employee_code || letter.employee_id.slice(0, 8),
      positionName: letter.position_title || 'Pegawai Yayasan',
      unitName: letter.unit_name || resolveInstitutionName(letter.institution_id),
      joinedDate: letter.period_label || 'Aktif Terdaftar',
      employmentStatus: 'Aktif Bekerja',
      recipientName: letter.purpose,
      purpose: letter.purpose,
      issuedDateLabel: issuedLabel,
      validUntilLabel: letter.valid_until || undefined,
      approverName: `${letter.signer_name || 'Kepala Bagian HR Yayasan'}${
        letter.signer_title ? ` (${letter.signer_title})` : ''
      }`,
      verificationHash: letter.verification_hash,
      qrUrl,
    });

    const safeName = letter.letter_no.replace(/[^A-Za-z0-9_-]/g, '_');
    triggerBrowserDownload(bytes, `${safeName}.pdf`, 'application/pdf');
  },
};
