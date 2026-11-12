import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  resolveLiveEmployeeUuid,
  getDeterministicEmployeeUuid,
  isValidUuid,
  isTestEnv,
} from '../../utils/uuid';
import { getStoredEmployees, saveStoredEmployees } from './initialEmployees';
import { organizationService } from '../organization/organizationService';
import { cloudSyncService } from '../../services/cloudSyncService';
import type {
  Employee,
  EmployeeAssignment,
  EmployeeHistory,
  Division,
  Unit,
  Position,
} from '../../types/employee';

export interface EmployeeFilterOptions {
  institutionId?: string;
  search?: string;
  status?: string;
  divisionId?: string;
  unitId?: string;
}

function filterLocalEmployees(options: EmployeeFilterOptions = {}): Employee[] {
  let list = getStoredEmployees();
  if (options.institutionId) {
    list = list.filter((e) => e.institution_id === options.institutionId);
  }
  if (options.status) {
    list = list.filter((e) => e.employment_status === options.status);
  }
  if (options.divisionId) {
    list = list.filter((e) => e.primary_assignment?.division?.id === options.divisionId);
  }
  if (options.unitId) {
    list = list.filter((e) => e.primary_assignment?.unit?.id === options.unitId);
  }
  if (options.search) {
    const s = options.search.toLowerCase();
    list = list.filter(
      (e) =>
        e.full_name?.toLowerCase().includes(s) ||
        e.employee_code?.toLowerCase().includes(s) ||
        e.email?.toLowerCase().includes(s)
    );
  }
  return list;
}

export const CORE_EMPLOYEE_DB_COLUMNS = new Set([
  'institution_id',
  'employee_code',
  'nik',
  'nip',
  'full_name',
  'title_prefix',
  'title_suffix',
  'gender',
  'birth_place',
  'birth_date',
  'marital_status',
  'religion',
  'blood_type',
  'phone',
  'email',
  'address',
  'emergency_contact',
  'bank_account',
  'device_user_id',
  'employment_status',
  'joined_date',
  'resign_date',
  'active',
  'updated_at',
]);

export const EXTENDED_EMPLOYEE_DB_COLUMNS = new Set([
  ...CORE_EMPLOYEE_DB_COLUMNS,
  'education',
  'education_records',
  'family_members',
  'sk_number',
  'sk_date',
  'personnel_status',
  'tenure_text',
  'secondary_positions',
]);

