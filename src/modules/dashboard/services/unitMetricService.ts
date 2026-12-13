import { supabase, isSupabaseConfigured } from '../../../lib/supabase';
import type { UnitDashboardMetrics } from '../../../types/dashboard';
import { getStoredEmployees } from '../../employees/initialEmployees';
import {
  executeDbQuery,
  executeCountQuery,
  createSuccessEnvelope,
  coalesceDashboardRequest,
  type DashboardEnvelope,
} from '../dashboardResult';

const inFlightUnitMetrics = new Map<string, Promise<DashboardEnvelope<UnitDashboardMetrics>>>();

export const unitMetricService = {
  /**
   * For Unit Heads (Kepala Unit): Strictly scoped to their single unit
   */
  async getMetrics(
    profileId: string,
    unitId?: string,
    isDemoSession = false
  ): Promise<DashboardEnvelope<UnitDashboardMetrics>> {
    if (isDemoSession || !isSupabaseConfigured()) {
      const unitEmps = getStoredEmployees().filter(
        (e) => e.primary_assignment?.unit?.name === "Markaz Tahfizh Al-Qur'an"
      );
      const count = unitEmps.length;
      return createSuccessEnvelope(
        {
          unitName: "Markaz Tahfizh Al-Qur'an",
          unitMembersCount: count,
          pendingUnitApprovals: 0,
          onLeaveTodayCount: 0,
          presentTodayCount: count,
          attendanceRateToday: 100,
        },
        false
      );
    }

    return coalesceDashboardRequest(
      inFlightUnitMetrics,
      `${profileId}:${unitId || ''}`,
      async () => {
        const partialErrors: Record<string, string> = {};
        const lastUpdated = new Date().toISOString();
        const today = new Date().toISOString().split('T')[0];

        let resolvedUnitId = unitId;
        let unitName = 'Unit Kerja';

        if (!resolvedUnitId && profileId) {
          try {
            const profile = (await executeDbQuery(
              supabase.from('profiles').select('employee_id').eq('id', profileId).maybeSingle(),
              'profile'
            )) as { employee_id?: string } | null;

            if (profile?.employee_id) {
              const assignment = (await executeDbQuery(
                supabase
                  .from('employee_assignments')
                  .select('unit_id, units(name)')
                  .eq('employee_id', profile.employee_id)
                  .maybeSingle(),
                'assignment'
              )) as { unit_id?: string; units?: { name?: string } } | null;

              if (assignment?.unit_id) {
                resolvedUnitId = assignment.unit_id;
                if (assignment.units?.name) unitName = assignment.units.name;
              }
            }
          } catch (err) {
            partialErrors.unitResolution = err instanceof Error ? err.message : String(err);
          }
        }

        // 1. Fetch unit members count
        let unitMembersCount = 0;
        let memberIds: string[] = [];
        try {
          if (resolvedUnitId) {
            const asgs = (await executeDbQuery(
              supabase
                .from('employee_assignments')
                .select('employee_id')
                .eq('unit_id', resolvedUnitId),
              'unit_assignments'
            )) as Array<{ employee_id: string }>;
            memberIds = [...new Set((asgs || []).map((a) => a.employee_id))];
            unitMembersCount = memberIds.length;
          }
        } catch (err) {
          partialErrors.unitMembers = err instanceof Error ? err.message : String(err);
        }

        // 2 & 3. Pending Unit Approvals and Subordinates on leave today (parallel)
        let pendingApprovals = 0;
        let onLeaveToday = 0;
        if (memberIds.length > 0) {
          await Promise.all([
            (async () => {
              try {
                pendingApprovals = await executeCountQuery(
                  supabase
                    .from('leave_requests')
                    .select('*', { count: 'exact', head: true })
                    .in('employee_id', memberIds)
                    .in('status', ['submitted', 'in_review']),
                  'unit_leaves'
                );
              } catch (err) {
                partialErrors.pendingApprovals = err instanceof Error ? err.message : String(err);
              }
            })(),
            (async () => {
              try {
                onLeaveToday = await executeCountQuery(
                  supabase
                    .from('leave_requests')
                    .select('*', { count: 'exact', head: true })
                    .in('employee_id', memberIds)
                    .eq('status', 'approved')
                    .lte('start_date', today)
                    .gte('end_date', today),
                  'today_leaves'
                );
              } catch (err) {
                partialErrors.onLeaveToday = err instanceof Error ? err.message : String(err);
              }
            })(),
          ]);
        }

        const presentToday = Math.max(0, unitMembersCount - onLeaveToday);
        const attendanceRate =
          unitMembersCount > 0 ? Math.round((presentToday / unitMembersCount) * 100) : 100;

        const data: UnitDashboardMetrics = {
          unitName,
          unitMembersCount,
          pendingUnitApprovals: pendingApprovals,
          onLeaveTodayCount: onLeaveToday,
          presentTodayCount: presentToday,
          attendanceRateToday: attendanceRate,
        };

        return {
          data,
          isRealData: !isDemoSession,
          lastUpdated,
          hasPartialError: Object.keys(partialErrors).length > 0,
          partialErrors,
        };
      }
    );
  },
};
