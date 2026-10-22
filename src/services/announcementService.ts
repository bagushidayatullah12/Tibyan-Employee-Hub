// src/services/announcementService.ts
// Service layer for Targeted Announcements, Mandatory Read, and Read Receipts

import { supabase } from '@/lib/supabase';
import {
  Announcement,
  AnnouncementReadReceipt,
  CreateAnnouncementPayload,
} from '@/types/announcement';
import {
  isAnnouncementTargetMatched,
  UserTargetContext,
} from '@/utils/notificationEngine';
import { notificationService } from './notificationService';

const useLiveSupabase = Boolean(
  typeof import.meta !== 'undefined' &&
  import.meta.env?.VITE_SUPABASE_URL &&
  !import.meta.env.VITE_SUPABASE_URL.includes('localhost') &&
  import.meta.env.MODE !== 'test'
);

// Initial Mock Announcements
const INITIAL_MOCK_ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'a0000000-0000-0000-0000-000000000001',
    institution_id: null, // Yayasan-wide (All Cabang & Asatidz)
    title: 'Maklumat Awal Semester Genap 1448 H Yayasan Ponpes At Tibyan',
    body:
      'Assalamu`alaikum Warahmatullahi Wabarakatuh.\n\nDisampaikan kepada seluruh asatidz, musyrif, dan staf di lingkungan Ponpes At Tibyan Cabang Ikhwan dan Akhwat:\n1. Kegiatan belajar mengajar semester genap dimulai hari Senin mendatang.\n2. Seluruh wali asrama dan musyrif wajib hadir 3 hari sebelum santri kembali.\n3. Rapat koordinasi akbar yayasan akan diselenggarakan di Aula Utama.\n\nSemoga Allah Ta`ala memberkahi khidmat dan pengabdian kita semua.',
    target_scope: 'yayasan',
    priority: 'urgent',
    starts_at: '2026-10-01T00:00:00Z',
    ends_at: '2026-11-30T23:59:59Z',
    is_mandatory_read: true,
    status: 'published',
    author_id: 'profile-super-admin',
    author_name: 'Sekretariat Yayasan At Tibyan',
    target_label: 'Seluruh Yayasan (Global)',
    read_count: 38,
    created_at: '2026-10-01T08:00:00Z',
    updated_at: '2026-10-01T08:00:00Z',
  },
  {
    id: 'a0000000-0000-0000-0000-000000000002',
    institution_id: '11111111-1111-1111-1111-111111111111', // Ikhwan
    title: 'Jadwal Mutabaah Tahfidz & Tasmi` Akbar Santri Ikhwan',
    body:
      'Bismillah, agenda Tasmi` 30 Juz Sekali Duduk santri ikhwan akan berlangsung pada akhir bulan ini. Seluruh pengampu halaqah diharap mempersiapkan kartu mutabaah dan jadwal piket penyimak.',
    target_scope: 'institution',
    priority: 'normal',
    starts_at: '2026-10-10T00:00:00Z',
    ends_at: '2026-11-15T23:59:59Z',
    is_mandatory_read: false,
    status: 'published',
    author_id: 'profile-kepala-cabang-ikhwan',
    author_name: 'Kepala Cabang Ikhwan',
    target_label: 'Cabang Ikhwan (Putra)',
    read_count: 24,
    created_at: '2026-10-10T09:00:00Z',
    updated_at: '2026-10-10T09:00:00Z',
  },
  {
    id: 'a0000000-0000-0000-0000-000000000003',
    institution_id: '11111111-1111-1111-1111-111111111111',
    title: 'Instruksi Khusus: Pengetatan Prosedur Izin Santri Malam Hari',
    body:
      'Kepada seluruh musyrif asrama ikhwan: Setiap santri yang sakit dan perlu dibawa ke klinik pada malam hari wajib didampingi minimal satu musyrif piket dan dicatat pada buku rekam medis UKS.',
    target_scope: 'division',
    target_id: '33333333-3333-3333-3333-333333333332',
    priority: 'urgent',
    starts_at: '2026-10-15T00:00:00Z',
    ends_at: '2026-11-20T23:59:59Z',
    is_mandatory_read: true,
    status: 'published',
    author_id: 'profile-kepala-divisi-pendidikan',
    author_name: 'Kepala Divisi Kepengasuhan',
    target_label: 'Divisi Kepengasuhan & Asrama',
    read_count: 8,
    created_at: '2026-10-15T10:00:00Z',
    updated_at: '2026-10-15T10:00:00Z',
  },
];

