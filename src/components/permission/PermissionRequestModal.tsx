import { useState, useMemo } from 'react';
import {
  ClockAlert,
  Building2,
  School,
  Fingerprint,
  X,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import {
  type PermissionTypeCode,
  PERMISSION_TYPES_METADATA,
} from '../../types/permission';
import { permissionService } from '../../services/permissionService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { mockCurrentUser } from '../../data/mockData';

interface PermissionRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function PermissionRequestModal({
  isOpen,
  onClose,
  onSuccess,
}: PermissionRequestModalProps) {
  const { profile, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [selectedType, setSelectedType] = useState<PermissionTypeCode>('leave_office');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:30');
  const [reason, setReason] = useState('');
  const [alsoSkipFingerprint, setAlsoSkipFingerprint] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  // Resolve matching employee to get division & unit info
  const currentEmployee = useMemo(() => {
    const list = getStoredEmployees();
    return (
      list.find(
        (e) =>
          (profile?.employee_id && e.id === profile.employee_id) ||
          (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
          (profile?.full_name && e.full_name?.toLowerCase() === profile.full_name.toLowerCase())
      ) || null
    );
  }, [profile]);

  const employeeName = currentEmployee?.full_name || profile?.full_name || mockCurrentUser.fullName;
  const employeeCode = currentEmployee?.employee_code || mockCurrentUser.employeeCode || 'TYB-EMP-001';
  const divisionId = currentEmployee?.primary_assignment?.division?.id || 'div-dik';
  const divisionName = currentEmployee?.primary_assignment?.division?.name || 'Pendidikan & Pengajaran';
  const unitId = currentEmployee?.primary_assignment?.unit?.id || 'u-dik-kur';
  const unitName = currentEmployee?.primary_assignment?.unit?.name || 'Kurikulum & Guru MTs/MA';
  const positionName = currentEmployee?.primary_assignment?.position?.name || 'Guru';
  const institutionId = currentEmployee?.institution_id || activeInstitution?.id || '11111111-1111-1111-1111-111111111111';
  const institutionName = activeInstitution?.name || 'Ponpes At Tibyan Ikhwan';

  if (!isOpen) return null;

  const currentMeta = PERMISSION_TYPES_METADATA[selectedType];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!reason.trim() || reason.trim().length < 5) {
      setErrorMsg('Alasan atau keterangan izin wajib diisi minimal 5 karakter.');
      return;
    }

    setIsSubmitting(true);
    try {
      await permissionService.createPermission({
        employee_id: currentEmployee?.id || profile?.employee_id || 'emp-current',
        employee_code: employeeCode,
        employee_name: employeeName,
        institution_id: institutionId,
        institution_name: institutionName,
        division_id: divisionId,
        division_name: divisionName,
        unit_id: unitId,
        unit_name: unitName,
        position_name: positionName,
        permission_type: selectedType,
        date,
        start_time: currentMeta.requiresTimeRange ? startTime : null,
        end_time: currentMeta.requiresTimeRange || currentMeta.requiresArrivalTime ? endTime : null,
        reason: reason.trim(),
        also_skip_fingerprint: selectedType === 'leave_campus' ? alsoSkipFingerprint : false,
      });

      setIsSuccess(true);
      setTimeout(() => {
        setIsSuccess(false);
        onSuccess();
        onClose();
      }, 1500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirimkan permohonan izin.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setErrorMsg(null);
    setIsSuccess(false);
    setAlsoSkipFingerprint(false);
    onClose();
  };

  // Dynamic submit button label and approval notice
  const getApprovalNotice = () => {
    switch (selectedType) {
      case 'leave_office':
        return {
          title: `Otorisasi Approval: Kepala Divisi Saja (${divisionName})`,
          description: `Sesuai regulasi pesantren, izin meninggalkan kantor hanya memerlukan persetujuan dari Kepala/Ketua Divisi tempat Anda bertugas (${unitName}).`,
          buttonLabel: isAr ? 'إرسال إلى رئيس القسم' : 'Kirim ke Kepala Divisi',
          icon: ShieldCheck,
          accentClass: 'border-border-subtle bg-surface-2 text-text-primary',
          iconClass: 'text-text-secondary',
        };
      case 'leave_campus':
        return {
          title: `Otorisasi Approval: Bertingkat (Kepala Divisi & Admin HR)`,
          description: `Sesuai regulasi pesantren, izin meninggalkan komplek pesantren memerlukan 2 tahap persetujuan: Kepala Divisi (${divisionName}) dan Bagian Kepegawaian (Admin HR).`,
          buttonLabel: isAr ? 'إرسال طلب الإذن' : 'Kirim Pengajuan Izin',
          icon: ShieldCheck,
          accentClass: 'border-border-subtle bg-surface-2 text-text-primary',
          iconClass: 'text-text-secondary',
        };
      case 'skip_fingerprint':
        return {
          title: `Otorisasi Approval: Admin HR Saja`,
          description: `Sesuai regulasi pesantren, izin tidak presensi fingerprint Solution P208 hanya memerlukan verifikasi dan persetujuan dari Bagian Kepegawaian (Admin HR).`,
          buttonLabel: isAr ? 'إرسال إلى مسؤول الموارد البشرية' : 'Kirim ke Admin HR',
          icon: Fingerprint,
          accentClass: 'border-border-subtle bg-surface-2 text-text-primary',
          iconClass: 'text-text-secondary',
        };
      case 'late_fingerprint':
        return {
          title: `Otorisasi Approval: Admin HR Saja`,
          description: `Sesuai regulasi pesantren, izin terlambat presensi fingerprint Solution P208 hanya memerlukan verifikasi dan persetujuan dari Bagian Kepegawaian (Admin HR).`,
          buttonLabel: isAr ? 'إرسال إلى مسؤول الموارد البشرية' : 'Kirim ke Admin HR',
          icon: ClockAlert,
          accentClass: 'border-border-subtle bg-surface-2 text-text-primary',
          iconClass: 'text-text-secondary',
        };
    }
  };

  const approvalNotice = getApprovalNotice();
  const NoticeIcon = approvalNotice.icon;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="permission-modal-title"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto"
        onClick={handleClose}
      >
        <div
          className="relative w-full max-w-xl bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[92dvh] my-auto animate-in fade-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

          {/* Modal Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--nx-hairline)] bg-[var(--nx-surface)] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                <ClockAlert className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="permission-modal-title"
                  className="text-lg font-medium text-[var(--nx-text)] truncate"
                >
                  {isAr ? 'تقديم طلب استئذان رسمي' : 'Formulir Permohonan Izin Pegawai'}
                </h2>
                <p className="text-xs text-[var(--nx-text-2)] mt-0.5 truncate">
                  {isAr
                    ? 'سير العمل التلقائي وفق الضوابط الشرعية والإدارية للمعهد'
                    : `Divisi: ${divisionName} (${unitName})`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label={isAr ? 'إغلاق' : 'Tutup'}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Modal Content */}
          {isSuccess ? (
            <div className="p-8 text-center space-y-3 bg-[var(--nx-surface)]">
              <div className="w-16 h-16 rounded-full bg-[var(--nx-success-bg)] text-[var(--nx-success)] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-medium text-[var(--nx-text)]">
                {isAr ? 'تم إرسال طلب الاستئذان بنجاح!' : 'Permohonan Izin Berhasil Terkirim!'}
              </h3>
              <p className="text-xs text-[var(--nx-text-2)] max-w-sm mx-auto leading-relaxed">
                Permohonan Anda telah masuk ke antrean otorisasi sesuai jenis izin yang dipilih. Anda dapat memantau status persetujuan secara langsung.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden bg-[var(--nx-surface)]">
              <div className="p-6 overflow-y-auto space-y-4 flex-1">
                {/* Error Message */}
                {errorMsg && (
                  <div className="p-3.5 rounded-[16px] bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Dynamic Approval Authority Notice */}
                <div className="p-4 rounded-[20px] bg-[var(--nx-field)] flex items-start gap-3 text-[var(--nx-text)]">
                  <NoticeIcon className="w-5 h-5 shrink-0 mt-0.5 text-[var(--nx-brand)]" />
                  <div className="text-xs space-y-1">
                    <div className="font-semibold">
                      {approvalNotice.title}
                    </div>
                    <div className="text-[var(--nx-text-2)] leading-relaxed">
                      {approvalNotice.description}
                    </div>
                  </div>
                </div>

                {/* 1. Pilih Jenis Izin (4 Jenis Resmi) */}
                <div className="space-y-2">
                  <label className="text-[13px] font-medium text-[var(--nx-text)] block">
                    Pilih Jenis Izin <span className="text-[var(--nx-danger)]">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(Object.keys(PERMISSION_TYPES_METADATA) as PermissionTypeCode[]).map((code) => {
                      const meta = PERMISSION_TYPES_METADATA[code];
                      const isSelected = selectedType === code;
                      const IconComponent =
                        code === 'leave_office'
                          ? Building2
                          : code === 'leave_campus'
                          ? School
                          : code === 'skip_fingerprint'
                          ? Fingerprint
                          : ClockAlert;

                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setSelectedType(code)}
                          className={`p-3.5 rounded-[20px] text-start border transition-all cursor-pointer flex items-start gap-3 ${
                            isSelected
                              ? 'border-[var(--nx-ink)] bg-[var(--nx-field)]'
                              : 'border-[var(--nx-hairline)] bg-[var(--nx-surface)] hover:bg-[var(--nx-field)]/60'
                          }`}
                        >
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)]'
                                : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
                            }`}
                          >
                            <IconComponent className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="text-xs font-semibold leading-tight text-[var(--nx-text)] block">
                              {meta.labelId}
                            </span>
                            <div className="text-[11px] mt-1 line-clamp-2 leading-tight text-[var(--nx-text-2)]">
                              {meta.descriptionId}
                            </div>
                            <div className="mt-2">
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)]">
                                Approval: {meta.approverLabel}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Opsi Khusus: Izin Meninggalkan Komplek Pesantren -> Pilihan Izin Tidak Fingerprint */}
                {selectedType === 'leave_campus' && (
                  <div className="p-4 rounded-[20px] bg-[var(--nx-gold-wash)] border border-[var(--nx-hairline)] flex items-start gap-3">
                    <input
                      type="checkbox"
                      id="also-skip-fingerprint"
                      checked={alsoSkipFingerprint}
                      onChange={(e) => setAlsoSkipFingerprint(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-[var(--nx-brand)] cursor-pointer"
                    />
                    <label htmlFor="also-skip-fingerprint" className="cursor-pointer select-none space-y-1 text-xs flex-1">
                      <div className="font-semibold text-[var(--nx-text)] flex items-center gap-1.5">
                        <Fingerprint className="w-4 h-4 text-[var(--nx-gold-ink)]" />
                        <span>Sertakan Pilihan Izin Tidak Fingerprint (Dispensasi Mesin Solution P208)</span>
                      </div>
                      <p className="text-[var(--nx-text-2)] leading-relaxed">
                        Centang opsi ini jika selama meninggalkan komplek pesantren Anda juga tidak dapat melakukan tapping presensi fingerprint Solution P208.
                      </p>
                    </label>
                  </div>
                )}

                {/* 2. Tanggal Izin */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] space-y-1.5">
                    <label className="text-xs font-medium text-[var(--nx-text-2)] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[var(--nx-brand)]" />
                      <span>Tanggal Pelaksanaan</span>
                      <span className="text-[var(--nx-danger)]">*</span>
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                      required
                    />
                  </div>

                  {/* Dynamic Time Inputs */}
                  {currentMeta.requiresTimeRange ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] space-y-1.5">
                        <label className="text-xs font-medium text-[var(--nx-text-2)] flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[var(--nx-brand)]" />
                          <span>Jam Keluar</span>
                        </label>
                        <input
                          type="time"
                          value={startTime}
                          onChange={(e) => setStartTime(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                          required
                        />
                      </div>
                      <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] space-y-1.5">
                        <label className="text-xs font-medium text-[var(--nx-text-2)] flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[var(--nx-brand)]" />
                          <span>Jam Kembali</span>
                        </label>
                        <input
                          type="time"
                          value={endTime}
                          onChange={(e) => setEndTime(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                          required
                        />
                      </div>
                    </div>
                  ) : currentMeta.requiresArrivalTime ? (
                    <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] space-y-1.5">
                      <label className="text-xs font-medium text-[var(--nx-text-2)] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[var(--nx-brand)]" />
                        <span>Estimasi Jam Tiba</span>
                        <span className="text-[var(--nx-danger)]">*</span>
                      </label>
                      <input
                        type="time"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                        required
                      />
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] space-y-1.5">
                      <label className="text-xs font-medium text-[var(--nx-text-2)] flex items-center gap-1.5">
                        <Fingerprint className="w-3.5 h-3.5 text-[var(--nx-gold-ink)]" />
                        <span>Cakupan Presensi</span>
                      </label>
                      <div className="px-3 py-2 text-xs rounded-[12px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)]">
                        Dispensasi presensi Solution P208 seharian penuh
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Alasan / Keperluan */}
                <div className="space-y-1.5 pt-1">
                  <label className="text-[13px] font-medium text-[var(--nx-text)] flex items-center justify-between">
                    <span>
                      Alasan / Keterangan Keperluan <span className="text-[var(--nx-danger)]">*</span>
                    </span>
                    <span className="text-xs text-[var(--nx-text-3)] font-normal">
                      Min. 5 karakter
                    </span>
                  </label>
                  <textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Jelaskan keperluan dinas atau alasan mendesak yang mendasari izin ini secara jelas..."
                    className="w-full px-4 py-3 text-xs rounded-[20px] bg-[var(--nx-field)] border-0 text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] resize-none leading-relaxed"
                    required
                  />
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-[var(--nx-hairline)] bg-[var(--nx-surface)] shrink-0">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isSubmitting}
                  className="h-11 px-5 rounded-full text-[13px] font-medium text-[var(--nx-text)] bg-[var(--nx-surface-pressed)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-11 px-6 rounded-full text-[13px] font-medium bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 disabled:bg-[var(--nx-disabled-bg)] disabled:text-[var(--nx-disabled-text)] disabled:opacity-100 flex items-center gap-2 cursor-pointer transition-opacity"
                >
                  {isSubmitting ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      <span>Mengirim...</span>
                    </>
                  ) : (
                    <span>{approvalNotice.buttonLabel}</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
