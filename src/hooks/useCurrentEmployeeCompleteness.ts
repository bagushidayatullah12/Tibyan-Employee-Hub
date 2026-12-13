import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '../stores/useAuthStore';
import { getStoredEmployeesReadonly } from '../modules/employees/initialEmployees';
import {
  calculateCompleteness,
  type EmployeeCompletenessResult,
} from '../modules/employees/employeeCompleteness';
import { employeeService } from '../modules/employees/employeeService';
import { resolveEmployeeForIdentity } from '../services/userManagementService';
import { isSupabaseConfigured } from '../lib/supabase';
import { isTestEnv } from '../utils/uuid';
import { isCloudTransportCircuitOpen } from '../utils/devLocalNetworkGuard';
import type { Employee } from '../types/employee';

const COMPLETENESS_HYDRATE_RETRY_COOLDOWN_MS = 15_000;

let lastHydratedIdentityKey: string | null = null;
let lastHydrationFailedAt = 0;

export function resetEmployeeCompletenessSyncCache(): void {
  lastHydratedIdentityKey = null;
  lastHydrationFailedAt = 0;
}

export interface CurrentEmployeeCompletenessState {
  employee: Employee | null;
  completeness: EmployeeCompletenessResult;
  hasResolvedEmployee: boolean;
}

export interface UseCurrentEmployeeCompletenessOptions {
  /** Set false when caller already received completeness from a parent dashboard/hook. */
  enabled?: boolean;
}

/**
 * Resolves the currently logged-in user's canonical Employee record and real
 * 39-field profile completeness score, reactive to local edits and cloud sync.
 */
export function useCurrentEmployeeCompleteness(
  options: UseCurrentEmployeeCompletenessOptions = {}
): CurrentEmployeeCompletenessState {
  const { enabled = true } = options;
  const profile = useAuthStore((s) => s.profile);
  const isDemoSession = useAuthStore((s) => s.isDemoSession);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const handleSync = () => {
      setRefreshTick((n) => n + 1);
    };

    window.addEventListener('tibyan:employees-updated', handleSync);
    window.addEventListener('tibyan:cloud-sync', handleSync);
    window.addEventListener('storage', handleSync);

    return () => {
      window.removeEventListener('tibyan:employees-updated', handleSync);
      window.removeEventListener('tibyan:cloud-sync', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [enabled]);

  const employee = useMemo(() => {
    if (!enabled || !profile) return null;
    void refreshTick;
    const storedEmployees = getStoredEmployeesReadonly();
    return resolveEmployeeForIdentity(
      {
        user_id: profile.id,
        employee_id: profile.employee_id,
        email: profile.email,
        full_name: profile.full_name,
      },
      storedEmployees as Employee[]
    );
  }, [enabled, profile, refreshTick]);

  // Hydrate logged-in user's canonical employee record from Supabase when running live
  // in production (where INITIAL_EMPLOYEES is empty on first visit before visiting /employees).
  const profileId = profile?.id;
  const profileEmployeeId = profile?.employee_id;
  const profileEmail = profile?.email;

  useEffect(() => {
    if (!enabled || !profileId || isDemoSession || isTestEnv() || !isSupabaseConfigured()) {
      return;
    }

    if (
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      isCloudTransportCircuitOpen('GET:/rest/v1/employees')
    ) {
      return;
    }

    const now = Date.now();
    if (lastHydrationFailedAt > 0 && now - lastHydrationFailedAt < COMPLETENESS_HYDRATE_RETRY_COOLDOWN_MS) {
      return;
    }

    const identityKey = `${profileId}:${profileEmployeeId || ''}:${profileEmail || ''}`;
    if (lastHydratedIdentityKey === identityKey) {
      return;
    }

    lastHydratedIdentityKey = identityKey;
    const targetEmpId = profileEmployeeId;
    let cancelled = false;

    const runRemoteHydration = () => {
      if (cancelled) return;
      void (async () => {
        try {
          if (targetEmpId) {
            const singleEmp = await employeeService.getEmployeeById(targetEmpId);
            if (singleEmp) {
              lastHydrationFailedAt = 0;
              employeeService.reconcileRemoteEmployees([
                singleEmp as unknown as Record<string, unknown>,
              ]);
              return;
            }
          }
          const syncResult = await employeeService.syncEmployeesFromRemote();
          if (!syncResult.success) {
            lastHydrationFailedAt = Date.now();
          } else {
            lastHydrationFailedAt = 0;
          }
        } catch {
          lastHydrationFailedAt = Date.now();
          if (lastHydratedIdentityKey === identityKey) {
            lastHydratedIdentityKey = null;
          }
        }
      })();
    };

    if (typeof window === 'undefined') {
      runRemoteHydration();
      return () => {
        cancelled = true;
      };
    }

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(runRemoteHydration, { timeout: 2200 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(runRemoteHydration, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [enabled, profileId, profileEmployeeId, profileEmail, isDemoSession]);

  const completeness = useMemo(() => calculateCompleteness(employee), [employee]);

  return {
    employee,
    completeness,
    hasResolvedEmployee: employee !== null,
  };
}
