import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  FileCheck,
  FileText,
  QrCode,
  RotateCcw,
  Search,
  ShieldOff,
  UserCheck,
} from 'lucide-react';
import { verificationService } from '@/services/verificationService';
import type { DocumentVerificationResult, VerifiableDocType } from '@/types/verification';
import { StatusBadge } from '@/components/common/StatusBadge';
import { SkipToContentLink, NetworkStatusBanner } from '@/components/ux';
import { QrMatrixSvg } from '@/components/common/QrMatrixSvg';

function detectInitialType(pathname: string): VerifiableDocType {
  if (pathname.includes('/verify/paycheck')) return 'paycheck';
  return 'letter';
}

function mapStatusVariant(
  status: DocumentVerificationResult['status']
): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  switch (status) {
    case 'valid':
      return 'success';
    case 'pending':
    case 'draft':
    case 'expired':
      return 'warning';
    case 'revoked':
    case 'cancelled':
    case 'hash_mismatch':
      return 'danger';
    default:
      return 'neutral';
  }
}

function mapStatusLabel(status: DocumentVerificationResult['status']): string {
  switch (status) {
    case 'valid':
      return 'DOKUMEN SAH & AKTIF';
    case 'cancelled':
      return 'DIBATALKAN';
    case 'revoked':
      return 'DICABUT / TIDAK BERLAKU';
    case 'expired':
      return 'KADALUARSA';
    case 'hash_mismatch':
      return 'KODE VERIFIKASI TIDAK COCOK';
    case 'pending':
      return 'MENUNGGU PENERBITAN';
    case 'draft':
      return 'DRAF INTERNAL';
    default:
      return 'TIDAK DITEMUKAN';
  }
}

