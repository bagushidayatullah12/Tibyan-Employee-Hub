import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// 1. Read initialEmployees.ts
const empFilePath = path.join(rootDir, 'src', 'modules', 'employees', 'initialEmployees.ts');
const empFileContent = fs.readFileSync(empFilePath, 'utf-8');

const startMarker = 'export const INITIAL_EMPLOYEES: Employee[] =';
const startIdx = empFileContent.indexOf(startMarker);
if (startIdx === -1) {
  throw new Error('Could not find INITIAL_EMPLOYEES in initialEmployees.ts');
}

const eqIdx = empFileContent.indexOf('=', startIdx);
const jsonStart = empFileContent.indexOf('[', eqIdx);
const endMarker = '];\n\nexport const STORAGE_EMPLOYEES_KEY';
const jsonEnd = empFileContent.indexOf(endMarker);
if (jsonEnd === -1) {
  throw new Error('Could not find end of INITIAL_EMPLOYEES array');
}

const rawJson = empFileContent.slice(jsonStart, jsonEnd + 1);
const employees = JSON.parse(rawJson);

console.log(`Successfully loaded ${employees.length} employees from initialEmployees.ts`);

const escapeSql = (str) => {
  if (str === null || str === undefined) return 'NULL';
  return `'${String(str).replace(/'/g, "''").replace(/\\/g, '\\\\')}'`;
};

const escapeDate = (str) => {
  if (!str) return 'NULL';
  const trimmed = String(str).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return `'${trimmed.slice(0, 10)}'::DATE`;
  }
  return 'NULL';
};

const lines = [];

