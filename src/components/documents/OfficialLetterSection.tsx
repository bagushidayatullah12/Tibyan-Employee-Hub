import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ban,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSignature,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { employeeService } from '@/modules/employees/employeeService';
import {
  buildLetterQrUrl,
  getLetterTypeLabel,
  getOfficialLetterTypeOptions,
  verificationService,
} from '@/services/verificationService';
import type {
  OfficialLetterRecord,
  OfficialLetterStatus,
  OfficialLetterType,
} from '@/types/verification';
import type { Employee } from '@/types/employee';
import { QrMatrixSvg } from '@/components/common/QrMatrixSvg';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, NativeSelect } from '@/components/ui';
import { showNativeAlert, showNativeConfirm } from '@/stores/useNativeModalStore';

export interface OfficialLetterSectionProps {
  mode: 'employee' | 'admin';
  institutionFilter?: string;
}

function letterStatusVariant(
  status: OfficialLetterStatus
): 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status) {
    case 'issued':
      return 'success';
    case 'requested':
      return 'warning';
    case 'rejected':
    case 'revoked':
      return 'danger';
    default:
      return 'neutral';
  }
}

function letterStatusLabel(status: OfficialLetterStatus, isAr: boolean): string {
  switch (status) {
    case 'issued':
      return isAr ? 'صادر ومعتمد' : 'Terbit & Sah (QR Aktif)';
    case 'requested':
      return isAr ? 'قيد المراجعة' : 'Menunggu Penerbitan HR';
    case 'rejected':
      return isAr ? 'مرفوض' : 'Ditolak';
    case 'revoked':
      return isAr ? 'ملغى' : 'Dicabut';
    case 'expired':
      return isAr ? 'منتهي' : 'Kedaluwarsa';
    default:
      return status;
  }
}

