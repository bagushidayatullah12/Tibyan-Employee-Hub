import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured, resetDeadRefreshTokenCache } from '../../lib/supabase';
import type { Profile, RoleAssignment, Institution, AuditLog, RoleCode } from '../../types/auth';
import { ROLE_HIERARCHY } from './scopeResolver';
import { auditService } from '../audit/auditService';
import { isCloudTransportCircuitOpen } from '../../utils/devLocalNetworkGuard';
import { normalizeInstitutionRecord } from '../../utils/institutionFormat';

function isTestEnvironment(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    import.meta.env?.MODE === 'test'
  );
}

const inFlightProfileByAuthLookups = new Map<string, Promise<Profile | null>>();
let inFlightGetSessionPromise: Promise<Session | null> | null = null;
let inFlightInstitutionsPromise: Promise<Institution[]> | null = null;
let cachedInstitutionsEntry: { fetchedAt: number; data: Institution[] } | null = null;
const INSTITUTIONS_CACHE_TTL_MS = 5 * 60_000;

export const authService = {
  /**
   * Sign in using Supabase Auth with Email and Password
   */
  /**
   * Sign in using Supabase Auth with Email and Password
   * Protected with timeout to prevent indefinite hanging when Supabase is unreachable.
   */
  async signInWithEmail(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(
          new Error(
            'Koneksi ke server Supabase batas waktu habis (Connection Timeout / Failed to fetch).'
          )
        );
      }, 12000);
    });

    try {
      const res = await Promise.race([
        supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        }),
        timeoutPromise,
      ]);
      clearTimeout(timer);
      if (res.error) throw res.error;
      resetDeadRefreshTokenCache();
      return res.data;
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  },

  /**
   * Sign out current user
   */
  async signOut() {
    cachedInstitutionsEntry = null;
    inFlightGetSessionPromise = null;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  /**
   * Get current Supabase Auth session (coalesced across concurrent callers)
   */
  async getSession() {
    if (inFlightGetSessionPromise) {
      return inFlightGetSessionPromise;
    }

    const sessionPromise = (async () => {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      return data.session;
    })().finally(() => {
      if (inFlightGetSessionPromise === sessionPromise) {
        inFlightGetSessionPromise = null;
      }
    });

    inFlightGetSessionPromise = sessionPromise;
    return sessionPromise;
  },

  /**
   * Fetch profile associated with an auth_user_id, with optional email fallback
   * if the profile row was provisioned before auth_user_id linkage completed.
   */
  async getProfileByAuthId(authUserId: string, fallbackEmail?: string | null): Promise<Profile | null> {
    if (
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      isCloudTransportCircuitOpen('GET:/rest/v1/profiles')
    ) {
      return null;
    }

    const cacheKey = `${authUserId}::${(fallbackEmail || '').trim().toLowerCase()}`;
    const existingLookup = inFlightProfileByAuthLookups.get(cacheKey);
    if (existingLookup) {
      return existingLookup;
    }

    const runLookup = async (): Promise<Profile | null> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('auth_user_id', authUserId)
        .maybeSingle();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      if (data) {
        const matched = data as Profile;
        if (matched.status === 'active') {
          return matched;
        }

        // If this profile row was marked 'inactive' during alias deduplication (e.g. migration 019),
        // resolve the active canonical profile for the same employee_id when available
        if (matched.employee_id) {
          try {
            const { data: activeByEmp } = await supabase
              .from('profiles')
              .select('*')
              .eq('employee_id', matched.employee_id)
              .eq('status', 'active')
              .maybeSingle();
            if (activeByEmp) {
              return activeByEmp as Profile;
            }
          } catch {
            // Ignore fallback error
          }
        }

        return matched;
      }

      // If multiple rows matched (PGRST116) or auth_user_id wasn't linked yet, fallback safely
      if (error?.code === 'PGRST116') {
        try {
          const { data: rows } = await supabase
            .from('profiles')
            .select('*')
            .eq('auth_user_id', authUserId);
          if (Array.isArray(rows) && rows.length > 0) {
            const activeRow = rows.find((r: Profile) => r.status === 'active') || rows[0];
            return activeRow as Profile;
          }
        } catch {
          // Ignore fallback error
        }
      }

      if (fallbackEmail && fallbackEmail.trim()) {
        try {
          const { data: byEmail } = await supabase
            .from('profiles')
            .select('*')
            .ilike('email', fallbackEmail.trim())
            .maybeSingle();
          if (byEmail) {
            const emailMatched = byEmail as Profile;
            if (emailMatched.status === 'active') {
              return emailMatched;
            }
            if (emailMatched.employee_id) {
              const { data: activeByEmp } = await supabase
                .from('profiles')
                .select('*')
                .eq('employee_id', emailMatched.employee_id)
                .eq('status', 'active')
                .maybeSingle();
              if (activeByEmp) {
                return activeByEmp as Profile;
              }
            }
            return emailMatched;
          }
        } catch {
          // Ignore fallback error
        }
      }

      return null;
    };

    const pendingLookup = runLookup().finally(() => {
      inFlightProfileByAuthLookups.delete(cacheKey);
    });
    inFlightProfileByAuthLookups.set(cacheKey, pendingLookup);
    return pendingLookup;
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
        roles(code, name)
      `)
      .eq('profile_id', profileId);

    if (error) throw error;

    interface JoinedRoleInfo {
      code: RoleCode;
      name: string;
    }

    interface JoinedRoleRow {
      id: string;
      profile_id: string;
      role_id: string;
      institution_id: string | null;
      scope_type: RoleAssignment['scope_type'];
      scope_id: string | null;
      created_at: string;
      roles: JoinedRoleInfo | JoinedRoleInfo[] | null;
    }

    const mapped: RoleAssignment[] = [];
    for (const row of (data as unknown as JoinedRoleRow[]) || []) {
      const roleInfo = Array.isArray(row.roles) ? row.roles[0] : row.roles;
      if (!roleInfo?.code) continue;

      mapped.push({
        id: row.id,
        profile_id: row.profile_id,
        role_id: row.role_id,
        role_code: roleInfo.code,
        role_name: roleInfo.name,
        institution_id: row.institution_id,
        scope_type: row.scope_type,
        scope_id: row.scope_id,
        created_at: row.created_at,
      });
    }

    mapped.sort(
      (a, b) => (ROLE_HIERARCHY[a.role_code] ?? 99) - (ROLE_HIERARCHY[b.role_code] ?? 99)
    );

    return mapped;
  },

  /**
   * Fetch list of active institutions (Ikhwan and Akhwat)
   */
  async getInstitutions(): Promise<Institution[]> {
    const fallbackInstitutions: Institution[] = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan',
        slug: 'tibyan-ikhwan',
        branch_type: 'ikhwan',
        address: 'Jl. Pesantren No. 1, Ikhwan Campus',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        name: 'Pondok Pesantren At-Tibyan (Akhwat)',
        slug: 'tibyan-akhwat',
        branch_type: 'akhwat',
        address: 'Jl. Pesantren No. 2, Akhwat Campus',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];

    if (!isSupabaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return fallbackInstitutions;
    }

    if (
      !isTestEnvironment() &&
      cachedInstitutionsEntry &&
      Date.now() - cachedInstitutionsEntry.fetchedAt < INSTITUTIONS_CACHE_TTL_MS
    ) {
      return cachedInstitutionsEntry.data;
    }

    if (inFlightInstitutionsPromise) {
      return inFlightInstitutionsPromise;
    }

    const fetchPromise = (async (): Promise<Institution[]> => {
      try {
        const { data, error } = await supabase
          .from('institutions')
          .select('*')
          .eq('active', true)
          .order('name');

        if (error) return fallbackInstitutions;
        const normalized = ((data || fallbackInstitutions) as Institution[]).map((inst) =>
          normalizeInstitutionRecord(inst)
        );
        if (!isTestEnvironment() && Array.isArray(data) && data.length > 0) {
          cachedInstitutionsEntry = {
            fetchedAt: Date.now(),
            data: normalized,
          };
        }
        return normalized;
      } catch {
        return fallbackInstitutions;
      }
    })().finally(() => {
      if (inFlightInstitutionsPromise === fetchPromise) {
        inFlightInstitutionsPromise = null;
      }
    });

    inFlightInstitutionsPromise = fetchPromise;
    return fetchPromise;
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
    try {
      await auditService.logAudit(entry);
    } catch (e) {
      console.error('Gagal mencatat audit log:', e);
    }
  },
};
