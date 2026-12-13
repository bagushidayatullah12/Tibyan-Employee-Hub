// src/pages/announcements/AnnouncementsPage.tsx
// Announcements Hub: Targeted announcements, Mandatory Read, Read Receipts, and Publishing

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Announcement,
  AnnouncementPriority,
  AnnouncementTargetScope,
  CreateAnnouncementPayload,
  UpdateAnnouncementPayload,
  AnnouncementAudienceStatus,
  ReadStatusFilter,
} from '@/types/announcement';
import { announcementService } from '@/services/announcementService';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '@/stores/useAuthStore';
import { getScopeLabel } from '@/utils/notificationEngine';
import { PageHeader, ModalPortal } from '@/components/common';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/feedback/EmptyState';
import { CardSkeleton, SectionLoadingState } from '@/components/feedback/LoadingSkeleton';
import { Button, NativeSelect } from '@/components/ui';
import { showNativeAlert, showNativeConfirm } from '@/stores/useNativeModalStore';
import { useDialogAccessibility } from '@/hooks/useDialogAccessibility';
import {
  Megaphone,
  Plus,
  Search,
  CheckCircle2,
  Calendar,
  Eye,
  Download,
  ShieldAlert,
  X,
  Pencil,
  Trash2,
  Clock,
  Users,
  Copy,
  Check,
  RefreshCw,
} from 'lucide-react';

const MODAL_INPUT_CLASS =
  'w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)] placeholder:opacity-55 focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]';