export const OfficialLetterSection: React.FC<OfficialLetterSectionProps> = ({
  mode,
  institutionFilter = 'all',
}) => {
  const { profile, activeRoleCode } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [letters, setLetters] = useState<OfficialLetterRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<OfficialLetterStatus | 'all'>('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Employee request / Admin direct-issue fields
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [letterType, setLetterType] = useState<OfficialLetterType>('sk_aktif');
  const [purpose, setPurpose] = useState('');
  const [periodLabel, setPeriodLabel] = useState(`Tahun ${new Date().getFullYear()}`);
  const [signerName, setSignerName] = useState(profile?.full_name || 'Kepala Bagian HR Yayasan');
  const [signerTitle, setSignerTitle] = useState('Kepala SDM Yayasan Ponpes At Tibyan');
  const [validUntil, setValidUntil] = useState('');

  const typeOptions = useMemo(() => getOfficialLetterTypeOptions(), []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [fetchedLetters, fetchedEmployees] = await Promise.all([
        verificationService.getOfficialLetters({
          institutionId:
            mode === 'admin' ? institutionFilter : profile?.institution_id || undefined,
          employeeId: mode === 'employee' ? profile?.employee_id || undefined : undefined,
        }),
        employeeService.getEmployees({
          institutionId: institutionFilter !== 'all' ? institutionFilter : undefined,
        }),
      ]);
      setLetters(fetchedLetters);
      setEmployees(fetchedEmployees);
      if (fetchedEmployees.length > 0) {
        setSelectedEmployeeId((prev) => prev || fetchedEmployees[0].id);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat arsip surat keterangan resmi.'
      );
    } finally {
      setLoading(false);
    }
  }, [mode, institutionFilter, profile?.institution_id, profile?.employee_id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const visibleLetters = useMemo(() => {
    if (statusFilter === 'all') return letters;
    return letters.filter((item) => item.status === statusFilter);
  }, [letters, statusFilter]);

  const handleEmployeeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.employee_id || !profile?.institution_id) {
      showNativeAlert('Akun Anda belum terhubung dengan data pegawai aktif.');
      return;
    }
    if (!purpose.trim()) {
      showNativeAlert('Tuliskan keperluan penerbitan surat keterangan terlebih dahulu.');
      return;
    }

    const ownEmployee = employees.find((emp) => emp.id === profile.employee_id);
    setSubmitting(true);
    try {
      await verificationService.requestOfficialLetter(
        {
          employee_id: profile.employee_id,
          institution_id: profile.institution_id,
          employee_name: ownEmployee?.full_name || profile.full_name,
          employee_code: ownEmployee?.employee_code,
          employee_nip: ownEmployee?.nip,
          position_title:
            ownEmployee?.primary_assignment?.position?.name ||
            ownEmployee?.family_members?.__primary_assignment?.position?.name,
          unit_name:
            ownEmployee?.primary_assignment?.unit?.name ||
            ownEmployee?.family_members?.__primary_assignment?.unit?.name,
          letter_type: letterType,
          purpose: purpose.trim(),
          period_label: periodLabel.trim(),
        },
        profile.id
      );
      setPurpose('');
      setIsFormOpen(false);
      await loadData();
    } catch (err) {
      showNativeAlert(err instanceof Error ? err.message : 'Gagal mengajukan surat.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminDirectIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = employees.find((emp) => emp.id === selectedEmployeeId);
    if (!targetEmp) {
      showNativeAlert('Pilih pegawai penerima surat terlebih dahulu.');
      return;
    }
    if (!purpose.trim() || !signerName.trim()) {
      showNativeAlert('Keperluan surat dan nama penandatangan wajib diisi.');
      return;
    }
    if (
      activeRoleCode !== 'super_admin' &&
      profile?.employee_id &&
      targetEmp.id === profile.employee_id
    ) {
      showNativeAlert(
        'Kebijakan tata kelola melarang penerbitan surat resmi secara langsung untuk diri sendiri (anti-self-approval).'
      );
      return;
    }

    setSubmitting(true);
    try {
      await verificationService.issueOfficialLetterDirect(
        {
          employee_id: targetEmp.id,
          institution_id: targetEmp.institution_id,
          employee_name: targetEmp.full_name,
          employee_code: targetEmp.employee_code,
          employee_nip: targetEmp.nip,
          position_title:
            targetEmp.primary_assignment?.position?.name ||
            targetEmp.family_members?.__primary_assignment?.position?.name,
          unit_name:
            targetEmp.primary_assignment?.unit?.name ||
            targetEmp.family_members?.__primary_assignment?.unit?.name,
          letter_type: letterType,
          purpose: purpose.trim(),
          period_label: periodLabel.trim(),
          signer_name: signerName.trim(),
          signer_title: signerTitle.trim(),
          valid_until: validUntil || null,
          actor_employee_id: profile?.employee_id || null,
          actor_role: activeRoleCode || null,
        },
        profile?.id
      );
      setPurpose('');
      setValidUntil('');
      setIsFormOpen(false);
      await loadData();
    } catch (err) {
      showNativeAlert(err instanceof Error ? err.message : 'Gagal menerbitkan surat resmi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveLetter = async (letter: OfficialLetterRecord) => {
    if (profile?.employee_id && letter.employee_id === profile.employee_id) {
      showNativeAlert(
        'Kebijakan tata kelola melarang pengajuan surat diri sendiri disetujui oleh akun yang sama.'
      );
      return;
    }
    const confirmed = await showNativeConfirm(
      `Terbitkan ${letter.title} (${letter.letter_no}) atas nama ${letter.employee_name || 'Pegawai'} dengan QR verifikasi aktif?`,
      {
        title: 'Terbitkan Surat Resmi',
        confirmText: 'Terbitkan Sekarang',
        cancelText: 'Batal',
      }
    );
    if (!confirmed) return;

    await verificationService.approveAndIssueLetter(
      letter.id,
      signerName || profile?.full_name || 'Kepala Bagian HR Yayasan',
      signerTitle || 'Kepala SDM Yayasan Ponpes At Tibyan',
      null,
      profile?.id
    );
    await loadData();
  };

  const handleRejectLetter = async (letter: OfficialLetterRecord) => {
    const confirmed = await showNativeConfirm(
      `Tolak permohonan surat ${letter.letter_no}? Pemohon akan melihat status ditolak.`,
      {
        title: 'Konfirmasi Penolakan Surat',
        confirmText: 'Tolak Permohonan',
        cancelText: 'Batal',
      }
    );
    if (!confirmed) return;

    await verificationService.rejectOfficialLetter(
      letter.id,
      'Data atau keperluan pengajuan belum memenuhi persyaratan administrasi HR.'
    );
    await loadData();
  };

  const handleRevokeLetter = async (letter: OfficialLetterRecord) => {
    const confirmed = await showNativeConfirm(
      `Cabut keabsahan surat ${letter.letter_no}? Pemindaian QR publik setelah pencabutan akan menampilkan status DICABUT.`,
      {
        title: 'Cabut Surat Keterangan Resmi',
        confirmText: 'Ya, Cabut Surat',
        cancelText: 'Batal',
      }
    );
    if (!confirmed) return;

    await verificationService.revokeOfficialLetter(
      letter.id,
      'Dicabut oleh Admin HR Yayasan',
      profile?.id
    );
    await loadData();
  };

  return (
    <section
      aria-labelledby="official-letters-heading"
      className="rounded-[24px] border border-[var(--nx-hairline)] bg-[var(--nx-surface)] p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] font-semibold text-[var(--nx-ink)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
            {isAr ? 'الخطابات الرسمية والتحقق' : 'Surat Keterangan & Verifikasi QR'}
          </div>
          <h2
            id="official-letters-heading"
            className="text-lg sm:text-xl font-bold text-[var(--nx-ink)] tracking-tight"
          >
            {mode === 'admin'
              ? isAr
                ? 'إصدار وإدارة الخطابات الرسمية'
                : 'Penerbitan Surat Keterangan Resmi & SK QR'
              : isAr
                ? 'طلب خطاب تعريف رسمي'
                : 'Surat Keterangan Kerja & Tugas Resmi'}
          </h2>
          <p className="text-xs text-[var(--nx-ink)] opacity-75">
            {mode === 'admin'
              ? 'Terbitkan SK Aktif, Surat Tugas, atau setujui permohonan pegawai dilengkapi QR verifikasi publik.'
              : 'Ajukan Surat Keterangan Aktif / Rekomendasi dan unduh versi PDF resmi ber-QR.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="p-2.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:opacity-90 active:scale-[0.98] transition"
            title="Muat ulang daftar surat"
            aria-label="Muat ulang daftar surat"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <Button
            type="button"
            onClick={() => setIsFormOpen((prev) => !prev)}
            className="rounded-full gap-1.5"
          >
            {mode === 'admin' ? (
              <>
                <FileSignature className="w-4 h-4" />
                <span>{isFormOpen ? 'Tutup Form' : 'Terbitkan Surat Resmi'}</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                <span>{isFormOpen ? 'Tutup Form' : 'Ajukan Surat Keterangan'}</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Request / Direct Issue Form */}
      {isFormOpen && (
        <form
          onSubmit={mode === 'admin' ? handleAdminDirectIssue : handleEmployeeRequest}
          className="rounded-2xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] p-4 sm:p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {mode === 'admin' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="letter-employee-select"
                  className="block text-xs font-semibold text-[var(--nx-ink)]"
                >
                  Pegawai Penerima Surat
                </label>
                <NativeSelect
                  id="letter-employee-select"
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.employee_code})
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="letter-type-select"
                className="block text-xs font-semibold text-[var(--nx-ink)]"
              >
                Jenis Surat Keterangan
              </label>
              <NativeSelect
                id="letter-type-select"
                value={letterType}
                onChange={(e) => setLetterType(e.target.value as OfficialLetterType)}
              >
                {typeOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="letter-period-input"
                className="block text-xs font-semibold text-[var(--nx-ink)]"
              >
                Periode / Tahun Ajaran
              </label>
              <input
                id="letter-period-input"
                type="text"
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                placeholder="Contoh: Tahun Ajaran 1447/1448 H"
                className="w-full h-10 px-3.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)]"
              />
            </div>

            {mode === 'admin' && (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="letter-signer-name"
                    className="block text-xs font-semibold text-[var(--nx-ink)]"
                  >
                    Nama Pejabat Penandatangan
                  </label>
                  <input
                    id="letter-signer-name"
                    type="text"
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="letter-signer-title"
                    className="block text-xs font-semibold text-[var(--nx-ink)]"
                  >
                    Jabatan Penandatangan
                  </label>
                  <input
                    id="letter-signer-title"
                    type="text"
                    value={signerTitle}
                    onChange={(e) => setSignerTitle(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="letter-valid-until"
                    className="block text-xs font-semibold text-[var(--nx-ink)]"
                  >
                    Berlaku Hingga (Opsional)
                  </label>
                  <input
                    id="letter-valid-until"
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)]"
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor="letter-purpose-input"
                className="block text-xs font-semibold text-[var(--nx-ink)]"
              >
                Keperluan / Perihal Surat
              </label>
              <input
                id="letter-purpose-input"
                type="text"
                required
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="Contoh: Persyaratan pembukaan rekening syariah / pelaporan dinas pendidikan"
                className="w-full h-10 px-3.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsFormOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={submitting} className="gap-1.5">
              <Send className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? 'Memproses...'
                  : mode === 'admin'
                    ? 'Terbitkan dengan QR'
                    : 'Kirim Pengajuan'}
              </span>
            </Button>
          </div>
        </form>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: 'Semua Surat' },
            { id: 'requested', label: 'Menunggu Persetujuan' },
            { id: 'issued', label: 'Terbit & Sah' },
            { id: 'revoked', label: 'Dicabut' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition active:scale-[0.98] ${
              statusFilter === tab.id
                ? 'bg-[var(--nx-surface-inverse)] text-[var(--nx-text-inverse)]'
                : 'bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] p-3.5 text-xs text-[var(--nx-ink)]"
        >
          {errorMsg}
        </div>
      )}

      {/* Letters List */}
      {loading ? (
        <div className="py-8 text-center text-xs text-[var(--nx-ink)] opacity-75">
          Memuat arsip surat keterangan resmi...
        </div>
      ) : visibleLetters.length === 0 ? (
        <div className="rounded-2xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] py-8 px-4 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
          <p className="text-sm font-semibold text-[var(--nx-ink)]">
            Belum ada surat keterangan resmi pada kategori ini
          </p>
          <p className="text-xs text-[var(--nx-ink)] opacity-75">
            {mode === 'admin'
              ? 'Klik tombol "Terbitkan Surat Resmi" untuk menerbitkan SK atau surat aktif ber-QR.'
              : 'Klik "Ajukan Surat Keterangan" bila membutuhkan SK aktif bekerja atau surat tugas.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {visibleLetters.map((letter) => {
            const qrUrl = buildLetterQrUrl(letter.letter_no, letter.verification_hash);
            const verifyPath = `/verify/letter/${encodeURIComponent(letter.letter_no)}?v=${encodeURIComponent(letter.verification_hash)}`;

            return (
              <div
                key={letter.id}
                className="rounded-2xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      variant={letterStatusVariant(letter.status)}
                      size="sm"
                      label={letterStatusLabel(letter.status, isAr)}
                    />
                    <span className="text-xs font-bold text-[var(--nx-ink)] nx-tabular">
                      {letter.letter_no}
                    </span>
                    <span className="text-[11px] text-[var(--nx-ink)] opacity-70">
                      • {getLetterTypeLabel(letter.letter_type)}
                    </span>
                  </div>

                  <p className="text-sm font-bold text-[var(--nx-ink)] truncate">
                    {letter.employee_name || 'Pegawai Yayasan'} — {letter.title}
                  </p>
                  <p className="text-xs text-[var(--nx-ink)] opacity-80">
                    Keperluan: {letter.purpose} ({letter.period_label || 'Aktif'})
                  </p>
                  {letter.rejection_reason && (
                    <p className="text-[11px] font-medium text-[var(--nx-ink)] opacity-75">
                      Catatan: {letter.rejection_reason}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {letter.status === 'issued' && (
                    <>
                      <div className="p-1.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] hidden sm:block">
                        <QrMatrixSvg
                          value={qrUrl}
                          size={48}
                          ariaLabel={`QR ${letter.letter_no}`}
                        />
                      </div>

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => verificationService.downloadOfficialLetterPdf(letter)}
                        className="gap-1.5 text-[var(--nx-ink)]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh PDF</span>
                      </Button>

                      <Link
                        to={verifyPath}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 h-8 rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-surface)] text-[11px] font-semibold text-[var(--nx-ink)] hover:opacity-90"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Cek QR</span>
                      </Link>
                    </>
                  )}

                  {mode === 'admin' && letter.status === 'requested' && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleApproveLetter(letter)}
                        className="gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Terbitkan</span>
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleRejectLetter(letter)}
                        className="gap-1 text-[var(--nx-ink)]"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Tolak</span>
                      </Button>
                    </>
                  )}

                  {mode === 'admin' && letter.status === 'issued' && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleRevokeLetter(letter)}
                      className="gap-1 text-[var(--nx-ink)]"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Cabut</span>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
