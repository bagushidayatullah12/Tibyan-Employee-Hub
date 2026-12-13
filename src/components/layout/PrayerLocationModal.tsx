import { useEffect, useState, useId } from 'react';
import {
  MapPin,
  Navigation,
  Compass,
  Check,
  X,
  Search,
  RotateCcw,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { RiBuilding2Line } from '@remixicon/react';
import { useUIStore } from '@/stores/useUIStore';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import {
  INDONESIA_PROVINCES,
  INDONESIA_REGENCIES,
  LOCATION_PRESETS,
  findNearestRegency,
  getCurrentGpsPosition,
  getDistrictsByRegencyId,
  getVillagesByDistrictId,
  type District,
  type Village,
  type Regency,
} from '@/services/prayerLocationService';
import { cn } from '@/utils/cn';
import { useOverlayBackHandler } from '@/hooks/useOverlayBackHandler';

export interface PrayerLocationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type TabType = 'gps' | 'manual' | 'presets';

export function PrayerLocationModal({ isOpen, onClose }: PrayerLocationModalProps) {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
  const titleId = useId();

  const store = usePrayerLocationStore();
  const [activeTab, setActiveTab] = useState<TabType>('gps');

  // GPS State
  const [isGpsLoading, setIsGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [detectedGps, setDetectedGps] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
    elevationMeters?: number;
    inferredTimezoneOffset: number;
    inferredTimezoneLabel: 'WIB' | 'WITA' | 'WIT';
    nearestRegency: Regency;
  } | null>(null);

  // Manual Selection State
  const [selectedProvinceId, setSelectedProvinceId] = useState<string>(
    store.provinceId || '12'
  );
  const [selectedRegencyId, setSelectedRegencyId] = useState<string>(
    store.regencyId || '1207'
  );
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>(
    store.districtId || '120701'
  );
  const [selectedVillageId, setSelectedVillageId] = useState<string>(
    store.villageId || ''
  );

  const [availableDistricts, setAvailableDistricts] = useState<District[]>([]);
  const [availableVillages, setAvailableVillages] = useState<Village[]>([]);
  const [isLoadingDistricts, setIsLoadingDistricts] = useState(false);
  const [isLoadingVillages, setIsLoadingVillages] = useState(false);

  // Filtered Regencies based on selected province
  const filteredRegencies = INDONESIA_REGENCIES.filter(
    (r) => r.provinceId === selectedProvinceId
  );

  // When regency changes, load districts
  useEffect(() => {
    if (!selectedRegencyId) {
      setAvailableDistricts([]);
      return;
    }
    let isSubscribed = true;
    setIsLoadingDistricts(true);
    getDistrictsByRegencyId(selectedRegencyId)
      .then((districts) => {
        if (!isSubscribed) return;
        setAvailableDistricts(districts);
        if (districts.length > 0 && !districts.some((d) => d.id === selectedDistrictId)) {
          setSelectedDistrictId(districts[0].id);
        }
      })
      .catch(() => {
        if (!isSubscribed) return;
        setAvailableDistricts([]);
      })
      .finally(() => {
        if (isSubscribed) setIsLoadingDistricts(false);
      });

    return () => {
      isSubscribed = false;
    };
  }, [selectedRegencyId]);

  // When district changes, load villages
  useEffect(() => {
    if (!selectedDistrictId) {
      setAvailableVillages([]);
      return;
    }
    let isSubscribed = true;
    setIsLoadingVillages(true);
    getVillagesByDistrictId(selectedDistrictId)
      .then((villages) => {
        if (!isSubscribed) return;
        setAvailableVillages(villages);
        if (villages.length > 0 && !villages.some((v) => v.id === selectedVillageId)) {
          setSelectedVillageId(villages[0].id);
        }
      })
      .catch(() => {
        if (!isSubscribed) return;
        setAvailableVillages([]);
      })
      .finally(() => {
        if (isSubscribed) setIsLoadingVillages(false);
      });

    return () => {
      isSubscribed = false;
    };
  }, [selectedDistrictId]);

  // Priority 20 keeps PrayerLocationModal above parent PrayerScheduleModal on back/Escape
  useOverlayBackHandler({
    isOpen,
    onClose,
    id: 'prayer-location-modal',
    priority: 20,
  });

  if (!isOpen) return null;

  // Handle GPS Detection
  const handleDetectGps = async () => {
    setIsGpsLoading(true);
    setGpsError(null);
    try {
      const position = await getCurrentGpsPosition();
      const nearest = findNearestRegency(position.latitude, position.longitude);
      setDetectedGps({
        ...position,
        nearestRegency: nearest,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengakses GPS';
      setGpsError(msg);
    } finally {
      setIsGpsLoading(false);
    }
  };

  const handleApplyGps = () => {
    if (!detectedGps) return;
    store.setGpsLocation(detectedGps, detectedGps.nearestRegency);
    onClose();
  };

  const handleApplyManual = () => {
    const prov = INDONESIA_PROVINCES.find((p) => p.id === selectedProvinceId);
    const reg = INDONESIA_REGENCIES.find((r) => r.id === selectedRegencyId);
    const dist = availableDistricts.find((d) => d.id === selectedDistrictId);
    const vil = availableVillages.find((v) => v.id === selectedVillageId);

    if (!reg) return;

    store.setManualLocation({
      provinceId: selectedProvinceId,
      provinceName: prov?.name || '',
      regencyId: selectedRegencyId,
      regencyName: reg.name,
      districtId: selectedDistrictId,
      districtName: dist?.name,
      villageId: selectedVillageId,
      villageName: vil?.name,
      latitude: reg.latitude,
      longitude: reg.longitude,
      timezoneOffset: reg.timezoneOffset,
      timezoneLabel: reg.timezoneLabel,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] sm:max-h-[85dvh] pb-[var(--safe-bottom,0px)] sm:pb-0 flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] shadow-2xl overflow-hidden animate-slide-up"
        dir={isAr ? 'rtl' : 'ltr'}
      >
        {/* Top Header Row */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--nx-hairline)] bg-[var(--nx-canvas)]/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <Compass className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-semibold text-[var(--nx-ink)] truncate">
                {isAr ? 'ضبط موقع مواقيت الصلاة' : 'Atur Lokasi Jadwal Sholat'}
              </h2>
              <p className="text-xs text-[var(--nx-ink)] truncate">
                {isAr ? 'حساب فلكي دقيق وفق وزارة الشؤون الدينية' : 'Presisi Hisab Astronomi Kemenag RI'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Tutup'}
            className="w-9 h-9 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:opacity-80 flex items-center justify-center active:scale-[0.98] transition-transform cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Currently Active Location Badge */}
        <div className="px-5 py-2.5 bg-[var(--nx-surface)] border-b border-[var(--nx-hairline)] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
            <span className="text-[var(--nx-ink)] shrink-0">
              {isAr ? 'الموقع النشط:' : 'Lokasi Aktif:'}
            </span>
            <span className="font-medium text-[var(--nx-ink)] truncate">
              {isAr ? store.displayNameAr : store.displayNameId}
            </span>
          </div>
          <span className="shrink-0 text-[11px] font-semibold text-[var(--nx-ink)] nx-tabular">
            {store.timezoneLabel}
          </span>
        </div>

        {/* Tab Selector Segment */}
        <div className="px-5 pt-3 pb-2.5 border-b border-[var(--nx-hairline)] bg-[var(--nx-surface)]">
          <div className="flex items-center gap-1.5 p-1.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)]" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'gps'}
              data-testid="tab-gps"
              onClick={() => setActiveTab('gps')}
              className={cn(
                'flex-1 py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98]',
                activeTab === 'gps'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              )}
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحديد GPS تلقائي' : 'GPS Otomatis'}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'manual'}
              data-testid="tab-manual"
              onClick={() => setActiveTab('manual')}
              className={cn(
                'flex-1 py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98]',
                activeTab === 'manual'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              )}
            >
              <Search className="w-3.5 h-3.5" />
              <span>{isAr ? 'اختيار إداري' : 'Pilih Wilayah'}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'presets'}
              data-testid="tab-presets"
              onClick={() => setActiveTab('presets')}
              className={cn(
                'flex-1 py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98]',
                activeTab === 'presets'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              )}
            >
              <RiBuilding2Line className="w-3.5 h-3.5" />
              <span>{isAr ? 'مقرات المعهد' : 'Preset Kampus'}</span>
            </button>
          </div>
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* TAB 1: GPS GEOLOCATION */}
          {activeTab === 'gps' && (
            <div className="space-y-4 animate-fade-in" data-testid="content-tab-gps">
              <div className="p-4 rounded-2xl bg-[var(--nx-canvas)] border border-[var(--nx-hairline)] text-center space-y-3">
                <Navigation className="w-7 h-7 mx-auto text-[var(--nx-ink)] animate-pulse" />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--nx-ink)]">
                    {isAr ? 'اكتشاف الموقع عبر القمر الصناعي (GPS)' : 'Deteksi Lokasi Presisi via GPS'}
                  </h3>
                  <p className="text-xs text-[var(--nx-ink)] mt-0.5 max-w-sm mx-auto">
                    {isAr
                      ? 'يتم قراءة إحداثيات خط الطول والعرض بدقة لحساب أوقات الصلاة واتجاه القبلة لموقعك الحالي فورياً'
                      : 'Membaca koordinat latitude & longitude secara presisi untuk menghitung jadwal sholat dan kiblat di titik Anda saat ini.'}
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="btn-detect-gps"
                  onClick={handleDetectGps}
                  disabled={isGpsLoading}
                  className="w-full py-2.5 px-4 rounded-full bg-[var(--nx-surface-inverse)] text-[var(--nx-text-inverse)] text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isGpsLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{isAr ? 'جاري قراءة مستشعر GPS...' : 'Sedang membaca sinyal GPS...'}</span>
                    </>
                  ) : (
                    <>
                      <Navigation className="w-4 h-4" />
                      <span>{isAr ? 'ابدأ كشف موقعي الآن' : 'Deteksi Lokasi Saya Sekarang'}</span>
                    </>
                  )}
                </button>
              </div>

              {gpsError && (
                <div className="p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">{isAr ? 'تنبيه الموقع' : 'Gagal Mendeteksi GPS'}</p>
                    <p className="mt-0.5">{gpsError}</p>
                  </div>
                </div>
              )}

              {detectedGps && (
                <div
                  data-testid="gps-result-box"
                  className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] space-y-3 shadow-sm animate-fade-in"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-[var(--nx-ink)]" />
                      {isAr ? 'تم تحديد الإحداثيات بنجاح' : 'Lokasi Berhasil Dideteksi'}
                    </span>
                    <span className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                      Akurasi ±{detectedGps.accuracy}m
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs nx-tabular">
                    <div className="p-2.5 rounded-xl bg-[var(--nx-canvas)]">
                      <span className="text-[11px] text-[var(--nx-ink)] block">Latitude</span>
                      <span className="font-medium text-[var(--nx-ink)]">{detectedGps.latitude}°</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[var(--nx-canvas)]">
                      <span className="text-[11px] text-[var(--nx-ink)] block">Longitude</span>
                      <span className="font-medium text-[var(--nx-ink)]">{detectedGps.longitude}°</span>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[var(--nx-canvas)] text-xs flex items-center justify-between">
                    <div>
                      <span className="text-[11px] text-[var(--nx-ink)] block">
                        {isAr ? 'المدينة / المحافظة الأقرب' : 'Kota / Kabupaten Terdekat'}
                      </span>
                      <span className="font-semibold text-[var(--nx-ink)]">
                        {detectedGps.nearestRegency.name}
                      </span>
                    </div>
                    <span className="text-[var(--nx-ink)] font-semibold text-[11px]">
                      {detectedGps.inferredTimezoneLabel}
                    </span>
                  </div>

                  <button
                    type="button"
                    data-testid="btn-apply-gps"
                    onClick={handleApplyGps}
                    className="w-full py-2.5 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-md cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isAr ? 'تطبيق هذا الموقع وحساب المواقيت' : 'Gunakan Lokasi GPS Ini'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MANUAL HIERARCHY SELECTION */}
          {activeTab === 'manual' && (
            <div className="space-y-3.5 animate-fade-in" data-testid="content-tab-manual">
              <p className="text-xs text-[var(--nx-ink)]">
                {isAr
                  ? 'اختر موقعك بدقة من خلال التقسيم الإداري الرسمي من المقاطعة حتى القرية / الحي:'
                  : 'Pilih lokasi Anda secara terstruktur dari Provinsi, Kabupaten/Kota, Kecamatan hingga Desa/Kelurahan:'}
              </p>

              {/* 1. Provinsi */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--nx-ink)] block">
                  1. {isAr ? 'المحافظة / المقاطعة' : 'Provinsi'}
                </label>
                <select
                  data-testid="select-province"
                  value={selectedProvinceId}
                  onChange={(e) => {
                    const provId = e.target.value;
                    setSelectedProvinceId(provId);
                    const matchingReg = INDONESIA_REGENCIES.find((r) => r.provinceId === provId);
                    if (matchingReg) {
                      setSelectedRegencyId(matchingReg.id);
                    }
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--nx-canvas)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                >
                  {INDONESIA_PROVINCES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Kabupaten / Kota */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--nx-ink)] block">
                  2. {isAr ? 'المدينة / المركز' : 'Kabupaten / Kota'}
                </label>
                <select
                  data-testid="select-regency"
                  value={selectedRegencyId}
                  onChange={(e) => setSelectedRegencyId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--nx-canvas)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                >
                  {filteredRegencies.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.timezoneLabel})
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Kecamatan */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--nx-ink)]">
                    3. {isAr ? 'الناحية / الحي' : 'Kecamatan'}
                  </label>
                  {isLoadingDistricts && (
                    <span className="text-[10px] text-[var(--nx-ink)] flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> Memuat...
                    </span>
                  )}
                </div>
                <select
                  data-testid="select-district"
                  value={selectedDistrictId}
                  onChange={(e) => setSelectedDistrictId(e.target.value)}
                  disabled={availableDistricts.length === 0}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--nx-canvas)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] disabled:opacity-50"
                >
                  {availableDistricts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4. Desa / Kelurahan */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--nx-ink)]">
                    4. {isAr ? 'القرية / المجمع' : 'Desa / Kelurahan'}
                  </label>
                  {isLoadingVillages && (
                    <span className="text-[10px] text-[var(--nx-ink)] flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> Memuat...
                    </span>
                  )}
                </div>
                <select
                  data-testid="select-village"
                  value={selectedVillageId}
                  onChange={(e) => setSelectedVillageId(e.target.value)}
                  disabled={availableVillages.length === 0}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--nx-canvas)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] disabled:opacity-50"
                >
                  {availableVillages.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  data-testid="btn-apply-manual"
                  onClick={handleApplyManual}
                  className="w-full py-2.5 px-4 rounded-full bg-[var(--nx-surface-inverse)] text-[var(--nx-text-inverse)] text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform shadow-md cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isAr ? 'تثبيت وحفظ هذا الموقع' : 'Simpan & Terapkan Lokasi'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: CAMPUS PRESETS */}
          {activeTab === 'presets' && (
            <div className="space-y-2.5 animate-fade-in" data-testid="content-tab-presets">
              <p className="text-xs text-[var(--nx-ink)]">
                {isAr
                  ? 'مقرات ومراكز معهد التبيان الإسلامي والمدن الرئيسية في إندونيسيا:'
                  : 'Pilih preset lokasi resmi kampus Ponpes At Tibyan atau kota-kota acuan nasional:'}
              </p>

              {LOCATION_PRESETS.map((preset) => {
                const isActive =
                  Math.abs(store.latitude - preset.latitude) < 0.001 &&
                  Math.abs(store.longitude - preset.longitude) < 0.001;

                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`preset-btn-${preset.id}`}
                    onClick={() => {
                      store.applyPreset(preset);
                      onClose();
                    }}
                    className={cn(
                      'w-full text-start p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 active:scale-[0.98] cursor-pointer text-[var(--nx-ink)]',
                      isActive
                        ? 'bg-[var(--nx-surface)] border-2 border-[var(--nx-ink)]'
                        : 'bg-[var(--nx-canvas)] border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold">
                          {isAr ? preset.nameAr : preset.nameId}
                        </span>
                        {preset.id === 'tibyan_ikhwan' && (
                          <span className="text-[11px] text-[var(--nx-ink)] font-semibold">
                            • Pusat
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--nx-ink)] truncate mt-0.5">
                        {isAr ? preset.descriptionAr : preset.descriptionId}
                      </p>
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-[var(--nx-ink)] nx-tabular">
                        {preset.timezoneLabel}
                      </span>
                      {isActive && <Check className="w-4 h-4 text-[var(--nx-ink)]" />}
                    </div>
                  </button>
                );
              })}

              {/* Reset to Default Button */}
              <div className="pt-2">
                <button
                  type="button"
                  data-testid="btn-reset-default"
                  onClick={() => {
                    store.resetToTibyanDefault('IKHWAN');
                    onClose();
                  }}
                  className="w-full py-2.5 px-4 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:opacity-80 text-xs font-medium inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إعادة ضبط إلى المقر الرئيسي الافتراضي' : 'Kembalikan ke Default At Tibyan Ikhwan'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
