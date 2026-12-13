import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

function extractCssBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`, 'm'));
  if (!match) {
    throw new Error(`CSS block not found for selector: ${selector}`);
  }
  return match[1];
}

function parseCssVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const regex = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(block)) !== null) {
    vars[m[1].trim()] = m[2].trim();
  }
  return vars;
}

type Rgb = [number, number, number];

function parseColor(value: string): { rgb: Rgb; alpha: number } {
  const hexMatch = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((c) => c + c)
        .join('');
    }
    const n = parseInt(hex, 16);
    return {
      rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255],
      alpha: 1,
    };
  }

  const rgbaMatch = value.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i
  );
  if (rgbaMatch) {
    return {
      rgb: [Number(rgbaMatch[1]), Number(rgbaMatch[2]), Number(rgbaMatch[3])],
      alpha: rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1,
    };
  }

  throw new Error(`Unsupported color format in token test: ${value}`);
}

function compositeOver(fgValue: string, bgRgb: Rgb): Rgb {
  const { rgb, alpha } = parseColor(fgValue);
  return [
    rgb[0] * alpha + bgRgb[0] * (1 - alpha),
    rgb[1] * alpha + bgRgb[1] * (1 - alpha),
    rgb[2] * alpha + bgRgb[2] * (1 - alpha),
  ];
}

function relativeLuminance([r, g, b]: Rgb): number {
  const [rs, gs, bs] = [r, g, b].map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function contrastRatio(fgRgb: Rgb, bgRgb: Rgb): number {
  const l1 = relativeLuminance(fgRgb);
  const l2 = relativeLuminance(bgRgb);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractGradientHexStops(gradient: string): string[] {
  return gradient.match(/#[0-9a-f]{6}/gi) ?? [];
}

describe('NX Design System Tokens, Contrast, Themes & Self-Hosted Fonts', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const indexCss = fs.readFileSync(path.resolve(rootDir, 'src/index.css'), 'utf-8');
  const tailwindConfig = fs.readFileSync(path.resolve(rootDir, 'tailwind.config.js'), 'utf-8');
  const fontsCss = fs.readFileSync(path.resolve(rootDir, 'src/styles/fonts.css'), 'utf-8');
  const mainTsx = fs.readFileSync(path.resolve(rootDir, 'src/main.tsx'), 'utf-8');
  const swJs = fs.readFileSync(path.resolve(rootDir, 'public/sw.js'), 'utf-8');

  const rootBlock = extractCssBlock(indexCss, ':root');
  const darkBlock = extractCssBlock(indexCss, '.dark');
  const rootVars = parseCssVars(rootBlock);
  const darkBaseVars = { ...rootVars, ...parseCssVars(darkBlock) };

  const darkThemeNames = ['emerald', 'midnight', 'charcoal', 'espresso', 'amethyst'] as const;

  it('defines all required --nx-* design tokens in :root and dark overrides in .dark', () => {
    const requiredRootTokens = [
      '--nx-canvas',
      '--nx-surface',
      '--nx-field',
      '--nx-surface-soft',
      '--nx-surface-pressed',
      '--nx-ink',
      '--nx-on-ink',
      '--nx-text',
      '--nx-text-2',
      '--nx-text-3',
      '--nx-hairline',
      '--nx-hairline-strong',
      '--nx-disabled-bg',
      '--nx-disabled-text',
      '--nx-gold',
      '--nx-gold-2',
      '--nx-gold-soft',
      '--nx-gold-wash',
      '--nx-gold-ink',
      '--nx-brand',
      '--nx-brand-hover',
      '--nx-brand-pressed',
      '--nx-brand-soft',
      '--nx-focus',
      '--nx-success',
      '--nx-success-bg',
      '--nx-warning',
      '--nx-warning-bg',
      '--nx-danger',
      '--nx-danger-bg',
      '--nx-info',
      '--nx-info-bg',
      '--nx-hero-bg',
      '--nx-hero-text',
      '--nx-hero-glass',
      '--nx-hero-divider',
      '--nx-wash-gold',
      '--nx-wash-gold-strong',
      '--nx-highlight-card',
      '--nx-r-xs',
      '--nx-r-sm',
      '--nx-r-md',
      '--nx-r-lg',
      '--nx-r-xl',
      '--nx-r-2xl',
      '--nx-r-sheet',
      '--nx-r-hero',
      '--nx-r-pill',
      '--nx-shadow-float',
      '--nx-shadow-menu',
      '--nx-ease',
      '--nx-dur-fast',
      '--nx-dur',
      '--nx-dur-sheet',
      '--nx-font-display',
      '--nx-font-body',
      '--nx-font-arabic',
    ];

    for (const token of requiredRootTokens) {
      expect(rootVars[token], `Missing ${token} in :root`).toBeDefined();
    }

    const requiredDarkOverrides = [
      '--nx-canvas',
      '--nx-surface',
      '--nx-field',
      '--nx-surface-pressed',
      '--nx-ink',
      '--nx-on-ink',
      '--nx-text',
      '--nx-text-2',
      '--nx-text-3',
      '--nx-disabled-bg',
      '--nx-disabled-text',
      '--nx-gold-ink',
      '--nx-brand',
      '--nx-success',
      '--nx-warning',
      '--nx-danger',
      '--nx-info',
      '--nx-hero-bg',
      '--nx-shadow-float',
      '--nx-shadow-menu',
    ];

    const darkOnlyVars = parseCssVars(darkBlock);
    for (const token of requiredDarkOverrides) {
      expect(darkOnlyVars[token], `Missing ${token} in .dark`).toBeDefined();
    }
  });

  it('preserves all 5 dark theme variants under --nx-* without inset shadows', () => {
    for (const theme of darkThemeNames) {
      const selector = `.dark[data-dark-theme="${theme}"]`;
      const block = extractCssBlock(indexCss, selector);
      const themeVars = parseCssVars(block);

      expect(themeVars['--nx-canvas']).toBeDefined();
      expect(themeVars['--nx-surface']).toBeDefined();
      expect(themeVars['--nx-field']).toBeDefined();
      expect(themeVars['--nx-brand']).toBeDefined();
      expect(themeVars['--nx-hero-bg']).toBeDefined();
      expect(block).not.toContain('inset ');
    }
  });

  it('neutralizes neumorphic shadow tokens and prevents F-2 double modal shadows', () => {
    expect(rootVars['--neuo-bg']).toBe('var(--nx-canvas)');
    expect(rootVars['--neuo-surface']).toBe('var(--nx-surface)');
    expect(rootVars['--neuo-well']).toBe('var(--nx-field)');
    expect(rootVars['--neuo-shadow-dark']).toBe('transparent');
    expect(rootVars['--neuo-shadow-light']).toBe('transparent');
    expect(rootVars['--neuo-shadow-xl-dark']).toBe('var(--nx-shadow-menu)');
    expect(rootVars['--neuo-shadow-xl-light']).toBe('0 0 0 transparent');
    expect(rootVars['--neuo-hero-shadow']).toBe('none');
    expect(rootVars['--nm-shadow-dialog']).toBe('var(--nx-shadow-menu)');
    expect(rootVars['--min-shadow-dialog']).toBe('var(--nx-shadow-menu)');

    const darkOnlyVars = parseCssVars(darkBlock);
    expect(darkOnlyVars['--neuo-shadow-dark']).toBe('transparent');
    expect(darkOnlyVars['--neuo-shadow-light']).toBe('transparent');
    expect(darkOnlyVars['--neuo-shadow-xl-dark']).toBe('var(--nx-shadow-menu)');
    expect(darkOnlyVars['--neuo-shadow-xl-light']).toBe('0 0 0 transparent');
    expect(darkOnlyVars['--neuo-hero-shadow']).toBe('none');
  });

  it('removes #E6EBE6 canvas hex from token blocks and tailwind config', () => {
    expect(rootBlock.toUpperCase()).not.toContain('E6EBE6');
    expect(darkBlock.toUpperCase()).not.toContain('E6EBE6');
    expect(tailwindConfig.toUpperCase()).not.toContain('E6EBE6');
  });

  it('keeps official 6-color Tibyan baseline palette intact in CSS and Tailwind', () => {
    const palette = ['#06141B', '#11212D', '#253745', '#4A5C6A', '#9BA8AB', '#CCD0CF'];
    for (const hex of palette) {
      expect(indexCss.toUpperCase()).toContain(hex.toUpperCase());
      expect(tailwindConfig.toUpperCase()).toContain(hex.toUpperCase());
    }
  });

  it('meets WCAG AA (>= 4.5:1) contrast across light mode, default dark mode, and all 5 dark themes', () => {
    const modes: Array<{ name: string; vars: Record<string, string>; isDark: boolean }> = [
      { name: 'light', vars: rootVars, isDark: false },
      { name: 'dark', vars: darkBaseVars, isDark: true },
      ...darkThemeNames.map((theme) => ({
        name: `dark:${theme}`,
        vars: {
          ...darkBaseVars,
          ...parseCssVars(extractCssBlock(indexCss, `.dark[data-dark-theme="${theme}"]`)),
        },
        isDark: true,
      })),
    ];

    for (const mode of modes) {
      const v = mode.vars;
      const canvasRgb = parseColor(v['--nx-canvas']).rgb;
      const surfaceRgb = parseColor(v['--nx-surface']).rgb;
      const fieldRgb = parseColor(v['--nx-field']).rgb;
      const pressedRgb = parseColor(v['--nx-surface-pressed']).rgb;
      const textRgb = parseColor(v['--nx-text']).rgb;
      const text2Rgb = parseColor(v['--nx-text-2']).rgb;
      const text3Rgb = parseColor(v['--nx-text-3']).rgb;
      const inkRgb = parseColor(v['--nx-ink']).rgb;
      const onInkRgb = parseColor(v['--nx-on-ink']).rgb;
      const goldRgb = parseColor(v['--nx-gold']).rgb;
      const goldInkRgb = parseColor(v['--nx-gold-ink']).rgb;
      const disabledBgRgb = parseColor(v['--nx-disabled-bg']).rgb;
      const disabledTextRgb = parseColor(v['--nx-disabled-text']).rgb;
      const heroTextRgb = parseColor(v['--nx-hero-text']).rgb;

      expect(contrastRatio(textRgb, canvasRgb), `${mode.name} text/canvas`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textRgb, surfaceRgb), `${mode.name} text/surface`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textRgb, fieldRgb), `${mode.name} text/field`).toBeGreaterThanOrEqual(4.5);

      expect(contrastRatio(text2Rgb, canvasRgb), `${mode.name} text2/canvas`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(text2Rgb, surfaceRgb), `${mode.name} text2/surface`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(text2Rgb, fieldRgb), `${mode.name} text2/field`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(text2Rgb, pressedRgb), `${mode.name} text2/pressed`).toBeGreaterThanOrEqual(4.5);

      expect(contrastRatio(text3Rgb, canvasRgb), `${mode.name} text3/canvas`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(text3Rgb, surfaceRgb), `${mode.name} text3/surface`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(text3Rgb, fieldRgb), `${mode.name} text3/field`).toBeGreaterThanOrEqual(4.5);

      expect(contrastRatio(goldInkRgb, surfaceRgb), `${mode.name} goldInk/surface`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(goldInkRgb, canvasRgb), `${mode.name} goldInk/canvas`).toBeGreaterThanOrEqual(4.5);

      if (!mode.isDark) {
        const goldWashRgb = parseColor(v['--nx-gold-wash']).rgb;
        expect(contrastRatio(goldInkRgb, goldWashRgb), `${mode.name} goldInk/goldWash`).toBeGreaterThanOrEqual(4.5);
      }

      expect(contrastRatio(onInkRgb, inkRgb), `${mode.name} onInk/ink`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(parseColor('#0A0A0A').rgb, goldRgb), `${mode.name} darkInk/goldShape`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(disabledTextRgb, disabledBgRgb), `${mode.name} disabledText/disabledBg`).toBeGreaterThanOrEqual(4.5);

      const heroStops = extractGradientHexStops(v['--nx-hero-bg']);
      expect(heroStops.length).toBeGreaterThanOrEqual(2);
      for (const stopHex of heroStops) {
        const stopRgb = parseColor(stopHex).rgb;
        expect(contrastRatio(heroTextRgb, stopRgb), `${mode.name} heroText/${stopHex}`).toBeGreaterThanOrEqual(4.5);
        const heroSubRgb = compositeOver('rgba(255, 255, 255, 0.85)', stopRgb);
        expect(contrastRatio(heroSubRgb, stopRgb), `${mode.name} heroSub85/${stopHex}`).toBeGreaterThanOrEqual(4.5);
      }

      const statusKeys = ['success', 'warning', 'danger', 'info'] as const;
      for (const status of statusKeys) {
        const fgRgb = parseColor(v[`--nx-${status}`]).rgb;
        const badgeBgRgb = compositeOver(v[`--nx-${status}-bg`], surfaceRgb);
        expect(contrastRatio(fgRgb, badgeBgRgb), `${mode.name} ${status} on badge`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(fgRgb, surfaceRgb), `${mode.name} ${status} on surface`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('registers nx namespace tokens, radii, shadows, and easing in tailwind.config.js', () => {
    expect(tailwindConfig).toContain("canvas: 'var(--nx-canvas)'");
    expect(tailwindConfig).toContain("ink: 'var(--nx-ink)'");
    expect(tailwindConfig).toContain("goldInk: 'var(--nx-gold-ink)'");
    expect(tailwindConfig).toContain("'nx-float': 'var(--nx-shadow-float)'");
    expect(tailwindConfig).toContain("'nx-menu': 'var(--nx-shadow-menu)'");
    expect(tailwindConfig).toContain("'nx-hero': 'var(--nx-r-hero)'");
    expect(tailwindConfig).toContain("'nx-sheet': 'var(--nx-r-sheet)'");
    expect(tailwindConfig).toContain("'nx-pill': 'var(--nx-r-pill)'");
    expect(tailwindConfig).toContain("nx: 'var(--nx-ease)'");
    expect(tailwindConfig).toContain("heading: ['\"Plus Jakarta Sans\"', '\"Cairo\"', 'sans-serif']");
    expect(tailwindConfig).toContain("body: ['\"General Sans\"', '\"Cairo\"', 'sans-serif']");
    expect(tailwindConfig).toContain("mono: ['\"General Sans\"', '\"Cairo\"', 'sans-serif']");
  });

  it('self-hosts Plus Jakarta Sans, General Sans, and Cairo offline and precaches them in sw.js', () => {
    expect(mainTsx).toContain("import './styles/fonts.css'");
    expect(fontsCss).toContain("font-family: 'Plus Jakarta Sans'");
    expect(fontsCss).toContain("font-family: 'General Sans'");
    expect(fontsCss).toContain("font-family: 'Cairo'");
    expect(fontsCss).toContain('font-weight: 300 800');
    expect(fontsCss).toContain('font-display: swap');

    const woffMatches = [...fontsCss.matchAll(/url\(['"]?(\/fonts\/[^'")]+)['"]?\)/g)].map((m) => m[1]);
    expect(woffMatches.length).toBeGreaterThanOrEqual(7);

    expect(swJs).toContain("const CACHE_NAME = 'tibyan-hub-shell-v13'");
    expect(swJs).toContain('/fonts/general-sans-latin-var.woff2');
    expect(swJs).toContain('/fonts/general-sans-latin-ext-var.woff2');
    for (const fontPath of woffMatches) {
      const diskPath = path.join(rootDir, 'public', fontPath.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing font asset on disk: ${diskPath}`).toBe(true);
      const header = fs.readFileSync(diskPath).subarray(0, 4).toString('ascii');
      expect(header, `Invalid WOFF2 magic bytes in ${fontPath}`).toBe('wOF2');
      expect(swJs, `Font ${fontPath} must be precached in STATIC_ASSETS`).toContain(fontPath);
    }
  });

  it('configures typography tokens for Plus Jakarta Sans 700 (heading) and General Sans 400 (body)', () => {
    expect(indexCss).toContain("--nx-font-display:    'Plus Jakarta Sans'");
    expect(indexCss).toContain("--nx-font-heading:    'Plus Jakarta Sans'");
    expect(indexCss).toContain("--nx-font-body:       'General Sans', 'Cairo'");
    expect(indexCss).toContain('--nx-display-weight:  700;');
    expect(indexCss).toContain("font-family: var(--nx-font-heading, var(--nx-font-display));");
  });
});