export const AnnouncementsPage: React.FC = () => {
  const { profile, roles, assignedRoles, activeRoleCode, activeInstitution } = useAuthStore();

  const userId = profile?.id || 'emp-uuid-ikhwan-a';
  const employeeId = profile?.employee_id || 'emp-uuid-ikhwan-a';

  // Synchronous cache hydration for immediate render without flashing spinners
  const [announcements, setAnnouncements] = useState<Announcement[]>(() => {
    try {
      return announcementService.getCachedAnnouncements(
        {
          institutionId: profile?.institution_id,
          employeeId,
          userId,
        },
        userId
      );
    } catch {
      return [];
    }
  });

  // Track lifecycle flags to prevent flashing & stuttering
  const hasLoadedOnceRef = useRef<boolean>(announcements.length > 0);
  const isFetchingRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFetchTimeRef = useRef<number>(0);

  // loading is true only on first mount when no cached data exists
  const [loading, setLoading] = useState<boolean>(() => announcements.length === 0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);
  const [selectedAnnouncementForReceipts, setSelectedAnnouncementForReceipts] =
    useState<Announcement | null>(null);

  // Read & Unread Audience Monitoring State
  const [selectedAnnouncementForAudience, setSelectedAnnouncementForAudience] =
    useState<Announcement | null>(null);

  const createDialogCardRef = useRef<HTMLDivElement>(null);
  const audienceDialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen: createModalOpen,
    onClose: () => setCreateModalOpen(false),
    containerRef: createDialogCardRef,
  });

  useDialogAccessibility({
    isOpen: Boolean(selectedAnnouncementForAudience || selectedAnnouncementForReceipts),
    onClose: () => {
      setSelectedAnnouncementForAudience(null);
      setSelectedAnnouncementForReceipts(null);
    },
    containerRef: audienceDialogCardRef,
  });
  const [audienceStatus, setAudienceStatus] =
    useState<AnnouncementAudienceStatus | null>(null);
  const [loadingAudience, setLoadingAudience] = useState(false);
  const [audienceTab, setAudienceTab] = useState<ReadStatusFilter>('all');
  const [audienceSearch, setAudienceSearch] = useState('');
  const [copiedUnread, setCopiedUnread] = useState(false);

  // Announcement Form State
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetScope, setTargetScope] = useState<AnnouncementTargetScope>('institution');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [endsAt, setEndsAt] = useState(
    new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().split('T')[0]
  );
  const [isMandatoryRead, setIsMandatoryRead] = useState(false);
  const [attachmentName, setAttachmentName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const allRoles = [...(roles || []), ...(assignedRoles || [])];
  const isAdminHr = activeRoleCode === 'admin_hr' || allRoles.some((r) => r.role_code === 'admin_hr');
  const isSuperAdminUser = activeRoleCode === 'super_admin' || allRoles.some((r) => r.role_code === 'super_admin');
  const isPembinaUser = activeRoleCode === 'pembina_yayasan' || allRoles.some((r) => r.role_code === 'pembina_yayasan');

  // Check if user has publisher role
  const canPublish =
    ['super_admin', 'pembina_yayasan', 'pimpinan_pesantren', 'admin_hr', 'kepala_divisi'].includes(
      activeRoleCode as string
    ) ||
    allRoles.some((r) =>
      ['super_admin', 'pembina_yayasan', 'pimpinan_pesantren', 'admin_hr', 'kepala_divisi'].includes(
        r.role_code
      )
    );

  // Admin HR and Super Admin have full control over ALL announcements (whether from Admin HR or not)
  const canManageAnnouncement = (ann: Announcement) => {
    if (isAdminHr || isSuperAdminUser || isPembinaUser) return true;
    if (ann.author_id === userId && canPublish) return true;
    return false;
  };

  const loadAnnouncements = useCallback(
    async (options?: { silent?: boolean; force?: boolean }) => {
      const isSilent = options?.silent ?? hasLoadedOnceRef.current;

      // Only show full-page loading spinner if user has never loaded and has no cache
      if (!isSilent) {
        setLoading(true);
      } else {
        setIsRefreshing(true);
      }

      if (isFetchingRef.current && !options?.force) {
        return;
      }
      isFetchingRef.current = true;

      try {
        const data = await announcementService.getAnnouncements(
          {
            institutionId: profile?.institution_id,
            employeeId,
            userId,
          },
          userId
        );
        setAnnouncements(data);
        hasLoadedOnceRef.current = true;
        lastFetchTimeRef.current = Date.now();
      } catch {
        // Keep existing announcements gracefully on network error
      } finally {
        isFetchingRef.current = false;
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [userId, profile?.institution_id, employeeId]
  );

  useEffect(() => {
    // Initial fetch (silent if already populated from cache)
    loadAnnouncements({ silent: hasLoadedOnceRef.current });

    const handleUpdatedDebounced = () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        loadAnnouncements({ silent: true });
      }, 300);
    };

    window.addEventListener('tibyan:announcements-updated', handleUpdatedDebounced);

    // Throttle focus and visibilitychange to avoid jitter/flashing when switching windows
    const handleFocusOrVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const now = Date.now();
      if (now - lastFetchTimeRef.current > 20000) {
        handleUpdatedDebounced();
      }
    };

    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      window.removeEventListener('tibyan:announcements-updated', handleUpdatedDebounced);
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
    };
  }, [loadAnnouncements]);

  const handleOpenCreateModal = () => {
    setEditingAnnouncement(null);
    setTitle('');
    setBody('');
    setTargetScope('institution');
    setPriority('normal');
    setEndsAt(new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().split('T')[0]);
    setIsMandatoryRead(false);
    setAttachmentName('');
    setFormError(null);
    setCreateModalOpen(true);
  };

  const handleOpenEditModal = (ann: Announcement) => {
    setEditingAnnouncement(ann);
    setTitle(ann.title);
    setBody(ann.body);
    setTargetScope(ann.target_scope);
    setPriority(ann.priority);
    setEndsAt(ann.ends_at.split('T')[0]);
    setIsMandatoryRead(Boolean(ann.is_mandatory_read));
    setAttachmentName(ann.attachment_name || '');
    setFormError(null);
    setCreateModalOpen(true);
  };

  const handleSubmitAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanTitle = title.trim();
    const cleanBody = body.trim();

    if (!cleanTitle || !cleanBody) {
      const errText = !cleanTitle
        ? 'Mohon masukkan Judul Pengumuman terlebih dahulu.'
        : 'Mohon masukkan Isi Pengumuman / Maklumat terlebih dahulu.';
      setFormError(errText);
      showNativeAlert(errText, {
        type: 'warning',
        title: 'Formulir Belum Lengkap',
      });
      return;
    }

    setSubmitting(true);
    try {
      const effectiveInstId =
        profile?.institution_id ||
        activeInstitution?.id ||
        DEFAULT_INSTITUTIONS[0].id;

      const safeEndsAt = endsAt
        ? new Date(endsAt + 'T23:59:59.999Z').toISOString()
        : new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

      if (editingAnnouncement) {
        // REVISI PENGUMUMAN
        const payload: UpdateAnnouncementPayload = {
          institution_id: effectiveInstId,
          title: cleanTitle,
          body: cleanBody,
          target_scope: targetScope,
          priority,
          ends_at: safeEndsAt,
          is_mandatory_read: isMandatoryRead,
          attachment_name: attachmentName.trim() || null,
        };

        await announcementService.updateAnnouncement(
          editingAnnouncement.id,
          payload,
          userId,
          profile?.full_name || 'Admin HR At Tibyan'
        );

        showNativeAlert('Pengumuman berhasil direvisi.', {
          type: 'success',
          title: 'Sukses',
        });
      } else {
        // BUAT PENGUMUMAN BARU
        const payload: CreateAnnouncementPayload = {
          institution_id: effectiveInstId,
          title: cleanTitle,
          body: cleanBody,
          target_scope: targetScope,
          priority,
          starts_at: new Date().toISOString(),
          ends_at: safeEndsAt,
          is_mandatory_read: isMandatoryRead,
          attachment_name: attachmentName.trim() || undefined,
        };

        const created = await announcementService.createAnnouncement(
          payload,
          userId,
          profile?.full_name || 'Admin Yayasan At Tibyan'
        );

        showNativeAlert(
          `Pengumuman "${created.title}" berhasil diterbitkan dan disiarkan ke seluruh pegawai terkait.`,
          {
            type: 'success',
            title: 'Pengumuman Diterbitkan',
          }
        );
      }

      setCreateModalOpen(false);
      setEditingAnnouncement(null);
      setTitle('');
      setBody('');
      setAttachmentName('');
      setFormError(null);
      await loadAnnouncements({ silent: true });
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error
          ? err.message
          : editingAnnouncement
          ? 'Gagal merevisi pengumuman.'
          : 'Gagal membuat pengumuman.';
      setFormError(errMsg);
      showNativeAlert(errMsg, {
        type: 'danger',
        title: 'Kesalahan',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteAnnouncement = async (ann: Announcement) => {
    const confirmed = await showNativeConfirm(
      `Apakah Anda yakin ingin menghapus pengumuman "${ann.title}"? Seluruh data dan riwayat baca pengumuman ini akan dihapus secara permanen.`,
      {
        title: 'Hapus Pengumuman',
        type: 'danger',
        confirmText: 'Ya, Hapus Pengumuman',
        cancelText: 'Batal',
      }
    );
    if (!confirmed) return;

    // Optimistically remove from state immediately
    setAnnouncements((prev) => prev.filter((a) => a.id !== ann.id));

    try {
      await announcementService.deleteAnnouncement(
        ann.id,
        userId,
        profile?.full_name || 'Admin HR At Tibyan'
      );
      showNativeAlert('Pengumuman berhasil dihapus.', {
        type: 'success',
        title: 'Sukses',
      });
      loadAnnouncements({ silent: true });
    } catch (err: unknown) {
      loadAnnouncements({ silent: true });
      showNativeAlert(
        err instanceof Error ? err.message : 'Gagal menghapus pengumuman.',
        {
          type: 'danger',
          title: 'Kesalahan',
        }
      );
    }
  };

  const handleMarkAsRead = async (ann: Announcement) => {
    if (ann.is_read_by_me) return;
    try {
      await announcementService.confirmMandatoryRead(
        ann.id,
        userId,
        employeeId,
        profile?.full_name || 'Pegawai'
      );
      setAnnouncements((prev) =>
        prev.map((item) =>
          item.id === ann.id
            ? { ...item, is_read_by_me: true, read_count: (item.read_count ?? 0) + 1 }
            : item
        )
      );
      // Synchronize audience status if modal is currently open for this announcement
      if (selectedAnnouncementForAudience?.id === ann.id) {
        const refreshed = await announcementService.getAudienceReadStatus(
          ann.id,
          profile?.institution_id || activeInstitution?.id
        );
        setAudienceStatus(refreshed);
      }
    } catch {
      // Ignore
    }
  };

  const handleViewReceipts = async (ann: Announcement) => {
    setSelectedAnnouncementForAudience(ann);
    setSelectedAnnouncementForReceipts(ann);
    setLoadingAudience(true);
    setAudienceTab('all');
    setAudienceSearch('');
    setCopiedUnread(false);
    try {
      const audience = await announcementService.getAudienceReadStatus(
        ann.id,
        profile?.institution_id || activeInstitution?.id
      );
      setAudienceStatus(audience);
      // Synchronize announcement list state so card outside modal immediately reflects audience.read_count
      setAnnouncements((prev) =>
        prev.map((item) =>
          item.id === ann.id
            ? {
                ...item,
                read_count: audience.read_count,
                read_receipts_count: audience.read_count,
              }
            : item
        )
      );
    } catch {
      // Fallback
    } finally {
      setLoadingAudience(false);
    }
  };

  const getEffectiveReadCount = (item: Announcement) => {
    if (audienceStatus && audienceStatus.announcement_id === item.id) {
      return audienceStatus.read_count;
    }
    return item.read_count ?? 0;
  };

  const handleCopyUnreadNames = () => {
    if (!audienceStatus) return;
    const unreadList = audienceStatus.members.filter((m) => !m.has_read);
    if (unreadList.length === 0) {
      showNativeAlert('Seluruh pegawai target telah membaca pengumuman ini!', {
        type: 'info',
        title: 'Semua Sudah Membaca',
      });
      return;
    }

    const textToCopy = unreadList
      .map((m, idx) => `${idx + 1}. ${m.full_name} (${m.unit_name || 'Pegawai'})`)
      .join('\n');

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(textToCopy);
    }
    setCopiedUnread(true);
    showNativeAlert(
      `Daftar ${unreadList.length} pegawai yang belum membaca berhasil disalin ke clipboard!`,
      {
        type: 'success',
        title: 'Berhasil Disalin',
      }
    );
    setTimeout(() => setCopiedUnread(false), 3000);
  };

  const filteredAudienceMembers = (audienceStatus?.members || []).filter((m) => {
    if (audienceTab === 'read' && !m.has_read) return false;
    if (audienceTab === 'unread' && m.has_read) return false;
    if (audienceSearch) {
      const q = audienceSearch.toLowerCase();
      const matchName = m.full_name?.toLowerCase().includes(q);
      const matchCode = m.employee_code?.toLowerCase().includes(q);
      const matchUnit = m.unit_name?.toLowerCase().includes(q);
      return matchName || matchCode || matchUnit;
    }
    return true;
  });

  const filteredAnnouncements = announcements.filter((ann) => {
    if (priorityFilter !== 'all' && ann.priority !== priorityFilter) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      return ann.title.toLowerCase().includes(q) || ann.body.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-6 pb-12 animate-fadeIn">
      {/* Header */}
      <PageHeader
        title="Papan Pengumuman & Maklumat Yayasan"
        description="Informasi resmi, maklumat pimpinan, dan petunjuk teknis operasional Ponpes At Tibyan."
        icon={Megaphone}
        actions={
          canPublish ? (
            <Button
              type="button"
              size="sm"
              onClick={handleOpenCreateModal}
            >
              <Plus className="w-4 h-4" />
              <span>Buat Pengumuman Baru</span>
            </Button>
          ) : undefined
        }
      />

      {/* Filter Bar */}
      <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--nx-ink)] pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari isi pengumuman..."
              className="neuo-search-input ps-10 pe-4 py-2 text-xs w-52 sm:w-72 text-[var(--nx-ink)]"
            />
          </div>

          <NativeSelect
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="w-44 text-xs"
          >
            <option value="all">Semua Prioritas</option>
            <option value="urgent">Urgent / Mendesak</option>
            <option value="normal">Normal</option>
            <option value="low">Rendah</option>
          </NativeSelect>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => loadAnnouncements({ silent: true, force: true })}
            className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] flex items-center justify-center transition-colors cursor-pointer"
            title="Segarkan data pengumuman"
            aria-label="Segarkan data pengumuman"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[var(--nx-ink)]' : ''}`} />
          </button>
          <span className="text-xs text-[var(--nx-ink)] font-medium">
            Menampilkan <strong className="nx-tabular text-[var(--nx-ink)]">{filteredAnnouncements.length}</strong> pengumuman
          </span>
        </div>
      </div>

      {/* Announcements List */}
      {loading ? (
        <div role="status" aria-live="polite" aria-busy="true" className="space-y-4">
          <CardSkeleton />
          <CardSkeleton />
          <span className="sr-only">Memuat pengumuman...</span>
        </div>
      ) : filteredAnnouncements.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="w-10 h-10 stroke-[1.5]" />}
          title="Tidak Ada Pengumuman"
          description="Tidak ada pengumuman aktif yang sesuai dengan scope penugasan atau filter pencarian Anda."
        />
      ) : (
        <div className="space-y-4">
          {filteredAnnouncements.map((ann) => (
            <div
              key={ann.id}
              className={`rounded-[24px] bg-[var(--nx-surface)] border p-5 sm:p-6 space-y-4 transition-colors text-[var(--nx-ink)] ${
                ann.priority === 'urgent'
                  ? 'border-[var(--nx-hairline-strong)]'
                  : 'border-[var(--nx-hairline)]'
              }`}
            >
              {/* Header Badges */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge
                    variant={ann.priority === 'urgent' ? 'warning' : 'success'}
                    label={ann.priority === 'urgent' ? 'Mendesak / Urgent' : 'Informasi'}
                    size="sm"
                  />

                  <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                    • Target: {getScopeLabel(ann.target_scope).id}
                  </span>

                  {ann.is_mandatory_read && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--nx-ink)]">
                      <ShieldAlert className="w-3 h-3" />
                      <span>Wajib Baca</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs text-[var(--nx-ink)]">
                  <span className="flex items-center gap-1 nx-tabular">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Hingga: {ann.ends_at.split('T')[0]}</span>
                  </span>
                  {ann.is_read_by_me && (
                    <span className="flex items-center gap-1 text-[var(--nx-ink)] font-semibold text-xs">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Sudah Dibaca</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Title & Body */}
              <div>
                <h3 className="text-lg font-semibold text-[var(--nx-ink)]">{ann.title}</h3>
                <p className="text-xs text-[var(--nx-ink)] mt-0.5">
                  Diterbitkan oleh: {ann.author_name || 'Sekretariat Yayasan'}
                </p>
              </div>

              <div className="p-4 bg-[var(--nx-field)] rounded-[16px] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] whitespace-pre-line leading-relaxed">
                {ann.body}
              </div>

              {/* Footer Meta & Actions */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs">
                {ann.attachment_name ? (
                  <button
                    type="button"
                    onClick={() =>
                      showNativeAlert(`Mengunduh lampiran: ${ann.attachment_name}`, {
                        title: 'Unduh Lampiran',
                        type: 'info',
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-[var(--nx-ink)] font-semibold hover:underline cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Lampiran: {ann.attachment_name}</span>
                  </button>
                ) : (
                  <span className="text-[var(--nx-ink)] text-xs">Tidak ada lampiran berkas</span>
                )}

                <div className="flex items-center gap-2 flex-wrap">
                  {!ann.is_read_by_me && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleMarkAsRead(ann)}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                      <span>Tandai Sudah Dibaca</span>
                    </Button>
                  )}

                  {(canPublish || isAdminHr || isSuperAdminUser || isPembinaUser) && (
                    <button
                      type="button"
                      onClick={() => handleViewReceipts(ann)}
                      data-testid={`view-audience-btn-${ann.id}`}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-medium text-xs transition-colors cursor-pointer"
                      title="Lihat rincian siapa saja yang sudah dan belum membaca pengumuman ini"
                      aria-label={`${getEffectiveReadCount(ann)} Pegawai Membaca`}
                    >
                      <Eye className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                      <span className="nx-tabular font-semibold">
                        {getEffectiveReadCount(ann)} Pegawai Membaca
                      </span>
                    </button>
                  )}

                  {canManageAnnouncement(ann) && (
                    <div className="flex items-center gap-1.5 ms-1 border-s border-[var(--nx-hairline)] ps-2.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(ann)}
                        data-testid={`edit-announcement-btn-${ann.id}`}
                        className="h-9 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-medium text-[var(--nx-ink)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="Revisi isi atau ketentuan pengumuman"
                        aria-label={`Revisi pengumuman ${ann.title}`}
                      >
                        <Pencil className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                        <span>Revisi</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteAnnouncement(ann)}
                        data-testid={`delete-announcement-btn-${ann.id}`}
                        className="h-9 px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-xs font-medium inline-flex items-center gap-1.5 text-[var(--nx-ink)] transition-colors cursor-pointer"
                        title="Hapus pengumuman secara permanen"
                        aria-label={`Hapus pengumuman ${ann.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Create Announcement */}
      {createModalOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn"
          >
            <div
              ref={createDialogCardRef}
              tabIndex={-1}
              className="w-full max-w-xl rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[92dvh] focus:outline-none"
            >
              {/* Mobile drag handle */}
              <div
                className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0"
                aria-hidden="true"
              />

              <div className="px-6 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between gap-3 shrink-0">
                <div>
                  <h3 className="text-base font-semibold text-[var(--nx-ink)]">
                    {editingAnnouncement ? 'Revisi Pengumuman & Maklumat' : 'Buat Pengumuman Baru'}
                  </h3>
                  {editingAnnouncement && (
                    <p className="text-xs text-[var(--nx-ink)] mt-0.5">
                      Mengubah pengumuman resmi yang diterbitkan oleh:{' '}
                      {editingAnnouncement.author_name || 'Yayasan'}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="w-9 h-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-ink)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  aria-label="Tutup modal"
                  title="Tutup modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleSubmitAnnouncement}
                noValidate
                className="p-6 space-y-4 text-xs overflow-y-auto flex-1"
              >
                <div>
                  <label className="text-[var(--nx-ink)] font-medium block mb-1.5">
                    Judul Pengumuman *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Maklumat Pelaksanaan Rapat Koordinasi Akbar"
                    className={MODAL_INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="text-[var(--nx-ink)] font-medium block mb-1.5">
                    Isi Pengumuman / Maklumat *
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Tuliskan isi pengumuman lengkap..."
                    className={`${MODAL_INPUT_CLASS} resize-none`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-[var(--nx-ink)] font-medium block mb-1.5">
                      Target Penerima (Scope) *
                    </label>
                    <NativeSelect
                      value={targetScope}
                      onChange={(e) => setTargetScope(e.target.value as AnnouncementTargetScope)}
                      className="w-full"
                    >
                      <option value="yayasan">Seluruh Yayasan (Global)</option>
                      <option value="institution">Satu Cabang (Ikhwan/Akhwat)</option>
                      <option value="division">Tingkat Divisi</option>
                      <option value="unit">Tingkat Unit</option>
                    </NativeSelect>
                  </div>

                  <div>
                    <label className="text-[var(--nx-ink)] font-medium block mb-1.5">
                      Tingkat Prioritas
                    </label>
                    <NativeSelect
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                      className="w-full"
                    >
                      <option value="normal">Normal</option>
                      <option value="urgent">Mendesak / Urgent</option>
                      <option value="low">Rendah</option>
                    </NativeSelect>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-[var(--nx-ink)] font-medium block mb-1.5">
                      Batas Periode Tayang
                    </label>
                    <input
                      type="date"
                      required
                      value={endsAt}
                      onChange={(e) => setEndsAt(e.target.value)}
                      className={MODAL_INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className="text-[var(--nx-ink)] font-medium block mb-1.5">
                      Nama Dokumen Lampiran (Opsional)
                    </label>
                    <input
                      type="text"
                      value={attachmentName}
                      onChange={(e) => setAttachmentName(e.target.value)}
                      placeholder="e.g. Surat_Keputusan_1448H.pdf"
                      className={MODAL_INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="p-3.5 bg-[var(--nx-field)] rounded-[16px] border border-[var(--nx-hairline)]">
                  <label className="flex items-center gap-2.5 cursor-pointer font-medium text-[var(--nx-ink)]">
                    <input
                      type="checkbox"
                      checked={isMandatoryRead}
                      onChange={(e) => setIsMandatoryRead(e.target.checked)}
                      className="w-4 h-4 rounded accent-[var(--nx-ink)]"
                    />
                    <span>
                      Wajib Baca (Pengguna harus membaca & mengonfirmasi sebelum menggunakan aplikasi)
                    </span>
                  </label>
                </div>

                {formError && (
                  <div className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--nx-hairline)]">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCreateModalOpen(false)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={submitting}
                  >
                    {submitting
                      ? editingAnnouncement
                        ? 'Menyimpan Revisi...'
                        : 'Menerbitkan...'
                      : editingAnnouncement
                      ? 'Simpan Revisi Pengumuman'
                      : 'Terbitkan Pengumuman'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal: Read & Unread Monitoring (Kepatuhan Baca Pegawai) */}
      {(selectedAnnouncementForAudience || selectedAnnouncementForReceipts) && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn"
          >
            <div
              ref={audienceDialogCardRef}
              tabIndex={-1}
              className="w-full max-w-2xl rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col focus:outline-none"
            >
              {/* Mobile drag handle */}
              <div
                className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0"
                aria-hidden="true"
              />

              {/* Header */}
              <div className="flex items-start justify-between px-5 sm:px-6 py-4 border-b border-[var(--nx-hairline)] shrink-0 gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge
                      variant="success"
                      label="Monitoring Kepatuhan Baca Pegawai"
                      size="sm"
                    />
                    <span className="text-[11px] text-[var(--nx-ink)]">
                      Scope:{' '}
                      {
                        getScopeLabel(
                          selectedAnnouncementForAudience?.target_scope ||
                            selectedAnnouncementForReceipts?.target_scope ||
                            'institution'
                        ).id
                      }
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[var(--nx-ink)] truncate mt-1.5">
                    {selectedAnnouncementForAudience?.title ||
                      selectedAnnouncementForReceipts?.title}
                  </h3>
                  <p className="text-xs text-[var(--nx-ink)] mt-0.5">
                    Diterbitkan oleh:{' '}
                    {selectedAnnouncementForAudience?.author_name ||
                      selectedAnnouncementForReceipts?.author_name ||
                      'Sekretariat Yayasan'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAnnouncementForAudience(null);
                    setSelectedAnnouncementForReceipts(null);
                  }}
                  className="w-9 h-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-ink)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  aria-label="Tutup modal"
                  title="Tutup modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 sm:p-6 space-y-4 overflow-hidden flex flex-col flex-1">
                {loadingAudience ? (
                  <SectionLoadingState
                    label="Memuat data pembaca dan target pegawai..."
                    className="border-0 p-2"
                    rows={3}
                  />
                ) : audienceStatus ? (
                  <>
                    <div className="grid grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
                      {/* Total Target */}
                      <div className="p-3.5 rounded-[18px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex flex-col justify-between">
                        <div className="flex items-center justify-between text-[var(--nx-ink)] text-[11px] font-medium">
                          <span>Total Target</span>
                          <Users className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                        </div>
                        <div className="text-xl font-medium text-[var(--nx-ink)] mt-1 nx-tabular">
                          {audienceStatus.total_targeted}
                        </div>
                        <div className="text-[11px] text-[var(--nx-ink)] mt-0.5">Pegawai Wajib</div>
                      </div>

                      {/* Sudah Membaca */}
                      <div className="p-3.5 rounded-[18px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex flex-col justify-between">
                        <div className="flex items-center justify-between text-[var(--nx-ink)] text-[11px] font-semibold">
                          <span>Sudah Membaca</span>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </div>
                        <div className="text-xl font-medium text-[var(--nx-ink)] mt-1 nx-tabular">
                          {audienceStatus.read_count}
                        </div>
                        <div className="text-[11px] text-[var(--nx-ink)] mt-0.5 font-medium nx-tabular">
                          {audienceStatus.read_percentage}% Terbaca
                        </div>
                      </div>

                      {/* Belum Membaca */}
                      <div className="p-3.5 rounded-[18px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex flex-col justify-between">
                        <div className="flex items-center justify-between text-[var(--nx-ink)] text-[11px] font-semibold">
                          <span>Belum Membaca</span>
                          <Clock className="w-3.5 h-3.5" />
                        </div>
                        <div className="text-xl font-medium text-[var(--nx-ink)] mt-1 nx-tabular">
                          {audienceStatus.unread_count}
                        </div>
                        <div className="text-[11px] text-[var(--nx-ink)] mt-0.5 font-medium nx-tabular">
                          {100 - audienceStatus.read_percentage}% Tertunda
                        </div>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1.5 shrink-0">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[var(--nx-ink)]">Progress Pembacaan:</span>
                        <span className="font-semibold text-[var(--nx-ink)] nx-tabular">
                          {audienceStatus.read_count} dari {audienceStatus.total_targeted} Pegawai (
                          {audienceStatus.read_percentage}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[var(--nx-field)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--nx-ink)] transition-all duration-300 rounded-full"
                          style={{ width: `${Math.max(audienceStatus.read_percentage, 0)}%` }}
                        />
                      </div>
                    </div>

                    {/* Toolbar: Tabs & Copy Button */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-[var(--nx-hairline)] shrink-0">
                      {/* Segmented Tabs */}
                      <div className="nx-segmented overflow-x-auto max-w-full">
                        <button
                          type="button"
                          aria-pressed={audienceTab === 'all'}
                          onClick={() => setAudienceTab('all')}
                          className={`nx-segmented-item whitespace-nowrap nx-tabular text-xs font-semibold transition-colors ${
                            audienceTab === 'all'
                              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                          }`}
                          data-active={audienceTab === 'all' ? 'true' : 'false'}
                        >
                          Semua ({audienceStatus.total_targeted})
                        </button>
                        <button
                          type="button"
                          aria-pressed={audienceTab === 'read'}
                          onClick={() => setAudienceTab('read')}
                          className={`nx-segmented-item whitespace-nowrap nx-tabular text-xs font-semibold transition-colors ${
                            audienceTab === 'read'
                              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                          }`}
                          data-active={audienceTab === 'read' ? 'true' : 'false'}
                        >
                          Sudah Membaca ({audienceStatus.read_count})
                        </button>
                        <button
                          type="button"
                          aria-pressed={audienceTab === 'unread'}
                          onClick={() => setAudienceTab('unread')}
                          className={`nx-segmented-item whitespace-nowrap nx-tabular text-xs font-semibold transition-colors ${
                            audienceTab === 'unread'
                              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                          }`}
                          data-active={audienceTab === 'unread' ? 'true' : 'false'}
                        >
                          Belum Membaca ({audienceStatus.unread_count})
                        </button>
                      </div>

                      {/* Actions: Copy unread list */}
                      {audienceStatus.unread_count > 0 && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={handleCopyUnreadNames}
                          title="Salin daftar nama pegawai yang belum membaca"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {copiedUnread ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                              <span className="text-[var(--nx-ink)]">Tersalin!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Salin Nama Belum Membaca</span>
                            </>
                          )}
                        </Button>
                      )}
                    </div>

                    {/* Search input */}
                    <div className="relative shrink-0">
                      <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
                      <input
                        type="text"
                        value={audienceSearch}
                        onChange={(e) => setAudienceSearch(e.target.value)}
                        placeholder="Cari nama pegawai, NIP, atau unit kerja..."
                        className="w-full ps-10 pe-4 py-2 text-xs rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)] placeholder:opacity-55 focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                      />
                    </div>

                    {/* List of Audience Members */}
                    <div className="overflow-y-auto space-y-2 pe-1 flex-1 min-h-[200px] max-h-[360px]">
                      {filteredAudienceMembers.length === 0 ? (
                        <div className="py-10 text-center text-[var(--nx-ink)] text-xs">
                          {audienceSearch ? (
                            <p>Tidak ada pegawai yang cocok dengan pencarian "{audienceSearch}".</p>
                          ) : audienceTab === 'read' ? (
                            <p>Belum ada pegawai yang mencatat konfirmasi baca.</p>
                          ) : audienceTab === 'unread' ? (
                            <p className="text-[var(--nx-ink)] font-semibold">
                              Alhamdulillah, seluruh pegawai target telah membaca pengumuman ini!
                            </p>
                          ) : (
                            <p>Tidak ada pegawai dalam daftar audiens.</p>
                          )}
                        </div>
                      ) : (
                        filteredAudienceMembers.map((member) => (
                          <div
                            key={member.id}
                            className={`p-3.5 rounded-[16px] border flex items-center justify-between gap-3 transition-colors text-[var(--nx-ink)] ${
                              member.has_read
                                ? 'bg-[var(--nx-surface)] border-[var(--nx-hairline)]'
                                : 'bg-[var(--nx-surface)] border-[var(--nx-hairline-strong)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="font-semibold text-xs text-[var(--nx-ink)] truncate">
                                  {member.full_name}
                                </p>
                                {member.employee_code && (
                                  <span className="nx-tabular text-[11px] text-[var(--nx-ink)]">
                                    {member.employee_code}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[var(--nx-ink)] truncate mt-0.5">
                                {member.unit_name || 'Unit Operasional'} •{' '}
                                {member.division_name || 'Pesantren At Tibyan'}
                              </p>
                            </div>

                            <div className="text-end shrink-0">
                              {member.has_read ? (
                                <div className="flex flex-col items-end">
                                  <StatusBadge variant="success" label="Sudah Membaca" size="sm" />
                                  {member.read_at && (
                                    <span className="text-[10px] text-[var(--nx-ink)] nx-tabular mt-1">
                                      {member.read_at.split('T')[0]} •{' '}
                                      {new Date(member.read_at).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div className="flex flex-col items-end">
                                  <StatusBadge variant="warning" label="Belum Membaca" size="sm" />
                                  <span className="text-[10px] text-[var(--nx-ink)] mt-1">
                                    Menunggu konfirmasi
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                ) : null}
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-4 border-t border-[var(--nx-hairline)] flex items-center justify-between gap-3 shrink-0">
                <span className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                  {audienceStatus
                    ? `Menampilkan ${filteredAudienceMembers.length} dari ${audienceStatus.total_targeted} pegawai target`
                    : ''}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelectedAnnouncementForAudience(null);
                    setSelectedAnnouncementForReceipts(null);
                  }}
                >
                  Tutup
                </Button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
