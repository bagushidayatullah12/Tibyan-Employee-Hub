import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// 1. Read initialEmployees.ts
const empFilePath = path.join(rootDir, 'src', 'modules', 'employees', 'initialEmployees.ts');
const empFileContent = fs.readFileSync(empFilePath, 'utf-8');

// Extract JSON array from export const INITIAL_EMPLOYEES: Employee[] = [ ... ];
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

// 2. Canonical Synthetic Demo Users metadata (Uji Cepat Role & Tenant — ZERO Real PII)
const demoUsers = [
  {
    authId: 'a0000000-0000-0000-0000-000000000001',
    email: 'superadmin@tibyan.sch.id',
    fullName: 'Dr. H. Muhammad Ilyas, M.A.',
    phone: '+62 812-0000-1001',
    roleCode: 'super_admin',
    institutionId: '11111111-1111-1111-1111-111111111111',
    employeeId: 'bbbbbbbb-0001-0000-0000-000000000001',
    deviceUserId: '004',
  },
  {
    authId: 'a0000000-0000-0000-0000-000000000002',
    email: 'pembina@tibyan.sch.id',
    fullName: 'H. Abdullah Karim, M.Sos.',
    phone: '+62 812-0000-1002',
    roleCode: 'pembina_yayasan',
    institutionId: '11111111-1111-1111-1111-111111111111',
    employeeId: 'bbbbbbbb-0002-0000-0000-000000000002',
    deviceUserId: '062',
  },
  {
    authId: 'a0000000-0000-0000-0000-000000000003',
    email: 'admin.hr.ikhwan@tibyan.sch.id',
    fullName: 'Ustadz Ahmad Fauzi, M.Pd.',
    phone: '+62 812-0000-1003',
    roleCode: 'admin_hr',
    institutionId: '11111111-1111-1111-1111-111111111111',
    employeeId: 'bbbbbbbb-0003-0000-0000-000000000003',
    deviceUserId: '008',
  },
  {
    authId: 'a0000000-0000-0000-0000-000000000004',
    email: 'admin.hr.akhwat@tibyan.sch.id',
    fullName: 'Ustadzah Siti Maryam, S.Pd.I',
    phone: '+62 812-0000-1004',
    roleCode: 'admin_hr',
    institutionId: '22222222-2222-2222-2222-222222222222',
    employeeId: 'bbbbbbbb-0004-0000-0000-000000000004',
    deviceUserId: '020',
  },
  {
    authId: 'a0000000-0000-0000-0000-000000000005',
    email: 'admin.payroll@tibyan.sch.id',
    fullName: 'Ustadz Salman Al-Farisi, S.Sos.',
    phone: '+62 812-0000-1005',
    roleCode: 'admin_payroll',
    institutionId: '11111111-1111-1111-1111-111111111111',
    employeeId: 'bbbbbbbb-0005-0000-0000-000000000005',
    deviceUserId: '004',
  },
  {
    authId: 'a0000000-0000-0000-0000-000000000006',
    email: 'pimpinan@tibyan.sch.id',
    fullName: 'Ustadz Farhan Hakim, S.Pd., M.Pd.',
    phone: '+62 812-0000-1006',
    roleCode: 'pimpinan_pesantren',
    institutionId: '11111111-1111-1111-1111-111111111111',
    employeeId: 'bbbbbbbb-0006-0000-0000-000000000006',
    deviceUserId: '002',
  },
  {
    authId: 'a0000000-0000-0000-0000-000000000007',
    email: 'kadiv.akademik@tibyan.sch.id',
    fullName: 'Ustadzah Aisyah Rahmah, S.Pd.',
    phone: '+62 812-0000-1007',
    roleCode: 'kepala_divisi',
    institutionId: '11111111-1111-1111-1111-111111111111',
    employeeId: 'bbbbbbbb-0007-0000-0000-000000000007',
    deviceUserId: '005',
  },
  {
    authId: 'a0000000-0000-0000-0000-000000000008',
    email: 'kaunit.diniyah@tibyan.sch.id',
    fullName: 'Ustadz Umar Mukhtar, S.Pd.I',
    phone: '+62 812-0000-1008',
    roleCode: 'kepala_unit',
    institutionId: '11111111-1111-1111-1111-111111111111',
    employeeId: 'bbbbbbbb-0008-0000-0000-000000000008',
    deviceUserId: '008',
  },
  {
    authId: 'a0000000-0000-0000-0000-000000000009',
    email: 'recruitment@tibyan.sch.id',
    fullName: 'Ustadzah Khadijah Azzahra, S.Pd.I',
    phone: '+62 812-0000-1009',
    roleCode: 'recruiter',
    institutionId: '11111111-1111-1111-1111-111111111111',
    employeeId: 'bbbbbbbb-0009-0000-0000-000000000009',
    deviceUserId: '001',
  },
  {
    authId: 'a0000000-0000-0000-0000-000000000010',
    email: 'pegawai.demo@tibyan.sch.id',
    fullName: 'Ustadz Ahmad Zaki, S.Pd.I, M.Sos.',
    phone: '+62 812-0000-1010',
    roleCode: 'pegawai',
    institutionId: '11111111-1111-1111-1111-111111111111',
    employeeId: 'bbbbbbbb-0010-0000-0000-000000000010',
    deviceUserId: '001',
  },
];

