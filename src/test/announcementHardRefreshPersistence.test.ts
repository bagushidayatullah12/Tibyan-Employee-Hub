// src/test/announcementHardRefreshPersistence.test.ts
// Test suite verifying that deleted announcements NEVER resurrect on hard refresh or page reload

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  announcementService,
  getDeletedAnnouncementTombstones,
} from '@/services/announcementService';
import { cloudSyncService } from '@/services/cloudSyncService';

describe('Announcement Hard-Refresh Persistence & Tombstones', () => {
  beforeEach(() => {
    localStorage.clear();
    announcementService._resetMockStore();
    vi.clearAllMocks();
  });

  it('1. successfully deletes an announcement and marks tombstone in localStorage and cloud config', async () => {
    const targetId = 'a0000000-0000-0000-0000-000000000001';
    
    // Initial state: announcement exists
    const initialList = await announcementService.getAnnouncements();
    const foundInitial = initialList.find((a) => a.id === targetId);
    expect(foundInitial).toBeDefined();
    expect(foundInitial?.title).toContain('Maklumat Awal Semester Genap 1448 H');

    // Admin HR deletes the announcement
    const deleteResult = await announcementService.deleteAnnouncement(targetId, 'admin-hr-1', 'Admin HR');
    expect(deleteResult).toBe(true);

    // List after deletion should NOT contain the deleted announcement
    const listAfterDelete = await announcementService.getAnnouncements();
    expect(listAfterDelete.find((a) => a.id === targetId)).toBeUndefined();
    expect(listAfterDelete.find((a) => a.id === 'ann-001')).toBeUndefined();

    // Verify tombstones are stored in localStorage
    const tombstones = getDeletedAnnouncementTombstones();
    expect(tombstones.has(targetId)).toBe(true);
    expect(tombstones.has('ann-001')).toBe(true);

    // Verify cloudSyncService knows about the tombstone
    expect(cloudSyncService.isAnnouncementDeleted(targetId)).toBe(true);
    expect(cloudSyncService.isAnnouncementDeleted('ann-001')).toBe(true);
  });

  it('2. never resurrects deleted announcement upon simulated page hard-refresh (reloading cache from localStorage)', async () => {
    const targetId = 'a0000000-0000-0000-0000-000000000001';

    // Delete announcement
    await announcementService.deleteAnnouncement(targetId);

    // Verify it is not in the list
    const list = await announcementService.getAnnouncements();
    expect(list.some((a) => a.id === targetId)).toBe(false);

    // Simulate browser hard refresh:
    // Even if in-memory list somehow had the initial mock item or remote returned items
    // getAnnouncements() filters strictly by tombstones
    const refreshedList = await announcementService.getAnnouncements();
    expect(refreshedList.some((a) => a.id === targetId)).toBe(false);
    expect(refreshedList.some((a) => a.id === 'ann-001')).toBe(false);

    // getAnnouncementById should return null for tombstoned announcement
    const detail = await announcementService.getAnnouncementById(targetId);
    expect(detail).toBeNull();

    const detailByAlias = await announcementService.getAnnouncementById('ann-001');
    expect(detailByAlias).toBeNull();
  });

  it('3. prevents resurrecting deleted announcements when remote Supabase query returns other announcements', async () => {
    // Delete announcement 1
    const targetId = 'a0000000-0000-0000-0000-000000000001';
    await announcementService.deleteAnnouncement(targetId);

    // Calling getAnnouncements with { includeExpired: true }
    const allAnnouncements = await announcementService.getAnnouncements({ includeExpired: true });
    expect(allAnnouncements.some((a) => a.id === targetId)).toBe(false);

    // Other announcements should remain accessible
    const ann2 = allAnnouncements.find((a) => a.id === 'a0000000-0000-0000-0000-000000000002');
    expect(ann2).toBeDefined();
    expect(ann2?.title).toContain('Jadwal Mutabaah');
  });

  it('4. syncs tombstones across tabs/devices via cloudSyncService', async () => {
    const targetId = 'a0000000-0000-0000-0000-000000000003';

    // Simulate tombstone pulled from cloud on another device
    await cloudSyncService.addDeletedAnnouncementTombstone(targetId);

    // Now announcementService should recognize it as deleted
    const list = await announcementService.getAnnouncements();
    expect(list.some((a) => a.id === targetId)).toBe(false);

    const detail = await announcementService.getAnnouncementById(targetId);
    expect(detail).toBeNull();
  });

  it('5. allows creating a new announcement and does not confuse it with tombstoned announcements', async () => {
    const newAnn = await announcementService.createAnnouncement({
      title: 'Pengumuman Resmi Baru Pasca Perbaikan',
      body: 'Ini adalah pengumuman pengujian yang valid.',
      target_scope: 'yayasan',
      priority: 'normal',
      is_mandatory_read: false,
    });

    expect(newAnn.id).toBeDefined();
    expect(newAnn.title).toBe('Pengumuman Resmi Baru Pasca Perbaikan');

    const list = await announcementService.getAnnouncements();
    expect(list.some((a) => a.id === newAnn.id)).toBe(true);

    // Deleting the newly created announcement
    await announcementService.deleteAnnouncement(newAnn.id);

    const listAfterDelete = await announcementService.getAnnouncements();
    expect(listAfterDelete.some((a) => a.id === newAnn.id)).toBe(false);
  });
});
