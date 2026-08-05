# JayCare Design System

Implementation reference for the visual layer. The tokens live in
`app/globals.css`; the fonts are declared in `app/layout.tsx`.

## Source of truth

| Source | Covers |
| --- | --- |
| `JayCare Landing Desktop.png` | Active light-mode page layout and section treatments |
| `Active Design System For Landing Page.png` | Active colour, type, spacing, radius, component, shadow, icon, and grid reference |
| `image 10.png` | Active light-mode logo lockup |
| `JayCare Landing Desktop Dark Mode.png` | Active dark-mode page layout and section treatments |
| `Dark Mode logo.png` | Active dark-mode logo lockup |
| Figma `Jaycare Desktop viewport`, node `37:713` | Per-section type + geometry spec |
| Figma node `37:687` — "Main working Color Palate" | The six-colour palette |
| Figma node `37:706` — "CTA Hover state Pallate" | Hover colours |
| `JAYCARE DESIGN SYSTEM.pdf` v1.0 | Prose write-up generated from node `37:713` |
| Figma node `37:279` — "JayCare Landing Desktop" | A capture of the **previous** live site (its variables are named `jaycare.vercel.app/*`). Reference for "before", not a target. |

The active PNG references above take precedence for the landing page. Where
older PDF and Figma annotations disagree, the active PNG references win.

---

## Typography

Two families, loaded via `next/font/google` and exposed as CSS variables:

- `--font-heading` → **Barlow** Bold (700). Static weight; Barlow has no
  variable build on Google Fonts and the system only uses Bold.
- `--font-body` → **Inter** (variable, 300–700).

Both are self-hosted by `next/font`. Do not reintroduce a
`fonts.googleapis.com` `@import`: it would make every visitor's browser
announce a page view to a third party, which we avoid on a healthcare surface.

### Scale

| Role | Family | Size | Tracking | Class |
| --- | --- | --- | --- | --- |
| Display / Hero title | Inter Bold | 72px | −1.4px | `.disp` |
| Improve-section heading | Barlow Bold | 40px | −1.4px | `.ctastrip h2` |
| Blue-section card heading | Barlow Bold | 36px | −1px | `.h-lg` |
| Info-section heading | Barlow Bold | 32px | −1.2px | `.h-xl` |
| Facts-section card heading | Barlow Bold | 24px | −0.6px | `.h-md` |
| Body Large | Inter Regular | 18px | — | `.lead`, `.hero-sub` |
| Body Medium | Inter Regular | 16px | — | body default |
| Body Small | Inter Regular | 14px | — | `.btn`, `.foot-col` |
| Caption | Inter Light | 12px | — | `.caption` |
| Navigation | Inter Semibold | 16px | — | `.nav-link` |
| Navigation CTA | Inter Bold | 14px | — | `.btn` |

The hero title is the one heading that stays **Inter**, per the spec.

Put the heading *type* on one of these classes, not on an element selector —
`.aud-card h3` / `.safety-card h2` carry only their margins for this reason. The
shared `h1–h4` rule deliberately does **not** set a family, because the footer
(`h5`, Inter Bold per spec) and the product mockups must stay Inter.

Base sizes are flat at the spec values; the responsive ramp lives in the
`@media (max-width: 1600px)` block (`.disp` → 60px, `.h-xl` → 28px, `.h-lg` →
32px). The spec targets a 1728px viewport, and above 1600px a `clamp()` on these
sizes would be a constant anyway — so the fluidity is expressed in one place.

---

## Colour

| Token | Value | Role |
| --- | --- | --- |
| `--canvas` | `#FFFFFF` | Navigation / site background |
| `--surface-card` | `#EAF4FF` | Secondary site background, cards |
| `--surface-soft` | `#F5FAFF` | *Derived* — page beneath cards (see Deviations) |
| `--ink` | `#1F2937` | Hero + nav text, section headings |
| `--body` / `--mute` | `#6B7280` | Smaller body text |
| `--accent` | `#2F80ED` | Hero highlight. **Large text and icons only.** |
| `--accent-text` | `#1D5FBF` | *Derived* — blue text below 24px |
| `--primary` | `#5BA0FF` | CTA fill |
| `--on-primary` | `#FFFFFF` | CTA label in both active themes |
| `--primary-pressed` | `#7FB4FC` | CTA hover |
| `--nav-hover` | `#7DAAE1` @ 18% | Nav button hover |
| `--surface-dark` | `#062B4F` | Retained brand navy in the light token set |

