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
} from 'lucide-react';
import { RiNotificationBadgeLine } from '@remixicon/react';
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
        <div className="w-full max-w-2xl bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[32px] md:rounded-[28px] p-5 sm:p-6 shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] border border-[var(--nx-hairline)] max-h-[92dvh] flex flex-col">
          {/* Mobile sheet drag handle */}
          <div className="w-10 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mb-3 md:hidden shrink-0" />

          {/* Header */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--nx-hairline)]">
            <div className="flex items-center gap-3">
              <Sliders className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div>
                <h2 id="heads-up-title" className="text-base sm:text-lg font-bold text-[var(--nx-ink)]">
                  {isAr ? 'دليل إظهار الإشعارات المنبثقة' : 'Panduan Notifikasi Pop-up (Heads-Up)'}
                </h2>
                <p className="text-xs text-[var(--nx-ink)]">
                  {isAr
                    ? 'خطوات ضبط الهاتف لإظهار الإشعارات من أعلى الشاشة فور وصولها'
                    : 'Cara mengatur HP agar notifikasi turun dari atas layar saat pesan baru tiba'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] hover:opacity-80 hover:bg-[var(--nx-field)] transition-colors cursor-pointer shrink-0"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Brand Selector Tabs */}
          <div className="pt-3 pb-2 overflow-x-auto no-scrollbar flex gap-1.5 flex-shrink-0" role="tablist">
            {brands.map((b) => (
              <button
                key={b.id}
                type="button"
                role="tab"
                aria-selected={activeBrand === b.id}
                onClick={() => setActiveBrand(b.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 font-semibold ${
                  activeBrand === b.id
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                }`}
              >
                <span>{b.label}</span>
                {b.badge && (
                  <span
                    className={`text-[10px] font-semibold ${
                      activeBrand === b.id
                        ? 'text-white'
                        : 'text-[var(--nx-ink)]'
                    }`}
                  >
                    • {b.badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Body content based on brand */}
          <div className="flex-1 overflow-y-auto pe-1 py-3 space-y-4 text-xs text-[var(--nx-ink)]">
            <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[var(--nx-ink)] flex-shrink-0 mt-0.5" />
              <p className="leading-relaxed text-[11px] text-[var(--nx-ink)]">
                {isAr
                  ? 'ملاحظة: تفرض أنظمة أندرويد الحديثة حظر النوافذ المنبثقة افتراضياً على بعض التطبيقات لحماية البطارية. تفعيل الخيارات أدناه يضمن هبوط الإشعار من أعلى الشاشة فوراً.'
                  : 'Catatan: Sistem Android modern secara default sering menyembunyikan pop-up spanduk dan hanya menaruh notifikasi di area atas untuk menghemat baterai. Lakukan 3 langkah mudah di bawah ini agar notifikasi langsung turun.'}
              </p>
            </div>

            {activeBrand === 'samsung' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Langkah 1: Aktifkan Pop-up Notifikasi (One UI)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>Buka <strong className="text-[var(--nx-ink)]">Pengaturan (Settings)</strong> HP Samsung Anda.</li>
                    <li>Pilih <strong className="text-[var(--nx-ink)]">Pemberitahuan (Notifications)</strong> → <strong className="text-[var(--nx-ink)]">Gaya pop-up pemberitahuan</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-ink)]">Ringkas (Brief)</strong> atau <strong className="text-[var(--nx-ink)]">Mendalam (Detailed)</strong>.</li>
                    <li>Ketuk <strong className="text-[var(--nx-ink)]">Aplikasi yang dapat menampilkan ringkasan</strong> → Cari dan aktifkan <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong> (atau <strong className="text-[var(--nx-ink)]">Chrome</strong>).</li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <Layers className="w-4 h-4" />
                    <span>Langkah 2: Kategori Notifikasi Pop-up</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>Buka <strong className="text-[var(--nx-ink)]">Pengaturan</strong> → <strong className="text-[var(--nx-ink)]">Aplikasi (Apps)</strong> → Cari <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-ink)]">Pemberitahuan</strong> → <strong className="text-[var(--nx-ink)]">Kategori pemberitahuan</strong>.</li>
                    <li>Ketuk kategori situs → Pastikan opsi <strong className="text-[var(--nx-ink)]">Tampilkan sebagai pop-up (Pop on screen)</strong> dalam posisi <strong className="text-[var(--nx-ink)]">AKTIF (ON)</strong>.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'xiaomi' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <RiNotificationBadgeLine className="w-4 h-4" />
                    <span>Langkah 1: Aktifkan Notifikasi Mengambang (Floating Notifications)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>Buka <strong className="text-[var(--nx-ink)]">Setelan (Settings)</strong> HP Xiaomi / Redmi / POCO Anda.</li>
                    <li>Pilih <strong className="text-[var(--nx-ink)]">Notifikasi & Pusat Kontrol</strong> → <strong className="text-[var(--nx-ink)]">Notifikasi Mengambang</strong>.</li>
                    <li>Cari <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong> (atau <strong className="text-[var(--nx-ink)]">Chrome</strong>) dan centang/aktifkan agar bernilai <strong className="text-[var(--nx-ink)]">Izinkan</strong>.</li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <BatteryCharging className="w-4 h-4" />
                    <span>Langkah 2: Matikan Pembatasan Baterai (MIUI / HyperOS)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>Buka <strong className="text-[var(--nx-ink)]">Setelan</strong> → <strong className="text-[var(--nx-ink)]">Aplikasi</strong> → <strong className="text-[var(--nx-ink)]">Kelola Aplikasi</strong> → <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-ink)]">Penghemat Baterai</strong> → Ubah ke <strong className="text-[var(--nx-ink)]">Tidak Ada Pembatasan (No restrictions)</strong>.</li>
                    <li>Aktifkan sakelar <strong className="text-[var(--nx-ink)]">Mulai Otomatis (Autostart)</strong> agar aplikasi dapat menerima push saat tertutup.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'oppo' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Langkah 1: Aktifkan Spanduk, Layar Kunci &amp; Layar Penuh (ColorOS 15 / Android 15–16)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>Buka <strong className="text-[var(--nx-ink)]">Pengaturan</strong> HP Oppo / Realme Anda.</li>
                    <li>Pilih <strong className="text-[var(--nx-ink)]">Notifikasi &amp; Bilah Status</strong> → <strong className="text-[var(--nx-ink)]">Kelola Notifikasi</strong> → <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong> (atau Chrome).</li>
                    <li>Aktifkan <strong className="text-[var(--nx-ink)]">Izinkan notifikasi</strong>, <strong className="text-[var(--nx-ink)]">Spanduk (Banner)</strong>, <strong className="text-[var(--nx-ink)]">Layar kunci</strong>, <strong className="text-[var(--nx-ink)]">Putar suara</strong>, serta <strong className="text-[var(--nx-ink)]">Izinkan notifikasi layar penuh</strong> agar aplikasi APK dapat menyalakan layar terkunci saat notifikasi masuk.</li>
                    <li>Untuk memastikan layar yang tidur menyala baik untuk notifikasi <strong className="text-[var(--nx-ink)]">APK</strong> maupun <strong className="text-[var(--nx-ink)]">Chrome PWA</strong>, buka <strong className="text-[var(--nx-ink)]">Notifikasi &amp; Bilah Status</strong> → <strong className="text-[var(--nx-ink)]">Layar Kunci</strong> lalu aktifkan <strong className="text-[var(--nx-ink)]">Bangunkan layar saat notifikasi diterima</strong>.</li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <BatteryCharging className="w-4 h-4" />
                    <span>Langkah 2: Aktivitas Latar Belakang &amp; Mulai Otomatis</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>Di Info Aplikasi <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong>, pilih <strong className="text-[var(--nx-ink)]">Penggunaan Baterai</strong>.</li>
                    <li>Aktifkan <strong className="text-[var(--nx-ink)]">Izinkan aktivitas latar belakang</strong> (<strong className="text-[var(--nx-ink)]">Tidak Dibatasi</strong>) dan <strong className="text-[var(--nx-ink)]">Izinkan mulai otomatis (Auto-launch)</strong> agar push tetap masuk real-time saat aplikasi ditutup, HP direstart/baru menyala (tanpa perlu membuka aplikasi terlebih dahulu), maupun saat layar mati.</li>
                    <li>Di menu <strong className="text-[var(--nx-ink)]">Izin aplikasi</strong>, matikan opsi <strong className="text-[var(--nx-ink)]">Kelola aplikasi jika tidak digunakan</strong> agar sistem tidak mengarsipkan aplikasi.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'vivo' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Langkah 1: Aktifkan Tampilan Mengambang (Funtouch OS)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>Buka <strong className="text-[var(--nx-ink)]">Pengaturan</strong> HP Vivo / iQOO Anda.</li>
                    <li>Pilih <strong className="text-[var(--nx-ink)]">Bilah Status dan Pemberitahuan</strong> → <strong className="text-[var(--nx-ink)]">Kelola Pemberitahuan</strong>.</li>
                    <li>Cari <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong> → Aktifkan <strong className="text-[var(--nx-ink)]">Notifikasi Mengambang</strong>.</li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <BatteryCharging className="w-4 h-4" />
                    <span>Langkah 2: Konsumsi Daya Tinggi Latar Belakang</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>Buka <strong className="text-[var(--nx-ink)]">Pengaturan</strong> → <strong className="text-[var(--nx-ink)]">Baterai</strong> → <strong className="text-[var(--nx-ink)]">Manajemen Konsumsi Daya Latar Belakang</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong> (atau Chrome) → Pilih <strong className="text-[var(--nx-ink)]">Izinkan konsumsi daya tinggi di latar belakang</strong>.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'android' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Langkah 1: Pengaturan Pop-up Standar Android</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>Buka <strong className="text-[var(--nx-ink)]">Setelan</strong> HP Android Anda → <strong className="text-[var(--nx-ink)]">Aplikasi</strong>.</li>
                    <li>Pilih <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong> (atau <strong className="text-[var(--nx-ink)]">Chrome</strong>) → <strong className="text-[var(--nx-ink)]">Notifikasi</strong>.</li>
                    <li>Ketuk kategori notifikasi yang terdaftar (misal: <em>General / Notifications</em>).</li>
                    <li>Ubah tingkat kepentingan menjadi <strong className="text-[var(--nx-ink)]">Tinggi / Default</strong> dan pastikan opsi <strong className="text-[var(--nx-ink)]">Muncul di layar (Pop on screen)</strong> dalam keadaan <strong className="text-[var(--nx-ink)]">AKTIF</strong>.</li>
                    <li>Buka <strong className="text-[var(--nx-ink)]">Setelan</strong> → <strong className="text-[var(--nx-ink)]">Notifikasi</strong> → <strong className="text-[var(--nx-ink)]">Notifikasi di layar kunci</strong>, lalu aktifkan <strong className="text-[var(--nx-ink)]">Bangunkan layar untuk notifikasi</strong> (Wake screen for notifications) agar layar menyala saat notifikasi masuk.</li>
                  </ol>
                </div>
              </div>
            )}

            {activeBrand === 'ios' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Khusus Pengguna iPhone / iPad (iOS 16.4+)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-2 text-[11.5px] ps-1 leading-relaxed text-[var(--nx-ink)]">
                    <li>
                      <strong className="text-[var(--nx-ink)]">Wajib Pasang ke Layar Utama:</strong> Buka situs ini di browser Safari, ketuk tombol <strong className="text-[var(--nx-ink)]">Bagikan (Share ⎋)</strong> di bilah bawah, lalu pilih <strong className="text-[var(--nx-ink)]">Tambah ke Layar Utama (Add to Home Screen)</strong>.
                    </li>
                    <li>
                      <strong className="text-[var(--nx-ink)]">Buka dari Ikon di Layar Utama:</strong> Buka aplikasi dari ikon Tibyan Employee Hub yang baru dibuat, lalu izinkan notifikasi saat diminta.
                    </li>
                    <li>
                      <strong className="text-[var(--nx-ink)]">Atur Gaya Spanduk di iOS:</strong> Buka <strong className="text-[var(--nx-ink)]">Pengaturan (Settings)</strong> iPhone → <strong className="text-[var(--nx-ink)]">Pemberitahuan</strong> → <strong className="text-[var(--nx-ink)]">Tibyan Employee Hub</strong>. Pastikan <strong className="text-[var(--nx-ink)]">Spanduk (Banners)</strong> dicentang, dan pilih <strong className="text-[var(--nx-ink)]">Gaya Spanduk: Tetap (Persistent)</strong>.
                    </li>
                  </ol>
                </div>
              </div>
            )}
          </div>

          {/* Footer actions */}
          <div className="pt-3 border-t border-[var(--nx-hairline)] flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-[11px] text-[var(--nx-ink)] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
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
                className="px-4 py-2 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-medium text-xs hover:bg-[var(--nx-field)] active:scale-[0.98] transition-all cursor-pointer"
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
