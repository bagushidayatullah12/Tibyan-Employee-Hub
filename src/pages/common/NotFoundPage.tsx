import { useNavigate } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';

export function NotFoundPage() {
  const navigate = useNavigate();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--nx-canvas)] p-6">
      <div className="max-w-md w-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[24px] p-8 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center mx-auto">
          <Compass className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl font-bold nx-tabular text-[var(--nx-text)] tracking-tight">
            404
          </h1>
          <h2 className="text-base font-bold text-[var(--nx-text)]">
            {isAr ? 'الصفحة غير موجودة' : 'Halaman Tidak Ditemukan'}
          </h2>
          <p className="text-xs text-[var(--nx-text-2)] leading-relaxed">
            {isAr
              ? 'عذراً، الرابط الذي تحاول الوصول إليه غير متاح أو تم نقله.'
              : 'Tautan yang Anda tuju tidak tersedia atau telah dipindahkan.'}
          </p>
        </div>
        <button
          onClick={() => navigate('/')}
          className="w-full h-11 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-medium text-xs px-5 hover:opacity-90 active:scale-[0.98] transition-all inline-flex items-center justify-center cursor-pointer"
        >
          <Home className="w-4 h-4 me-2" />
          {isAr ? 'العودة إلى الصفحة الرئيسية' : 'Kembali ke Beranda'}
        </button>
      </div>
    </div>
  );
}