function sanitizeNameToUsername(name) {
  if (!name) return 'pegawai';
  let clean = name.includes(',') ? name.split(',')[0].trim() : name.trim();
  const prefixRegex =
    /^(?:(?:Prof|Dr|dr|Drs|Dra|Ir|K\.?H|KH|H|Hj)\.?(?=\s|\.|$)\s*|(?:(?:Al-)?(?:Ustadzah|Ustazah|Ustadz|Ust)|Kyai|Kiai|Gus|Ning|Bpk|Bapak|Ibu)\b(?:\.|\s+)\s*)/i;
  while (prefixRegex.test(clean)) {
    const after = clean.replace(prefixRegex, '').trim();
    if (!after || after === clean) break;
    clean = after;
  }
  clean = clean
    .replace(/\b(S\.?Pd\.?I?|M\.?Pd\.?I?|Lc\.?|M\.?A\.?|S\.?Sos\.?|M\.?Sos\.?|S\.?Kom\.?|M\.?Kom\.?|S\.?T\.?|M\.?T\.?|S\.?E\.?|M\.?M\.?|S\.?Ag\.?|M\.?Ag\.?|S\.?Psi\.?|M\.?Psi\.?|S\.?Si\.?|M\.?Si\.?|S\.?H\.?|M\.?H\.?|Gr\.?|S\.?Th\.?I\.?|Ph\.?D\.?|Al-Hafizh|Al-Hafiz)\b/gi, '')
    .trim()
    .toLowerCase();
  const parts = clean.replace(/[-_]/g, ' ').replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'pegawai';
  return parts.join('.');
}

function detectRoleFromPosition(positionTitle) {
  if (!positionTitle) return 'pegawai';
  const pos = positionTitle.toLowerCase();
  if (pos.includes('pimpinan') || pos.includes('mudir') || pos.includes('kepala cabang')) return 'pimpinan_pesantren';
  if (pos.includes('pembina yayasan')) return 'pembina_yayasan';
  if (pos.includes('kepegawaian') || pos.includes('admin hr') || pos.includes('sdm')) return 'admin_hr';
  if (pos.includes('keuangan') || pos.includes('payroll') || pos.includes('bendahara')) return 'admin_payroll';
  if (pos.includes('kepala bagian') || pos.includes('kepala divisi')) return 'kepala_divisi';
  if (pos.includes('kepala unit') || pos.includes('koordinator')) return 'kepala_unit';
  if (pos.includes('rekrutmen') || pos.includes('recruiter')) return 'recruiter';
  return 'pegawai';
}

function escapeSql(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/'/g, "''");
}

// Shared SQL parts
const readSqlPart = (rel) => fs.readFileSync(path.join(rootDir, ...rel.split('/')), 'utf-8').trim();
const migration015 = readSqlPart('supabase/migrations/015_fix_auth_user_provisioning_employee_link.sql');
const seedHelper = readSqlPart('supabase/seed_helpers/seed_tibyan_auth_user.sql');

const bootstrapPassword = process.env.SEED_BOOTSTRAP_PASSWORD;
if (!bootstrapPassword || bootstrapPassword.length < 12) {
  throw new Error('Set SEED_BOOTSTRAP_PASSWORD (>= 12 chars) in local environment before generating untracked seed SQL.');
}

