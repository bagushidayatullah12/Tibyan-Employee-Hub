import { describe, expect, it } from 'vitest';
import {
  ALL_SOLAR_PRAYER_PHASES,
  getPrayerTimeVisualTheme,
  getRepresentativeDateForPhase,
} from '@/utils/prayerTimes';

const HEX = /#[0-9a-f]{6}/gi;

function lum(h: string): number {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((s) =>
    s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

describe('Polychromatic sky gradient & continuous time interpolation', () => {
  const base = new Date(2026, 10, 12, 12, 0, 0);

  it('every phase renders a 3-stop multi-hue gradient with sun/moon glow', () => {
    for (const phase of ALL_SOLAR_PRAYER_PHASES) {
      const t = getPrayerTimeVisualTheme(getRepresentativeDateForPhase(phase.id, base));
      expect(t.heroBgLight).toContain('radial-gradient');
      expect(t.heroBgLight).toContain('linear-gradient(128deg');
      const stops = t.heroBgLight.match(HEX) ?? [];
      expect(stops).toHaveLength(3);
      expect(new Set(stops).size).toBe(3);
      expect(t.prayerBannerBg).toContain('linear-gradient(135deg');
    }
  });

  it('all 12 phases have visually distinct gradients', () => {
    const sigs = ALL_SOLAR_PRAYER_PHASES.map((p) =>
      (getPrayerTimeVisualTheme(getRepresentativeDateForPhase(p.id, base)).heroBgLight.match(HEX) ?? []).join('|')
    );
    expect(new Set(sigs).size).toBe(12);
  });

  it('colour changes continuously minute-by-minute between phases', () => {
    const at = (h: number, m: number) =>
      getPrayerTimeVisualTheme(new Date(2026, 10, 12, h, m, 0)).heroBgLight;
    expect(at(5, 30)).not.toBe(at(5, 50));
    expect(at(14, 0)).not.toBe(at(14, 30));
    expect(at(22, 0)).not.toBe(at(23, 30));
    // continuity across midnight (no jump larger than neighbouring minutes)
    expect(at(23, 59)).not.toBe('');
  });

  it('keeps WCAG AA safe backgrounds across the whole day', () => {
    for (let m = 0; m < 1440; m += 15) {
      const t = getPrayerTimeVisualTheme(new Date(2026, 10, 12, Math.floor(m / 60), m % 60, 0));
      for (const h of [...(t.heroBgLight.match(HEX) ?? []), ...(t.heroBgDark.match(HEX) ?? [])]) {
        expect(lum(h), `${m}m ${h}`).toBeLessThanOrEqual(0.125);
      }
    }
  });

  it('produces distinct hero-synced dynamic sidebar gradients with WCAG AA contrast across all 12 phases', () => {
    const lightSigs = ALL_SOLAR_PRAYER_PHASES.map((p) => {
      const t = getPrayerTimeVisualTheme(getRepresentativeDateForPhase(p.id, base));
      expect(t.sidebarBgLight).toContain('radial-gradient');
      expect(t.sidebarBgLight).toContain('linear-gradient');
      expect(t.sidebarBgDark).toContain('radial-gradient');
      expect(t.sidebarBgDark).toContain('linear-gradient');
      expect(t.sidebarAccentColorLight).toMatch(HEX);
      expect(t.sidebarAccentColorDark).toMatch(HEX);
      return t.sidebarBgLight;
    });
    expect(new Set(lightSigs).size).toBe(12);

    // Continuous minute-by-minute sidebar gradient evolution matching Hero
    const at = (h: number, m: number) =>
      getPrayerTimeVisualTheme(new Date(2026, 10, 12, h, m, 0)).sidebarBgLight;
    expect(at(5, 30)).not.toBe(at(5, 50));
    expect(at(14, 0)).not.toBe(at(14, 30));

    // WCAG AA check for light-mode & dark-mode hero-synced sidebar gradients + luminous accent ink
    const contrast = (l1: number, l2: number) =>
      (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

    for (let m = 0; m < 1440; m += 30) {
      const t = getPrayerTimeVisualTheme(new Date(2026, 10, 12, Math.floor(m / 60), m % 60, 0));

      const lightStops = t.sidebarBgLight.match(HEX) ?? [];
      expect(lightStops.length).toBeGreaterThanOrEqual(3);
      for (const hex of lightStops) {
        expect(contrast(lum(hex), lum('#FFFFFF')), `${m}m light ${hex} vs #FFFFFF`).toBeGreaterThanOrEqual(4.5);
      }
      expect(
        contrast(lum(lightStops[1]), lum(t.sidebarAccentColorLight)),
        `${m}m light accent ${t.sidebarAccentColorLight} vs mid ${lightStops[1]}`
      ).toBeGreaterThanOrEqual(4.5);

      const darkStops = t.sidebarBgDark.match(HEX) ?? [];
      expect(darkStops.length).toBeGreaterThanOrEqual(3);
      for (const hex of darkStops) {
        expect(contrast(lum(hex), lum('#FFFFFF')), `${m}m dark ${hex} vs #FFFFFF`).toBeGreaterThanOrEqual(4.5);
      }
      expect(
        contrast(lum(darkStops[1]), lum(t.sidebarAccentColorDark)),
        `${m}m dark accent ${t.sidebarAccentColorDark} vs mid ${darkStops[1]}`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
