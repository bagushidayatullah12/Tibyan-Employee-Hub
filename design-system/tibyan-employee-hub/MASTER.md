# Design System Master File — Tibyan Employee Hub

> **LOGIC:** When building or modifying a specific page, first check `design-system/tibyan-employee-hub/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Tibyan Employee Hub (PWA HRM/HRIS Ponpes At Tibyan)  
**Architecture:** Full Minimalism (Swiss & Functional Enterprise)  
**Stack:** React 19 + TypeScript + Vite + Tailwind CSS + Supabase Boundary  
**Design Dials:** Variance 1/10 (Centered / Minimal) | Motion 2/10 (Subtle & Accessible) | Density 8/10 (Dense / Enterprise Dashboard)  
**Standard Compliance:** WCAG 2.2 AA, Mobile-First PWA, RTL/Arabic Support, Standalone Offline  

---

## 1. Global Rules & Core Principles

1. **Full Minimalism Rule:**  
   - Flat, clean, high-contrast, typography-led.  
   - Functional 1px borders (`border border-min-border`).  
   - **Zero decorative box-shadow** on cards, buttons, or inputs.  
   - **Zero decorative gradients** or glossy glass blurs.  
   - Single approved shadow: `--min-shadow-dialog` for elevated modals, popovers, and mobile floating dock.
2. **Mobile-First Employee, Desktop-First Admin:**  
   - Employee portal: Optimized for 375px–430px mobile viewport with fixed bottom navigation dock and safe-area insets.  
   - Admin command center: Optimized for 1024px–1440px+ with collapsible sidebar, command bar, and dense data tables.
3. **Accessibility (WCAG 2.2 AA):**  
   - Text contrast minimum 4.5:1 against canvas/surface.  
   - Visible focus ring: `focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2`.  
   - Mobile touch targets: minimum 44×44px hit-box with at least 8px spacing between interactive targets.  
   - Full keyboard navigation and screen-reader accessibility (`aria-label`, `aria-expanded`, `role="dialog"`).  
   - Strict `prefers-reduced-motion` compliance.

---

## 2. Color Palette & Semantic Tokens

### Official Ponpes At Tibyan Brand Palette

| Tone | Hex | Role |
|------|-----|------|
| **Midnight Deep** | `#06141B` | Primary Canvas Dark / Primary Text Light |
| **Navy Slate** | `#11212D` | Surface Dark / Secondary Canvas Dark |
| **Brand Slate** | `#253745` | Primary Brand Color (Light Mode) / Deep Surface Dark |
| **Steel Slate** | `#4A5C6A` | Secondary Text Light / Border Dark |
| **Ash Blue** | `#9BA8AB` | Primary Brand Color (Dark Mode) / Secondary Text Dark |
| **Muted Silver** | `#CCD0CF` | Primary Text Dark / Tertiary Border |

### Semantic Design Tokens (Source of Truth in `src/index.css`)

```css
:root {
  /* Canvas & Surfaces */
  --min-canvas: #F4F6F8;
  --min-canvas-deep: #EAEFEF;
  --min-surface: #FFFFFF;
  --min-surface-raised: #FFFFFF;
  --min-surface-solid: #F0F3F4;
  --min-surface-pressed: #E5EAEF;

  /* Borders (1px Functional) */
  --min-border: rgba(6, 20, 27, 0.10);
  --min-border-strong: rgba(6, 20, 27, 0.22);

  /* Typography */
  --min-text-primary: #06141B;
  --min-text-secondary: #4A5C6A;
  --min-text-tertiary: #627685;

  /* Brand & Focus */
  --min-brand: #253745;
  --min-brand-hover: #1b2832;
  --min-brand-pressed: #11212d;
  --min-brand-text: #FFFFFF;
  --min-focus: #253745;

  /* Status Colors */
  --min-success: #166534;
  --min-success-bg: rgba(22, 101, 52, 0.08);
  --min-success-border: rgba(22, 101, 52, 0.25);
  --min-warning: #B45309;
  --min-danger: #DC2626;
  --min-info: #1D4ED8;

  /* Only Approved Elevation */
  --min-shadow-dialog: 0 4px 20px -2px rgba(6, 20, 27, 0.10);
}

.dark {
  --min-canvas: #06141B;
  --min-canvas-deep: #030B0F;
  --min-surface: #11212D;
  --min-surface-raised: #1A2E3D;
  --min-surface-solid: #152634;
  --min-surface-pressed: #1E3445;

  --min-border: rgba(204, 208, 207, 0.12);
  --min-border-strong: rgba(204, 208, 207, 0.24);

  --min-text-primary: #CCD0CF;
  --min-text-secondary: #9BA8AB;
  --min-text-tertiary: #6E7E82;

  --min-brand: #9BA8AB;
  --min-brand-hover: #b4c0c3;
  --min-brand-pressed: #ccd0cf;
  --min-brand-text: #06141B;
  --min-focus: #9BA8AB;

  --min-success: #30BC6E;
  --min-success-bg: rgba(48, 188, 110, 0.12);
  --min-success-border: rgba(48, 188, 110, 0.30);
  --min-warning: #F59E0B;
  --min-danger: #EF4444;
  --min-info: #60A5FA;

  --min-shadow-dialog: 0 8px 28px -4px rgba(0, 0, 0, 0.50);
}
```