// Generate SQL (UNTRACKED LOCAL OUTPUT ONLY — gitignored)
let sql = `-- ==============================================================================
-- TIBYAN EMPLOYEE HUB — IDEMPOTENT AUTH USERS SEED FOR SUPABASE (LOCAL ONLY)
-- ==============================================================================
-- PERINGATAN KEAMANAN: Jangan pernah commit file hasil generate ini ke Git!
-- ==============================================================================

-- 0. Pastikan ekstensi pgcrypto aktif untuk enkripsi password bcrypt
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

-- 0.1 Perbaikan trigger privilege escalation agar operasi DELETE pada role_assignments tidak dibatalkan secara diam-diam (RETURN OLD pada DELETE)
CREATE OR REPLACE FUNCTION public.check_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

-- ==============================================================================
-- 1. PERBAIKAN TRIGGER PROVISIONING (isi migration 015, idempoten)
--    Trigger 014 meng-update kolom employees.user_id yang tidak ada (error 42703).
-- ==============================================================================
${migration015}

-- ==============================================================================
-- 2. HELPER SEED SEMENTARA
-- ==============================================================================
${seedHelper}

-- ==============================================================================
-- 3. INSERT / UPDATE AKUN KE auth.users + auth.identities
-- ==============================================================================
DO $$
DECLARE
    v_pwd_hash TEXT;
BEGIN
    -- Hitung hash bcrypt dari env SEED_BOOTSTRAP_PASSWORD (bukan literal hardcoded)
    v_pwd_hash := extensions.crypt('${escapeSql(bootstrapPassword)}', extensions.gen_salt('bf', 10));

    -- BAGIAN 3A: 10 CANONICAL DEMO USERS (Uji Cepat Role & Tenant)
`;

// Demo users SQL
for (const u of demoUsers) {
  const fullName = escapeSql(u.fullName);
  const phone = escapeSql(u.phone || '');
  const empId = escapeSql(u.employeeId || '');
  const devId = escapeSql(u.deviceUserId || '');
  sql += `    PERFORM public.seed_tibyan_auth_user('${u.authId}', '${u.email}', v_pwd_hash, '${fullName}', '${u.roleCode}', '${u.institutionId}'::UUID, '${empId}', '${phone}', '${devId}');\n`;
}

sql += `
    -- BAGIAN 3B: SELURUH 135 MASTER PEGAWAI PONPES AT TIBYAN (Total 145 Akun Sistem)
`;

// Employee users SQL
const seenEmails = new Set(demoUsers.map((d) => d.email.toLowerCase()));

for (let i = 0; i < employees.length; i++) {
  const emp = employees[i];
  const numId = parseInt(emp.id.replace('emp-', ''), 10) || i + 1;
  const hex = numId.toString(16).padStart(12, '0');
  const authUuid = `a0000000-0000-0000-0000-${hex}`;

  const isBagus = emp.id === 'emp-095' || emp.employee_code === 'TYB-IKH-260040' || emp.full_name.toLowerCase().includes('bagus hidayatullah');

  let email;
  if (isBagus) {
    email = 'bagus.hidayatullah.s.pd@tibyan.sch.id';
  } else {
    const rawUsername = sanitizeNameToUsername(emp.full_name);
    const numMatch = (emp.employee_code || '').match(/\d+$/);
    const codeSuffix = numMatch ? numMatch[0] : (emp.device_user_id || '001');
    const devicePart = emp.device_user_id ? String(emp.device_user_id).trim().toLowerCase().replace(/[^a-z0-9]/g, '') : codeSuffix;
    email = `${rawUsername}.${devicePart}@tibyan.sch.id`.toLowerCase();

    // Guard collision
    if (seenEmails.has(email)) {
      email = `${rawUsername}.${emp.employee_code.toLowerCase().replace(/[^a-z0-9]/g, '')}@tibyan.sch.id`;
    }
  }
  seenEmails.add(email);

  const role = isBagus ? 'super_admin' : detectRoleFromPosition(emp.primary_assignment?.position?.name);
  const instId = emp.institution_id || '11111111-1111-1111-1111-111111111111';
  const fullName = escapeSql(emp.full_name);
  const phone = escapeSql(emp.phone || '');
  const deviceUserId = escapeSql(emp.device_user_id || '');
  const empUuid = `bbbbbbbb-${numId.toString().padStart(4, '0')}-0000-0000-${hex}`;

  sql += `    PERFORM public.seed_tibyan_auth_user('${authUuid}', '${email}', v_pwd_hash, '${fullName}', '${role}', '${instId}'::UUID, '${empUuid}', '${phone}', '${deviceUserId}');\n`;
}

