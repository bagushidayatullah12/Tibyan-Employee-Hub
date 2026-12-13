import { useState, useRef } from 'react';
import {
  CheckCircle2,
  XCircle,
  X,
  AlertCircle,
  Clock,
  Calendar,
  Building2,
  School,
  Fingerprint,
  ClockAlert,
  User,
  ShieldCheck,
  Check,
} from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import {
  type PermissionRequest,
  PERMISSION_TYPES_METADATA,
} from '../../types/permission';
import { permissionService } from '../../services/permissionService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

interface PermissionApprovalModalProps {
  isOpen: boolean;
  request: PermissionRequest | null;
  onClose: () => void;
  onSuccess: () => void;
  actorDivisionId?: string | null;
  actorDivisionName?: string | null;
}

export function PermissionApprovalModal({
  isOpen,
  request,
  onClose,
  onSuccess,
  actorDivisionId,
  actorDivisionName,
}: PermissionApprovalModalProps) {
  const { profile, roles } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  const handleClose = () => {
    setErrorMsg(null);
    setNotes('');
    onClose();
  };

  useDialogAccessibility({
    isOpen: Boolean(isOpen && request),
    onClose: handleClose,
    containerRef: dialogCardRef,
  });

  if (!isOpen || !request) return null;

  const meta = PERMISSION_TYPES_METADATA[request.permission_type];
  const IconComponent =
    request.permission_type === 'leave_office'
      ? Building2
      : request.permission_type === 'leave_campus'
      ? School
      : request.permission_type === 'skip_fingerprint'
      ? Fingerprint
      : ClockAlert;

  const isSuper = roles.some((r) => r.role_code === 'super_admin');
  const isAdminHr = roles.some((r) => r.role_code === 'admin_hr');
  const isKadiv = roles.some((r) => r.role_code === 'kepala_divisi');

  const isCampus = request.permission_type === 'leave_campus';
  const isFingerprint =
    request.permission_type === 'skip_fingerprint' ||
    request.permission_type === 'late_fingerprint';

  const approverRoleTitle = isSuper
    ? 'Super Admin'
    : isFingerprint || (isCampus && request.kadiv_status === 'approved' && isAdminHr)
    ? 'Admin HR'
    : isAdminHr && !isKadiv
    ? 'Admin HR'
    : 'Kepala Divisi';

  const canApprove = permissionService.canActorApprove(
    request,
    roles,
    actorDivisionId,
    actorDivisionName
  );

  const notAllowedMessage = !canApprove
    ? isCampus && request.kadiv_status !== 'approved'
      ? 'Admin HR belum dapat memberikan persetujuan karena Izin Meninggalkan Komplek Pesantren ini masih menunggu persetujuan Tahap 1 dari Kepala Divisi.'
      : isCampus && request.kadiv_status === 'approved'
      ? 'Tahap 1 telah disetujui Kepala Divisi. Persetujuan Tahap 2 dilanjutkan oleh Admin HR.'
      : 'Anda tidak memiliki wewenang untuk memproses persetujuan izin ini.'
    : null;

  const handleAction = async (decision: 'approved' | 'rejected') => {
    setErrorMsg(null);

    if (decision === 'rejected' && (!notes.trim() || notes.trim().length < 5)) {
      setErrorMsg('Catatan atau alasan penolakan wajib diisi minimal 5 karakter.');
      return;
    }

    setIsProcessing(true);
    try {
      const payload = {
        request_id: request.id,
        decision,
        approver_id: profile?.id || 'usr-approver',
        approver_name: profile?.full_name || approverRoleTitle,
        approver_role: approverRoleTitle,
        approver_division_id: actorDivisionId || request.division_id,
        notes: notes.trim(),
      };

      if (decision === 'approved') {
        await permissionService.approvePermission(
          payload,
          roles,
          actorDivisionId,
          actorDivisionName
        );
      } else {
        await permissionService.rejectPermission(
          payload,
          roles,
          actorDivisionId,
          actorDivisionName
        );
      }

      onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses persetujuan izin.');
    } finally {
      setIsProcessing(false);
    }
  };

  const approvalNoticeText =
    request.permission_type === 'leave_office'
      ? 'Otorisasi: Kepala Divisi Saja'
      : request.permission_type === 'leave_campus'
      ? 'Otorisasi: Kepala Divisi & Admin HR (Berjenjang)'
      : 'Otorisasi: Admin HR Saja';

  const approveButtonText = isCampus
    ? request.kadiv_status !== 'approved' && isKadiv
      ? 'Setujui (Kepala Divisi)'
      : request.kadiv_status === 'approved' && isAdminHr
      ? 'Setujui (Admin HR)'
      : 'Setujui Izin'
    : 'Setujui Izin';

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-modal-title"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto"
        onClick={handleClose}
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          className="relative w-full max-w-lg bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[92dvh] my-auto animate-in fade-in zoom-in-95 duration-200 focus:outline-none"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

          {/* Modal Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--nx-hairline)] bg-[var(--nx-surface)] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <ShieldCheck className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div className="min-w-0">
                <h2
                  id="approval-modal-title"
                  className="text-lg font-medium text-[var(--nx-ink)] truncate"
                >
                  {isAr ? 'مراجعة طلب الاستئذان' : 'Evaluasi Persetujuan Izin Pegawai'}
                </h2>
                <p className="text-xs text-[var(--nx-ink)] mt-0.5 truncate">
                  {approvalNoticeText}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label={isAr ? 'إغلاق' : 'Tutup modal'}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-transparent border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-6 overflow-y-auto space-y-4 flex-1 bg-[var(--nx-surface)]">
            {notAllowedMessage && (
              <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs flex items-start gap-2 leading-relaxed">
                <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notAllowedMessage}</span>
              </div>
            )}

            {errorMsg && (
              <div className="p-3.5 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Applicant Info Box */}
            <div className="p-4 rounded-[20px] bg-[var(--nx-field)] space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                  <User className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--nx-ink)] truncate">
                      {request.employee_name}
                    </div>
                    <div className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                      {request.employee_code} • {request.position_name || 'Pegawai'}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                  {request.division_name}
                </span>
              </div>

              <div className="text-xs text-[var(--nx-ink)] pt-2 border-t border-[var(--nx-hairline)]">
                Unit: <span className="font-medium text-[var(--nx-ink)]">{request.unit_name || '-'}</span>
              </div>
            </div>

            {/* Permission Details */}
            <div className="p-4 rounded-[20px] bg-[var(--nx-field)] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <IconComponent className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span className="text-xs font-semibold text-[var(--nx-ink)]">
                    {meta.labelId}
                  </span>
                </div>
                <span className="text-xs font-medium text-[var(--nx-ink)] nx-tabular flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  {request.date}
                </span>
              </div>

              {/* Time specifications */}
              {(request.start_time || request.end_time) && (
                <div className="flex items-center gap-1.5 text-xs text-[var(--nx-ink)] bg-[var(--nx-surface)] p-3 rounded-[16px] border border-[var(--nx-hairline)]">
                  <Clock className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                  <span>Waktu Izin:</span>
                  <span className="font-semibold text-[var(--nx-ink)] nx-tabular">
                    {request.start_time ? `${request.start_time} - ` : 'Tiba pukul '}
                    {request.end_time || '-'}
                  </span>
                </div>
              )}

              {/* Opsi Dispensasi Fingerprint */}
              {request.also_skip_fingerprint && (
                <div className="p-3 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs flex items-center gap-2">
                  <Fingerprint className="w-4 h-4 shrink-0" />
                  <div>
                    <span className="font-semibold">Termasuk Bebas Presensi Fingerprint:</span> Pegawai ini diberikan dispensasi presensi Solution P208.
                  </div>
                </div>
              )}

              {/* Reason */}
              <div className="space-y-1">
                <div className="text-xs font-medium text-[var(--nx-ink)]">
                  Alasan / Keperluan Pegawai:
                </div>
                <div className="p-3 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] leading-relaxed font-normal">
                  "{request.reason}"
                </div>
              </div>
            </div>

            {/* Persetujuan Berjenjang status for leave_campus */}
            {isCampus && (
              <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-2.5 text-xs">
                <div className="font-semibold text-[var(--nx-ink)] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span>Status Persetujuan 2 Tingkat (Kadiv & Admin HR):</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                    <div className="font-medium text-[var(--nx-ink)] flex items-center gap-1">
                      {request.kadiv_status === 'approved' ? <Check className="w-3.5 h-3.5 text-[var(--nx-ink)]" /> : <Clock className="w-3.5 h-3.5" />}
                      <span>1. Kepala Divisi</span>
                    </div>
                    <div className="text-[11px] mt-1">
                      {request.kadiv_status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 text-[var(--nx-ink)] font-medium">
                          <Check className="w-3 h-3 shrink-0" />
                          <span>{request.kadiv_approver_name || 'Disetujui'}</span>
                        </span>
                      ) : (
                        'Menunggu Persetujuan'
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                    <div className="font-medium text-[var(--nx-ink)] flex items-center gap-1">
                      {request.hr_status === 'approved' ? <Check className="w-3.5 h-3.5 text-[var(--nx-ink)]" /> : <Clock className="w-3.5 h-3.5" />}
                      <span>2. Admin HR</span>
                    </div>
                    <div className="text-[11px] mt-1">
                      {request.hr_status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 text-[var(--nx-ink)] font-medium">
                          <Check className="w-3 h-3 shrink-0" />
                          <span>{request.hr_approver_name || 'Disetujui'}</span>
                        </span>
                      ) : request.kadiv_status === 'approved' ? (
                        'Menunggu Persetujuan Admin HR'
                      ) : (
                        'Menunggu Tahap 1 (Kepala Divisi)'
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Approver Notes Input */}
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium text-[var(--nx-ink)] flex items-center justify-between">
                <span>Catatan / Umpan Balik ({approverRoleTitle})</span>
                <span className="text-xs text-[var(--nx-ink)] font-normal">
                  Wajib jika menolak
                </span>
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Berikan instruksi penugasan dinas, delegasi tugas piket, atau alasan jika izin ditolak..."
                className="w-full px-4 py-3 text-xs rounded-[20px] bg-[var(--nx-field)] border-0 text-[var(--nx-ink)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] resize-none leading-relaxed"
              />
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-between gap-2.5 px-6 py-4 border-t border-[var(--nx-hairline)] bg-[var(--nx-surface)] shrink-0">
            <button
              type="button"
              onClick={handleClose}
              disabled={isProcessing}
              className="h-11 px-4 rounded-full text-[13px] font-medium text-[var(--nx-ink)] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer"
            >
              Batal
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAction('rejected')}
                disabled={isProcessing || !canApprove}
                className="h-11 px-4 rounded-full text-[13px] font-medium bg-[var(--nx-danger)] text-white hover:opacity-90 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <XCircle className="w-4 h-4" />
                <span>Tolak Izin</span>
              </button>

              <button
                type="button"
                onClick={() => handleAction('approved')}
                disabled={isProcessing || !canApprove}
                className="h-11 px-5 rounded-full text-[13px] font-medium bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{approveButtonText}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
