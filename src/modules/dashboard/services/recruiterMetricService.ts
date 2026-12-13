import { supabase, isSupabaseConfigured } from '../../../lib/supabase';
import type { RecruiterDashboardMetrics } from '../../../types/dashboard';
import {
  executeDbQuery,
  createSuccessEnvelope,
  coalesceDashboardRequest,
  type DashboardEnvelope,
} from '../dashboardResult';

const inFlightRecruiterMetrics = new Map<
  string,
  Promise<DashboardEnvelope<RecruiterDashboardMetrics>>
>();

export const recruiterMetricService = {
  async getMetrics(
    institutionId?: string,
    isDemoSession = false
  ): Promise<DashboardEnvelope<RecruiterDashboardMetrics>> {
    if (isDemoSession || !isSupabaseConfigured()) {
      return createSuccessEnvelope(
        {
          activeJobsCount: 3,
          totalApplicationsCount: 28,
          pendingScreeningCount: 12,
          interviewStageCount: 6,
          offeredCount: 2,
          hiredCount: 8,
        },
        false
      );
    }

    return coalesceDashboardRequest(
      inFlightRecruiterMetrics,
      institutionId || '__all__',
      async () => {
        const partialErrors: Record<string, string> = {};
        const lastUpdated = new Date().toISOString();

        let activeJobsCount = 0;
        let totalApplicationsCount = 0;
        let pendingScreeningCount = 0;
        let interviewStageCount = 0;
        let offeredCount = 0;
        let hiredCount = 0;

        await Promise.all([
          (async () => {
            try {
              let q = supabase.from('job_postings').select('id, status');
              if (institutionId) q = q.eq('institution_id', institutionId);
              const jobs = (await executeDbQuery(q, 'job_postings')) as Array<{ status: string }>;
              activeJobsCount = jobs.filter(
                (j) => j.status === 'published' || j.status === 'open'
              ).length;
            } catch (err) {
              partialErrors.jobs = err instanceof Error ? err.message : String(err);
            }
          })(),
          (async () => {
            try {
              let aq = supabase.from('applications').select('id, status');
              if (institutionId) aq = aq.eq('institution_id', institutionId);
              const apps = (await executeDbQuery(aq, 'applications')) as Array<{ status: string }>;
              totalApplicationsCount = apps.length;

              pendingScreeningCount = apps.filter(
                (a) => a.status === 'applied' || a.status === 'screening' || a.status === 'pending'
              ).length;
              interviewStageCount = apps.filter((a) => a.status === 'interview').length;
              offeredCount = apps.filter((a) => a.status === 'offered').length;
              hiredCount = apps.filter((a) => a.status === 'hired').length;
            } catch (err) {
              partialErrors.applications = err instanceof Error ? err.message : String(err);
            }
          })(),
        ]);

        if (partialErrors.jobs && partialErrors.applications) {
          throw new Error(
            'Gagal memuat pipeline rekrutmen: ' + Object.values(partialErrors).join(', ')
          );
        }

        const data: RecruiterDashboardMetrics = {
          activeJobsCount,
          totalApplicationsCount,
          pendingScreeningCount,
          interviewStageCount,
          offeredCount,
          hiredCount,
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
