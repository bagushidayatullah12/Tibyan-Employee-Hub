// [Prinsip: 01. User Experience] - Pemulihan status mulus tanpa dead-ends pada rute 404 melalui navigasi cepat dan peta situs.
// [Prinsip: 19. Empathy Map] - Pesan tenang berbahasa manusiawi dengan dukungan dwi-bahasa ID/AR.

import { useNavigate } from 'react-router-dom';
import { Compass, Home, Search } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { SitemapIndex, openCommandPalette } from '../../components/ux';

export function NotFoundPage() {
  const navigate = useNavigate();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--nx-canvas)] p-4 sm:p-6">
      <div className="max-w-3xl w-full space-y-5">
        <div className="max-w-md mx-auto bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[24px] p-6 sm:p-8 text-center space-y-5 text-[var(--nx-ink)]">
          <Compass className="w-9 h-9 text-[var(--nx-ink)] mx-auto" aria-hidden="true" />
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold nx-tabular text-[var(--nx-ink)] tracking-tight">
              404
            </h1>
            <h2 className="nx-section-title text-[var(--nx-ink)]">
              {isAr ? 'الصفحة غير موجودة' : 'Halaman Tidak Ditemukan'}
            </h2>
            <p className="nx-page-subtitle leading-relaxed">
              {isAr
                ? 'عذراً، الرابط الذي تحاول الوصول إليه غير متاح أو تم نقله. يمكنك العودة للرئيسية أو البحث عن الصفحة من الفهرس أدناه.'
                : 'Tenang, tautan yang Anda buka mungkin telah berpindah. Anda dapat kembali ke beranda atau memilih tujuan lewat pencarian dan peta situs di bawah.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex-1 h-10 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold text-[13px] sm:text-sm px-4 hover:opacity-90 active:scale-[0.98] transition-all inline-flex items-center justify-center cursor-pointer"
            >
              <Home className="w-4 h-4 me-2" aria-hidden="true" />
              {isAr ? 'العودة إلى الصفحة الرئيسية' : 'Kembali ke Beranda'}
            </button>
            <button
              type="button"
              onClick={() => openCommandPalette()}
              className="h-10 rounded-full bg-[var(--nx-field)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] font-medium text-[13px] sm:text-sm px-4 hover:bg-[var(--nx-surface-soft)] active:scale-[0.98] transition-all inline-flex items-center justify-center cursor-pointer"
            >
              <Search className="w-4 h-4 me-1.5" aria-hidden="true" />
              {isAr ? 'بحث سريع' : 'Cari Cepat (Ctrl+K)'}
            </button>
          </div>
        </div>

        <SitemapIndex compact />
      </div>
    </div>
  );
}