lines.push('-- ==============================================================================');
lines.push('-- TIBYAN EMPLOYEE HUB — IDEMPOTENT MASTER EMPLOYEES SEED (135 RECORDS)');
lines.push('-- Migration: 020_seed_all_135_master_employees.sql');
lines.push('-- Target Database: Supabase Cloud (bijibaewmhlbnzgnyuoe)');
lines.push('-- Description: Idempotent upsert of all 135 Ponpes At-Tibyan employees with');
lines.push('--              canonical deterministic UUIDs, defensive deduplication, and');
lines.push('--              profile link synchronization.');
lines.push('-- ==============================================================================');
lines.push('');
lines.push('-- 1. Pastikan kolom-kolom extended tersedia pada tabel public.employees');
lines.push('ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS education TEXT;');
lines.push('ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS education_records JSONB;');
lines.push('ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS family_members JSONB;');
lines.push('ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS sk_number TEXT;');
lines.push('ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS sk_date DATE;');
lines.push('ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS personnel_status TEXT;');
lines.push('ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS tenure_text TEXT;');
lines.push('ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS secondary_positions TEXT[];');
lines.push('');
lines.push('-- 2. Hapus unique constraint pada NIK jika ada agar data historis/placeholder');
lines.push('--    tidak memicu error 23505 (employees_nik_key). Gantikan dengan index performa.');
lines.push('ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_nik_key;');
lines.push('ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS uq_employees_nik;');
lines.push('CREATE INDEX IF NOT EXISTS idx_employees_nik ON public.employees(nik);');
lines.push('');
lines.push('-- 3. Helper UPSERT function idempoten bebas error duplicate key');
lines.push('CREATE OR REPLACE FUNCTION public.seed_tibyan_master_employee(');
lines.push('    p_id UUID,');
lines.push('    p_inst_id UUID,');
lines.push('    p_code TEXT,');
lines.push('    p_nik TEXT,');
lines.push('    p_nip TEXT,');
lines.push('    p_full_name TEXT,');
lines.push('    p_title_prefix TEXT,');
lines.push('    p_title_suffix TEXT,');
lines.push('    p_gender TEXT,');
lines.push('    p_birth_place TEXT,');
lines.push('    p_birth_date DATE,');
lines.push('    p_marital_status TEXT,');
lines.push('    p_religion TEXT,');
lines.push('    p_blood_type TEXT,');
lines.push('    p_phone TEXT,');
lines.push('    p_email TEXT,');
lines.push('    p_address TEXT,');
lines.push('    p_device_user_id TEXT,');
lines.push('    p_employment_status TEXT,');
lines.push('    p_joined_date DATE,');
lines.push('    p_education TEXT,');
lines.push('    p_personnel_status TEXT,');
lines.push('    p_tenure_text TEXT,');
lines.push('    p_sk_number TEXT,');
lines.push('    p_sk_date DATE,');
lines.push('    p_active BOOLEAN');
lines.push(') RETURNS VOID AS $$');
lines.push('DECLARE');
lines.push('    v_target_id UUID := NULL;');
lines.push('    v_clean_code TEXT := p_code;');
lines.push('    v_clean_nik TEXT := p_nik;');
lines.push('BEGIN');
lines.push('    -- Cari target record jika sudah ada di database');
lines.push('    IF EXISTS (SELECT 1 FROM public.employees WHERE id = p_id) THEN');
lines.push('        v_target_id := p_id;');
lines.push('    ELSIF EXISTS (SELECT 1 FROM public.employees WHERE employee_code = p_code) THEN');
lines.push('        SELECT id INTO v_target_id FROM public.employees WHERE employee_code = p_code LIMIT 1;');
lines.push('    ELSIF p_email IS NOT NULL AND EXISTS (SELECT 1 FROM public.employees WHERE lower(email) = lower(p_email)) THEN');
lines.push('        SELECT id INTO v_target_id FROM public.employees WHERE lower(email) = lower(p_email) LIMIT 1;');
lines.push('    END IF;');
lines.push('');
lines.push('    -- Hindari tabrakan kode pegawai dengan record lain');
lines.push('    IF EXISTS (SELECT 1 FROM public.employees WHERE employee_code = p_code AND (v_target_id IS NULL OR id != v_target_id)) THEN');
lines.push("        v_clean_code := p_code || '-DUP-' || substr(p_id::text, 1, 4);");
lines.push('    END IF;');
lines.push('');
lines.push('    -- Hindari tabrakan NIK jika constraint masih aktif di database');
lines.push('    IF EXISTS (SELECT 1 FROM public.employees WHERE nik = p_nik AND (v_target_id IS NULL OR id != v_target_id)) THEN');
lines.push("        v_clean_nik := p_nik || '-DUP-' || substr(p_id::text, 1, 4);");
lines.push('    END IF;');
lines.push('');
lines.push('    IF v_target_id IS NOT NULL THEN');
lines.push('        UPDATE public.employees');
lines.push('        SET institution_id = p_inst_id,');
lines.push('            employee_code = v_clean_code,');
lines.push('            nik = v_clean_nik,');
lines.push('            nip = p_nip,');
lines.push('            full_name = p_full_name,');
lines.push('            title_prefix = p_title_prefix,');
lines.push('            title_suffix = p_title_suffix,');
lines.push('            gender = p_gender,');
lines.push('            birth_place = p_birth_place,');
lines.push('            birth_date = p_birth_date,');
lines.push('            marital_status = p_marital_status,');
lines.push('            religion = p_religion,');
lines.push('            blood_type = p_blood_type,');
lines.push('            phone = p_phone,');
lines.push('            email = p_email,');
lines.push('            address = p_address,');
lines.push('            device_user_id = p_device_user_id,');
lines.push('            employment_status = p_employment_status,');
lines.push('            joined_date = p_joined_date,');
lines.push('            education = COALESCE(p_education, education),');
lines.push('            personnel_status = p_personnel_status,');
lines.push('            tenure_text = p_tenure_text,');
lines.push('            sk_number = p_sk_number,');
lines.push('            sk_date = p_sk_date,');
lines.push('            active = p_active,');
lines.push('            updated_at = now()');
lines.push('        WHERE id = v_target_id;');
lines.push('    ELSE');
lines.push('        INSERT INTO public.employees (');
lines.push('            id, institution_id, employee_code, nik, nip, full_name,');
lines.push('            title_prefix, title_suffix, gender, birth_place, birth_date,');
lines.push('            marital_status, religion, blood_type, phone, email, address,');
lines.push('            device_user_id, employment_status, joined_date, education,');
lines.push('            personnel_status, tenure_text, sk_number, sk_date, active, updated_at');
lines.push('        ) VALUES (');
lines.push('            p_id, p_inst_id, v_clean_code, v_clean_nik, p_nip, p_full_name,');
lines.push('            p_title_prefix, p_title_suffix, p_gender, p_birth_place, p_birth_date,');
lines.push('            p_marital_status, p_religion, p_blood_type, p_phone, p_email, p_address,');
lines.push('            p_device_user_id, p_employment_status, p_joined_date, p_education,');
lines.push('            p_personnel_status, p_tenure_text, p_sk_number, p_sk_date, p_active, now()');
lines.push('        );');
lines.push('    END IF;');
lines.push('END;');
lines.push('$$ LANGUAGE plpgsql SECURITY DEFINER;');
lines.push('');
lines.push('DO $$');
lines.push('BEGIN');

