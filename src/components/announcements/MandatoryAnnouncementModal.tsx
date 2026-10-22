// src/components/announcements/MandatoryAnnouncementModal.tsx
// Modal that enforces mandatory read and confirmation receipt before continuing

import React, { useState, useEffect } from 'react';
import { Announcement } from '@/types/announcement';
import { announcementService } from '@/services/announcementService';
import { useAuthStore } from '@/stores/useAuthStore';
import { CheckCircle2, FileText, ShieldAlert } from 'lucide-react';

export const MandatoryAnnouncementModal: React.FC = () => {
  const { profile } = useAuthStore();
  const [mandatoryAnnouncement, setMandatoryAnnouncement] = useState<Announcement | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const userId = profile?.id || 'emp-uuid-ikhwan-a';
  const employeeId = profile?.employee_id || 'emp-uuid-ikhwan-a';

  useEffect(() => {
    checkMandatory();
  }, [userId]);

  const checkMandatory = async () => {
    try {
      const list = await announcementService.getAnnouncements(
        {
          institutionId: profile?.institution_id,
          employeeId,
          userId,
        },
        userId
      );

      // Find first unread mandatory announcement
      const unreadMandatory = list.find((a) => a.is_mandatory_read && !a.is_read_by_me);
      if (unreadMandatory) {
        setMandatoryAnnouncement(unreadMandatory);
      }
    } catch {
      // Fallback
    }
  };

  const handleConfirmRead = async () => {
    if (!mandatoryAnnouncement || !agreed) return;
    setSubmitting(true);
    try {
      await announcementService.confirmMandatoryRead(
        mandatoryAnnouncement.id,
        userId,
        employeeId,
        profile?.full_name || 'Pegawai Ponpes At Tibyan'
      );
      setMandatoryAnnouncement(null);
      setAgreed(false);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mengonfirmasi bacaan.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!mandatoryAnnouncement) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mandatory-announcement-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full border-2 border-amber-500 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-amber-600 to-orange-600 text-white flex items-center gap-3">
          <div className="p-2.5 bg-white/20 rounded-xl backdrop-blur-sm">
            <ShieldAlert className="w-6 h-6 text-white" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest bg-white/20 px-2 py-0.5 rounded-full">
              Maklumat Wajib Baca (Mandatory Compliance)
            </span>
            <h2 id="mandatory-announcement-title" className="text-lg font-bold text-white mt-1 leading-snug">
              {mandatoryAnnouncement.title}
            </h2>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="flex items-center justify-between text-slate-400 text-[11px] pb-2 border-b border-slate-100 dark:border-slate-800">
            <span>Diterbitkan: {mandatoryAnnouncement.author_name || 'Pimpinan Yayasan'}</span>
            <span>Prioritas: {mandatoryAnnouncement.priority.toUpperCase()}</span>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 whitespace-pre-line text-sm text-slate-800 dark:text-slate-200 font-normal">
            {mandatoryAnnouncement.body}
          </div>

          {mandatoryAnnouncement.attachment_name && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-600" />
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  {mandatoryAnnouncement.attachment_name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => alert(`Mengunduh berkas: ${mandatoryAnnouncement.attachment_name}`)}
                className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
              >
                Unduh Lampiran
              </button>
            </div>
          )}

          {/* Confirmation Checkbox */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <label className="flex items-start gap-3 p-3 bg-amber-50/60 dark:bg-amber-950/20 rounded-xl border border-amber-200 dark:border-amber-800/60 cursor-pointer">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 mt-0.5 cursor-pointer"
              />
              <span className="text-xs text-slate-800 dark:text-slate-200 font-medium">
                Saya menyatakan telah membaca, memahami, dan bersedia mematuhi isi maklumat ini
                sebagai bagian dari komitmen kepegawaian di Ponpes At Tibyan.
              </span>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-800/30 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end">
          <button
            type="button"
            disabled={!agreed || submitting}
            onClick={handleConfirmRead}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-md shadow-emerald-600/20 disabled:opacity-40 transition-all cursor-pointer"
          >
            {submitting ? (
              <span>Menyimpan Konfirmasi...</span>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Konfirmasi Sudah Membaca & Lanjutkan</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
