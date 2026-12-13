import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import * as supabaseModule from '../../lib/supabase';
import { resolveLiveEmployeeUuid, isTestEnv, isValidUuid } from '../../utils/uuid';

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
import type {
  EmploymentContract,
  ContractFormPayload,
  ContractStatus,
} from '../../types/contract';
import type { EmployeeDocument } from '../../types/document';
import { calculateContractExpiry } from '../../utils/contractReminders';
import { getStoredEmployees, saveStoredEmployees } from '../employees/initialEmployees';

export const LOCAL_CONTRACTS_STORAGE_KEY = 'tibyan_employment_contracts_v1';

export function isDummyContract(contract: {
  id?: string;
  contract_no?: string;
  notes?: string | null;
}): boolean {
  if (!contract) return false;
  const dummyIds = [
    'dddddd01-0000-0000-0000-000000000001',
    'dddddd02-0000-0000-0000-000000000002',
    'dddddd03-0000-0000-0000-000000000003',
  ];
  if (contract.id && dummyIds.includes(contract.id)) return true;
  if (contract.id && (contract.id.startsWith('sk-emp-') || contract.id.startsWith('sk-bbbbbbbb-'))) return true;
  const dummyNos = ['PKWT-IKH-2025-012', 'PKWT-IKH-2025-010', 'PKWTT-IKH-2015-001'];
  if (contract.contract_no && dummyNos.includes(contract.contract_no)) return true;
  if (
    contract.notes &&
    (contract.notes.includes('Kontrak Guru Tahfizh Tahun ke-2') ||
      contract.notes.includes('Kontrak Kepala Unit') ||
      contract.notes.includes('Karyawan Tetap Admin HR'))
  ) {
    return true;
  }
  return false;
}


function hydrateContract(contract: EmploymentContract): EmploymentContract {
  const employees = getStoredEmployees();
  const emp = employees.find((e) => e.id === contract.employee_id);
  const isPermanent = contract.contract_type === 'pkwtt' || !contract.end_date;
  const expiry = calculateContractExpiry(isPermanent ? null : contract.end_date);

  return {
    ...contract,
    end_date: isPermanent ? null : contract.end_date,
    employee: emp
      ? {
          id: emp.id,
          full_name: emp.full_name,
          employee_code: emp.employee_code,
        }
      : contract.employee,
    expiry_urgency: contract.status === 'terminated' ? 'safe' : expiry.urgency,
    days_remaining: isPermanent || contract.status === 'terminated' ? null : expiry.daysRemaining,
  };
}

export function getStoredContracts(): EmploymentContract[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = localStorage.getItem(LOCAL_CONTRACTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as EmploymentContract[];
      if (Array.isArray(parsed)) {
        // Otomatis bersihkan sampel dummy contracts yang tersimpan di localStorage
        const clean = parsed.filter((c) => !isDummyContract(c));
        if (clean.length !== parsed.length) {
          saveStoredContracts(clean);
        }
        return clean.map(hydrateContract);
      }
    }
  } catch {
    // fallback to empty
  }
  return [];
}