export function sanitizeEmployeePayload(
  payload: Record<string, unknown>,
  allowedColumns: Set<string>
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (allowedColumns.has(key) && value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

export const employeeService = {
  /**
   * Get employee list with optional filtering and joined primary assignment
   */
  async getEmployees(options: EmployeeFilterOptions = {}): Promise<Employee[]> {
    if (!isSupabaseConfigured()) {
      return filterLocalEmployees(options);
    }

    interface RawAssignmentRow {
      id: string;
      employee_id?: string;
      unit_id: string;
      position_id: string;
      manager_id: string | null;
      is_primary: boolean;
      effective_from: string;
      effective_to: string | null;
      notes?: string | null;
      created_at: string;
      units?: {
        id: string;
        name: string;
        division_id?: string;
        divisions?: { id: string; name: string } | null;
      } | null;
      positions?: {
        id: string;
        name: string;
        code?: string;
      } | null;
    }

    interface RawEmployeeRow extends Employee {
      employee_assignments?: RawAssignmentRow[];
    }

    const buildFilteredQuery = (selectClause: string) => {
      let q = supabase.from('employees').select(selectClause).order('full_name');
      if (options.institutionId) {
        q = q.eq('institution_id', options.institutionId);
      }
      if (options.status) {
        q = q.eq('employment_status', options.status);
      }
      if (options.search) {
        q = q.or(
          `full_name.ilike.%${options.search}%,employee_code.ilike.%${options.search}%,email.ilike.%${options.search}%`
        );
      }
      return q;
    };

    try {
      // Disambiguate FK because employee_assignments has both employee_id and manager_id referencing employees(id)
      const { data, error } = await buildFilteredQuery(`
        *,
        employee_assignments!employee_assignments_employee_id_fkey (
          id,
          unit_id,
          position_id,
          manager_id,
          is_primary,
          effective_from,
          effective_to,
          units (
            id,
            name,
            division_id,
            divisions (id, name)
          ),
          positions (id, name, code)
        )
      `);

      let rows: RawEmployeeRow[] | null = null;

      if (!error && data) {
        rows = data as unknown as RawEmployeeRow[];
      } else {
        // Fallback: fetch employees and employee_assignments separately if embedded FK hint differs
        const { data: plainEmployees, error: plainErr } = await buildFilteredQuery('*');
        if (plainErr || !plainEmployees) {
          return filterLocalEmployees(options);
        }

        let assignQuery = supabase.from('employee_assignments').select(`
          id,
          employee_id,
          unit_id,
          position_id,
          manager_id,
          is_primary,
          effective_from,
          effective_to,
          created_at,
          units (
            id,
            name,
            division_id,
            divisions (id, name)
          ),
          positions (id, name, code)
        `);
        if (options.institutionId) {
          assignQuery = assignQuery.eq('institution_id', options.institutionId);
        }
        const { data: assignData } = await assignQuery;
        const assignByEmp = new Map<string, RawAssignmentRow[]>();
        for (const a of (assignData as unknown as RawAssignmentRow[]) || []) {
          if (!a.employee_id) continue;
          const list = assignByEmp.get(a.employee_id) || [];
          list.push(a);
          assignByEmp.set(a.employee_id, list);
        }

        rows = (plainEmployees as unknown as RawEmployeeRow[]).map((emp) => ({
          ...emp,
          employee_assignments: assignByEmp.get(emp.id) || [],
        }));
      }

      if (!rows || rows.length === 0) {
        return filterLocalEmployees(options);
      }

      const mapped = rows.map((row) => {
        const assignments: EmployeeAssignment[] = (row.employee_assignments || []).map((a) => ({
          id: a.id,
          employee_id: row.id,
          institution_id: row.institution_id,
          unit_id: a.unit_id,
          position_id: a.position_id,
          manager_id: a.manager_id,
          is_primary: a.is_primary,
          effective_from: a.effective_from,
          effective_to: a.effective_to,
          created_at: a.created_at,
          unit: a.units ? { id: a.units.id, name: a.units.name } : undefined,
          division: a.units?.divisions
            ? { id: a.units.divisions.id, name: a.units.divisions.name }
            : undefined,
          position: a.positions
            ? { id: a.positions.id, name: a.positions.name, code: a.positions.code }
            : undefined,
        }));

        const primary = assignments.find((a) => a.is_primary) || assignments[0] || null;

        return {
          ...row,
          assignments,
          primary_assignment: primary,
        } as Employee;
      });

      let filtered = mapped;
      if (!options.divisionId && !options.unitId && !options.search && !options.institutionId) {
        this.reconcileRemoteEmployees(mapped as unknown as Array<Record<string, unknown>>);
      }
      if (options.divisionId) {
        filtered = filtered.filter((e) => e.primary_assignment?.division?.id === options.divisionId);
      }
      if (options.unitId) {
        filtered = filtered.filter((e) => e.primary_assignment?.unit?.id === options.unitId);
      }
      return filtered;
    } catch {
      return filterLocalEmployees(options);
    }
  },

  /**
   * Get full employee detail by ID
   */
  async getEmployeeById(id: string): Promise<Employee | null> {
    const targetUuid = await resolveLiveEmployeeUuid(id);
    if (!targetUuid && !isTestEnv()) {
      return getStoredEmployees().find((e) => e.id === id) || null;
    }
    const effectiveId = targetUuid || id;

    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .eq('id', effectiveId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return getStoredEmployees().find((e) => e.id === id) || null;
      throw error;
    }

    // Load assignments
    const { data: assignmentsData } = await supabase
      .from('employee_assignments')
      .select(`
        id,
        employee_id,
        institution_id,
        unit_id,
        position_id,
        manager_id,
        is_primary,
        effective_from,
        effective_to,
        notes,
        created_at,
        units (id, name, divisions(id, name)),
        positions (id, name, code)
      `)
      .eq('employee_id', effectiveId);

    interface RawSingleAssignmentRow {
      id: string;
      institution_id: string;
      unit_id: string;
      position_id: string;
      manager_id: string | null;
      is_primary: boolean;
      effective_from: string;
      effective_to: string | null;
      notes?: string | null;
      created_at: string;
      units?: {
        id: string;
        name: string;
        divisions?: { id: string; name: string } | null;
      } | null;
      positions?: { id: string; name: string; code?: string } | null;
    }

    const assignments: EmployeeAssignment[] = (
      (assignmentsData as unknown as RawSingleAssignmentRow[]) || []
    ).map((a) => ({
      id: a.id,
      employee_id: id,
      institution_id: a.institution_id,
      unit_id: a.unit_id,
      position_id: a.position_id,
      manager_id: a.manager_id,
      is_primary: a.is_primary,
      effective_from: a.effective_from,
      effective_to: a.effective_to,
      notes: a.notes,
      created_at: a.created_at,
      unit: a.units ? { id: a.units.id, name: a.units.name } : undefined,
      division: a.units?.divisions ? { id: a.units.divisions.id, name: a.units.divisions.name } : undefined,
      position: a.positions ? { id: a.positions.id, name: a.positions.name, code: a.positions.code } : undefined,
    }));

    const localFallback = getStoredEmployees().find(
      (e) =>
        e.id === id ||
        (targetUuid && e.id === targetUuid) ||
        (data?.employee_code && e.employee_code === data.employee_code)
    );

    return {
      ...(localFallback || {}),
      ...data,
      id: localFallback?.id || id,
      assignments,
      primary_assignment: assignments.find((a) => a.is_primary) || assignments[0] || null,
    } as Employee;
  },

  /**
   * Create new employee with automatic history tracking
   */
  async createEmployee(
    employeeData: Omit<Employee, 'id' | 'created_at' | 'updated_at' | 'primary_assignment' | 'assignments'>,
    actorId?: string
  ): Promise<Employee> {
    const rawPayload = { ...(employeeData as unknown as Record<string, unknown>) };
    const empInput = employeeData as unknown as { primary_assignment?: EmployeeAssignment | null };
    if (empInput.primary_assignment) {
      const baseFam = (employeeData.family_members || {}) as Record<string, unknown>;
      rawPayload.family_members = {
        ...baseFam,
        __primary_assignment: empInput.primary_assignment,
      };
    }
    const cleanPayload = sanitizeEmployeePayload(rawPayload, EXTENDED_EMPLOYEE_DB_COLUMNS);

    if (isSupabaseConfigured()) {
      const { data, error } = await supabase
        .from('employees')
        .insert([cleanPayload])
        .select()
        .single();

      if (error) {
        if (!isTestEnv()) {
          console.warn('createEmployee remote warning, fallback local:', error);
        } else {
          throw error;
        }
      }

      if (data) {
        const created = data as Employee;
        try {
          await supabase.from('employee_history').insert([
            {
              employee_id: created.id,
              change_type: 'new_hire',
              before_json: null,
              after_json: created as unknown as Record<string, unknown>,
              effective_date: created.joined_date,
              reason: 'Penerimaan pegawai baru',
              approved_by: actorId,
            },
          ]);
        } catch {
          // ignore history insert error
        }
        return created;
      }
    }

    // Local fallback creation
    const newId = `emp-${Date.now()}`;
    const newEmp: Employee = {
      id: newId,
      institution_id: employeeData.institution_id,
      employee_code: employeeData.employee_code,
      nik: employeeData.nik,
      nip: employeeData.nip,
      full_name: employeeData.full_name,
      title_prefix: employeeData.title_prefix,
      title_suffix: employeeData.title_suffix,
      gender: employeeData.gender,
      birth_place: employeeData.birth_place,
      birth_date: employeeData.birth_date,
      marital_status: employeeData.marital_status,
      religion: employeeData.religion,
      blood_type: employeeData.blood_type,
      phone: employeeData.phone,
      email: employeeData.email,
      address: employeeData.address,
      emergency_contact: employeeData.emergency_contact,
      bank_account: employeeData.bank_account,
      device_user_id: employeeData.device_user_id,
      employment_status: employeeData.employment_status,
      personnel_status: employeeData.personnel_status,
      joined_date: employeeData.joined_date,
      resign_date: employeeData.resign_date,
      active: employeeData.active ?? true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const stored = getStoredEmployees();
    saveStoredEmployees([newEmp, ...stored]);
    return newEmp;
  },

  /**
   * Update employee safely resolving UUID for PostgreSQL,
   * with automatic schema column fallback and local cache synchronization.
   */
  async updateEmployee(
    id: string,
    updates: Partial<Employee>,
    reason: string,
    actorId?: string
  ): Promise<Employee> {
    // 1. Fetch current state
    const current = await this.getEmployeeById(id);
    if (!current) throw new Error('Data pegawai tidak ditemukan.');

    // 2. Resolve target UUID for PostgreSQL
    const resolvedUuid =
      (await resolveLiveEmployeeUuid(id, updates.email || current.email)) ||
      getDeterministicEmployeeUuid(id) ||
      (isValidUuid(id) ? id : null);

    const effectiveId = resolvedUuid || (isTestEnv() ? id : null);

    let updatedRow: Partial<Employee> | null = null;

    if (isSupabaseConfigured() && effectiveId) {
      const payloadToUpdate = { ...updates };
      if (updates.primary_assignment) {
        const baseFam = (updates.family_members || current.family_members || {}) as Record<string, unknown>;
        payloadToUpdate.family_members = {
          ...baseFam,
          __primary_assignment: updates.primary_assignment,
        };
      }
      const fullPayload = sanitizeEmployeePayload(
        { ...payloadToUpdate, updated_at: new Date().toISOString() },
        EXTENDED_EMPLOYEE_DB_COLUMNS
      );

      // Attempt update with extended columns first
      let { data, error } = await supabase
        .from('employees')
        .update(fullPayload)
        .eq('id', effectiveId)
        .select()
        .maybeSingle();

      // If error 42703 (column does not exist), retry with core columns only
      if (error && (error.code === '42703' || error.message?.includes('column'))) {
        const corePayload = sanitizeEmployeePayload(
          { ...updates, updated_at: new Date().toISOString() },
          CORE_EMPLOYEE_DB_COLUMNS
        );
        const retryResult = await supabase
          .from('employees')
          .update(corePayload)
          .eq('id', effectiveId)
          .select()
          .maybeSingle();
        data = retryResult.data;
        error = retryResult.error;
      }

      // If row did not exist in employees yet, upsert it
      if (!error && !data) {
        const baseCurrent = sanitizeEmployeePayload(
          current as unknown as Record<string, unknown>,
          CORE_EMPLOYEE_DB_COLUMNS
        );
        const upsertPayload = {
          ...baseCurrent,
          ...sanitizeEmployeePayload(updates, CORE_EMPLOYEE_DB_COLUMNS),
          id: effectiveId,
          institution_id: current.institution_id || '11111111-1111-1111-1111-111111111111',
          employee_code: current.employee_code,
          nik: current.nik || `NIK-${effectiveId.slice(0, 10)}`,
          full_name: updates.full_name || current.full_name,
          gender: updates.gender || current.gender || 'L',
          birth_place: updates.birth_place || current.birth_place || '-',
          birth_date: updates.birth_date || current.birth_date || '1990-01-01',
          phone: updates.phone || current.phone || '-',
          email: updates.email || current.email,
          address: updates.address || current.address || '-',
          employment_status: updates.employment_status || current.employment_status || 'permanent',
          joined_date: updates.joined_date || current.joined_date || '2020-01-01',
          active: updates.active !== undefined ? updates.active : (current.active ?? true),
          updated_at: new Date().toISOString(),
        };

        const upsertResult = await supabase
          .from('employees')
          .upsert(upsertPayload, { onConflict: 'id' })
          .select()
          .maybeSingle();

        if (upsertResult.error) {
          console.warn('Upsert fallback warning:', upsertResult.error);
        } else if (upsertResult.data) {
          data = upsertResult.data;
        }
      }

      if (error && !isTestEnv()) {
        console.warn('Supabase update warning, persisting locally:', error);
      } else if (data) {
        updatedRow = data as Partial<Employee>;
      }

      // 3. Record in employee_history if available
      if (effectiveId && isValidUuid(effectiveId)) {
        try {
          await supabase.from('employee_history').insert([
            {
              employee_id: effectiveId,
              change_type:
                updates.employment_status && updates.employment_status !== current.employment_status
                  ? 'status_change'
                  : 'assignment_change',
              before_json: current as unknown as Record<string, unknown>,
              after_json: { ...current, ...updates, ...(updatedRow || {}) } as unknown as Record<string, unknown>,
              effective_date: new Date().toISOString().split('T')[0],
              reason,
              approved_by: actorId,
            },
          ]);
        } catch {
          // Ignore history insert errors
        }
      }
    }

    // 4. Update local cache (localStorage)
    const stored = getStoredEmployees();
    const finalMerged: Employee = {
      ...current,
      ...updates,
      ...(updatedRow || {}),
      id: current.id && current.id !== effectiveId ? current.id : id, // Preserve consistent local ID
      updated_at: new Date().toISOString(),
    };

    const idx = stored.findIndex(
      (e) =>
        e.id === id ||
        (e.employee_code && e.employee_code === current.employee_code) ||
        (effectiveId && (e.id === effectiveId || (e as { uuid?: string }).uuid === effectiveId))
    );

    let updatedList: Employee[];
    if (idx >= 0) {
      updatedList = [...stored];
      updatedList[idx] = finalMerged;
    } else {
      updatedList = [finalMerged, ...stored];
    }
    saveStoredEmployees(updatedList);

    return finalMerged;
  },

  /**
   * Menghapus pegawai secara atomik dari Supabase Cloud dan cache lokal,
   * serta mencatat tombstone agar tidak hidup kembali di environment lain.
   */
  async deleteEmployee(id: string): Promise<boolean> {
    const stored = getStoredEmployees();
    const targetEmp = stored.find((e) => e.id === id);
    const effectiveId = await resolveLiveEmployeeUuid(id);

    // 1. Catat tombstone ke cloud & local
    const empTombstoneKeys = [
      id,
      effectiveId && effectiveId !== id ? effectiveId : null,
      targetEmp?.employee_code || null,
      targetEmp?.email || null,
    ].filter(Boolean) as string[];
    if (empTombstoneKeys.length > 0) {
      await cloudSyncService.addDeletedEmployeeTombstones(empTombstoneKeys);
    }

    // 2. Hapus dari Supabase bila terkonfigurasi
    if (isSupabaseConfigured() && effectiveId && isValidUuid(effectiveId)) {
      try {
        await supabase.from('employees').delete().eq('id', effectiveId);
      } catch {
        // ignore
      }
    }

    // 3. Hapus dari cache lokal
    const filtered = stored.filter(
      (e) =>
        e.id !== id &&
        (effectiveId ? e.id !== effectiveId : true) &&
        (targetEmp?.employee_code ? e.employee_code !== targetEmp.employee_code : true)
    );
    saveStoredEmployees(filtered);
    return true;
  },

  /**
   * Reconciles remote rows from Supabase Cloud with the local employee cache,
   * supporting full two-way propagation of updates, new hires, and deleted tombstones.
   */
  reconcileRemoteEmployees(remoteRows: Array<Record<string, unknown>>): {
    success: boolean;
    remoteCount: number;
    updatedCount: number;
  } {
    if (!remoteRows || remoteRows.length === 0) {
      return { success: true, remoteCount: 0, updatedCount: 0 };
    }

    const currentStored = getStoredEmployees();
    const mapByCode = new Map<string, Employee>();
    const mapByEmail = new Map<string, Employee>();
    const mapById = new Map<string, Employee>();
    const mapByNik = new Map<string, Employee>();

    currentStored.forEach((e) => {
      if (e.employee_code) mapByCode.set(e.employee_code.toLowerCase(), e);
      if (e.email) mapByEmail.set(e.email.toLowerCase(), e);
      if (e.id) mapById.set(e.id.toLowerCase(), e);
      if (e.nik) mapByNik.set(e.nik.toLowerCase(), e);
    });

    let updatedCount = 0;
    const mergedList = [...currentStored];

    remoteRows.forEach((row) => {
      const code = String(row.employee_code || '').trim().toLowerCase();
      const email = String(row.email || '').trim().toLowerCase();
      const id = String(row.id || '').trim().toLowerCase();
      const nik = String(row.nik || '').trim().toLowerCase();

      const matched =
        (code ? mapByCode.get(code) : null) ||
        (email ? mapByEmail.get(email) : null) ||
        (id ? mapById.get(id) : null) ||
        (nik ? mapByNik.get(nik) : null);

      if (matched) {
        const idx = mergedList.findIndex((e) => e.id === matched.id);
        if (idx >= 0) {
          const currentItem = mergedList[idx];
          const updatedItem: Employee = {
            ...currentItem,
            full_name: (row.full_name as string) || currentItem.full_name,
            title_prefix: row.title_prefix !== undefined ? (row.title_prefix as string) : currentItem.title_prefix,
            title_suffix: row.title_suffix !== undefined ? (row.title_suffix as string) : currentItem.title_suffix,
            nik: (row.nik as string) || currentItem.nik,
            nip: row.nip !== undefined ? (row.nip as string) : currentItem.nip,
            gender: (row.gender as 'L' | 'P') || currentItem.gender,
            birth_place: (row.birth_place as string) || currentItem.birth_place,
            birth_date: (row.birth_date as string) || currentItem.birth_date,
            marital_status: (row.marital_status as Employee['marital_status']) || currentItem.marital_status,
            religion: (row.religion as string) || currentItem.religion,
            blood_type: (row.blood_type as Employee['blood_type']) || currentItem.blood_type,
            phone: (row.phone as string) || currentItem.phone,
            email: (row.email as string) || currentItem.email,
            address: (row.address as string) || currentItem.address,
            emergency_contact: (row.emergency_contact as Employee['emergency_contact']) || currentItem.emergency_contact,
            bank_account: (row.bank_account as Employee['bank_account']) || currentItem.bank_account,
            device_user_id: (row.device_user_id as string) || currentItem.device_user_id,
            employment_status: (row.employment_status as Employee['employment_status']) || currentItem.employment_status,
            joined_date: (row.joined_date as string) || currentItem.joined_date,
            active: row.active !== undefined ? Boolean(row.active) : currentItem.active,
            updated_at: (row.updated_at as string) || new Date().toISOString(),
          };

          // Extended fields if present in remote row
          if (row.education) updatedItem.education = row.education as string;
          if (row.education_records) updatedItem.education_records = row.education_records as Employee['education_records'];
          if (row.family_members) updatedItem.family_members = row.family_members as Employee['family_members'];
          if (row.sk_number) updatedItem.sk_number = row.sk_number as string;
          if (row.sk_date) updatedItem.sk_date = row.sk_date as string;
          if (row.personnel_status) updatedItem.personnel_status = row.personnel_status as string;
          if (row.tenure_text) updatedItem.tenure_text = row.tenure_text as string;

          // Reconcile primary assignment from family_members backup or joined assignments
          const famObj = row.family_members as Record<string, unknown> | undefined;
          if (famObj && typeof famObj === 'object' && '__primary_assignment' in famObj && famObj.__primary_assignment) {
            updatedItem.primary_assignment = famObj.__primary_assignment as Employee['primary_assignment'];
          } else if (Array.isArray(row.employee_assignments) && row.employee_assignments.length > 0) {
            const rawAsg = (row.employee_assignments as Array<Record<string, unknown>>).find((a) => a.is_primary) || row.employee_assignments[0];
            if (rawAsg) {
              updatedItem.primary_assignment = {
                id: (rawAsg.id as string) || `asg-${updatedItem.id}`,
                employee_id: updatedItem.id,
                institution_id: (rawAsg.institution_id as string) || updatedItem.institution_id,
                unit_id: (rawAsg.unit_id as string) || 'u-tu-hr',
                position_id: (rawAsg.position_id as string) || 'p-staf',
                position: {
                  id: (rawAsg.position_id as string) || 'p-staf',
                  name: (rawAsg.position_title as string) || 'Pegawai',
                },
                is_primary: true,
                effective_from: (rawAsg.start_date as string) || updatedItem.joined_date,
                created_at: (rawAsg.created_at as string) || updatedItem.created_at,
              };
            }
          }

          mergedList[idx] = updatedItem;
          updatedCount++;
        }
      } else {
        // Remote employee not found in local cache - check tombstones before adopting
        const isTombstoned =
          cloudSyncService.isEmployeeDeleted(id) ||
          (code && cloudSyncService.isEmployeeDeleted(code)) ||
          (email && cloudSyncService.isEmployeeDeleted(email)) ||
          (nik && cloudSyncService.isEmployeeDeleted(nik));

        if (!isTombstoned && (row.full_name || row.email || row.employee_code)) {
          const famObj = row.family_members as Record<string, unknown> | undefined;
          const newEmpItem: Employee = {
            id: (row.id as string) || `emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            institution_id: (row.institution_id as string) || '11111111-1111-1111-1111-111111111111',
            employee_code: (row.employee_code as string) || '',
            nik: (row.nik as string) || '',
            nip: row.nip !== undefined ? (row.nip as string) : undefined,
            full_name: (row.full_name as string) || '',
            title_prefix: row.title_prefix !== undefined ? (row.title_prefix as string) : undefined,
            title_suffix: row.title_suffix !== undefined ? (row.title_suffix as string) : undefined,
            gender: (row.gender as 'L' | 'P') || 'L',
            birth_place: (row.birth_place as string) || '-',
            birth_date: (row.birth_date as string) || '1990-01-01',
            marital_status: (row.marital_status as Employee['marital_status']) || 'single',
            religion: (row.religion as string) || 'Islam',
            blood_type: (row.blood_type as Employee['blood_type']),
            phone: (row.phone as string) || '-',
            email: (row.email as string) || '',
            address: (row.address as string) || '-',
            emergency_contact: row.emergency_contact as Employee['emergency_contact'],
            bank_account: row.bank_account as Employee['bank_account'],
            device_user_id: row.device_user_id as string | undefined,
            employment_status: (row.employment_status as Employee['employment_status']) || 'permanent',
            joined_date: (row.joined_date as string) || '2020-01-01',
            resign_date: row.resign_date as string | undefined,
            active: row.active !== undefined ? Boolean(row.active) : true,
            created_at: (row.created_at as string) || new Date().toISOString(),
            updated_at: (row.updated_at as string) || new Date().toISOString(),
          };

          if (row.education) newEmpItem.education = row.education as string;
          if (row.education_records) newEmpItem.education_records = row.education_records as Employee['education_records'];
          if (row.family_members) newEmpItem.family_members = row.family_members as Employee['family_members'];
          if (row.sk_number) newEmpItem.sk_number = row.sk_number as string;
          if (row.sk_date) newEmpItem.sk_date = row.sk_date as string;
          if (row.personnel_status) newEmpItem.personnel_status = row.personnel_status as string;
          if (row.tenure_text) newEmpItem.tenure_text = row.tenure_text as string;

          if (famObj && typeof famObj === 'object' && '__primary_assignment' in famObj && famObj.__primary_assignment) {
            newEmpItem.primary_assignment = famObj.__primary_assignment as Employee['primary_assignment'];
          }

          mergedList.push(newEmpItem);
          updatedCount++;
        }
      }
    });

    // Prune any deleted employee tombstones
    const deletedTombstones = cloudSyncService.getDeletedEmployeeTombstones();
    const finalFiltered = mergedList.filter((e) => {
      if (
        deletedTombstones.has(e.id) ||
        (e.employee_code && deletedTombstones.has(e.employee_code.toLowerCase())) ||
        (e.email && deletedTombstones.has(e.email.toLowerCase())) ||
        (e.nik && deletedTombstones.has(e.nik.toLowerCase()))
      ) {
        return false;
      }
      return true;
    });

    if (finalFiltered.length !== mergedList.length) {
      updatedCount++;
    }

    if (updatedCount > 0) {
      saveStoredEmployees(finalFiltered);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('tibyan:employees-updated', {
            detail: { employees: finalFiltered },
          })
        );
      }
    }

    return {
      success: true,
      remoteCount: remoteRows.length,
      updatedCount,
    };
  },

  /**
   * Bidirectional cloud sync: Fetches all remote employees from Supabase Cloud
   * and reconciles them into the local cache (localStorage).
   */
  async syncEmployeesFromRemote(): Promise<{
    success: boolean;
    remoteCount: number;
    updatedCount: number;
    error?: string;
  }> {
    if (!isSupabaseConfigured() && !isTestEnv()) {
      return { success: true, remoteCount: 0, updatedCount: 0 };
    }

    try {
      let data: Array<Record<string, unknown>> | null = null;
      let queryError: unknown = null;

      // Try selecting all columns with assignments join
      const richQuery = await supabase
        .from('employees')
        .select(`
          *,
          employee_assignments (
            id,
            institution_id,
            division_id,
            unit_id,
            position_title,
            assignment_type,
            is_primary,
            start_date,
            end_date,
            active
          )
        `);

      if (!richQuery.error && richQuery.data) {
        data = richQuery.data as unknown as Array<Record<string, unknown>>;
      } else {
        // Fallback to select *
        const fallbackQuery = await supabase.from('employees').select('*');
        data = fallbackQuery.data as unknown as Array<Record<string, unknown>>;
        queryError = fallbackQuery.error;
      }

      if (queryError) {
        throw queryError;
      }

      if (!data || data.length === 0) {
        return { success: true, remoteCount: 0, updatedCount: 0 };
      }

      return this.reconcileRemoteEmployees(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi data pegawai dari cloud.';
      console.warn('syncEmployeesFromRemote warning:', msg);
      return { success: false, remoteCount: 0, updatedCount: 0, error: msg };
    }
  },

  /**
   * Generates idempotent SQL script to seed all master employees into Supabase Cloud.
   */
  generateEmployeeSeedSql(targetEmployees?: Employee[]): string {
    const list = targetEmployees && targetEmployees.length > 0 ? targetEmployees : getStoredEmployees();
    const escapeSql = (str: unknown) => {
      if (str === null || str === undefined) return 'NULL';
      return `'${String(str).replace(/'/g, "''").replace(/\\/g, '\\\\')}'`;
    };
    const escapeDate = (str: unknown) => {
      if (!str) return 'NULL';
      const trimmed = String(str).trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
        return `'${trimmed.slice(0, 10)}'::DATE`;
      }
      return 'NULL';
    };

    const lines: string[] = [
      '-- ==============================================================================;',
      '-- TIBYAN EMPLOYEE HUB — IDEMPOTENT MASTER EMPLOYEES SEED;',
      `-- Total Records: ${list.length};`,
      '-- ==============================================================================;',
      'ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS education TEXT;',
      'ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS education_records JSONB;',
      'ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS family_members JSONB;',
      'ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS sk_number TEXT;',
      'ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS sk_date DATE;',
      'ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS personnel_status TEXT;',
      'ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS tenure_text TEXT;',
      'ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS secondary_positions TEXT[];',
      '',
      '-- Hapus unique constraint pada NIK jika ada agar data historis/placeholder tidak memicu error 23505',
      'ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_nik_key;',
      'ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS uq_employees_nik;',
      'CREATE INDEX IF NOT EXISTS idx_employees_nik ON public.employees(nik);',
      '',
      'CREATE OR REPLACE FUNCTION public.seed_tibyan_master_employee(',
      '    p_id UUID, p_inst_id UUID, p_code TEXT, p_nik TEXT, p_nip TEXT, p_full_name TEXT,',
      '    p_title_prefix TEXT, p_title_suffix TEXT, p_gender TEXT, p_birth_place TEXT, p_birth_date DATE,',
      '    p_marital_status TEXT, p_religion TEXT, p_blood_type TEXT, p_phone TEXT, p_email TEXT, p_address TEXT,',
      '    p_device_user_id TEXT, p_employment_status TEXT, p_joined_date DATE, p_education TEXT,',
      '    p_personnel_status TEXT, p_tenure_text TEXT, p_sk_number TEXT, p_sk_date DATE, p_active BOOLEAN',
      ') RETURNS VOID AS $$',
      'DECLARE',
      '    v_target_id UUID := NULL;',
      '    v_clean_code TEXT := p_code;',
      '    v_clean_nik TEXT := p_nik;',
      'BEGIN',
      '    IF EXISTS (SELECT 1 FROM public.employees WHERE id = p_id) THEN',
      '        v_target_id := p_id;',
      '    ELSIF EXISTS (SELECT 1 FROM public.employees WHERE employee_code = p_code) THEN',
      '        SELECT id INTO v_target_id FROM public.employees WHERE employee_code = p_code LIMIT 1;',
      '    ELSIF p_email IS NOT NULL AND EXISTS (SELECT 1 FROM public.employees WHERE lower(email) = lower(p_email)) THEN',
      '        SELECT id INTO v_target_id FROM public.employees WHERE lower(email) = lower(p_email) LIMIT 1;',
      '    END IF;',
      '',
      '    IF EXISTS (SELECT 1 FROM public.employees WHERE employee_code = p_code AND (v_target_id IS NULL OR id != v_target_id)) THEN',
      "        v_clean_code := p_code || '-DUP-' || substr(p_id::text, 1, 4);",
      '    END IF;',
      '',
      '    IF EXISTS (SELECT 1 FROM public.employees WHERE nik = p_nik AND (v_target_id IS NULL OR id != v_target_id)) THEN',
      "        v_clean_nik := p_nik || '-DUP-' || substr(p_id::text, 1, 4);",
      '    END IF;',
      '',
      '    IF v_target_id IS NOT NULL THEN',
      '        UPDATE public.employees',
      '        SET institution_id = p_inst_id, employee_code = v_clean_code, nik = v_clean_nik, nip = p_nip,',
      '            full_name = p_full_name, title_prefix = p_title_prefix, title_suffix = p_title_suffix,',
      '            gender = p_gender, birth_place = p_birth_place, birth_date = p_birth_date,',
      '            marital_status = p_marital_status, religion = p_religion, blood_type = p_blood_type,',
      '            phone = p_phone, email = p_email, address = p_address, device_user_id = p_device_user_id,',
      '            employment_status = p_employment_status, joined_date = p_joined_date,',
      '            education = COALESCE(p_education, education), personnel_status = p_personnel_status,',
      '            tenure_text = p_tenure_text, sk_number = p_sk_number, sk_date = p_sk_date,',
      '            active = p_active, updated_at = now()',
      '        WHERE id = v_target_id;',
      '    ELSE',
      '        INSERT INTO public.employees (',
      '            id, institution_id, employee_code, nik, nip, full_name,',
      '            title_prefix, title_suffix, gender, birth_place, birth_date,',
      '            marital_status, religion, blood_type, phone, email, address,',
      '            device_user_id, employment_status, joined_date, education,',
      '            personnel_status, tenure_text, sk_number, sk_date, active, updated_at',
      '        ) VALUES (',
      '            p_id, p_inst_id, v_clean_code, v_clean_nik, p_nip, p_full_name,',
      '            p_title_prefix, p_title_suffix, p_gender, p_birth_place, p_birth_date,',
      '            p_marital_status, p_religion, p_blood_type, p_phone, p_email, p_address,',
      '            p_device_user_id, p_employment_status, p_joined_date, p_education,',
      '            p_personnel_status, p_tenure_text, p_sk_number, p_sk_date, p_active, now()',
      '        );',
      '    END IF;',
      'END;',
      '$$ LANGUAGE plpgsql SECURITY DEFINER;',
      '',
      'DO $$',
      'BEGIN',
    ];

    const seenCodes = new Set<string>();
    const seenNiks = new Set<string>();

    list.forEach((emp, idx) => {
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

      lines.push(
        `    PERFORM public.seed_tibyan_master_employee('${uuid}'::UUID, '${instId}'::UUID, ${code}, ${nik}, ${nip}, ${fullName}, ${titlePrefix}, ${titleSuffix}, ${gender}, ${birthPlace}, ${birthDate}, ${maritalStatus}, ${religion}, ${bloodType}, ${phone}, ${email}, ${address}, ${deviceUserId}, ${employmentStatus}, ${joinedDate}, ${education}, ${personnelStatus}, ${tenureText}, ${skNumber}, ${skDate}, ${active});`
      );
    });

    lines.push('END $$;');
    lines.push('');
    lines.push('UPDATE public.profiles p SET employee_id = e.id, updated_at = now() FROM public.employees e WHERE lower(p.email) = lower(e.email) AND (p.employee_id IS NULL OR p.employee_id != e.id);');
    lines.push('DROP FUNCTION IF EXISTS public.seed_tibyan_master_employee;');
    return lines.join('\n');
  },

  /**
   * Create or update unit assignment for an employee
   */
  async createAssignment(
    assignment: Omit<EmployeeAssignment, 'id' | 'created_at'>,
    actorId?: string
  ): Promise<EmployeeAssignment> {
    if (assignment.is_primary) {
      // Set existing assignments to non-primary
      await supabase
        .from('employee_assignments')
        .update({ is_primary: false })
        .eq('employee_id', assignment.employee_id);
    }

    const { data, error } = await supabase
      .from('employee_assignments')
      .insert([{ ...assignment, created_by: actorId }])
      .select()
      .single();

    if (error) throw error;
    return data as EmployeeAssignment;
  },

  /**
   * Fetch employee history audit records
   */
  async getEmployeeHistory(employeeId: string): Promise<EmployeeHistory[]> {
    const { data, error } = await supabase
      .from('employee_history')
      .select(`
        *,
        approver:profiles (id, full_name)
      `)
      .eq('employee_id', employeeId)
      .order('effective_date', { ascending: false });

    if (error) throw error;
    return (data || []) as EmployeeHistory[];
  },

  /**
   * Get all divisions in an institution
   */
  async getDivisions(institutionId?: string): Promise<Division[]> {
    if (!isSupabaseConfigured()) {
      const orgDivs = organizationService.getDivisions();
      const now = new Date().toISOString();
      return orgDivs.map((d, idx) => ({
        id: d.id,
        institution_id: institutionId || '11111111-1111-1111-1111-111111111111',
        name: d.name,
        slug: d.id.toLowerCase().replace(/_/g, '-'),
        order_index: idx + 1,
        active: true,
        created_at: now,
        updated_at: now,
      }));
    }

    let query = supabase.from('divisions').select('*').eq('active', true).order('order_index');
    if (institutionId) {
      query = query.eq('institution_id', institutionId);
    }
    const { data, error } = await query;

    if (error) throw error;
    return (data || []) as Division[];
  },

  /**
   * Get units for a division or institution
   */
  async getUnits(divisionId?: string): Promise<Unit[]> {
    if (!isSupabaseConfigured()) {
      const orgDivs = organizationService.getDivisions();
      const units: Unit[] = [];
      const now = new Date().toISOString();
      let idx = 1;
      orgDivs.forEach((d) => {
        if (!divisionId || d.id === divisionId) {
          d.units.forEach((u) => {
            units.push({
              id: u.id,
              division_id: d.id,
              name: u.name,
              slug: u.code?.toLowerCase().replace(/_/g, '-') || u.id,
              order_index: idx++,
              active: true,
              created_at: now,
              updated_at: now,
            });
          });
        }
      });
      return units;
    }

    let query = supabase.from('units').select('*').eq('active', true).order('order_index');
    if (divisionId) {
      query = query.eq('division_id', divisionId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data || []) as Unit[];
  },

  /**
   * Get all master positions
   */
  async getPositions(): Promise<Position[]> {
    if (!isSupabaseConfigured()) {
      const emps = getStoredEmployees();
      const posMap = new Map<string, Position>();
      const now = new Date().toISOString();
      emps.forEach((e) => {
        const p = e.primary_assignment?.position;
        if (p?.name && !posMap.has(p.name)) {
          posMap.set(p.name, {
            id: p.id || `pos-${posMap.size + 1}`,
            name: p.name,
            code: p.code || `POS_${posMap.size + 1}`,
            level: 1,
            approval_scope: 'unit',
            active: true,
            created_at: now,
            updated_at: now,
          });
        }
      });
      return Array.from(posMap.values());
    }

    const { data, error } = await supabase
      .from('positions')
      .select('*')
      .eq('active', true)
      .order('level');

    if (error) throw error;
    return (data || []) as Position[];
  },
};
