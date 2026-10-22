import { supabase } from '../../lib/supabase';
import type { AuditLog, AuditLogFilter } from '../../types/audit';

interface RawAuditDbRow {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  before_json: Record<string, unknown> | null;
  after_json: Record<string, unknown> | null;
  reason: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  profiles?: {
    id: string;
    full_name: string;
    email: string;
  } | null;
}

export const auditService = {
  /**
   * Fetch immutable audit logs with filter & sorting
   */
  async getAuditLogs(filter: AuditLogFilter = {}): Promise<AuditLog[]> {
    let query = supabase
      .from('audit_logs')
      .select(`
        *,
        profiles:actor_id (
          id,
          full_name,
          email
        )
      `)
      .order('created_at', { ascending: false });

    if (filter.actorId) {
      query = query.eq('actor_id', filter.actorId);
    }
    if (filter.action) {
      query = query.eq('action', filter.action);
    }
    if (filter.entityType) {
      query = query.eq('entity_type', filter.entityType);
    }
    if (filter.startDate) {
      query = query.gte('created_at', filter.startDate);
    }
    if (filter.endDate) {
      query = query.lte('created_at', filter.endDate);
    }
    if (filter.limit) {
      query = query.limit(filter.limit);
    } else {
      query = query.limit(200); // Sensible pagination default
    }

    const { data, error } = await query;
    if (error) throw error;

    const raw = (data as unknown as RawAuditDbRow[]) || [];
    let mapped: AuditLog[] = raw.map((r) => ({
      ...r,
      actor: r.profiles || null,
    }));

    if (filter.search) {
      const q = filter.search.toLowerCase();
      mapped = mapped.filter(
        (l) =>
          l.action.toLowerCase().includes(q) ||
          l.entity_type.toLowerCase().includes(q) ||
          (l.reason && l.reason.toLowerCase().includes(q)) ||
          (l.actor?.full_name && l.actor.full_name.toLowerCase().includes(q))
      );
    }

    return mapped;
  },

  /**
   * Get single audit log record by ID
   */
  async getAuditLogById(id: string): Promise<AuditLog | null> {
    const { data, error } = await supabase
      .from('audit_logs')
      .select(`
        *,
        profiles:actor_id (
          id,
          full_name,
          email
        )
      `)
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    const r = data as unknown as RawAuditDbRow;
    return {
      ...r,
      actor: r.profiles || null,
    };
  },

  /**
   * Format diff comparison between before_json and after_json
   */
  formatAuditDiff(
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null
  ): Array<{ key: string; oldVal: unknown; newVal: unknown }> {
    const diffs: Array<{ key: string; oldVal: unknown; newVal: unknown }> = [];
    const allKeys = new Set<string>([
      ...Object.keys(before || {}),
      ...Object.keys(after || {}),
    ]);

    for (const key of allKeys) {
      // Ignore noisy timestamp fields in diff
      if (key === 'updated_at' || key === 'created_at') continue;

      const oldVal = before ? before[key] : undefined;
      const newVal = after ? after[key] : undefined;

      if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
        diffs.push({ key, oldVal, newVal });
      }
    }

    return diffs;
  },
};
