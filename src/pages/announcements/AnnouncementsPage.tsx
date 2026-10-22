// src/pages/announcements/AnnouncementsPage.tsx
// Announcements Hub: Targeted announcements, Mandatory Read, Read Receipts, and Publishing

import React, { useState, useEffect } from 'react';
import {
  Announcement,
  AnnouncementPriority,
  AnnouncementReadReceipt,
  AnnouncementTargetScope,
  CreateAnnouncementPayload,
} from '@/types/announcement';
import { announcementService } from '@/services/announcementService';
import { useAuthStore } from '@/stores/useAuthStore';
import { getScopeLabel } from '@/utils/notificationEngine';
import {
  Megaphone,
  Plus,
  Search,
  CheckCircle2,
  Calendar,
  Eye,
  Download,
  ShieldAlert,
} from 'lucide-react';

export const AnnouncementsPage: React.FC = () => {
  const { profile, roles } = useAuthStore();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedAnnouncementForReceipts, setSelectedAnnouncementForReceipts] =
    useState<Announcement | null>(null);
  const [receiptsList, setReceiptsList] = useState<AnnouncementReadReceipt[]>([]);
  const [loadingReceipts, setLoadingReceipts] = useState(false);

  // New Announcement Form State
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

  const userId = profile?.id || 'emp-uuid-ikhwan-a';
  const employeeId = profile?.employee_id || 'emp-uuid-ikhwan-a';

  // Check if user has publisher role
  const canPublish = roles.some((r) =>
    ['super_admin', 'pembina_yayasan', 'admin_hr', 'kepala_cabang', 'kepala_divisi'].includes(
      r.role_code
    )
  );

  useEffect(() => {
    loadAnnouncements();
  }, [userId]);

  const loadAnnouncements = async () => {
    setLoading(true);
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
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;

    setSubmitting(true);
    try {
      const payload: CreateAnnouncementPayload = {
        institution_id: targetScope === 'yayasan' ? null : profile?.institution_id,
        title: title.trim(),
        body: body.trim(),
        target_scope: targetScope,
        priority,
        starts_at: new Date().toISOString(),
        ends_at: new Date(endsAt).toISOString(),
        is_mandatory_read: isMandatoryRead,
        attachment_name: attachmentName.trim() || undefined,
      };

      await announcementService.createAnnouncement(
        payload,
        userId,
        profile?.full_name || 'Admin Yayasan At Tibyan'
      );

      setCreateModalOpen(false);
      setTitle('');
      setBody('');
      setAttachmentName('');
      loadAnnouncements();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal membuat pengumuman.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewReceipts = async (ann: Announcement) => {
    setSelectedAnnouncementForReceipts(ann);
    setLoadingReceipts(true);
    try {
      const receipts = await announcementService.getReadReceipts(ann.id);
      setReceiptsList(receipts);
    } finally {
      setLoadingReceipts(false);
    }
  };

  const filteredAnnouncements = announcements.filter((ann) => {
    if (priorityFilter !== 'all' && ann.priority !== priorityFilter) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      return ann.title.toLowerCase().includes(q) || ann.body.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <Megaphone className="w-7 h-7 text-emerald-600" />
            <span>Papan Pengumuman & Maklumat Yayasan</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Informasi resmi, maklumat pimpinan, dan petunjuk teknis operasional Ponpes At Tibyan.
          </p>
        </div>

        {canPublish && (
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Pengumuman Baru</span>
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari isi pengumuman..."
              className="pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 w-52 sm:w-72"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-medium"
          >
            <option value="all">Semua Prioritas</option>
            <option value="urgent">Urgent / Mendesak</option>
            <option value="normal">Normal</option>
            <option value="low">Rendah</option>
          </select>
        </div>

        <span className="text-xs text-slate-500 font-medium">
          Menampilkan <strong>{filteredAnnouncements.length}</strong> pengumuman
        </span>
      </div>

      {/* Announcements List */}
      {loading ? (
        <div className="py-20 text-center text-slate-500">
          <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
          <p className="text-sm">Memuat pengumuman...</p>
        </div>
      ) : filteredAnnouncements.length === 0 ? (
        <div className="py-20 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 space-y-3">
          <Megaphone className="w-12 h-12 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
            Tidak Ada Pengumuman
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Tidak ada pengumuman aktif yang sesuai dengan scope penugasan atau filter pencarian Anda.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAnnouncements.map((ann) => (
            <div
              key={ann.id}
              className={`bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-sm hover:shadow-md transition-all space-y-4 ${
                ann.priority === 'urgent'
                  ? 'border-amber-300 dark:border-amber-800/80'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              {/* Header Badges */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      ann.priority === 'urgent'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                    }`}
                  >
                    {ann.priority === 'urgent' ? 'Mendesak / Urgent' : 'Informasi'}
                  </span>

                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                    Target: {getScopeLabel(ann.target_scope).id}
                  </span>

                  {ann.is_mandatory_read && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-300">
                      <ShieldAlert className="w-3 h-3" />
                      <span>Wajib Baca</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-400">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Hingga: {ann.ends_at.split('T')[0]}</span>
                  </span>
                  {ann.is_read_by_me && (
                    <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Sudah Dibaca</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Title & Body */}
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{ann.title}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Diterbitkan oleh: {ann.author_name || 'Sekretariat Yayasan'}
                </p>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {ann.body}
              </div>

              {/* Footer Meta & Actions */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs">
                {ann.attachment_name ? (
                  <button
                    type="button"
                    onClick={() => alert(`Mengunduh lampiran: ${ann.attachment_name}`)}
                    className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Lampiran: {ann.attachment_name}</span>
                  </button>
                ) : (
                  <span className="text-slate-400 text-[11px]">Tidak ada lampiran berkas</span>
                )}

                {canPublish && (
                  <button
                    type="button"
                    onClick={() => handleViewReceipts(ann)}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 font-medium text-[11px]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>
                      {ann.read_count ?? 0} Pegawai Membaca
                    </span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Create Announcement */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Buat Pengumuman Baru
              </h3>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateAnnouncement} className="space-y-4 text-xs">
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Judul Pengumuman *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Maklumat Pelaksanaan Rapat Koordinasi Akbar"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Isi Pengumuman / Maklumat *
                </label>
                <textarea
                  rows={4}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Tuliskan isi pengumuman lengkap..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 resize-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    Target Penerima (Scope) *
                  </label>
                  <select
                    value={targetScope}
                    onChange={(e) => setTargetScope(e.target.value as AnnouncementTargetScope)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="yayasan">Seluruh Yayasan (Global)</option>
                    <option value="institution">Satu Cabang (Ikhwan/Akhwat)</option>
                    <option value="division">Tingkat Divisi</option>
                    <option value="unit">Tingkat Unit</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    Tingkat Prioritas
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="normal">Normal</option>
                    <option value="urgent">Mendesak / Urgent</option>
                    <option value="low">Rendah</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    Batas Periode Tayang
                  </label>
                  <input
                    type="date"
                    required
                    value={endsAt}
                    onChange={(e) => setEndsAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                  </input>
                </div>

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    Nama Dokumen Lampiran (Opsional)
                  </label>
                  <input
                    type="text"
                    value={attachmentName}
                    onChange={(e) => setAttachmentName(e.target.value)}
                    placeholder="e.g. Surat_Keputusan_1448H.pdf"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-950/20 rounded-xl border border-amber-200 dark:border-amber-800">
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={isMandatoryRead}
                    onChange={(e) => setIsMandatoryRead(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    Wajib Baca (Pengguna harus membaca & mengonfirmasi sebelum menggunakan aplikasi)
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-500 hover:text-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  {submitting ? 'Menerbitkan...' : 'Terbitkan Pengumuman'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Read Receipts Monitoring */}
      {selectedAnnouncementForReceipts && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                  Monitoring Bukti Baca (Read Receipts)
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {selectedAnnouncementForReceipts.title}
                </h3>
              </div>
              <button
                onClick={() => setSelectedAnnouncementForReceipts(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                ✕
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto text-xs space-y-2">
              {loadingReceipts ? (
                <p className="text-center py-6 text-slate-500">Memuat bukti baca...</p>
              ) : receiptsList.length === 0 ? (
                <p className="text-center py-6 text-slate-500">Belum ada pegawai yang mencatat konfirmasi baca.</p>
              ) : (
                receiptsList.map((r) => (
                  <div
                    key={r.id}
                    className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between"
                  >
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {r.user_name || 'Pegawai At Tibyan'}
                      </p>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {r.confirmed_read_at.split('T')[0]} •{' '}
                        {new Date(r.confirmed_read_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <span className="text-[10px] text-emerald-600 font-semibold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Terkonfirmasi</span>
                    </span>
                  </div>
                ))
              )}
            </div>

            <button
              onClick={() => setSelectedAnnouncementForReceipts(null)}
              className="w-full py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