Dark mode uses `#111827` for navigation, `#171F2E` for the hero and supporting
sections, `#080D15` for the feature and final CTA sections, `#242D3B` for the
safety card, and `#454C58` for the patient audience card.

### Contrast

The palette's blues are light, so foreground role matters:

| Pair | Ratio | Verdict |
| --- | --- | --- |
| `#1F2937` on `#5BA0FF` | 5.50:1 | ✅ AA |
| white on `#5BA0FF` | 2.67:1 | Active visual spec; below AA for normal-sized text |
| `#2F80ED` on white | 3.87:1 | ✅ large text / icons only |
| `#1D5FBF` on white | 6.17:1 | ✅ AA |
| `#1D5FBF` on `#EAF4FF` | 5.55:1 | ✅ AA |
| `#6B7280` on white | 4.90:1 | ✅ AA |

Each blue has exactly one legible job. Keep to this:

| Token | Allowed use |
| --- | --- |
| `--primary` | Fills only — never a `color:`. Labels go on `--on-primary`. |
| `--accent` | Display type ≥24px, icons, strokes. |
| `--accent-text` | Any blue `color:` below 24px. |

`grep 'color: var(--primary)'` should only ever match dead rules. It currently
matches three (`.step .sn`, `.pin-stat`, `.pin-icon-xl.ink`) — all inside the
unused masonry/steps CSS, left as-is pending deletion of that block.

### Theme default

The default theme is `data-theme="light"` on `<html>` in `app/layout.tsx`, and
that is the **only** place it is declared. `app/page.tsx` derives its toggle
state by reading that attribute back. Do not reintroduce a hardcoded default in
the component — it runs after hydration and silently overrides the server value.

---

## Geometry

Radii: `--r-sm` 8px, `--r-md` 16px, `--r-lg` 32px, `--r-full` 9999px.

Spacing scale: `--sp-xs` 8, `--sp-sm` 16, `--sp-md` 24, `--sp-lg` 32,
`--sp-xl` 40, `--sp-xxl` 56, `--sp-xxxl` 66.

Content width: `--maxw` 1280px.

Navigation: 80px tall, white, with `--shadow-nav` once scrolled. The active
200×68 logo lockup renders at 164px wide on desktop without changing its aspect
ratio. Below 860px the bar is 64px tall and the logo is 140px wide.

Buttons — primary/hero (`.btn.btn-lg`): 52px tall, 24px horizontal padding,
radius 16, at every width. Nav (`.btn`): 40px tall, 16px horizontal padding,
radius 16, matching the 134×40 CTA in the Figma nav frame. The Improve-section
CTA lands at exactly the specced 150×52.

The hero CTA is `width: 100%` capped at `max-width: 590px`. It renders ~521px
because that is the hero copy column's width — the spec's 590 is only reachable
by widening that column, and in the Figma the 590px button actually overflows
its own 582px container. Treated as "fill the column, up to 590".

Cards — Information card 40/40/66/40 padding, radius 32. Feature card
56/40 padding, radius 32.

---

## Deviations from the written spec

Each of these is deliberate. Revisit only with the designer.

1. **CTA labels follow the active board and use white.** White on `#5BA0FF`
   is 2.67:1, so this exact visual match should be revisited if WCAG AA for
   normal-sized button text becomes a release requirement.
2. **Heading tracking is negative.** The spec lists "1.2" and "0.6" unsigned.
   The same Figma file defines `letter spacing/-1_2` and `-0_6` at exactly
   those heading sizes, so the spec reads as a transcription that dropped the
   sign. Implemented negative.
3. **Layout numbers follow the Figma, not the PDF.** The PDF's Layout section
   (1440px max width, 120px between sections, 64px between cards) appears
   nowhere in the Figma, which has `maxw: 1280` and 24px card gaps. Unresolved
   — the PDF may be aspirational.
4. **`--surface-soft` is derived.** The palette supplies one "secondary
   background". Cards sit *on* sections here, so collapsing both layers to
   `#EAF4FF` would flatten cards into their background.
5. **`--accent-text` is derived.** Needed because the palette has no blue dark
   enough for small text.
6. **Dark section colors are composition-specific.** The dark-mode reference
   intentionally alternates navy, slate, and near-black surfaces, so dark mode
   overrides section backgrounds instead of flattening the page to one token.
7. **CTA labels remain white in dark mode.** This follows the supplied dark
   composition and keeps the button treatment consistent across themes.

## Not yet implemented

- **Hero CTA exact width** — see Geometry above; capped by the copy column.
- Auth pages and the provider dashboard have no spec. They inherit these
  tokens and were verified for contrast, not redesigned.
