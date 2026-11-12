import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface AppMasterConfigRecord {
  key: string;
  value: unknown;
  description?: string;
  updated_by?: string;
  updated_at?: string;
}

// Global flag to prevent re-entrant feedback loops when saving local caches from remote sync
let isApplyingRemoteSync = false;

export function isRemoteSyncApplying(): boolean {
  return isApplyingRemoteSync;
}

let lastPullTimestamp = 0;
const PULL_THROTTLE_MS = 3000;

class CloudSyncService {
  private realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
  private isInitialized = false;

  /**
   * Mengambil konfigurasi key-value dari `public.app_master_configs` di Supabase Cloud.
   * Fallback ke cache lokal bila offline.
   */
  async getCloudConfig<T>(key: string, fallback: T): Promise<T> {
    const storageKey = `tibyan_cloud_config_${key}`;
    if (!isSupabaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      try {
        const raw = localStorage.getItem(storageKey);
        return raw ? (JSON.parse(raw) as T) : fallback;
      } catch {
        return fallback;
      }
    }

    try {
      const { data, error } = await supabase
        .from('app_master_configs')
        .select('key, value')
        .eq('key', key)
        .maybeSingle();

      if (!error && data && data.value !== undefined) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(data.value));
        } catch {
          // ignore storage error
        }
        return data.value as T;
      }
    } catch {
      // offline fallback
    }

    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  /**
   * Menyimpan konfigurasi key-value ke `public.app_master_configs` di Supabase Cloud
   * sekaligus meng-update cache lokal secara write-through.
   */
  async setCloudConfig<T>(key: string, value: T, description?: string): Promise<boolean> {
    const storageKey = `tibyan_cloud_config_${key}`;
    try {
      localStorage.setItem(storageKey, JSON.stringify(value));
      window.dispatchEvent(
        new CustomEvent('tibyan:cloud-config-updated', { detail: { key, value } })
      );
    } catch {
      // ignore storage error
    }

    if (!isSupabaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) return true;

    try {
      // Coba panggil RPC set_app_master_config terlebih dahulu jika tersedia di client
      if (typeof (supabase as unknown as { rpc?: unknown }).rpc === 'function') {
        const { data, error: rpcError } = await supabase.rpc('set_app_master_config', {
          p_key: key,
          p_value: value,
          p_description: description || null,
        });

        if (!rpcError) {
          if (data && typeof data === 'object' && (data as { success?: boolean }).success === false) {
            return false;
          }
          return true;
        }
      }

      // Fallback ke direct upsert jika RPC belum di-cache atau tidak didukung mock
      const { error: upsertError } = await supabase
        .from('app_master_configs')
        .upsert({
          key,
          value,
          description: description || null,
          updated_at: new Date().toISOString(),
        });

      return !upsertError;
    } catch {
      return false;
    }
  }

  /**
   * Menarik seluruh konfigurasi dari `public.app_master_configs` dan meng-update
   * cache lokal untuk Struktur Organisasi, Master Jabatan, Kuota Cuti, dll.
   */
  async pullAllCloudConfigs(): Promise<void> {
    const now = Date.now();
    if (now - lastPullTimestamp < PULL_THROTTLE_MS) return;
    lastPullTimestamp = now;

    if (!isSupabaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;

    try {
      let configData: Array<{ key: string; value: unknown }> = [];

      const { data, error } = await supabase
        .from('app_master_configs')
        .select('key, value');

      if (!error && Array.isArray(data) && data.length > 0) {
        configData = data;
      }

      if (configData.length === 0) return;

      isApplyingRemoteSync = true;
      try {
        for (const item of configData) {
          if (!item.key || item.value === undefined) continue;
          const k = item.key;
          const v = item.value;

          // Simpan ke cache lokal sesuai key
          try {
            localStorage.setItem(`tibyan_cloud_config_${k}`, JSON.stringify(v));
          } catch {
            // ignore
          }

          if (k === 'org_divisions_ikhwan') {
            try {
              localStorage.setItem('tibyan_org_divisions_real_v4_ikhwan', JSON.stringify(v));
              window.dispatchEvent(
                new CustomEvent('tibyan:org-divisions-updated', {
                  detail: { divisions: v, branchIdOrSlug: 'ikhwan' },
                })
              );
            } catch {
              // ignore
            }
          } else if (k === 'org_divisions_akhwat') {
            try {
              localStorage.setItem('tibyan_org_divisions_real_v4_akhwat', JSON.stringify(v));
              window.dispatchEvent(
                new CustomEvent('tibyan:org-divisions-updated', {
                  detail: { divisions: v, branchIdOrSlug: 'akhwat' },
                })
              );
            } catch {
              // ignore
            }
          } else if (k === 'master_positions') {
            try {
              localStorage.setItem('tibyan_master_positions_v1', JSON.stringify(v));
              window.dispatchEvent(new CustomEvent('tibyan:staff-master-config-updated'));
            } catch {
              // ignore
            }
          } else if (k === 'master_personnel_statuses') {
            try {
              localStorage.setItem('tibyan_master_personnel_status_v1', JSON.stringify(v));
              window.dispatchEvent(new CustomEvent('tibyan:staff-master-config-updated'));
            } catch {
              // ignore
            }
          } else if (k === 'master_employment_statuses') {
            try {
              localStorage.setItem('tibyan_master_employment_status_v1', JSON.stringify(v));
              window.dispatchEvent(new CustomEvent('tibyan:staff-master-config-updated'));
            } catch {
              // ignore
            }
          } else if (k === 'unit_custom_leave_quotas') {
            try {
              localStorage.setItem('tibyan_unit_custom_leave_quotas_v2', JSON.stringify(v));
              window.dispatchEvent(
                new CustomEvent('tibyan:unit-quotas-updated', { detail: v })
              );
            } catch {
              // ignore
            }
          } else if (k === 'annual_leave_period') {
            try {
              localStorage.setItem('tibyan_annual_leave_period', JSON.stringify(v));
            } catch {
              // ignore
            }
          } else if (k === 'deleted_account_tombstones') {
            try {
              localStorage.setItem('tibyan_deleted_user_accounts', JSON.stringify(v));
              window.dispatchEvent(new CustomEvent('tibyan:user-accounts-updated'));
            } catch {
              // ignore
            }
          } else if (k === 'deleted_employee_tombstones') {
            try {
              localStorage.setItem('tibyan_deleted_employees', JSON.stringify(v));
              window.dispatchEvent(new CustomEvent('tibyan:employees-updated'));
            } catch {
              // ignore
            }
          } else if (k === 'deleted_announcement_tombstones') {
            try {
              localStorage.setItem('tibyan_deleted_announcements', JSON.stringify(v));
              window.dispatchEvent(new CustomEvent('tibyan:announcements-updated'));
            } catch {
              // ignore
            }
          } else if (k === 'shared_notifications_v1') {
            try {
              if (Array.isArray(v)) {
                const currentRaw = localStorage.getItem('tibyan_notifications_store_v1');
                const currentList = currentRaw ? JSON.parse(currentRaw) : [];
                const existingMap = new Map((currentList as Array<{ id: string }>).map((n) => [n.id, n]));
                for (const item of v) {
                  if (item && typeof item === 'object' && 'id' in item && !existingMap.has((item as { id: string }).id)) {
                    existingMap.set((item as { id: string }).id, item as { id: string });
                  }
                }
                const merged = Array.from(existingMap.values());
                localStorage.setItem('tibyan_notifications_store_v1', JSON.stringify(merged));
                window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
              }
            } catch {
              // ignore
            }
          } else if (k === 'shared_leave_requests_v1') {
            try {
              if (Array.isArray(v)) {
                const currentRaw = localStorage.getItem('tibyan_leave_requests') || localStorage.getItem('tibyan_leave_requests_store_v1');
                const currentList = currentRaw ? JSON.parse(currentRaw) : [];
                const existingMap = new Map((currentList as Array<{ id: string; updated_at?: string; created_at?: string }>).map((r) => [r.id, r]));
                for (const item of (v as Array<{ id: string; updated_at?: string; created_at?: string }>)) {
                  if (item && item.id) {
                    const existing = existingMap.get(item.id);
                    if (!existing) {
                      existingMap.set(item.id, item);
                    } else {
                      const existingTime = new Date(existing.updated_at || existing.created_at || 0).getTime();
                      const incomingTime = new Date(item.updated_at || item.created_at || 0).getTime();
                      if (incomingTime >= existingTime) {
                        existingMap.set(item.id, item);
                      }
                    }
                  }
                }
                const merged = Array.from(existingMap.values());
                localStorage.setItem('tibyan_leave_requests', JSON.stringify(merged));
                window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
              }
            } catch {
              // ignore
            }
          } else if (k === 'shared_permission_requests_v1') {
            try {
              if (Array.isArray(v)) {
                const currentRaw = localStorage.getItem('tibyan_permission_requests_v1');
                const currentList = currentRaw ? JSON.parse(currentRaw) : [];
                const existingMap = new Map((currentList as Array<{ id: string; updated_at?: string; created_at?: string }>).map((r) => [r.id, r]));
                for (const item of (v as Array<{ id: string; updated_at?: string; created_at?: string }>)) {
                  if (item && item.id) {
                    const existing = existingMap.get(item.id);
                    if (!existing) {
                      existingMap.set(item.id, item);
                    } else {
                      const existingTime = new Date(existing.updated_at || existing.created_at || 0).getTime();
                      const incomingTime = new Date(item.updated_at || item.created_at || 0).getTime();
                      if (incomingTime >= existingTime) {
                        existingMap.set(item.id, item);
                      }
                    }
                  }
                }
                const merged = Array.from(existingMap.values());
                localStorage.setItem('tibyan_permission_requests_v1', JSON.stringify(merged));
                window.dispatchEvent(new CustomEvent('tibyan:permissions-updated'));
              }
            } catch {
              // ignore
            }
          }
        }
      } finally {
        isApplyingRemoteSync = false;
      }

      window.dispatchEvent(new CustomEvent('tibyan:cloud-sync', { detail: { configs: data } }));
    } catch {
      // offline error ignored
    }
  }

  /**
   * Menambahkan tombstone untuk ID/email yang dihapus agar tidak muncul kembali
   * di environment mana pun (Localhost maupun Production).
   */
  async addDeletedAccountTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanList = identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean);
    const current = await this.getCloudConfig<string[]>('deleted_account_tombstones', []);
    const set = new Set([...current, ...cleanList]);
    await this.setCloudConfig(
      'deleted_account_tombstones',
      Array.from(set),
      'Daftar akun yang dihapus lintas environment'
    );
  }

  async addDeletedAccountTombstone(identifier: string): Promise<void> {
    return this.addDeletedAccountTombstones([identifier]);
  }

  async removeDeletedAccountTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanSet = new Set(identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean));
    const current = await this.getCloudConfig<string[]>('deleted_account_tombstones', []);
    const filtered = current.filter((id) => !cleanSet.has(id.toLowerCase()));
    await this.setCloudConfig(
      'deleted_account_tombstones',
      filtered,
      'Daftar akun yang dihapus lintas environment'
    );
  }

  async addDeletedEmployeeTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanList = identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean);
    const current = await this.getCloudConfig<string[]>('deleted_employee_tombstones', []);
    const set = new Set([...current, ...cleanList]);
    await this.setCloudConfig(
      'deleted_employee_tombstones',
      Array.from(set),
      'Daftar pegawai yang dihapus lintas environment'
    );
  }

  async addDeletedEmployeeTombstone(identifier: string): Promise<void> {
    return this.addDeletedEmployeeTombstones([identifier]);
  }

  async removeDeletedEmployeeTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanSet = new Set(identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean));
    const current = await this.getCloudConfig<string[]>('deleted_employee_tombstones', []);
    const filtered = current.filter((id) => !cleanSet.has(id.toLowerCase()));
    await this.setCloudConfig(
      'deleted_employee_tombstones',
      filtered,
      'Daftar pegawai yang dihapus lintas environment'
    );
  }

  getDeletedEmployeeTombstones(): Set<string> {
    const list: string[] = [];
    if (typeof window !== 'undefined') {
      try {
        const rawLocal = localStorage.getItem('tibyan_deleted_employees');
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
        const rawCloud = localStorage.getItem('tibyan_cloud_config_deleted_employee_tombstones');
        if (rawCloud) {
          const parsed = JSON.parse(rawCloud);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
      } catch {
        // ignore
      }
    }
    return new Set(list.map((s) => String(s).trim().toLowerCase()).filter(Boolean));
  }

  isEmployeeDeleted(identifier?: string | null): boolean {
    if (!identifier) return false;
    const tombstones = this.getDeletedEmployeeTombstones();
    return tombstones.has(identifier.trim().toLowerCase());
  }

  async addDeletedAnnouncementTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanList = identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean);
    const current = await this.getCloudConfig<string[]>('deleted_announcement_tombstones', []);
    const set = new Set([...current, ...cleanList]);
    await this.setCloudConfig(
      'deleted_announcement_tombstones',
      Array.from(set),
      'Daftar pengumuman yang dihapus lintas environment'
    );
  }

  async addDeletedAnnouncementTombstone(identifier: string): Promise<void> {
    return this.addDeletedAnnouncementTombstones([identifier]);
  }

  async removeDeletedAnnouncementTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanSet = new Set(identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean));
    const current = await this.getCloudConfig<string[]>('deleted_announcement_tombstones', []);
    const filtered = current.filter((id) => !cleanSet.has(id.toLowerCase()));
    await this.setCloudConfig(
      'deleted_announcement_tombstones',
      filtered,
      'Daftar pengumuman yang dihapus lintas environment'
    );
  }

  getDeletedAnnouncementTombstones(): Set<string> {
    const list: string[] = [];
    if (typeof window !== 'undefined') {
      try {
        const rawLocal = localStorage.getItem('tibyan_deleted_announcements');
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
        const rawLocalV1 = localStorage.getItem('tibyan_deleted_announcements_v1');
        if (rawLocalV1) {
          const parsed = JSON.parse(rawLocalV1);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
        const rawCloud = localStorage.getItem('tibyan_cloud_config_deleted_announcement_tombstones');
        if (rawCloud) {
          const parsed = JSON.parse(rawCloud);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
      } catch {
        // ignore
      }
    }
    return new Set(list.map((s) => String(s).trim().toLowerCase()).filter(Boolean));
  }

  isAnnouncementDeleted(identifier?: string | null): boolean {
    if (!identifier) return false;
    const tombstones = this.getDeletedAnnouncementTombstones();
    return tombstones.has(identifier.trim().toLowerCase());
  }

  /**
   * Menarik seluruh data dari Supabase Cloud (konfigurasi, profil akun, data pegawai, kuota cuti, dan permohonan izin)
   * secara terkoordinasi dan menyinkronkannya ke cache lokal.
   */
  async pullAllCloudData(_force = false): Promise<void> {
    if (!isSupabaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    try {
      await this.pullAllCloudConfigs();

      // Lazy dynamic import untuk mencegah circular dependency
      const [
        { userManagementService },
        { employeeService },
        { unitLeaveQuotaService },
        { permissionService },
        { announcementService },
        { leaveService },
      ] = await Promise.all([
        import('./userManagementService'),
        import('../modules/employees/employeeService'),
        import('../modules/leave/unitLeaveQuotaService'),
        import('./permissionService'),
        import('./announcementService'),
        import('../modules/leave/leaveService'),
      ]);

      await Promise.allSettled([
        userManagementService.fetchRemoteSupabaseProfiles(),
        employeeService.syncEmployeesFromRemote(),
        unitLeaveQuotaService.syncEmployeeLeaveOverridesFromRemote(),
        permissionService.syncFromRemote(),
        announcementService.getAnnouncements({ includeExpired: true }),
        leaveService.getLeaveRequests(),
      ]);
    } catch (err) {
      console.warn('pullAllCloudData background error:', err);
    }
  }

  /**
   * Inisialisasi subscription Supabase Realtime terpusat untuk mendengarkan mutasi
   * pada seluruh tabel utama dan menyiarkan event pembaruan UI otomatis.
   */
  initializeGlobalRealtimeSync(): void {
    if (this.isInitialized || typeof window === 'undefined') return;
    this.isInitialized = true;

    // Tarik data lengkap awal saat startup
    this.pullAllCloudData(true).catch(() => {});

    // Sinkronisasi saat window/tab kembali aktif
    window.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.pullAllCloudData().catch(() => {});
      }
    });

    window.addEventListener('focus', () => {
      this.pullAllCloudData().catch(() => {});
    });

    window.addEventListener('online', () => {
      this.pullAllCloudData().catch(() => {});
      if (this.isInitialized && isSupabaseConfigured()) {
        this.setupGlobalRealtimeSubscription();
      }
    });

    window.addEventListener('offline', () => {
      if (this.realtimeReconnectTimeout) {
        clearTimeout(this.realtimeReconnectTimeout);
        this.realtimeReconnectTimeout = null;
      }
      if (this.realtimeChannel) {
        try {
          supabase.removeChannel(this.realtimeChannel);
        } catch {
          // ignore
        }
        this.realtimeChannel = null;
      }
    });

    if (!isSupabaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    this.setupGlobalRealtimeSubscription();
  }

  private realtimeReconnectTimeout: NodeJS.Timeout | null = null;
  private realtimeBackoffMs = 2000;

  private setupGlobalRealtimeSubscription(): void {
    if (!isSupabaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    try {
      if (this.realtimeChannel) {
        try {
          supabase.removeChannel(this.realtimeChannel);
        } catch {
          // ignore
        }
        this.realtimeChannel = null;
      }

      this.realtimeChannel = supabase
        .channel('tibyan-global-cloud-sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'app_master_configs' },
          () => {
            this.pullAllCloudConfigs().catch(() => {});
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'employees' },
          (payload) => {
            import('../modules/employees/employeeService').then(({ employeeService }) => {
              employeeService.syncEmployeesFromRemote().catch(() => {});
            });
            window.dispatchEvent(
              new CustomEvent('tibyan:employees-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'profiles' },
          (payload) => {
            import('./userManagementService').then(({ userManagementService }) => {
              userManagementService.fetchRemoteSupabaseProfiles().catch(() => {});
            });
            window.dispatchEvent(
              new CustomEvent('tibyan:user-accounts-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'role_assignments' },
          (payload) => {
            import('./userManagementService').then(({ userManagementService }) => {
              userManagementService.fetchRemoteSupabaseProfiles().catch(() => {});
            });
            window.dispatchEvent(
              new CustomEvent('tibyan:roles-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'permission_requests' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:permissions-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'leave_requests' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:leaves-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'employee_leave_quota_overrides' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:leave-overrides-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'employment_contracts' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:contracts-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'employee_documents' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:documents-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'disciplinary_records' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:disciplinary-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'announcements' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:announcements-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:notifications-updated', { detail: payload })
            );
          }
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            this.realtimeBackoffMs = 2000;
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (this.isInitialized && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
              if (this.realtimeReconnectTimeout) clearTimeout(this.realtimeReconnectTimeout);
              this.realtimeReconnectTimeout = setTimeout(() => {
                this.setupGlobalRealtimeSubscription();
              }, this.realtimeBackoffMs);
              this.realtimeBackoffMs = Math.min(this.realtimeBackoffMs * 1.5, 30000);
            }
          }
        });
    } catch {
      // offline error ignored
    }
  }

  destroy(): void {
    if (this.realtimeReconnectTimeout) {
      clearTimeout(this.realtimeReconnectTimeout);
      this.realtimeReconnectTimeout = null;
    }
    if (this.realtimeChannel) {
      try {
        supabase.removeChannel(this.realtimeChannel);
      } catch {
        // ignore
      }
      this.realtimeChannel = null;
    }
    this.isInitialized = false;
  }
}

export const cloudSyncService = new CloudSyncService();
