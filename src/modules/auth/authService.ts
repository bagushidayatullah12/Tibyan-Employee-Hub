import { supabase } from '../../lib/supabase';
import type { Profile, RoleAssignment, Institution, AuditLog } from '../../types/auth';

export const authService = {
  /**
   * Sign in using Supabase Auth with Email and Password
   */
  async signInWithEmail(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    return data;
  },

  /**
   * Sign out current user
   */
  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  /**
   * Get current Supabase Auth session
   */
  async getSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data.session;
  },

  /**
   * Fetch profile associated with an auth_user_id
   */
  async getProfileByAuthId(authUserId: string): Promise<Profile | null> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('auth_user_id', authUserId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null; // not found
      throw error;
    }
    return data as Profile;
  },

  /**
   * Fetch role assignments for a profile
   */
  async getRoleAssignments(profileId: string): Promise<RoleAssignment[]> {
    const { data, error } = await supabase
      .from('role_assignments')
      .select(`
        id,
        profile_id,
        role_id,
        institution_id,
        scope_type,
        scope_id,
        created_at,
        roles!inner(code, name)
      `)
      .eq('profile_id', profileId);

    if (error) throw error;

    interface JoinedRoleRow {
      id: string;
      profile_id: string;
      role_id: string;
      institution_id: string | null;
      scope_type: RoleAssignment['scope_type'];
      scope_id: string | null;
      created_at: string;
      roles: {
        code: RoleAssignment['role_code'];
        name: string;
      };
    }

    return ((data as unknown as JoinedRoleRow[]) || []).map((row) => ({
      id: row.id,
      profile_id: row.profile_id,
      role_id: row.role_id,
      role_code: row.roles.code,
      role_name: row.roles.name,
      institution_id: row.institution_id,
      scope_type: row.scope_type,
      scope_id: row.scope_id,
      created_at: row.created_at,
    }));
  },

  /**
   * Fetch list of active institutions (Ikhwan and Akhwat)
   */
  async getInstitutions(): Promise<Institution[]> {
    const { data, error } = await supabase
      .from('institutions')
      .select('*')
      .eq('active', true)
      .order('name');

    if (error) throw error;
    return (data || []) as Institution[];
  },

  /**
   * Update non-sensitive user profile preferences (language, theme, phone)
   */
  async updateProfilePreferences(
    profileId: string,
    updates: Partial<Pick<Profile, 'preferred_language' | 'preferred_theme' | 'phone' | 'avatar_url'>>
  ): Promise<Profile> {
    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', profileId)
      .select()
      .single();

    if (error) throw error;
    return data as Profile;
  },

  /**
   * Insert audit log entry
   */
  async logAudit(entry: Omit<AuditLog, 'id' | 'created_at'>): Promise<void> {
    const { error } = await supabase.from('audit_logs').insert([entry]);
    if (error) {
      console.error('Gagal mencatat audit log:', error);
    }
  },
};
