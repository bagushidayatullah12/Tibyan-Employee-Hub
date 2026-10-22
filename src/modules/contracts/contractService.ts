import { supabase } from '../../lib/supabase';
import type {
  EmploymentContract,
  ContractFormPayload,
  ContractStatus,
} from '../../types/contract';
import type { EmployeeDocument } from '../../types/document';
import { calculateContractExpiry } from '../../utils/contractReminders';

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
      query = query.eq('employee_id', filter.employeeId);
    }
    if (filter.institutionId) {
      query = query.eq('institution_id', filter.institutionId);
    }
    if (filter.status) {
      query = query.eq('status', filter.status);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rows = (data as unknown as RawContractRow[]) || [];
    return rows.map((row) => {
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
  },

  /**
   * Get single contract with full details
   */
  async getContractById(id: string): Promise<EmploymentContract> {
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

    if (error) throw error;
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

    const insertData = {
      ...payload,
      created_by: creatorProfileId || null,
      status: payload.status || 'draft',
    };

    const { data, error } = await supabase
      .from('employment_contracts')
      .insert([insertData])
      .select()
      .single();

    if (error) throw error;
    return data as EmploymentContract;
  },

  /**
   * Update contract details
   */
  async updateContract(
    id: string,
    updates: Partial<ContractFormPayload>
  ): Promise<EmploymentContract> {
    if (updates.end_date && updates.start_date && updates.start_date > updates.end_date) {
      throw new Error('Tanggal berakhir kontrak tidak boleh lebih awal dari tanggal mulai.');
    }

    const { data, error } = await supabase
      .from('employment_contracts')
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return data as EmploymentContract;
  },

  /**
   * Approve contract and activate it
   */
  async approveContract(
    id: string,
    approverProfileId: string
  ): Promise<EmploymentContract> {
    const { data, error } = await supabase
      .from('employment_contracts')
      .update({
        status: 'active',
        approver_id: approverProfileId,
        approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return data as EmploymentContract;
  },

  /**
   * Terminate contract with reason
   */
  async terminateContract(
    id: string,
    reason: string
  ): Promise<EmploymentContract> {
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
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return data as EmploymentContract;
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