export const TEST_FIXTURE_CONTRACTS: EmploymentContract[] = [
  {
    id: 'test-cnt-001',
    employee_id: 'emp-001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    contract_no: 'SK/TEST/2026/001',
    contract_type: 'pkwt',
    start_date: '2026-01-01',
    end_date: '2027-01-01',
    effective_date: '2026-01-01',
    status: 'active',
    salary_rate: 4500000,
    notes: 'Fixture kontrak untuk pengujian',
    reminder_sent_3mo: false,
    reminder_sent_2mo: false,
    reminder_sent_1mo: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

export function _seedTestContracts(contracts?: EmploymentContract[]): void {
  const seedList = contracts || TEST_FIXTURE_CONTRACTS;
  saveStoredContracts(seedList);
}

export function _clearAllContracts(): void {
  saveStoredContracts([]);
}

export function saveStoredContracts(contracts: EmploymentContract[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_CONTRACTS_STORAGE_KEY, JSON.stringify(contracts));
  } catch {
    // ignore storage errors
  }
}

function syncEmployeeRecordFromContract(contract: EmploymentContract): void {
  const employees = getStoredEmployees();
  const idx = employees.findIndex((e) => e.id === contract.employee_id);
  if (idx === -1) return;

  const nextEmploymentStatus =
    contract.contract_type === 'pkwtt'
      ? 'permanent'
      : contract.contract_type === 'probation'
        ? 'probation'
        : 'contract';

  const nextEmployees = [...employees];
  nextEmployees[idx] = {
    ...nextEmployees[idx],
    sk_number: contract.contract_no,
    sk_date: contract.effective_date || contract.start_date,
    employment_status: nextEmploymentStatus,
    updated_at: new Date().toISOString(),
  };
  saveStoredEmployees(nextEmployees);
}

interface RawContractRow {
  id: string;
  employee_id: string;
  institution_id: string;
  contract_no: string;
  contract_type: 'pkwt' | 'pkwtt' | 'magang' | 'probation' | 'part_time' | 'honor';
  start_date: string;
  end_date?: string | null;
  effective_date: string;
  status: ContractStatus;
  file_id?: string | null;
  approver_id?: string | null;
  approved_at?: string | null;
  salary_rate?: number | null;
  notes?: string | null;
  reminder_sent_3mo: boolean;
  reminder_sent_2mo: boolean;
  reminder_sent_1mo: boolean;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  employees?: {
    id: string;
    full_name: string;
    employee_code: string;
  } | null;
  employee_documents?: EmployeeDocument | null;
  profiles?: {
    id: string;
    full_name: string;
  } | null;
}

export const contractService = {
  /**
   * Get contracts with joined employee and document info
   */
  async getContracts(filter: {
    employeeId?: string;
    institutionId?: string;
    status?: ContractStatus;
  } = {}): Promise<EmploymentContract[]> {
    const filterLocalContracts = (list: EmploymentContract[]) =>
      list.filter((c) => {
        if (filter.employeeId && c.employee_id !== filter.employeeId) return false;
        if (filter.institutionId && c.institution_id !== filter.institutionId) return false;
        if (filter.status && c.status !== filter.status) return false;
        return true;
      });

    const localContracts = filterLocalContracts(getStoredContracts());

    if (!(await canUseAuthenticatedCloud())) {
      return localContracts;
    }

    try {
      let query = supabase
        .from('employment_contracts')
        .select(`
          *,
          employees (
            id,
            full_name,
            employee_code
          ),
          employee_documents:file_id (
            id,
            title,
            file_path,
            file_name,
            verification_status
          ),
          profiles:approver_id (
            id,
            full_name
          )
        `)
        .order('effective_date', { ascending: false });

      if (filter.employeeId) {
        const targetUuid = await resolveLiveEmployeeUuid(filter.employeeId);
        if (!targetUuid && !isTestEnv()) {
          return localContracts;
        }
        query = query.eq('employee_id', targetUuid || filter.employeeId);
      }
      if (filter.institutionId && isValidUuid(filter.institutionId)) {
        query = query.eq('institution_id', filter.institutionId);
      }
      if (filter.status) {
        query = query.eq('status', filter.status);
      }

      const { data, error } = await query;
      if (error) {
        return localContracts;
      }

      if (Array.isArray(data)) {
        const rows = data as unknown as RawContractRow[];
        const hydratedRemote = rows
          .filter((row) => !isDummyContract(row))
          .map((row) => {
            const expiry = calculateContractExpiry(row.end_date);
            return {
              ...row,
              employee: row.employees || undefined,
              document: row.employee_documents || undefined,
              approver: row.profiles || undefined,
              expiry_urgency: expiry.urgency,
              days_remaining: expiry.daysRemaining,
            };
          });

        if (!filter.employeeId && !filter.status && !filter.institutionId) {
          saveStoredContracts(hydratedRemote);
        }
        return hydratedRemote;
      }
    } catch {
      // Fallback to local stored contracts
    }

    return localContracts;
  },

  /**
   * Get single contract with full details
   */
  async getContractById(id: string): Promise<EmploymentContract> {
    const localMatch = getStoredContracts().find((c) => c.id === id);

    if (!id.startsWith('sk-') && !id.startsWith('cnt-') && (await canUseAuthenticatedCloud())) {
      try {
        const { data, error } = await supabase
          .from('employment_contracts')
          .select(`
            *,
            employees (
              id,
              full_name,
              employee_code
            ),
            employee_documents:file_id (
              id,
              title,
              file_path,
              file_name,
              verification_status
            ),
            profiles:approver_id (
              id,
              full_name
            )
          `)
          .eq('id', id)
          .single();

        if (!error && data) {
          const row = data as unknown as RawContractRow;
          const expiry = calculateContractExpiry(row.end_date);

          return {
            ...row,
            employee: row.employees || undefined,
            document: row.employee_documents || undefined,
            approver: row.profiles || undefined,
            expiry_urgency: expiry.urgency,
            days_remaining: expiry.daysRemaining,
          };
        }
      } catch {
        // Fallback to local
      }
    }

    if (localMatch) {
      return localMatch;
    }
    throw new Error('Data kontrak tidak ditemukan.');
  },

  /**
   * Create a new contract
   */
  async createContract(
    payload: ContractFormPayload,
    creatorProfileId?: string
  ): Promise<EmploymentContract> {
    if (payload.end_date && payload.start_date > payload.end_date) {
      throw new Error('Tanggal berakhir kontrak tidak boleh lebih awal dari tanggal mulai.');
    }

    const nowIso = new Date().toISOString();
    const employees = getStoredEmployees();
    const matchedEmp = employees.find((e) => e.id === payload.employee_id);
    const isPermanent = payload.contract_type === 'pkwtt' || !payload.end_date;
    const expiry = calculateContractExpiry(isPermanent ? null : payload.end_date);

    const newLocalContract: EmploymentContract = hydrateContract({
      id: `cnt-${Date.now()}`,
      employee_id: payload.employee_id,
      institution_id: payload.institution_id,
      contract_no: payload.contract_no,
      contract_type: payload.contract_type,
      start_date: payload.start_date,
      end_date: isPermanent ? null : payload.end_date,
      effective_date: payload.effective_date || payload.start_date,
      status: payload.status || 'draft',
      file_id: payload.file_id ?? null,
      salary_rate: payload.salary_rate ?? null,
      notes: payload.notes ?? null,
      reminder_sent_3mo: false,
      reminder_sent_2mo: false,
      reminder_sent_1mo: false,
      created_by: creatorProfileId || null,
      created_at: nowIso,
      updated_at: nowIso,
      employee: matchedEmp
        ? {
            id: matchedEmp.id,
            full_name: matchedEmp.full_name,
            employee_code: matchedEmp.employee_code,
          }
        : undefined,
      approver: {
        id: 'emp-002',
        full_name: 'FAISAL, S.Pd., M.Pd. (Pimpinan Pondok)',
      },
      expiry_urgency: expiry.urgency,
      days_remaining: isPermanent ? null : expiry.daysRemaining,
    });

    const currentContracts = getStoredContracts();
    saveStoredContracts([newLocalContract, ...currentContracts]);
    syncEmployeeRecordFromContract(newLocalContract);

    if (await canUseAuthenticatedCloud()) {
      try {
        const empUuid = await resolveLiveEmployeeUuid(payload.employee_id);
        const insertData = {
          ...payload,
          employee_id: empUuid || payload.employee_id,
          created_by: creatorProfileId && isValidUuid(creatorProfileId) ? creatorProfileId : null,
          status: payload.status || 'draft',
        };

        const { data, error } = await supabase
          .from('employment_contracts')
          .insert([insertData])
          .select()
          .single();

        if (!error && data) {
          const hydrated = hydrateContract(data as EmploymentContract);
          saveStoredContracts([
            hydrated,
            ...currentContracts.filter((c) => c.id !== newLocalContract.id),
          ]);
          return hydrated;
        }
      } catch {
        // Keep local persisted contract
      }
    }

    return newLocalContract;
  },

  /**
   * Update contract details
   */
  async updateContract(
    id: string,
    updates: Partial<ContractFormPayload>
  ): Promise<EmploymentContract> {
    const currentContracts = getStoredContracts();
    const existingIdx = currentContracts.findIndex((c) => c.id === id);
    const existing = existingIdx >= 0 ? currentContracts[existingIdx] : undefined;

    const mergedStartDate = updates.start_date ?? existing?.start_date;
    const mergedContractType = updates.contract_type ?? existing?.contract_type;
    const mergedEndDate =
      mergedContractType === 'pkwtt'
        ? null
        : updates.end_date !== undefined
          ? updates.end_date
          : existing?.end_date ?? null;

    if (mergedEndDate && mergedStartDate && mergedStartDate > mergedEndDate) {
      throw new Error('Tanggal berakhir kontrak tidak boleh lebih awal dari tanggal mulai.');
    }

    const nowIso = new Date().toISOString();
    let updatedLocalContract: EmploymentContract | undefined;

    if (existing) {
      updatedLocalContract = hydrateContract({
        ...existing,
        ...updates,
        end_date: mergedEndDate,
        effective_date: updates.effective_date || mergedStartDate || existing.effective_date,
        updated_at: nowIso,
      });

      const nextList = [...currentContracts];
      nextList[existingIdx] = updatedLocalContract;
      saveStoredContracts(nextList);
      syncEmployeeRecordFromContract(updatedLocalContract);
    }

    if (!id.startsWith('sk-') && !id.startsWith('cnt-') && (await canUseAuthenticatedCloud())) {
      try {
        const { data, error } = await supabase
          .from('employment_contracts')
          .update({
            ...updates,
            end_date: mergedEndDate,
            updated_at: nowIso,
          })
          .eq('id', id)
          .select()
          .single();

        if (!error && data) {
          return hydrateContract(data as EmploymentContract);
        }
      } catch {
        // Keep local update if Supabase fails
      }
    }

    if (updatedLocalContract) {
      return updatedLocalContract;
    }

    throw new Error('Kontrak kerja tidak ditemukan untuk diperbarui.');
  },

  /**
   * Approve contract and activate it
   */
  async approveContract(
    id: string,
    approverProfileId: string
  ): Promise<EmploymentContract> {
    const nowIso = new Date().toISOString();
    const currentContracts = getStoredContracts();
    const idx = currentContracts.findIndex((c) => c.id === id);
    let localApproved: EmploymentContract | undefined;

    if (idx >= 0) {
      localApproved = hydrateContract({
        ...currentContracts[idx],
        status: 'active',
        approver_id: approverProfileId,
        approved_at: nowIso,
        updated_at: nowIso,
      });
      const next = [...currentContracts];
      next[idx] = localApproved;
      saveStoredContracts(next);
    }

    if (!id.startsWith('sk-') && !id.startsWith('cnt-') && (await canUseAuthenticatedCloud())) {
      try {
        const { data, error } = await supabase
          .from('employment_contracts')
          .update({
            status: 'active',
            approver_id: approverProfileId,
            approved_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', id)
          .select()
          .single();

        if (!error && data) {
          return hydrateContract(data as EmploymentContract);
        }
      } catch {
        // Keep local approved contract
      }
    }

    if (localApproved) return localApproved;
    throw new Error('Kontrak kerja tidak ditemukan untuk disetujui.');
  },

  /**
   * Terminate contract with reason
   */
  async terminateContract(
    id: string,
    reason: string
  ): Promise<EmploymentContract> {
    const nowIso = new Date().toISOString();
    const currentContracts = getStoredContracts();
    const idx = currentContracts.findIndex((c) => c.id === id);
    let localTerminated: EmploymentContract | undefined;

    if (idx >= 0) {
      const currentNotes = currentContracts[idx].notes || '';
      const updatedNotes = currentNotes
        ? `${currentNotes}\n[Dihentikan: ${reason}]`
        : `[Dihentikan: ${reason}]`;

      localTerminated = hydrateContract({
        ...currentContracts[idx],
        status: 'terminated',
        notes: updatedNotes,
        updated_at: nowIso,
      });
      const next = [...currentContracts];
      next[idx] = localTerminated;
      saveStoredContracts(next);
    }

    if (!id.startsWith('sk-') && !id.startsWith('cnt-') && (await canUseAuthenticatedCloud())) {
      try {
        const { data: existing } = await supabase
          .from('employment_contracts')
          .select('notes')
          .eq('id', id)
          .single();

        const currentNotes = (existing as { notes?: string | null } | null)?.notes || '';
        const updatedNotes = currentNotes
          ? `${currentNotes}\n[Dihentikan: ${reason}]`
          : `[Dihentikan: ${reason}]`;

        const { data, error } = await supabase
          .from('employment_contracts')
          .update({
            status: 'terminated',
            notes: updatedNotes,
            updated_at: nowIso,
          })
          .eq('id', id)
          .select()
          .single();

        if (!error && data) {
          return hydrateContract(data as EmploymentContract);
        }
      } catch {
        // Keep local terminated contract
      }
    }

    if (localTerminated) return localTerminated;
    throw new Error('Kontrak kerja tidak ditemukan untuk dihentikan.');
  },

  /**
   * Get all contracts needing attention (3, 2, or 1 month reminder)
   */
  async getExpiringContracts(institutionId?: string): Promise<EmploymentContract[]> {
    const allActive = await this.getContracts({
      institutionId,
      status: 'active',
    });

    return allActive.filter(
      (c) =>
        c.expiry_urgency === 'urgent_1mo' ||
        c.expiry_urgency === 'warning_2mo' ||
        c.expiry_urgency === 'warning_3mo'
    );
  },
};
