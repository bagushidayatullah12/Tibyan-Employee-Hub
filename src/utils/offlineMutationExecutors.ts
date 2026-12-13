import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { isValidUuid, resolveLiveEmployeeUuid } from '@/utils/uuid';
import { cloudSyncService } from '@/services/cloudSyncService';
import { offlineMutationQueue } from '@/utils/offlineMutationQueue';

let executorsRegistered = false;

/**
 * Registers durable replay executors for all offline mutations and returns true once initialized.
 */
export function registerOfflineMutationExecutors(): boolean {
  if (executorsRegistered) return true;
  executorsRegistered = true;

  offlineMutationQueue.registerExecutor('leave.create', async (payload) => {
    if (!isSupabaseConfigured() || !supabase) {
      // Pure local/demo mode: ensure synced to cloudConfig if available and resolve
      return;
    }

    const employeeId = String(payload.employee_id || '');
    const targetUuid = await resolveLiveEmployeeUuid(employeeId);
    const effectiveEmpUuid = targetUuid || employeeId;
    const effectiveInstUuid = isValidUuid(String(payload.institution_id || ''))
      ? String(payload.institution_id)
      : '11111111-1111-1111-1111-111111111111';

    let dbLeaveTypeId = String(payload.leave_type_id || '');
    if (!isValidUuid(dbLeaveTypeId)) {
      const { data: matchedLt } = await supabase
        .from('leave_types')
        .select('id')
        .eq('code', String(payload.leave_type_code || 'cuti_tahunan'))
        .maybeSingle();
      dbLeaveTypeId = matchedLt?.id || '50000000-0000-0000-0000-000000000001';
    }

    const { data: insertedDb, error } = await supabase
      .from('leave_requests')
      .insert([
        {
          employee_id: effectiveEmpUuid,
          institution_id: effectiveInstUuid,
          leave_type_id: dbLeaveTypeId,
          start_date: payload.start_date,
          end_date: payload.end_date,
          duration_days: payload.duration_days,
          reason: payload.reason,
          attachment_id: payload.attachment_id || null,
          attachment_url: payload.attachment_url || null,
          is_retroactive: Boolean(payload.is_retroactive),
          status: 'submitted',
        },
      ])
      .select()
      .maybeSingle();

    if (error) throw error;

    // Replace local optimistic temp record (leave-loc-...) with canonical Postgres row so Web & APK never duplicate
    const localId = typeof payload.local_id === 'string' ? payload.local_id : null;
    if (insertedDb?.id && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('tibyan_leave_requests');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.map((item: Record<string, unknown>) =>
              (localId && item.id === localId) ||
              (item.employee_id === payload.employee_id &&
                item.start_date === payload.start_date &&
                item.end_date === payload.end_date &&
                item.reason === payload.reason &&
                !isValidUuid(String(item.id || '')))
                ? { ...item, id: insertedDb.id, employee_id: effectiveEmpUuid }
                : item
            );
            localStorage.setItem('tibyan_leave_requests', JSON.stringify(cleaned));
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
            }
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    const stepsDef = Array.isArray(payload.steps)
      ? (payload.steps as Array<{ step_number: number; step_label: string; approver_role: string }>)
      : [];

    if (insertedDb?.id && stepsDef.length > 0) {
      const { data: instData } = await supabase
        .from('approval_instances')
        .insert([
          {
            entity_type: 'leave_request',
            entity_id: insertedDb.id,
            current_step: 1,
            total_steps: stepsDef.length,
            status: 'pending',
            institution_id: effectiveInstUuid,
          },
        ])
        .select()
        .maybeSingle();

      if (instData?.id) {
        await supabase.from('approval_instance_steps').insert(
          stepsDef.map((s) => ({
            instance_id: instData.id,
            step_number: s.step_number,
            step_label: s.step_label,
            approver_role: s.approver_role,
            status: 'pending',
          }))
        );
      }
    }
  });

  offlineMutationQueue.registerExecutor('permission.create', async (payload) => {
    if (!isSupabaseConfigured() || !supabase) {
      return;
    }

    const employeeId = String(payload.employee_id || '');
    const empUuid = await resolveLiveEmployeeUuid(
      employeeId,
      undefined,
      typeof payload.employee_code === 'string' ? payload.employee_code : undefined
    );
    const instUuid = isValidUuid(String(payload.institution_id || ''))
      ? String(payload.institution_id)
      : '11111111-1111-1111-1111-111111111111';

    const { data: insertedDb, error } = await supabase
      .from('permission_requests')
      .insert([
        {
          employee_id: empUuid || employeeId,
          employee_code: payload.employee_code,
          employee_name: payload.employee_name,
          institution_id: instUuid,
          institution_name: payload.institution_name,
          division_id: payload.division_id,
          division_name: payload.division_name,
          unit_id: payload.unit_id,
          unit_name: payload.unit_name,
          position_name: payload.position_name,
          permission_type: payload.permission_type,
          date: payload.date,
          start_time: payload.start_time || null,
          end_time: payload.end_time || null,
          reason: payload.reason,
          status: payload.status || 'pending',
          also_skip_fingerprint: Boolean(payload.also_skip_fingerprint),
          kadiv_status: payload.kadiv_status ?? null,
          hr_status: payload.hr_status ?? null,
          created_at: payload.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])
      .select('id')
      .maybeSingle();

    if (error) throw error;

    // Reconcile optimistic prm-... local entry to Postgres UUID row immediately without tripping app_master_configs RLS
    const localId = typeof payload.local_id === 'string' ? payload.local_id : (typeof payload.id === 'string' ? payload.id : null);
    if (insertedDb?.id && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('tibyan_permission_requests_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const seenIds = new Set<string>();
            const cleaned: Array<Record<string, unknown>> = [];
            for (const item of parsed as Array<Record<string, unknown>>) {
              const matchesTemp =
                (localId && item.id === localId) ||
                (!isValidUuid(String(item.id || '')) &&
                  item.date === payload.date &&
                  item.permission_type === payload.permission_type &&
                  item.reason === payload.reason);
              const nextItem = matchesTemp
                ? { ...item, id: insertedDb.id, employee_id: empUuid || employeeId }
                : item;
              const nextId = String(nextItem.id || '');
              if (nextId && !seenIds.has(nextId)) {
                seenIds.add(nextId);
                cleaned.push(nextItem);
              }
            }
            localStorage.setItem('tibyan_permission_requests_v1', JSON.stringify(cleaned));
            cloudSyncService
              .setCloudConfig('shared_permission_requests_v1', cleaned.slice(0, 200))
              .catch(() => {});
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('tibyan:permissions-updated'));
            }
          }
        }
      } catch {
        // ignore storage errors
      }
    }
  });

  offlineMutationQueue.registerExecutor('announcement.confirm_read', async (payload) => {
    if (!isSupabaseConfigured() || !supabase) {
      return;
    }

    const dbAnnId = String(payload.announcement_id || '');
    const dbUserId = String(payload.user_id || '');
    if (!isValidUuid(dbAnnId) || !isValidUuid(dbUserId)) {
      return;
    }

    const { error } = await supabase.from('announcement_read_receipts').upsert({
      announcement_id: dbAnnId,
      user_id: dbUserId,
      employee_id:
        typeof payload.employee_id === 'string' && isValidUuid(payload.employee_id)
          ? payload.employee_id
          : null,
      confirmed_read_at: String(payload.confirmed_read_at || new Date().toISOString()),
    });

    if (error) throw error;
  });

  return true;
}
