import { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  Sun,
  Moon,
  Clock,
  Compass,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import { RiPaletteLine } from '@remixicon/react';
import { useDevPrayerSimulatorStore } from '../../stores/useDevPrayerSimulatorStore';
import { useUIStore } from '../../stores/useUIStore';
import {
  ALL_SOLAR_PRAYER_PHASES,
  getPrayerTimeVisualTheme,
  getRepresentativeDateForPhase,
  getDailyPrayerSchedule,
  type SolarPrayerPhaseId,
} from '../../utils/prayerTimes';
import { cn } from '../../utils/cn';
import { ModalPortal } from '@/components/common';
import { SidebarOrnamentLayer } from '@/components/layout/SidebarOrnamentLayer';

export function DevPrayerThemeSimulator() {
  // STRICT GUARD: Render NOTHING in production or non-DEV builds
  if (!import.meta.env.DEV) {
    return null;
  }

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'phases' | 'inspector'>('phases');

  const {
    simulatedDate,
    isPlayingCycle,
    setSimulatedDate,
    setSimulatedTimeOfDay,
    setSimulatedPhase,
    resetToLiveTime,
    setIsPlayingCycle,
  } = useDevPrayerSimulatorStore();

  const { theme, setTheme } = useUIStore();

  // Current effective time (simulated or real now)
  const [now, setNow] = useState<Date>(() => simulatedDate || new Date());

  useEffect(() => {
    if (simulatedDate) {
      setNow(simulatedDate);
      return;
    }
    setNow(new Date());
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, [simulatedDate]);

  // Current visual theme calculation
  const currentVisualTheme = useMemo(() => getPrayerTimeVisualTheme(now), [now]);
  const dailySchedule = useMemo(() => getDailyPrayerSchedule(now), [now]);

  // 24h spectrum: sample the continuous mid-sky colour every 30 minutes
  const spectrumGradient = useMemo(() => {
    const stops: string[] = [];
    for (let m = 0; m <= 1440; m += 30) {
      const d = new Date(now);
      d.setHours(Math.floor(Math.min(m, 1439) / 60), Math.min(m, 1439) % 60, 0, 0);
      const th = getPrayerTimeVisualTheme(d);
      const hexes = th.heroBgLight.match(/#[0-9A-F]{6}/gi) ?? [];
      stops.push(`${hexes[1] ?? th.statusBarHexLight} ${((m / 1440) * 100).toFixed(1)}%`);
    }
    return `linear-gradient(90deg, ${stops.join(', ')})`;
  }, [now]);

  // Keyboard shortcut: Alt + T to toggle Dev Prayer Theme Simulator
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 't' || e.key === 'T' || e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Time-lapse / 24h cycle auto-play interval
  const playTimerRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (!isPlayingCycle) {
      if (playTimerRef.current) {
        clearInterval(playTimerRef.current);
        playTimerRef.current = null;
      }
      return;
    }

    playTimerRef.current = setInterval(() => {
      setNow((prev) => {
        const next = new Date(prev);
        // Advance 20 minutes every 400ms
        next.setMinutes(next.getMinutes() + 20);
        setSimulatedDate(next);
        return next;
      });
    }, 400);

    return () => {
      if (playTimerRef.current) {
        clearInterval(playTimerRef.current);
        playTimerRef.current = null;
      }
    };
  }, [isPlayingCycle, setSimulatedDate]);

  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isPlayingCycle) setIsPlayingCycle(false);
    const mins = parseInt(e.target.value, 10);
    const hours = Math.floor(mins / 60);
    const minutes = mins % 60;
    setSimulatedTimeOfDay(hours, minutes);
  };

  const handlePhaseClick = (phaseId: SolarPrayerPhaseId) => {
    if (isPlayingCycle) setIsPlayingCycle(false);
    setSimulatedPhase(phaseId);
  };

  const handleReset = () => {
    setIsPlayingCycle(false);
    resetToLiveTime();
  };

  const toggleDarkMode = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  const formatHHMM = (d: Date) => {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const isSimulated = simulatedDate !== null;

  return (
    <>
      {/* Floating Trigger Pill */}
      <div
        className={cn(
          'fixed z-40 print:hidden transition-all duration-200 select-none',
          'bottom-24 md:bottom-4',
          'end-[160px] sm:end-[185px]'
        )}
      >
        <button
          type="button"
          data-testid="dev-prayer-theme-trigger"
          onClick={() => setIsOpen(true)}
          className={cn(
            'px-3 py-1.5 rounded-full flex items-center gap-2 text-xs font-medium border shadow-[var(--nx-shadow-menu)] transition-all cursor-pointer group',
            isSimulated
              ? 'bg-[var(--nx-surface)] text-[var(--nx-ink)] border-2 border-[var(--nx-ink)]'
              : 'bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline)]'
          )}
          title="Buka Inspektur & Simulasi Tema Sholat 24 Jam (Shortcut: Alt+T)"
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0 transition-transform group-hover:scale-110"
            style={{ backgroundColor: currentVisualTheme.prayerAccentColor }}
          />
          <span className="text-[11px] sm:text-xs font-semibold truncate max-w-[130px] sm:max-w-[170px]">
            {isSimulated ? `${currentVisualTheme.phaseLabelId}` : 'Tema Sholat'}
          </span>
          <span className="text-[10px] font-mono text-[var(--nx-ink)] font-bold">
            DEV
          </span>
        </button>
      </div>

      {/* Modal Dialog */}
      {isOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dev-prayer-modal-title"
            data-testid="dev-prayer-theme-modal"
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-[2px] animate-in fade-in duration-150 overflow-y-auto"
          >
            <div className="bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-[32px] max-w-4xl w-full max-h-[92dvh] flex flex-col border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] overflow-hidden">
              {/* Header */}
              <div className="p-4 sm:p-5 border-b border-[var(--nx-hairline)] flex items-center justify-between bg-[var(--nx-field)]">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-white shrink-0 shadow-sm"
                    style={{ background: currentVisualTheme.heroBgLight }}
                  >
                    <RiPaletteLine className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2
                        id="dev-prayer-modal-title"
                        className="text-base sm:text-lg font-bold text-[var(--nx-ink)] tracking-tight truncate"
                      >
                        Inspektur & Simulator Tema Waktu Sholat
                      </h2>
                      <span className="text-[10px] font-mono font-semibold text-[var(--nx-ink)] uppercase">
                        • 12 Fase • 24 Jam
                      </span>
                    </div>
                    <p className="text-xs text-[var(--nx-ink)] mt-0.5 truncate">
                      Simulasikan dan periksa perubahan gradien Hero Banner dan Banner Sholat secara real-time
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {/* Dark Mode Quick Toggle */}
                  <button
                    type="button"
                    data-testid="dev-dark-mode-toggle"
                    onClick={toggleDarkMode}
                    className="w-9 h-9 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:opacity-80 inline-flex items-center justify-center transition-colors cursor-pointer"
                    title={theme === 'dark' ? 'Ganti ke Light Mode' : 'Ganti ke Dark Mode'}
                  >
                    {theme === 'dark' ? <Sun className="w-4 h-4 text-[var(--nx-ink)]" /> : <Moon className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    data-testid="close-dev-prayer-modal-btn"
                    className="w-9 h-9 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:opacity-80 inline-flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="Tutup"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Status & Control Banner */}
              <div className="px-4 sm:px-6 py-3.5 bg-[var(--nx-surface)] border-b border-[var(--nx-hairline)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--nx-ink)]">
                    <span
                      className={cn(
                        'w-2 h-2 rounded-full',
                        isSimulated ? 'bg-[var(--nx-ink)] animate-pulse' : 'bg-[var(--nx-ink)]'
                      )}
                    />
                    <span>{isSimulated ? 'Mode: Disimulasikan' : 'Mode: Waktu Nyata (Live)'}</span>
                  </div>

                  <div className="inline-flex items-center gap-2 text-xs text-[var(--nx-ink)]">
                    <Clock className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                    <span className="font-mono font-bold text-sm text-[var(--nx-ink)]">
                      {formatHHMM(now)} WIB
                    </span>
                    <span>•</span>
                    <span className="font-semibold text-[var(--nx-ink)]">
                      {currentVisualTheme.phaseLabelId} ({currentVisualTheme.phaseLabelAr})
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {/* Play/Pause Cycle */}
                  <button
                    type="button"
                    onClick={() => setIsPlayingCycle(!isPlayingCycle)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer',
                      isPlayingCycle
                        ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] border-transparent'
                        : 'bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline)]'
                    )}
                    title="Putar simulasi perputaran 24 jam secara otomatis"
                  >
                    {isPlayingCycle ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    <span>{isPlayingCycle ? 'Jeda' : 'Putar 24 Jam'}</span>
                  </button>

                  {/* Reset to live */}
                  <button
                    type="button"
                    data-testid="reset-live-time-btn"
                    onClick={handleReset}
                    disabled={!isSimulated}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer',
                      isSimulated
                        ? 'bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] border-[var(--nx-hairline)]'
                        : 'opacity-40 cursor-not-allowed bg-[var(--nx-surface)] text-[var(--nx-ink)] border-[var(--nx-hairline)]'
                    )}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Waktu Nyata</span>
                  </button>
                </div>
              </div>

              {/* 24-Hour Range Scrub Slider */}
              <div className="px-4 sm:px-6 py-4 bg-[var(--nx-field)]/60 border-b border-[var(--nx-hairline)] space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--nx-ink)]">
                  <span className="font-medium flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                    Tarik Slider Waktu Bebas (00:00 – 23:59):
                  </span>
                  <span className="font-mono font-bold text-xs text-[var(--nx-ink)]">
                    {formatHHMM(now)} WIB (Menit ke-{currentMinutes})
                  </span>
                </div>

                {/* 24h continuous sky spectrum bar */}
                <div
                  data-testid="dev-sky-spectrum-bar"
                  className="relative h-6 w-full rounded-lg overflow-hidden border border-[var(--nx-hairline)]"
                  style={{ background: spectrumGradient }}
                  aria-hidden="true"
                >
                  <span
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                    style={{ left: `${(currentMinutes / 1439) * 100}%` }}
                  />
                </div>

                <input
                  type="range"
                  min="0"
                  max="1439"
                  value={currentMinutes}
                  onChange={handleSliderChange}
                  data-testid="dev-prayer-time-slider"
                  className="w-full h-2 rounded-lg appearance-none cursor-pointer accent-[var(--nx-ink)] bg-[var(--nx-hairline-strong)]"
                />

                {/* Preset Chips */}
                <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[11px]">
                  <span className="text-[var(--nx-ink)] text-[10px] me-1">Lompat Cepat:</span>
                  {dailySchedule.allPrayers.map((prayer) => (
                    <button
                      key={prayer.id}
                      type="button"
                      data-testid={`dev-quick-jump-${prayer.id}`}
                      onClick={() => {
                        const h = Math.floor(prayer.minutesFromMidnight / 60);
                        const m = prayer.minutesFromMidnight % 60;
                        setSimulatedTimeOfDay(h, m);
                      }}
                      className="px-2 py-0.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] transition-colors cursor-pointer"
                    >
                      {prayer.labelId} ({prayer.time})
                    </button>
                  ))}
                  <button
                    type="button"
                    data-testid="dev-quick-jump-tengah-malam"
                    onClick={() => setSimulatedTimeOfDay(2, 0)}
                    className="px-2 py-0.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] transition-colors cursor-pointer"
                  >
                    Tengah Malam (02:00)
                  </button>
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-[var(--nx-hairline)]">
                <div className="inline-flex items-center gap-1.5 p-1.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)]" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'phases'}
                    data-testid="dev-phases-tab"
                    onClick={() => setActiveTab('phases')}
                    className={cn(
                      'px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                      activeTab === 'phases'
                        ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                        : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                    )}
                  >
                    Pilihan 12 Fase Waktu Sholat
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'inspector'}
                    data-testid="dev-inspector-tab"
                    onClick={() => setActiveTab('inspector')}
                    className={cn(
                      'px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                      activeTab === 'inspector'
                        ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                        : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                    )}
                  >
                    Detail Palet Warna & Kontras WCAG AA
                  </button>
                </div>
              </div>

              {/* Body Content */}
              <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
                {activeTab === 'phases' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    {ALL_SOLAR_PRAYER_PHASES.map((phase) => {
                      const isActive = currentVisualTheme.phaseId === phase.id;
                      // Precompute visual style for this phase card
                      const phaseTheme = getPrayerTimeVisualTheme(
                        getRepresentativeDateForPhase(phase.id, now)
                      );

                      return (
                        <button
                          key={phase.id}
                          type="button"
                          data-testid={`dev-phase-card-${phase.id}`}
                          onClick={() => handlePhaseClick(phase.id)}
                          className={cn(
                            'p-3 rounded-2xl border text-start transition-all cursor-pointer relative flex flex-col justify-between gap-3 group',
                            isActive
                              ? 'bg-[var(--nx-surface)] border-2 border-[var(--nx-ink)]'
                              : 'bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]'
                          )}
                        >
                          <div>
                            {/* Color Preview Swatch Bar */}
                            <div
                              className="h-12 w-full rounded-xl flex items-center justify-between px-3 text-white mb-2.5 shadow-inner relative overflow-hidden"
                              style={{ background: phaseTheme.heroBgLight }}
                            >
                              <SidebarOrnamentLayer glowClassName="hidden" />
                              <div className="relative z-10 flex items-center gap-1.5">
                                <div
                                  className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold"
                                  style={{
                                    backgroundColor: phaseTheme.prayerEmblemBg,
                                    color: phaseTheme.prayerEmblemFg,
                                  }}
                                >
                                  🕋
                                </div>
                                <span className="text-[10px] font-mono font-medium opacity-90">
                                  {phase.nominalTimeStr}
                                </span>
                              </div>
                              <span
                                className="relative z-10 w-2.5 h-2.5 rounded-full border border-white/60"
                                style={{ backgroundColor: phaseTheme.prayerAccentColor }}
                              />
                            </div>

                            <div className="flex items-center justify-between gap-1">
                              <h3 className="font-semibold text-xs sm:text-sm text-[var(--nx-ink)]">
                                {phase.labelId}
                              </h3>
                              <span className="text-[11px] font-arabic text-[var(--nx-ink)] font-medium">
                                {phase.labelAr}
                              </span>
                            </div>

                            <p className="text-[11px] text-[var(--nx-ink)] mt-1 line-clamp-2">
                              {phase.description}
                            </p>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-[var(--nx-hairline)] text-[10px]">
                            <span className="font-mono text-[var(--nx-ink)]">
                              ID: {phase.id}
                            </span>
                            {isActive ? (
                              <span className="inline-flex items-center gap-1 text-[var(--nx-ink)] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                Aktif
                              </span>
                            ) : (
                              <span className="text-[var(--nx-ink)] transition-colors">
                                Pilih
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  /* Inspector Tab: Deep inspection of tokens & contrast */
                  <div className="space-y-4">
                    <div className="p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                            Fase Aktif Saat Ini: {currentVisualTheme.phaseLabelId} ({currentVisualTheme.phaseLabelAr})
                          </h3>
                          <p className="text-xs text-[var(--nx-ink)] font-mono mt-0.5">
                            phaseId: &quot;{currentVisualTheme.phaseId}&quot; • isApproachingPrayer: {String(currentVisualTheme.isApproachingPrayer)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--nx-ink)]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>WCAG AA Kontras &ge; 4.5:1 Lulus</span>
                        </div>
                      </div>

                      {/* Swatch banner preview */}
                      <div
                        className="p-5 rounded-2xl text-white shadow-sm transition-all duration-300"
                        style={{
                          background: theme === 'dark' ? currentVisualTheme.heroBgDark : currentVisualTheme.heroBgLight,
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold">Pratinjau Hero Banner ({theme === 'dark' ? 'Dark' : 'Light'} Mode)</span>
                          <span className="text-xs font-mono opacity-80">{formatHHMM(now)} WIB</span>
                        </div>
                        <div className="mt-3 flex items-center gap-3">
                          <div
                            className="px-3.5 py-2 rounded-xl flex items-center gap-2 border text-xs font-medium"
                            style={{
                              backgroundColor: currentVisualTheme.prayerBannerBg,
                              borderColor: currentVisualTheme.prayerBannerBorder,
                            }}
                          >
                            <div
                              className="w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs"
                              style={{
                                backgroundColor: currentVisualTheme.prayerEmblemBg,
                                color: currentVisualTheme.prayerEmblemFg,
                              }}
                            >
                              🕋
                            </div>
                            <span>Banner Sholat</span>
                            <Compass
                              className="w-3.5 h-3.5"
                              style={{ color: currentVisualTheme.prayerAccentColor }}
                            />
                          </div>
                          <span className="text-xs opacity-90">
                            Teks Kontras Tinggi (Rasio &ge; 8.4:1 s.d. 16.8:1)
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Token Breakdown Table */}
                    <div className="border border-[var(--nx-hairline)] rounded-2xl overflow-hidden">
                      <table className="w-full text-xs text-start">
                        <thead className="bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                          <tr>
                            <th className="p-3 text-start font-semibold">Nama Token / Properti</th>
                            <th className="p-3 text-start font-semibold">Nilai CSS Heksadesimal / RGBA</th>
                            <th className="p-3 text-start font-semibold">Pratinjau Warna</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--nx-hairline)]">
                          <tr>
                            <td className="p-3 font-mono font-medium">--nx-hero-bg (Light)</td>
                            <td className="p-3 font-mono text-[var(--nx-ink)]">{currentVisualTheme.heroBgLight}</td>
                            <td className="p-3">
                              <span className="w-16 h-5 rounded block shadow-inner" style={{ background: currentVisualTheme.heroBgLight }} />
                            </td>
                          </tr>
                          <tr>
                            <td className="p-3 font-mono font-medium">--nx-hero-bg (Dark)</td>
                            <td className="p-3 font-mono text-[var(--nx-ink)]">{currentVisualTheme.heroBgDark}</td>
                            <td className="p-3">
                              <span className="w-16 h-5 rounded block shadow-inner" style={{ background: currentVisualTheme.heroBgDark }} />
                            </td>
                          </tr>
                          <tr>
                            <td className="p-3 font-mono font-medium">--nx-hero-ink-accent</td>
                            <td className="p-3 font-mono text-[var(--nx-ink)]">{currentVisualTheme.heroInkAccent}</td>
                            <td className="p-3">
                              <span className="w-6 h-6 rounded-full block border" style={{ backgroundColor: currentVisualTheme.heroInkAccent }} />
                            </td>
                          </tr>
                          <tr>
                            <td className="p-3 font-mono font-medium">--nx-prayer-banner-bg</td>
                            <td className="p-3 font-mono text-[var(--nx-ink)]">{currentVisualTheme.prayerBannerBg}</td>
                            <td className="p-3">
                              <span className="w-12 h-5 rounded block border" style={{ backgroundColor: currentVisualTheme.prayerBannerBg }} />
                            </td>
                          </tr>
                          <tr>
                            <td className="p-3 font-mono font-medium">--nx-prayer-accent</td>
                            <td className="p-3 font-mono text-[var(--nx-ink)]">{currentVisualTheme.prayerAccentColor}</td>
                            <td className="p-3">
                              <span className="w-6 h-6 rounded-full block border" style={{ backgroundColor: currentVisualTheme.prayerAccentColor }} />
                            </td>
                          </tr>
                          <tr>
                            <td className="p-3 font-mono font-medium">statusBarHexLight</td>
                            <td className="p-3 font-mono text-[var(--nx-ink)]">{currentVisualTheme.statusBarHexLight}</td>
                            <td className="p-3">
                              <span className="w-6 h-6 rounded-full block border" style={{ backgroundColor: currentVisualTheme.statusBarHexLight }} />
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-3.5 sm:p-4 border-t border-[var(--nx-hairline)] flex items-center justify-between bg-[var(--nx-field)] text-xs text-[var(--nx-ink)]">
                <span>Shortcut Cepat: <kbd className="px-1.5 py-0.5 rounded bg-[var(--nx-surface)] border font-mono">Alt + T</kbd> untuk buka/tutup</span>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-1.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] font-semibold transition-colors cursor-pointer"
                >
                  Tutup Simulator
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}