sql += `END $$;

-- ==============================================================================
-- 4. SINKRONISASI PROFIL, ROLE, DAN RELASI PEGAWAI + BERSIHKAN HELPER
-- ==============================================================================
DO $$
DECLARE
    r RECORD;
    v_total INT := 0;
    v_profiles INT := 0;
    v_bagus_prof UUID;
    v_role_sa UUID;
    v_role_peg UUID;
BEGIN
    FOR r IN
        SELECT id, email, raw_user_meta_data AS meta
        FROM auth.users
        WHERE lower(email) LIKE '%@attibyan.sch.id' OR lower(email) LIKE '%@tibyan.sch.id'
    LOOP
        v_total := v_total + 1;
        IF public.upsert_provisioned_profile(
            r.id,
            r.email,
            COALESCE(r.meta->>'full_name', split_part(r.email, '@', 1)),
            r.meta->>'phone',
            r.meta->>'role_code',
            public.resolve_provisioning_institution(r.meta->>'institution_id'),
            public.resolve_provisioning_employee(r.meta->>'employee_id', r.email)
        ) IS NOT NULL THEN
            v_profiles := v_profiles + 1;
        END IF;
    END LOOP;

    -- Tautkan profil ke record pegawai via metadata employee_id di auth.users (jika berupa UUID valid)
    UPDATE public.profiles p
    SET employee_id = (u.raw_user_meta_data->>'employee_id')::UUID,
        updated_at = now()
    FROM auth.users u
    WHERE p.employee_id IS NULL
      AND p.auth_user_id = u.id
      AND u.raw_user_meta_data->>'employee_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = (u.raw_user_meta_data->>'employee_id')::UUID
      );

    -- Tautkan profil ke record pegawai via kecocokan email jika masih belum tertaut
    UPDATE public.profiles p
    SET employee_id = e.id,
        updated_at = now()
    FROM public.employees e
    WHERE p.employee_id IS NULL
      AND lower(e.email) = lower(p.email);

    -- Pastikan pegawai yang tertaut akun berstatus aktif
    UPDATE public.employees e
    SET active = true,
        updated_at = now()
    FROM public.profiles p
    WHERE p.employee_id = e.id;

    -- Multi-role assignment untuk Bagus Hidayatullah (Super Admin + Pegawai)
    SELECT id INTO v_bagus_prof FROM public.profiles WHERE lower(email) = 'bagus.hidayatullah.s.pd@tibyan.sch.id' LIMIT 1;
    SELECT id INTO v_role_sa FROM public.roles WHERE code = 'super_admin' LIMIT 1;
    SELECT id INTO v_role_peg FROM public.roles WHERE code = 'pegawai' LIMIT 1;

    IF v_bagus_prof IS NOT NULL THEN
        DELETE FROM public.role_assignments WHERE profile_id = v_bagus_prof;

        IF v_role_sa IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM public.role_assignments
                WHERE profile_id = v_bagus_prof AND role_id = v_role_sa
            ) THEN
                INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
                VALUES (v_bagus_prof, v_role_sa, NULL, 'global', NULL);
            END IF;
        END IF;

        IF v_role_peg IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM public.role_assignments
                WHERE profile_id = v_bagus_prof AND role_id = v_role_peg
            ) THEN
                INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
                VALUES (v_bagus_prof, v_role_peg, '11111111-1111-1111-1111-111111111111'::UUID, 'institution', '11111111-1111-1111-1111-111111111111'::UUID);
            END IF;
        END IF;
    END IF;

    RAISE NOTICE 'ALHAMDULILLAH: % akun ada di auth.users, % tersinkron ke public.profiles.', v_total, v_profiles;
END $$;

DROP FUNCTION IF EXISTS public.seed_tibyan_auth_user(UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT);
`;

const outputPath = path.join(rootDir, 'supabase', 'seed_auth_users.sql');
fs.writeFileSync(outputPath, sql, 'utf-8');
console.log(`Successfully generated ${outputPath} (${sql.length} bytes)`);

const migrationPath = path.join(rootDir, 'supabase', 'migrations', '018_seed_all_145_user_accounts.sql');
fs.writeFileSync(migrationPath, sql, 'utf-8');
console.log(`Successfully generated ${migrationPath} (${sql.length} bytes)`);