export const VerifyDocumentPage: React.FC = () => {
  const location = useLocation();
  const params = useParams<{ docNo?: string }>();
  const [searchParams] = useSearchParams();

  const initialType = detectInitialType(location.pathname);
  const routeDocNo = params.docNo ? decodeURIComponent(params.docNo) : '';
  const routeHash = searchParams.get('v') || '';

  const [docType, setDocType] = useState<VerifiableDocType>(initialType);
  const [docNo, setDocNo] = useState<string>(routeDocNo);
  const [hashInput, setHashInput] = useState<string>(routeHash);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<DocumentVerificationResult | null>(null);

  const runVerification = useCallback(
    async (typeToCheck: VerifiableDocType, numToCheck: string, hashToCheck?: string) => {
      const cleanedNo = numToCheck.trim();
      if (!cleanedNo) {
        setErrorMsg('Masukkan nomor dokumen yang tertera pada QR atau kop dokumen.');
        setResult(null);
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await verificationService.verifyDocument(
          typeToCheck,
          cleanedNo,
          hashToCheck
        );
        setResult(res);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Gagal memverifikasi dokumen. Silakan periksa koneksi dan coba lagi.'
        );
        setResult(null);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const nextType = detectInitialType(location.pathname);
    const nextDocNo = params.docNo ? decodeURIComponent(params.docNo) : '';
    const nextHash = searchParams.get('v') || '';
    setDocType(nextType);
    if (nextDocNo) {
      setDocNo(nextDocNo);
      setHashInput(nextHash);
      void runVerification(nextType, nextDocNo, nextHash);
    }
  }, [location.pathname, params.docNo, searchParams, runVerification]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runVerification(docType, docNo, hashInput);
  };

  const handleReset = () => {
    setDocNo('');
    setHashInput('');
    setResult(null);
    setErrorMsg(null);
  };

  const currentShareUrl = useMemo(() => {
    const cleanNo = docNo.trim();
    if (!cleanNo) return 'https://tibyan-employee-hub.vercel.app/verify';
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://tibyan-employee-hub.vercel.app';
    const base = `${origin}/verify/${docType}/${encodeURIComponent(cleanNo)}`;
    return hashInput.trim() ? `${base}?v=${encodeURIComponent(hashInput.trim())}` : base;
  }, [docType, docNo, hashInput]);

  return (
    <div className="min-h-screen bg-[var(--nx-canvas)] text-[var(--nx-ink)] flex flex-col">
      <SkipToContentLink targetId="verify-main-content" />
      <NetworkStatusBanner />

      {/* Public Top Bar */}
      <header className="border-b border-[var(--nx-hairline)] bg-[var(--nx-surface)]/95 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white border border-[var(--nx-hairline)] flex items-center justify-center shrink-0 p-1">
              <img
                src="/tibyan-icon.svg"
                alt="Logo Ponpes At Tibyan"
                className="w-7 h-7 object-contain"
              />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-ink)] opacity-75">
                Yayasan Ponpes At Tibyan
              </p>
              <span className="block text-sm sm:text-base font-bold tracking-tight text-[var(--nx-ink)]">
                Portal Verifikasi Dokumen Resmi
              </span>
            </div>
          </div>

          <Link
            to="/login"
            className="h-9 px-3.5 rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-field)] text-xs sm:text-[13px] font-semibold text-[var(--nx-ink)] inline-flex items-center hover:opacity-90 active:scale-[0.98] transition"
          >
            Portal Pegawai
          </Link>
        </div>
      </header>

      <main
        id="verify-main-content"
        className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6"
      >
        {/* Intro & Form Card */}
        <section className="rounded-[24px] border border-[var(--nx-hairline)] bg-[var(--nx-surface)] p-5 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] font-semibold text-[var(--nx-ink)]">
                <QrCode className="w-3.5 h-3.5" />
                Verifikasi Keaslian Publik (QR / Nomor Dokumen)
              </div>
              <h1 className="nx-display-title text-[var(--nx-ink)] pt-1">
                Periksa Keabsahan Slip Gaji &amp; Surat Keterangan
              </h1>
              <p className="nx-page-subtitle">
                Untuk menjaga privasi pegawai, portal publik hanya menampilkan status sah, lembaga penerbit, dan inisial pemegang dokumen.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Document Type Pills */}
            <div className="flex flex-wrap gap-2" role="group" aria-label="Pilih jenis dokumen">
              <button
                type="button"
                onClick={() => setDocType('letter')}
                className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-full text-xs font-semibold transition active:scale-[0.98] ${
                  docType === 'letter'
                    ? 'bg-[var(--nx-surface-inverse)] text-[var(--nx-text-inverse)]'
                    : 'bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]'
                }`}
              >
                <FileCheck className="w-3.5 h-3.5" />
                Surat Keterangan / SK Resmi
              </button>
              <button
                type="button"
                onClick={() => setDocType('paycheck')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition active:scale-[0.98] ${
                  docType === 'paycheck'
                    ? 'bg-[var(--nx-surface-inverse)] text-[var(--nx-text-inverse)]'
                    : 'bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Slip Gaji (Paycheck)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-7 space-y-1.5">
                <label
                  htmlFor="verify-doc-no"
                  className="block text-xs font-semibold text-[var(--nx-ink)]"
                >
                  Nomor Dokumen
                </label>
                <input
                  id="verify-doc-no"
                  type="text"
                  value={docNo}
                  onChange={(e) => setDocNo(e.target.value)}
                  placeholder={
                    docType === 'paycheck'
                      ? 'Contoh: PCK-IKH-144710-001'
                      : 'Contoh: SK-IKH-AKT-2026-1024'
                  }
                  className="w-full h-11 px-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-sm text-[var(--nx-ink)] nx-tabular focus:outline-none focus:ring-2 focus:ring-[var(--nx-ink)]/20"
                />
              </div>

              <div className="sm:col-span-5 space-y-1.5">
                <label
                  htmlFor="verify-hash-input"
                  className="block text-xs font-semibold text-[var(--nx-ink)]"
                >
                  Kode Verifikasi Digital (Opsional)
                </label>
                <input
                  id="verify-hash-input"
                  type="text"
                  value={hashInput}
                  onChange={(e) => setHashInput(e.target.value)}
                  placeholder="Contoh: VER-LTR-A1B2C3"
                  className="w-full h-11 px-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-sm text-[var(--nx-ink)] nx-tabular focus:outline-none focus:ring-2 focus:ring-[var(--nx-ink)]/20"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 px-5 h-10 rounded-full bg-[var(--nx-surface-inverse)] text-[var(--nx-text-inverse)] text-xs font-semibold hover:opacity-90 active:scale-[0.98] disabled:opacity-60 transition"
              >
                <Search className="w-4 h-4" />
                {loading ? 'Memeriksa Dokumen...' : 'Verifikasi Sekarang'}
              </button>

              {(docNo || hashInput || result) && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 px-4 h-10 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs font-semibold text-[var(--nx-ink)] hover:opacity-90 active:scale-[0.98] transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Atur Ulang
                </button>
              )}
            </div>
          </form>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--nx-ink)]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--nx-ink)]" />
              <span>{errorMsg}</span>
            </div>
          )}
        </section>

        {/* Verification Result Card */}
        {result && (
          <section
            aria-live="polite"
            data-testid="verification-result-card"
            className="rounded-[24px] border border-[var(--nx-hairline)] bg-[var(--nx-surface)] p-5 sm:p-7 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[var(--nx-hairline)] pb-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
                  {result.status === 'valid' ? (
                    <CheckCircle2 className="w-6 h-6 text-[var(--nx-ink)]" />
                  ) : (
                    <ShieldOff className="w-6 h-6 text-[var(--nx-ink)]" />
                  )}
                </div>
                <div className="space-y-1">
                  <StatusBadge
                    variant={mapStatusVariant(result.status)}
                    label={mapStatusLabel(result.status)}
                  />
                  <h3 className="text-lg font-bold text-[var(--nx-ink)]">
                    {result.title ||
                      (result.doc_type === 'paycheck'
                        ? 'Slip Gaji Resmi Elektronik'
                        : 'Surat Keterangan Resmi')}
                  </h3>
                  <p className="text-xs text-[var(--nx-ink)] opacity-85">{result.message}</p>
                </div>
              </div>

              {result.found && (
                <div className="flex flex-col items-center p-2.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] shrink-0">
                  <QrMatrixSvg
                    value={currentShareUrl}
                    size={72}
                    ariaLabel={`QR Verifikasi ${result.doc_no}`}
                  />
                  <span className="mt-1 text-[10px] font-semibold nx-tabular text-[var(--nx-ink)]">
                    {result.doc_no}
                  </span>
                </div>
              )}
            </div>

            {result.found ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 space-y-1">
                  <span className="text-[11px] font-medium text-[var(--nx-ink)] opacity-70">
                    Nomor Dokumen Resmi
                  </span>
                  <p className="font-bold text-[var(--nx-ink)] nx-tabular">{result.doc_no}</p>
                </div>

                <div className="rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 space-y-1">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--nx-ink)] opacity-70">
                    <UserCheck className="w-3.5 h-3.5" />
                    Inisial Pemegang (Privasi Terjaga)
                  </span>
                  <p className="font-bold text-[var(--nx-ink)]">
                    {result.holder_initials || 'P***'}
                  </p>
                </div>

                <div className="rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 space-y-1">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--nx-ink)] opacity-70">
                    <Building2 className="w-3.5 h-3.5" />
                    Cabang / Lembaga Penerbit
                  </span>
                  <p className="font-bold text-[var(--nx-ink)]">
                    {result.institution_name || 'Yayasan Ponpes At Tibyan'}
                  </p>
                </div>

                <div className="rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 space-y-1">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--nx-ink)] opacity-70">
                    <Calendar className="w-3.5 h-3.5" />
                    Periode &amp; Tanggal Terbit
                  </span>
                  <p className="font-bold text-[var(--nx-ink)]">
                    {result.period_label || '-'}{' '}
                    {result.issued_at
                      ? `• ${new Date(result.issued_at).toLocaleDateString('id-ID')}`
                      : ''}
                  </p>
                </div>

                {result.signer_name && (
                  <div className="sm:col-span-2 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 space-y-1">
                    <span className="text-[11px] font-medium text-[var(--nx-ink)] opacity-70">
                      Pejabat Penandatangan Elektronik
                    </span>
                    <p className="font-bold text-[var(--nx-ink)]">
                      {result.signer_name}
                      {result.signer_title ? ` — ${result.signer_title}` : ''}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-4 text-xs text-[var(--nx-ink)]">
                Pastikan nomor dokumen ditulis lengkap sesuai cetakan dokumen asli (termasuk tanda hubung). Jika ragu, hubungi Bagian HR Yayasan Ponpes At Tibyan.
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
};