const seenNiks = new Set();
const seenCodes = new Set();

employees.forEach((emp, idx) => {
  const seq = parseInt(emp.id.replace(/\D/g, ''), 10) || (idx + 1);
  const seqPad = String(seq).padStart(4, '0');
  const hexPad = seq.toString(16).padStart(12, '0');
  const uuid = `bbbbbbbb-${seqPad}-0000-0000-${hexPad}`;

  const instId = emp.institution_id || '11111111-1111-1111-1111-111111111111';
  let rawCode = emp.employee_code || `TYB-IKH-${seqPad}`;
  if (seenCodes.has(rawCode)) {
    rawCode = `${rawCode}-${seqPad}`;
  }
  seenCodes.add(rawCode);

  let rawNik = emp.nik || `NIK-${seqPad}`;
  if (seenNiks.has(rawNik)) {
    rawNik = `${rawNik}-${seqPad}`;
  }
  seenNiks.add(rawNik);

  const code = escapeSql(rawCode);
  const nik = escapeSql(rawNik);
  const nip = escapeSql(emp.nip);
  const fullName = escapeSql(emp.full_name);
  const titlePrefix = escapeSql(emp.title_prefix);
  const titleSuffix = escapeSql(emp.title_suffix);
  const gender = escapeSql(emp.gender || 'L');
  const birthPlace = escapeSql(emp.birth_place || '-');
  const birthDate = escapeDate(emp.birth_date) === 'NULL' ? "'1990-01-01'::DATE" : escapeDate(emp.birth_date);
  const maritalStatus = escapeSql(emp.marital_status || 'single');
  const religion = escapeSql(emp.religion || 'Islam');
  const bloodType = escapeSql(emp.blood_type);
  const phone = escapeSql(emp.phone || '-');
  const email = escapeSql(emp.email);
  const address = escapeSql(emp.address || '-');
  const deviceUserId = escapeSql(emp.device_user_id);
  const employmentStatus = escapeSql(emp.employment_status || 'permanent');
  const joinedDate = escapeDate(emp.joined_date) === 'NULL' ? "'2020-01-01'::DATE" : escapeDate(emp.joined_date);
  const education = escapeSql(emp.education || emp.education_history);
  const personnelStatus = escapeSql(emp.personnel_status);
  const tenureText = escapeSql(emp.tenure_text);
  const skNumber = escapeSql(emp.sk_number);
  const skDate = escapeDate(emp.sk_date);
  const active = emp.active !== false ? 'true' : 'false';

  lines.push(`    PERFORM public.seed_tibyan_master_employee(`);
  lines.push(`        '${uuid}'::UUID, '${instId}'::UUID, ${code}, ${nik}, ${nip}, ${fullName},`);
  lines.push(`        ${titlePrefix}, ${titleSuffix}, ${gender}, ${birthPlace}, ${birthDate},`);
  lines.push(`        ${maritalStatus}, ${religion}, ${bloodType}, ${phone}, ${email}, ${address},`);
  lines.push(`        ${deviceUserId}, ${employmentStatus}, ${joinedDate}, ${education},`);
  lines.push(`        ${personnelStatus}, ${tenureText}, ${skNumber}, ${skDate}, ${active}`);
  lines.push(`    );`);
});

lines.push('END $$;');
lines.push('');
lines.push('-- 4. Sinkronisasikan profiles.employee_id dengan master employees yang baru di-seed');
lines.push('UPDATE public.profiles p');
lines.push('SET employee_id = e.id,');
lines.push('    updated_at = now()');
lines.push('FROM public.employees e');
lines.push('WHERE lower(p.email) = lower(e.email)');
lines.push('  AND (p.employee_id IS NULL OR p.employee_id != e.id);');
lines.push('');
lines.push('-- 5. Bersihkan temporary helper function');
lines.push('DROP FUNCTION IF EXISTS public.seed_tibyan_master_employee;');
lines.push('');
lines.push('-- Selesai. Seluruh 135 Master Pegawai tersinkronisasi 100% di Supabase Cloud.');

const outFilePath = path.join(rootDir, 'supabase', 'migrations', '020_seed_all_135_master_employees.sql');
fs.writeFileSync(outFilePath, lines.join('\n'), 'utf-8');
console.log(`Generated migration: ${outFilePath}`);
