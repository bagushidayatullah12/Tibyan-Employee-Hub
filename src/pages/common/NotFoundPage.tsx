import { useNavigate } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';

export function NotFoundPage() {
  const navigate = useNavigate();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  return (
    <div className="min-h-screen flex items-center justify-center bg-background dark:bg-background-dark p-6">
      <div className="max-w-md w-full neu-surface p-8 text-center space-y-5">
        <div className="w-16 h-16 rounded-3xl bg-primary/10 text-primary flex items-center justify-center mx-auto shadow-inner">
          <Compass className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold text-appText dark:text-appText-dark tracking-tight">
            404
          </h1>
          <h2 className="text-base font-bold text-appText dark:text-appText-dark">
            {isAr ? 'الصفحة غير موجودة' : 'Halaman Tidak Ditemukan'}
          </h2>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted leading-relaxed">
            {isAr
              ? 'عذراً، الرابط الذي تحاول الوصول إليه غير متاح أو تم نقله.'
              : 'Tautan yang Anda tuju tidak tersedia atau telah dipindahkan.'}
          </p>
        </div>
        <button
          onClick={() => navigate('/')}
          className="btn-primary w-full text-xs"
        >
          <Home className="w-4 h-4 mr-2" />
          {isAr ? 'العودة إلى الصفحة الرئيسية' : 'Kembali ke Beranda'}
        </button>
      </div>
    </div>
  );
}
