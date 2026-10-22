import { supabase } from '../../lib/supabase';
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

export const employeeService = {
  /**
   * Get employee list with optional filtering and joined primary assignment
   */
  async getEmployees(options: EmployeeFilterOptions = {}): Promise<Employee[]> {
    let query = supabase
      .from('employees')
      .select(`
        *,
        employee_assignments (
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
      `)
      .order('full_name');

    if (options.institutionId) {
      query = query.eq('institution_id', options.institutionId);
    }

    if (options.status) {
      query = query.eq('employment_status', options.status);
    }

    if (options.search) {
      query = query.or(
        `full_name.ilike.%${options.search}%,employee_code.ilike.%${options.search}%,email.ilike.%${options.search}%`
      );
    }

    const { data, error } = await query;
    if (error) throw error;

    interface RawAssignmentRow {
      id: string;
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

    return ((data as unknown as RawEmployeeRow[]) || []).map((row) => {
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
        division: a.units?.divisions ? { id: a.units.divisions.id, name: a.units.divisions.name } : undefined,
        position: a.positions ? { id: a.positions.id, name: a.positions.name, code: a.positions.code } : undefined,
      }));

      const primary = assignments.find((a) => a.is_primary) || assignments[0] || null;

      return {
        ...row,
        assignments,
        primary_assignment: primary,
      } as Employee;
    });
  },

  /**
   * Get full employee detail by ID
   */
  async getEmployeeById(id: string): Promise<Employee | null> {
    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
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
      .eq('employee_id', id);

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

    return {
      ...data,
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
    const { data, error } = await supabase
      .from('employees')
      .insert([employeeData])
      .select()
      .single();

    if (error) throw error;
    const created = data as Employee;

    // Record in employee_history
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

    return created;
  },

  /**
   * Update employee and record change history
   */
  async updateEmployee(
    id: string,
    updates: Partial<Employee>,
    reason: string,
    actorId?: string
  ): Promise<Employee> {
    // 1. Fetch current state for before_json
    const current = await this.getEmployeeById(id);
    if (!current) throw new Error('Data pegawai tidak ditemukan.');

    // 2. Perform update
    const { data, error } = await supabase
      .from('employees')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    const updated = data as Employee;

    // 3. Record in employee_history
    await supabase.from('employee_history').insert([
      {
        employee_id: id,
        change_type: updates.employment_status !== current.employment_status ? 'status_change' : 'assignment_change',
        before_json: current as unknown as Record<string, unknown>,
        after_json: updated as unknown as Record<string, unknown>,
        effective_date: new Date().toISOString().split('T')[0],
        reason,
        approved_by: actorId,
      },
    ]);

    return updated;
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
  async getDivisions(institutionId: string): Promise<Division[]> {
    const { data, error } = await supabase
      .from('divisions')
      .select('*')
      .eq('institution_id', institutionId)
      .eq('active', true)
      .order('order_index');

    if (error) throw error;
    return (data || []) as Division[];
  },

  /**
   * Get units for a division or institution
   */
  async getUnits(divisionId?: string): Promise<Unit[]> {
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
    const { data, error } = await supabase
      .from('positions')
      .select('*')
      .eq('active', true)
      .order('level');

    if (error) throw error;
    return (data || []) as Position[];
  },
};
