import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cloudSyncService } from '../services/cloudSyncService';
import { kpiService, KPI_STORAGE_KEY } from '../services/kpiService';
import { sopService, SOP_STORAGE_KEY } from '../services/sopService';
import * as supabaseModule from '../lib/supabase';
import { supabase, createSupabaseProxyFetch, CANONICAL_SUPABASE_PROJECT_URL } from '../lib/supabase';
import {
  isDevProxyCircuitOpen,
  resetDevProxyCircuitBreaker,
} from '../utils/devLocalNetworkGuard';

type ChainableMock = Record<string, ReturnType<typeof vi.fn>>;

describe('set_app_master_config Storm Guard & ERR_INSUFFICIENT_RESOURCES Prevention', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    resetDevProxyCircuitBreaker();
    cloudSyncService.resetWriteGuards();

    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
      writable: true,
    });
  });

  afterEach(() => {
    resetDevProxyCircuitBreaker();
    cloudSyncService.resetWriteGuards();
    vi.restoreAllMocks();
  });

  it('coalesces 500 concurrent setCloudConfig calls on the same key into <= 2 RPC requests', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    let resolveFirstRpc!: (val: { data: unknown; error: null }) => void;
    let callCount = 0;

    const rpcSpy = vi.spyOn(supabase, 'rpc').mockImplementation((() => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise((resolve) => {
          resolveFirstRpc = resolve as (val: { data: unknown; error: null }) => void;
        });
      }
      return Promise.resolve({ data: { success: true }, error: null });
    }) as never);

    const fromSpy = vi.spyOn(supabase, 'from');

    const pendingWrites = Array.from({ length: 500 }, (_, idx) =>
      cloudSyncService.setCloudConfig('shared_notifications_v1', { seq: idx + 1 }, 'Burst test')
    );

    // Yield microtask so the single coalesced in-flight RPC starts
    await Promise.resolve();
    expect(rpcSpy).toHaveBeenCalledTimes(1);

    resolveFirstRpc({ data: { success: true }, error: null });
    const results = await Promise.all(pendingWrites);

    expect(results.every(Boolean)).toBe(true);
    expect(rpcSpy.mock.calls.length).toBeLessThanOrEqual(2);
    expect(fromSpy).not.toHaveBeenCalled();

    const cachedRaw = localStorage.getItem('tibyan_cloud_config_shared_notifications_v1');
    expect(cachedRaw).toBe(JSON.stringify({ seq: 500 }));
  });

  it('deduplicates identical consecutive payloads and avoids redundant event/RPC writes', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    const rpcSpy = vi
      .spyOn(supabase, 'rpc')
      .mockResolvedValue({ data: { success: true }, error: null } as never);

    const eventListener = vi.fn();
    window.addEventListener('tibyan:cloud-config-updated', eventListener);

    try {
      const ok1 = await cloudSyncService.setCloudConfig('dedup_test_key', { count: 42 });
      const ok2 = await cloudSyncService.setCloudConfig('dedup_test_key', { count: 42 });

      expect(ok1).toBe(true);
      expect(ok2).toBe(true);
      expect(rpcSpy).toHaveBeenCalledTimes(1);
      expect(eventListener).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('tibyan:cloud-config-updated', eventListener);
    }
  });

  it('trips permission cooldown on FORBIDDEN_SCOPE / UNAUTHORIZED and skips app_master_configs upsert fallback', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: null,
      error: {
        code: 'P0001',
        message: 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak mengubah konfigurasi master.',
      },
    } as never);
    const fromSpy = vi.spyOn(supabase, 'from');

    const first = await cloudSyncService.setCloudConfig('shared_notifications_v1', [{ id: 'n1' }]);
    const second = await cloudSyncService.setCloudConfig('shared_notifications_v1', [{ id: 'n2' }]);
    const third = await cloudSyncService.setCloudConfig('shared_leave_requests_v1', [{ id: 'l1' }]);

    expect(first).toBe(false);
    expect(second).toBe(false);
    expect(third).toBe(false);
    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(fromSpy).not.toHaveBeenCalled();

    // Resetting guards restores write capability (e.g. after re-authenticating as admin)
    cloudSyncService.resetWriteGuards();
    rpcSpy.mockResolvedValue({ data: { success: true }, error: null } as never);

    const recovered = await cloudSyncService.setCloudConfig('shared_notifications_v1', [{ id: 'n3' }]);
    expect(recovered).toBe(true);
    expect(rpcSpy).toHaveBeenCalledTimes(2);
  });

  it('trips transport cooldown on network / ERR_INSUFFICIENT_RESOURCES errors without calling upsert fallback', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const rpcSpy = vi
      .spyOn(supabase, 'rpc')
      .mockRejectedValue(new TypeError('Failed to fetch (net::ERR_INSUFFICIENT_RESOURCES)'));
    const fromSpy = vi.spyOn(supabase, 'from');

    const first = await cloudSyncService.setCloudConfig('transport_test_1', { a: 1 });
    const second = await cloudSyncService.setCloudConfig('transport_test_2', { b: 2 });

    expect(first).toBe(false);
    expect(second).toBe(false);
    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('caps cross-key burst storms (>16 distinct keys within 3s) cleanly', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    const rpcSpy = vi
      .spyOn(supabase, 'rpc')
      .mockResolvedValue({ data: { success: true }, error: null } as never);

    for (let i = 0; i < 30; i += 1) {
      await cloudSyncService.setCloudConfig(`burst_key_${i}`, { index: i });
    }

    expect(rpcSpy.mock.calls.length).toBeLessThanOrEqual(16);
  });

  it('kpiService.getKpiRecords and sopService.getSopRecords update localStorage without calling set_app_master_config on reads', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const setCloudSpy = vi.spyOn(cloudSyncService, 'setCloudConfig');
    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true }, error: null } as never);

    const mockKpiRow = {
      id: 'kpi-sim-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      employee_id: 'emp-sim-001',
      employee_name: 'Simulasi Pegawai KPI',
      employee_code: 'TYB-SIM-001',
      period_name: 'Semester Simulasi',
      period_start: '2026-07-01',
      period_end: '2026-12-31',
      indicators_json: [],
      total_score: 90,
      grade: 'A',
      status: 'released',
      created_at: '2026-07-01T00:00:00Z',
    };

    const mockSopRow = {
      id: 'sop-sim-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      sop_code: 'SOP-SIM-01',
      title: 'SOP Simulasi Pengujian',
      category: 'umum',
      target_scope: 'Semua Pegawai',
      summary: 'Ringkasan simulasi',
      steps_json: [],
      status: 'active',
      created_at: '2026-07-01T00:00:00Z',
    };

    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      const rows =
        table === 'employee_kpi_records'
          ? [mockKpiRow]
          : table === 'work_sops'
          ? [mockSopRow]
          : [];
      const builder: ChainableMock = {
        select: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        then: vi.fn((fn: (res: unknown) => unknown) =>
          Promise.resolve({ data: rows, error: null }).then(fn)
        ),
      };
      return builder;
    }) as never);

    const kpis = await kpiService.getKpiRecords();
    const sops = await sopService.getSopRecords();

    expect(kpis).toHaveLength(1);
    expect(sops).toHaveLength(1);
    expect(localStorage.getItem(KPI_STORAGE_KEY)).toContain('kpi-sim-001');
    expect(localStorage.getItem(SOP_STORAGE_KEY)).toContain('sop-sim-001');
    expect(setCloudSpy).not.toHaveBeenCalled();
    expect(rpcSpy).not.toHaveBeenCalled();
  });

  it('createSupabaseProxyFetch sheds concurrent POST /rpc/set_app_master_config bursts and prevents stale responses from clearing newer failures', async () => {
    const deferredResolvers: Array<(res: Response) => void> = [];
    const deferredRejectors: Array<(err: unknown) => void> = [];

    const mockBaseFetch = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve, reject) => {
          deferredResolvers.push(resolve);
          deferredRejectors.push(reject);
        })
    );

    const proxiedFetch = createSupabaseProxyFetch({
      isDevLocal: () => true,
      getOrigin: () => 'http://localhost:5173',
      baseFetch: mockBaseFetch,
    });

    const targetUrl = `${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/rpc/set_app_master_config`;
    const burst = Array.from({ length: 30 }, () =>
      proxiedFetch(targetUrl, {
        method: 'POST',
        body: JSON.stringify({ p_key: 'k', p_value: 1 }),
      })
    );

    // Concurrent same-endpoint writes must be strictly capped before hitting fetch()
    expect(mockBaseFetch.mock.calls.length).toBeLessThanOrEqual(4);
    expect(isDevProxyCircuitOpen()).toBe(true);

    // Resolve earlier request #0 with 200 AFTER storm/failure tripped breaker -> must NOT clear breaker
    const resList = await Promise.allSettled([
      ...(deferredResolvers.length > 0
        ? [
            (() => {
              deferredResolvers[0](new Response(JSON.stringify({ ok: true }), { status: 200 }));
              return Promise.resolve();
            })(),
          ]
        : []),
      ...deferredRejectors.slice(1).map((rej) => {
        rej(new TypeError('Failed to fetch'));
        return Promise.resolve();
      }),
      ...burst,
    ]);

    expect(resList.length).toBeGreaterThanOrEqual(30);
    expect(isDevProxyCircuitOpen()).toBe(true);
  });
});
