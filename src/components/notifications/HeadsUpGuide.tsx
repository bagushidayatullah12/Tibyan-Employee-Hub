// src/components/notifications/HeadsUpGuide.tsx
// Interactive Guide explaining OEM-specific Pop-up (Heads-Up) notification settings

import React, { useState } from 'react';
import {
  Smartphone,
  CheckCircle2,
  Info,
  ChevronRight,
  X,
  Sliders,
  BatteryCharging,
  Layers,
  Sparkles,
} from 'lucide-react';
import { detectAndroidOem, isIosDevice, detectPushPlatform } from '@/utils/pushPlatform';
import { useUIStore } from '@/stores/useUIStore';
import { ModalPortal } from '@/components/common';

interface HeadsUpGuideProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenTest?: () => void;
}

type GuideBrand = 'samsung' | 'xiaomi' | 'oppo' | 'vivo' | 'android' | 'ios';

export const HeadsUpGuide: React.FC<HeadsUpGuideProps> = ({
  isOpen,
  onClose,
  onOpenTest,
}) => {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const defaultBrand: GuideBrand = (() => {
    if (isIosDevice()) return 'ios';
    const oem = detectAndroidOem();
    if (oem === 'samsung') return 'samsung';
    if (oem === 'xiaomi') return 'xiaomi';
    if (oem === 'oppo') return 'oppo';
    if (oem === 'vivo') return 'vivo';
    if (detectPushPlatform() === 'android') return 'android';
    return 'android';
  })();

  const [activeBrand, setActiveBrand] = useState<GuideBrand>(defaultBrand);

  if (!isOpen) return null;

  const brands: { id: GuideBrand; label: string; badge?: string }[] = [
    { id: 'samsung', label: 'Samsung (One UI)', badge: defaultBrand === 'samsung' ? 'Terdeteksi' : undefined },
    { id: 'xiaomi', label: 'Xiaomi / Redmi / POCO', badge: defaultBrand === 'xiaomi' ? 'Terdeteksi' : undefined },
    { id: 'oppo', label: 'Oppo / Realme', badge: defaultBrand === 'oppo' ? 'Terdeteksi' : undefined },
    { id: 'vivo', label: 'Vivo / iQOO', badge: defaultBrand === 'vivo' ? 'Terdeteksi' : undefined },
    { id: 'android', label: 'Android Umum / Pixel', badge: defaultBrand === 'android' ? 'Terdeteksi' : undefined },
    { id: 'ios', label: 'iPhone (iOS)', badge: defaultBrand === 'ios' ? 'Terdeteksi' : undefined },
  ];

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/45 animate-fadeIn"
        role="dialog"
        aria-modal="true"
        aria-labelledby="heads-up-title"
      >
        <div className="w-full max-w-2xl bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-[32px] md:rounded-[28px] p-5 sm:p-6 shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] border border-[var(--nx-hairline)] max-h-[92vh] flex flex-col">
          {/* Mobile sheet drag handle */}
          <div className="w-10 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mb-3 md:hidden shrink-0" />

          {/* Header */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--nx-hairline)]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center flex-shrink-0">
                <Sliders className="w-5 h-5" />
              </div>
              <div>
                <h2 id="heads-up-title" className="text-base sm:text-lg font-bold text-[var(--nx-text)]">
                  {isAr ? 'دليل إظهار الإشعارات المنبثقة' : 'Panduan Notifikasi Pop-up (Heads-Up)'}
                </h2>
                <p className="text-xs text-[var(--nx-text-2)]">
                  {isAr
                    ? 'خطوات ضبط الهاتف لإظهار الإشعارات من أعلى الشاشة فور وصولها'
                    : 'Cara mengatur HP agar notifikasi turun dari atas layar saat pesan baru tiba'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer shrink-0"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Brand Selector Tabs */}
          <div className="pt-3 pb-2 overflow-x-auto scrollbar-none flex gap-1.5 flex-shrink-0">
            {brands.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setActiveBrand(b.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeBrand === b.id
                    ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold'
                    : 'bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] font-medium'
                }`}
              >
                <span>{b.label}</span>
                {b.badge && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                      activeBrand === b.id
                        ? 'bg-white/20 text-[var(--nx-on-ink)]'
                        : 'bg-[var(--nx-success-bg)] text-[var(--nx-success)]'
                    }`}
                  >
                    {b.badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Body content based on brand */}
          <div className="flex-1 overflow-y-auto pe-1 py-3 space-y-4 text-xs text-[var(--nx-text)]">
            <div className="p-3.5 rounded-[16px] bg-[var(--nx-warning-bg)] border border-[var(--nx-warning)]/30 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[var(--nx-warning)] flex-shrink-0 mt-0.5" />
              <p className="leading-relaxed text-[11px] text-[var(--nx-text)]">
                {isAr
                  ? 'ملاحظة: تفرض أنظمة أندرويد الحديثة حظر النوافذ المنبثقة افتراضياً على بعض التطبيقات لحماية البطارية. تفعيل الخيارات أدناه يضمن هبوط الإشعار من أعلى الشاشة فوراً.'
                  : 'Catatan: Sistem Android modern secara default sering menyembunyikan pop-up spanduk dan hanya menaruh notifikasi di area atas untuk menghemat baterai. Lakukan 3 langkah mudah di bawah ini agar notifikasi langsung turun.'}
              </p>
            </div>

            {activeBrand === 'samsung' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Langkah 1: Aktifkan Pop-up Notifikasi (One UI)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>Buka <strong className="text-[var(--nx-text)]">Pengaturan (Settings)</strong> HP Samsung Anda.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Pemberitahuan (Notifications)</strong> → <strong className="text-[var(--nx-text)]">Gaya pop-up pemberitahuan</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Ringkas (Brief)</strong> atau <strong className="text-[var(--nx-text)]">Mendalam (Detailed)</strong>.</li>
                    <li>Ketuk <strong className="text-[var(--nx-text)]">Aplikasi yang dapat menampilkan ringkasan</strong> → Cari dan aktifkan <strong className="text-[var(--nx-text)]">Tibyan Hub</strong> (atau <strong className="text-[var(--nx-text)]">Chrome</strong>).</li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <Layers className="w-4 h-4" />
                    <span>Langkah 2: Kategori Notifikasi Pop-up</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>Buka <strong className="text-[var(--nx-text)]">Pengaturan</strong> → <strong className="text-[var(--nx-text)]">Aplikasi (Apps)</strong> → Cari <strong className="text-[var(--nx-text)]">Tibyan Hub</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Pemberitahuan</strong> → <strong className="text-[var(--nx-text)]">Kategori pemberitahuan</strong>.</li>
                    <li>Ketuk kategori situs → Pastikan opsi <strong className="text-[var(--nx-text)]">Tampilkan sebagai pop-up (Pop on screen)</strong> dalam posisi <strong className="text-[var(--nx-text)]">AKTIF (ON)</strong>.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'xiaomi' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <Sparkles className="w-4 h-4" />
                    <span>Langkah 1: Aktifkan Notifikasi Mengambang (Floating Notifications)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>Buka <strong className="text-[var(--nx-text)]">Setelan (Settings)</strong> HP Xiaomi / Redmi / POCO Anda.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Notifikasi & Pusat Kontrol</strong> → <strong className="text-[var(--nx-text)]">Notifikasi Mengambang</strong>.</li>
                    <li>Cari <strong className="text-[var(--nx-text)]">Tibyan Hub</strong> (atau <strong className="text-[var(--nx-text)]">Chrome</strong>) dan centang/aktifkan agar bernilai <strong className="text-[var(--nx-text)]">Izinkan</strong>.</li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <BatteryCharging className="w-4 h-4" />
                    <span>Langkah 2: Matikan Pembatasan Baterai (MIUI / HyperOS)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>Buka <strong className="text-[var(--nx-text)]">Setelan</strong> → <strong className="text-[var(--nx-text)]">Aplikasi</strong> → <strong className="text-[var(--nx-text)]">Kelola Aplikasi</strong> → <strong className="text-[var(--nx-text)]">Tibyan Hub</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Penghemat Baterai</strong> → Ubah ke <strong className="text-[var(--nx-text)]">Tidak Ada Pembatasan (No restrictions)</strong>.</li>
                    <li>Aktifkan sakelar <strong className="text-[var(--nx-text)]">Mulai Otomatis (Autostart)</strong> agar aplikasi dapat menerima push saat tertutup.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'oppo' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Langkah 1: Aktifkan Spanduk (Banner) ColorOS</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>Buka <strong className="text-[var(--nx-text)]">Pengaturan</strong> HP Oppo / Realme Anda.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Pemberitahuan & Bilah Status</strong> → Kelola Pemberitahuan.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Tibyan Hub</strong> (atau <strong className="text-[var(--nx-text)]">Chrome</strong>).</li>
                    <li>Centang tanda <strong className="text-[var(--nx-text)]">Spanduk (Banner)</strong> dan <strong className="text-[var(--nx-text)]">Layar Kunci</strong>.</li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <BatteryCharging className="w-4 h-4" />
                    <span>Langkah 2: Izinkan Aktivitas Latar Belakang</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>Di menu aplikasi Tibyan Hub, pilih <strong className="text-[var(--nx-text)]">Penggunaan Baterai</strong>.</li>
                    <li>Aktifkan <strong className="text-[var(--nx-text)]">Izinkan aktivitas latar belakang</strong> dan <strong className="text-[var(--nx-text)]">Izinkan mulai otomatis</strong>.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'vivo' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Langkah 1: Aktifkan Tampilan Mengambang (Funtouch OS)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>Buka <strong className="text-[var(--nx-text)]">Pengaturan</strong> HP Vivo / iQOO Anda.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Bilah Status dan Pemberitahuan</strong> → <strong className="text-[var(--nx-text)]">Kelola Pemberitahuan</strong>.</li>
                    <li>Cari <strong className="text-[var(--nx-text)]">Tibyan Hub</strong> → Aktifkan <strong className="text-[var(--nx-text)]">Notifikasi Mengambang</strong>.</li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <BatteryCharging className="w-4 h-4" />
                    <span>Langkah 2: Konsumsi Daya Tinggi Latar Belakang</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>Buka <strong className="text-[var(--nx-text)]">Pengaturan</strong> → <strong className="text-[var(--nx-text)]">Baterai</strong> → <strong className="text-[var(--nx-text)]">Manajemen Konsumsi Daya Latar Belakang</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Tibyan Hub</strong> (atau Chrome) → Pilih <strong className="text-[var(--nx-text)]">Izinkan konsumsi daya tinggi di latar belakang</strong>.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'android' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Langkah 1: Pengaturan Pop-up Standar Android</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>Buka <strong className="text-[var(--nx-text)]">Setelan</strong> HP Android Anda → <strong className="text-[var(--nx-text)]">Aplikasi</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-text)]">Tibyan Hub</strong> (atau <strong className="text-[var(--nx-text)]">Chrome</strong>) → <strong className="text-[var(--nx-text)]">Notifikasi</strong>.</li>
                    <li>Ketuk kategori notifikasi yang terdaftar (misal: <em>General / Notifications</em>).</li>
                    <li>Ubah tingkat kepentingan menjadi <strong className="text-[var(--nx-text)]">Tinggi / Default</strong> dan pastikan opsi <strong className="text-[var(--nx-text)]">Muncul di layar (Pop on screen)</strong> dalam keadaan <strong className="text-[var(--nx-text)]">AKTIF</strong>.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'ios' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Khusus Pengguna iPhone / iPad (iOS 16.4+)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-2 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-text-2)]">
                    <li>
                      <strong className="text-[var(--nx-text)]">Wajib Pasang ke Layar Utama:</strong> Buka situs ini di browser Safari, ketuk tombol <strong className="text-[var(--nx-text)]">Bagikan (Share ⎋)</strong> di bilah bawah, lalu pilih <strong className="text-[var(--nx-text)]">Tambah ke Layar Utama (Add to Home Screen)</strong>.
                    </li>
                    <li>
                      <strong className="text-[var(--nx-text)]">Buka dari Ikon di Layar Utama:</strong> Buka aplikasi dari ikon Tibyan Hub yang baru dibuat, lalu izinkan notifikasi saat diminta.
                    </li>
                    <li>
                      <strong className="text-[var(--nx-text)]">Atur Gaya Spanduk di iOS:</strong> Buka <strong className="text-[var(--nx-text)]">Pengaturan (Settings)</strong> iPhone → <strong className="text-[var(--nx-text)]">Pemberitahuan</strong> → <strong className="text-[var(--nx-text)]">Tibyan Hub</strong>. Pastikan <strong className="text-[var(--nx-text)]">Spanduk (Banners)</strong> dicentang, dan pilih <strong className="text-[var(--nx-text)]">Gaya Spanduk: Tetap (Persistent)</strong>.
                    </li>
                  </ol>
                </div>
              </div>
            )}
          </div>

          {/* Footer actions */}
          <div className="pt-3 border-t border-[var(--nx-hairline)] flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-[11px] text-[var(--nx-text-2)] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--nx-success)]" />
              <span>Setelah diatur, lakukan uji pengiriman dari server</span>
            </p>
            <div className="flex items-center gap-2">
              {onOpenTest && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTest();
                  }}
                  className="px-4 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-medium text-xs hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <span>Uji Notifikasi Pop-up</span>
                  <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] font-medium text-xs hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