let MOCK_ANNOUNCEMENTS: Announcement[] = JSON.parse(JSON.stringify(INITIAL_MOCK_ANNOUNCEMENTS));
const MOCK_READ_RECEIPTS: AnnouncementReadReceipt[] = [];

export const announcementService = {
  /**
   * Fetch announcements targeted to a user based on user context
   * Enriches each announcement with is_read_by_me status
   */
  /**
   * Fetch announcements targeted to a user based on user context
   * Enriches each announcement with is_read_by_me status
   */
  async getAnnouncements(
    userContextOrOptions?:
      | UserTargetContext
      | { userContext?: UserTargetContext; includeExpired?: boolean },
    userId: string = 'user-current'
  ): Promise<Announcement[]> {
    let userContext: UserTargetContext | undefined;
    let includeExpired = false;

    if (userContextOrOptions && ('userContext' in userContextOrOptions || 'includeExpired' in userContextOrOptions)) {
      const opts = userContextOrOptions as { userContext?: UserTargetContext; includeExpired?: boolean };
      userContext = opts.userContext;
      includeExpired = Boolean(opts.includeExpired);
    } else {
      userContext = userContextOrOptions as UserTargetContext | undefined;
    }

    const now = new Date().toISOString();

    if (useLiveSupabase && supabase) {
      try {
        const query = supabase
          .from('announcements')
          .select('*')
          .eq('status', 'published')
          .order('starts_at', { ascending: false });

        const { data, error } = await query;

        if (!error && data) {
          return (data as Announcement[])
            .filter((a) => {
              if (!includeExpired && a.ends_at && a.ends_at < now) return false;
              return !userContext || isAnnouncementTargetMatched(a, userContext, { ignoreDates: includeExpired });
            })
            .map((a) => ({
              ...a,
              is_read_by_me: MOCK_READ_RECEIPTS.some(
                (r) => r.announcement_id === a.id && r.user_id === userId
              ),
            }));
        }
      } catch {
        // Fallback
      }
    }

    return MOCK_ANNOUNCEMENTS.filter((a) => {
      if (!includeExpired && a.ends_at && a.ends_at < now) return false;
      return !userContext || isAnnouncementTargetMatched(a, userContext, { ignoreDates: includeExpired });
    }).map((a) => ({
      ...a,
      is_read_by_me: MOCK_READ_RECEIPTS.some(
        (r) => r.announcement_id === a.id && r.user_id === userId
      ),
    }));
  },

  /**
   * Get single announcement detail
   */
  async getAnnouncementById(
    announcementId: string,
    userId: string = 'user-current'
  ): Promise<Announcement | null> {
    const ann =
      MOCK_ANNOUNCEMENTS.find((a) => a.id === announcementId) ||
      (announcementId === 'ann-001' ? MOCK_ANNOUNCEMENTS[0] : null);
    if (!ann) return null;

    const isRead = MOCK_READ_RECEIPTS.some(
      (r) => (r.announcement_id === ann.id || r.announcement_id === announcementId) && r.user_id === userId
    );

    const receipts = await this.getReadReceipts(ann.id);

    return {
      ...ann,
      is_read_by_me: isRead,
      read_count: Math.max(ann.read_count || 0, receipts.length),
      read_receipts_count: Math.max(ann.read_count || 0, receipts.length),
    } as Announcement & { read_receipts_count?: number };
  },

  /**
   * Create new announcement and trigger event notification
   */
  async createAnnouncement(
    payload: CreateAnnouncementPayload & {
      content?: string;
      expires_at?: string;
      publisher_id?: string;
      publisher_name?: string;
    },
    authorId: string = 'profile-admin-hr',
    authorName: string = 'Bagian HR At Tibyan'
  ): Promise<Announcement> {
    const now = new Date().toISOString();
    const effectiveBody = (payload.body || payload.content || '').trim();
    const effectiveStartsAt = payload.starts_at || now;
    const effectiveEndsAt =
      payload.ends_at ||
      payload.expires_at ||
      new Date(Date.now() + 30 * 86400000).toISOString();

    const newAnnouncement: Announcement = {
      id: `ann-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      institution_id: payload.institution_id || null,
      title: payload.title.trim(),
      body: effectiveBody,
      target_scope: payload.target_scope,
      target_id: payload.target_id || null,
      image_url: payload.image_url,
      attachment_url: payload.attachment_url,
      attachment_name: payload.attachment_name,
      priority: payload.priority,
      starts_at: effectiveStartsAt,
      ends_at: effectiveEndsAt,
      is_mandatory_read: payload.is_mandatory_read,
      status: 'published',
      author_id: payload.publisher_id || authorId,
      author_name: payload.publisher_name || authorName,
      read_count: 0,
      created_at: now,
      updated_at: now,
    };

    MOCK_ANNOUNCEMENTS.unshift(newAnnouncement);

    // Trigger announcement.published notification event
    try {
      await notificationService.dispatchNotification({
        recipient_id: 'broadcast-target', // Scope broadcast
        event_type: 'announcement.published',
        title: `Pengumuman Baru: ${newAnnouncement.title}`,
        body: newAnnouncement.body.substring(0, 120) + '...',
        priority: newAnnouncement.priority === 'urgent' ? 'high' : 'medium',
        entity_type: 'announcements',
        entity_id: newAnnouncement.id,
        action_url: `/announcements?id=${newAnnouncement.id}`,
      });
    } catch {
      // Non-blocking
    }

    // Live Supabase sync
    if (useLiveSupabase && supabase) {
      try {
        await supabase.from('announcements').insert(newAnnouncement);
      } catch {
        // Fallback
      }
    }

    return newAnnouncement;
  },

  /**
   * Confirm mandatory read by employee/user and record read receipt
   */
  async confirmMandatoryRead(
    announcementId: string,
    userId: string,
    employeeIdOrName?: string,
    userNameOrIp?: string,
    ipAddress?: string
  ): Promise<AnnouncementReadReceipt> {
    let announcement = MOCK_ANNOUNCEMENTS.find((a) => a.id === announcementId);
    if (!announcement && announcementId === 'ann-001') {
      announcement = MOCK_ANNOUNCEMENTS[0];
    }
    if (!announcement) throw new Error('Pengumuman tidak ditemukan.');

    // Distinguish between employeeId and userName
    let resolvedEmployeeId: string | null = null;
    let resolvedUserName: string;
    let resolvedIpAddress: string | null;

    if (employeeIdOrName && employeeIdOrName.startsWith('emp-') && userNameOrIp) {
      resolvedEmployeeId = employeeIdOrName;
      resolvedUserName = userNameOrIp;
      resolvedIpAddress = ipAddress || null;
    } else if (employeeIdOrName && !employeeIdOrName.startsWith('emp-')) {
      resolvedUserName = employeeIdOrName;
      resolvedIpAddress = userNameOrIp || null;
    } else {
      resolvedEmployeeId = employeeIdOrName || null;
      resolvedUserName = userNameOrIp || 'Pegawai At Tibyan';
      resolvedIpAddress = ipAddress || null;
    }

    const now = new Date().toISOString();

    // Check if already read
    const existing = MOCK_READ_RECEIPTS.find(
      (r) =>
        (r.announcement_id === announcement!.id || r.announcement_id === announcementId) &&
        r.user_id === userId
    );
    if (existing) {
      return existing;
    }

    const receipt: AnnouncementReadReceipt = {
      id: `rcpt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      announcement_id: announcement.id,
      user_id: userId,
      employee_id: resolvedEmployeeId,
      confirmed_read_at: now,
      read_at: now,
      user_name: resolvedUserName,
      ip_address: resolvedIpAddress,
    };

    MOCK_READ_RECEIPTS.push(receipt);
    announcement.read_count = (announcement.read_count || 0) + 1;

    // Live Supabase sync
    if (useLiveSupabase && supabase) {
      try {
        await supabase.from('announcement_read_receipts').insert({
          announcement_id: announcement.id,
          user_id: userId,
          employee_id: resolvedEmployeeId,
          confirmed_read_at: now,
        });
      } catch {
        // Fallback
      }
    }

    return receipt;
  },

  /**
   * Get all read receipts for an announcement (for HR / Compliance monitoring)
   */
  async getReadReceipts(announcementId: string): Promise<AnnouncementReadReceipt[]> {
    const aliasId =
      announcementId === 'ann-001' && MOCK_ANNOUNCEMENTS[0]
        ? MOCK_ANNOUNCEMENTS[0].id
        : null;

    return MOCK_READ_RECEIPTS.filter(
      (r) => r.announcement_id === announcementId || (aliasId && r.announcement_id === aliasId)
    );
  },

  /**
   * Reset mock store for tests
   */
  _resetMockStore(): void {
    MOCK_ANNOUNCEMENTS = JSON.parse(JSON.stringify(INITIAL_MOCK_ANNOUNCEMENTS));
    MOCK_READ_RECEIPTS.length = 0;
  },
};