---

## 3. Typography & Internationalization (RTL)

- **Heading Font:** `Plus Jakarta Sans`, sans-serif (Default weight `700`; Weights: 300–800 variable)
- **Body & Numerics Font:** `Inter`, sans-serif (Default weight `400`; Weights: 300–800 variable)
- **Arabic Font:** `Cairo`, sans-serif (Weights: 300–800 variable)
- **RTL Support:** Full mirroring when `dir="rtl"` (e.g. `start-3`, `pe-4`, `border-s`, logical flex ordering).
- **Tabular Data:** Tabular numerals (`tabular-nums` / `font-mono`) for payroll sums, employee NIKs, dates, and attendance timestamps.

| Token | Size | Line Height | Usage |
|-------|------|-------------|-------|
| `text-2xs` / `text-[10px]` | 10px | 12px | Badges, micro indicators, bottom nav sublabels |
| `text-xs` | 12px | 16px | Table data, timestamps, form hints, helper captions |
| `text-sm` | 14px | 20px | Body text, input text, buttons, list item titles |
| `text-base` | 16px | 24px | Section subtitles, card headers |
| `text-lg` | 18px | 28px | Page subheadings, modal titles |
| `text-xl` | 20px | 28px | Dashboard metric numbers, modal headers |
| `text-2xl` | 24px | 32px | Page main `h1` titles |

---

## 4. Spacing & Density Scale (Density 8/10 — Enterprise HRIS)

| Token | Tailwind | Value | Typical Usage |
|-------|----------|-------|---------------|
| `--space-xs` | `gap-1` / `p-1` | `4px` | Badge padding, icon inline gap |
| `--space-sm` | `gap-2` / `p-2` | `8px` | Button inline icon spacing, input padding |
| `--space-md` | `gap-3` / `p-3` | `12px` | Card content gaps, filter bar item spacing |
| `--space-lg` | `gap-4` / `p-4` | `16px` | Card interior padding, mobile container margins |
| `--space-xl` | `gap-6` / `p-6` | `24px` | Section margins, desktop container padding |
| `--space-2xl`| `gap-8` / `p-8` | `32px` | Page major section division |

---

## 5. Component Specifications (Radix + Tailwind Primitives)

### Buttons (`src/components/ui/button.tsx`)
- **Primary:** `bg-primary text-white hover:bg-primary-light active:bg-primary-dark`
- **Secondary / Outline:** `border border-min-border bg-min-surface text-appText hover:bg-min-surface-pressed`
- **Destructive:** `bg-feedback-danger text-white hover:bg-feedback-danger/90`
- **Touch target:** Minimum `h-9` on desktop; `h-11` or `min-h-[44px]` on mobile touch surfaces.

### Inputs & Selects (`src/components/ui/input.tsx`)
- **Container:** `h-9 rounded-lg border border-min-border bg-min-surface px-3 py-1 text-sm`
- **Focus:** `focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:outline-none`
- **Accessible Label:** Always pair with `<label htmlFor="id">` or `aria-label`.

### Cards & Panels (`src/components/ui/card.tsx`)
- **Structure:** `rounded-lg border border-min-border bg-min-surface text-appText`
- **No decorative shadow:** Always flat. Differentiate elevated layers with subtle surface tones (`--min-surface-solid`).

### Dialogs & Modals (`src/components/ui/dialog.tsx`)
- **Backdrop:** `fixed inset-0 z-50 bg-black/60 backdrop-blur-none`
- **Surface:** `rounded-lg border border-min-border-strong bg-min-surface p-6 shadow-dialog`
- **Accessibility:** ESC key dismissal, focus trap, screen reader announcements.

---

## 6. Z-Index Management System

| Level | Class | Role |
|-------|-------|------|
| Base Content | `z-0` | Normal cards, page bodies |
| Sticky Header | `z-10` / `z-20` | Desktop topbar, table sticky headers |
| Mobile Dock | `z-30` | Bottom navigation bar, floating pills |
| Drawer / Sheet| `z-40` | Mobile hamburger drawer, side panels |
| Modals & Overlays | `z-50` | Dialogs, confirmation alerts, toast notifications |

---

## 7. Pre-Delivery Quality Checklist

- [x] **No Emojis as Icons:** All icons use SVG (`lucide-react`).
- [x] **Zero Box-Shadow Violation:** No arbitrary `shadow-md` / `shadow-lg` on cards or tables.
- [x] **Visible Keyboard Focus:** 2px ring visible on all interactive elements.
- [x] **Mobile Touch Targets:** At least 44×44px hit-box on mobile controls.
- [x] **WCAG AA Contrast:** 4.5:1 text contrast verified across both Light & Dark modes.
- [x] **RTL Ready:** Arabic mirrored layout with `start-*` and `pe-*` logical utilities.
- [x] **PWA Standalone:** Safe area insets (`pb-[env(safe-area-inset-bottom)]`) respected.
- [x] **A4 Print Stylesheet:** Data tables cleanly format for audit & paycheck printing.
