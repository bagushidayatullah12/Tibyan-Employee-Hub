// [Prinsip: 37. Wireframe] - Mendefinisikan state kerangka struktural antarmuka (loading_wireframe, empty, ready, error) untuk validasi alur layar.
// [Prinsip: 38. Mockup] - Menyediakan dataset representatif tiruan (tanpa PII nyata) guna memverifikasi tampilan statis maupun interaktif.
// [Prinsip: 39. Prototype] - Simulator data & skenario respons antarmuka interaktif lokal untuk pengujian alur sebelum integrasi backend.
// [Prinsip: 40. Low-Fidelity] - Mendukung simulasi cepat tata letak kerangka dasar dan respons status batas tanpa ketergantungan jaringan.
// [Prinsip: 22. Use Case] - Mendukung simulasi variasi aktor (tamu, pegawai terverifikasi, admin cabang, ditolak otorisasi, kuota terbatas).

import type { UxActorScenario } from '../types/ux';

export interface PrototypeScenarioState {
  actor: UxActorScenario;
  networkDelayMs: number;
  simulateError: boolean;
  quotaRemainingDays: number;
  canAccessAdminModule: boolean;
}

const SCENARIO_PRESETS: Record<UxActorScenario, PrototypeScenarioState> = {
  guest: {
    actor: 'guest',
    networkDelayMs: 0,
    simulateError: false,
    quotaRemainingDays: 0,
    canAccessAdminModule: false,
  },
  authenticated_employee: {
    actor: 'authenticated_employee',
    networkDelayMs: 0,
    simulateError: false,
    quotaRemainingDays: 12,
    canAccessAdminModule: false,
  },
  admin_scoped: {
    actor: 'admin_scoped',
    networkDelayMs: 0,
    simulateError: false,
    quotaRemainingDays: 12,
    canAccessAdminModule: true,
  },
  unauthorized_scope: {
    actor: 'unauthorized_scope',
    networkDelayMs: 0,
    simulateError: true,
    quotaRemainingDays: 0,
    canAccessAdminModule: false,
  },
  quota_limited: {
    actor: 'quota_limited',
    networkDelayMs: 0,
    simulateError: false,
    quotaRemainingDays: 1,
    canAccessAdminModule: false,
  },
};

export function createPrototypeScenario(
  actor: UxActorScenario,
  overrides?: Partial<PrototypeScenarioState>
): PrototypeScenarioState {
  return {
    ...SCENARIO_PRESETS[actor],
    ...overrides,
  };
}

export async function simulatePrototypeResponse<T>(
  scenario: PrototypeScenarioState,
  payloadFactory: () => T
): Promise<T> {
  if (scenario.networkDelayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, scenario.networkDelayMs));
  }
  if (scenario.simulateError) {
    throw new Error('Simulasi gangguan otorisasi atau jaringan pada mode prototipe.');
  }
  return payloadFactory();
}
