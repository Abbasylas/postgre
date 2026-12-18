# Design spec — Migration Rehearsal Studio

Source: the user's Claude Design artifact "Migration Rehearsal Studio" (boards `Main.dc.html` and `System.dc.html`).
The principle is **"Quiet when it works. Loud when it breaks."** The product is a monochrome system on soft, rounded cards.
Hierarchy comes from space, weight and size. **The one hue, vermilion, means something failed or is risky.**

Avoid excessive gradients, decorative badges, random oversized type, gratuitous animation, and generic dashboard layouts.

## 1. Tokens

Define these as CSS variables on `:root` (light) and `[data-theme="dark"]`, and expose them to Tailwind v4 through `@theme inline`.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#E8E8EA` | `#09090B` | Canvas |
| `--bg2` | `#F6F6F7` | `#101013` | Canvas glow (radial 1200×600 at 12% −10%; the only gradient allowed) |
| `--surface` | `#FFFFFF` | `#151518` | Card |
| `--sunken` | `#F3F3F4` | `#0E0E10` | Inset, pass cells, hover |
| `--line` | `#E3E3E6` | `#27272B` | Hairline |
| `--line2` | `#C7C7CD` | `#3C3C42` | Strong line |
| `--ctl` | `#85858E` | `#70707A` | Control edge (≥3:1) |
| `--ink` | `#0B0B0D` | `#F3F3F4` | Body text |
| `--ink2` | `#45454B` | `#B4B4BB` | Secondary text |
| `--ink3` | `#66666E` | `#93939B` | Tertiary text and eyebrows |
| `--pri` / `--pri-ink` | `#0B0B0D` / `#FFFFFF` | `#F3F3F4` / `#0B0B0D` | Primary button |
| `--pill` | `linear-gradient(180deg,#2E2E32,#050506)` | `#2B2B30` | Active nav or tab pill |
| `--card-bd` | `transparent` | `#232327` | Card border |
| `--card-sh` | `0 1px 2px rgba(0,0,0,.04),0 14px 34px -16px rgba(0,0,0,.14)` | `none` | Card shadow |
| `--bar` | `#C4C4CA` | `#3E3E45` | Passed or neutral chart bar |
| `--fail` | `#B92700` | `#FA7A45` | Fail fill |
| `--fail-ink` | `#FFFCFB` | `#1D0D08` | Text on fail fill |
| `--fail-soft` | `#FFE9DD` | `#4E1C0A` | Fail wash |
| `--fail-text` | `#8C2000` | `#FFB997` | Fail text on wash |
| `--fail-bd` | `#FFA282` | `#A54A28` | Fail edge |
| `--dk` / `--dk-ink` / `--dk-line` | `#0B0B0D` / `#F4F4F5` / `#2A2A2E` | `#1B1B1F` / `#F4F4F5` / `#34343A` | Dark emphasis panel |
| `--code` | `#0F0F12` | `#09090B` | Code surface (dark in both themes) |
| `--code-ink` | `#D4D4D8` | same | Code text |
| `--code-kw` | `#FFFFFF` bold | same | SQL keywords |
| `--code-str` | `#9A9AA3` | same | Params, strings and comments |
| `--code-fail` | `#FF9A70` | same | Offending identifier (with a wavy underline) |

The contrast table (`System.dc.html`) shows that every text pair is at least 4.5:1 in both themes. Keep it that way, and check any new pair.

## 2. Type

- **Geist** (400–700) for UI. **Geist Mono** (400–600) for SQL, identifiers, SQLSTATE, ids and every number that must line up (`font-variant-numeric: tabular-nums`).
- Body is 16px/1.5 weight 500. Nothing is smaller than 12px.
- `.eyebrow`: Geist Mono 600 12px, letter-spacing .04em, uppercase, `--ink3`.
- `.h1`: 700 clamp(36px, 5.2vw, 64px)/1.04, letter-spacing −.04em. Landing only.
- `.h2`: 700 clamp(26px, 3vw, 36px)/1.1, letter-spacing −.03em.
- `.h3`: 600 21px/1.25, letter-spacing −.02em.
- `.lead`: 500 18px/1.55 `--ink2`.
- Workbench headings: 600 18px (page) and 600 15px (section).

## 3. Two densities

| | Studio (landing, dashboard, projects, settings) | Workbench (`/migrations/*`) |
|---|---|---|
| Card radius | 24px (dark panel 28px) | 16px (inner cells 10–12px) |
| Card padding | 24px | 16px |
| Buttons | 48px primary pill, 44px small | 36px, small 32px; still pills |
| Table cell | 12px 14px, 15px text | 8px 12px, 13–14px text |
| Section gap | 32–64px | 16–24px |

Use a `data-density="compact"` attribute on the workbench layout root, and drive spacing variables from it.

## 4. Components (from the prototype)

- **Primary button** `.pbtn`: black pill, bold 15px, with a trailing 32px white circle holding an arrow icon. Hover: brightness 1.25. The variant without an arrow uses equal 22px padding.
- **Outline button** `.obtn`: 1.5px ink border pill. **Small button** `.sbtn`: 1px `--ctl` border, surface background, 600 14px.
- **Pill** `.pill`: 6px 12px, 600 12px, rounded. Variants: neutral (sunken + line2 border), fail (solid vermilion), dark (transparent + `#5A5A62` border on dark panels).
- **Nav item**: 48px full-width pill with a 36px circular icon badge. Active state: `--pill` background, white text, `rgba(255,255,255,.16)` icon badge.
- **Header (landing)**: a card shaped as a full pill (radius 999px) holding the logo (a 2×2 rounded-square glyph with the 4th square outlined), the nav, theme toggle and CTA.
- **Sidebar**: 256px, surface background. Under 900px it becomes a horizontal wrapping row. Under 700px it is a horizontal scroller, and the footer box is hidden.
- **Card** `.card`: surface, radius 24, `--card-sh`.
- **Dark panel** `.dk`: `--dk` background, radius 28. **Use it once per screen at most**, for the single emphasis moment (e.g. the risk-score summary on Findings, or the "after" side on Compare).
- **Result cell**: min-height 46px, radius 14. *Pass* is a quiet sunken inset with a `--line2` border and the word "Pass". *Fail* is solid `--fail` with `--fail-ink` text, the word "Fail" and the code (e.g. `42703`). *Selected* adds a ring: `0 0 0 2px var(--surface), 0 0 0 4px var(--ink)`. Never rely on hue alone: always include a word or glyph.
- **Timeline lanes**: stage header pills (active is `--pill`), cells 44px with radius 12 and 11px mono text. *Present* is solid with the ctl border. *Absent or not running* is a dotted `--line2` border with `--ink3` text. *Nullable* is a dashed ctl border. *Locked* is hatched: `repeating-linear-gradient(135deg, var(--line2) 0 2px, transparent 2px 6px)`. *Migration op* is solid ink with surface text.
- **Detail card**: on failure the card gains a `0 0 0 2px var(--fail)` ring. It shows `SQLSTATE xxxxx` (mono) plus the condition name, message and hint, then the query on `--code` with the failing identifier coloured `--code-fail` with a wavy underline.
- **Bars and charts**: hand-made SVG or flex. Neutral is `--bar`, risky is `--fail`. Hover or focus shows a pill tooltip (`--pri` background) above the bar. Bars are buttons with `aria-label` and `aria-pressed`.
- **Tables** `.t`: separate borders with hairline row dividers, and the header in 600 12px `--ink3`.
- **Focus**: `outline: 2px solid var(--ink); outline-offset: 3px` on `:focus-visible`, everywhere.
- **Reduced motion**: disable all transitions. The only motion in the system is hover lift on chips (−2px) and brightness changes.

## 5. Severity language (monochrome + vermilion)

| Severity | Badge | Row accent |
|---|---|---|
| Critical | Solid `--fail`, `--fail-ink` text, label `CRITICAL`, plus a ◆ glyph | 3px solid `--fail` left bar |
| High | Solid `--fail`, label `HIGH` | 3px solid `--fail` left bar |
| Medium | `--fail-soft` wash with a `--fail-bd` border and `--fail-text`, label `MEDIUM` | 3px dashed `--fail-bd` |
| Low | Sunken with a `--line2` border and `--ink` text, label `LOW` | none |
| Info | Transparent with a dotted `--line2` border and `--ink3` text, label `INFO` | none |
| Conditional | Add a small "conditional" pill (dashed ctl border) with a tooltip: "Depends on data or table size; no database statistics available." | — |
| Indeterminate or unsupported | A pill `UNKNOWN` with a hatched background | — |

**Risk score:** a large tabular number (84px on the dark panel, 40px in the header), the band word next to it, and a thin stacked bar of contributions (grey for low and info, vermilion for medium and above). Always add the caption *"Heuristic — not a guarantee of safety."*

## 6. Diff language (no extra hues)

| State | Glyph | Treatment |
|---|---|---|
| Added | `+` | Solid ink 1.5px border; mono name in `--ink`; ER node gets a thick ink outline |
| Removed | `−` | Dotted `--line2` border; name struck through in `--ink3`; ER shows it as a ghost node (40% opacity) |
| Modified | `~` | Hatched background strip; the changed attribute shows `old → new` in mono |
| Renamed | `→` | Dashed ctl border; `old ⇢ new` |
| Destructive (removed and populated, or a narrowing change) | the state's glyph | Same as its state, plus a vermilion left bar (it's a risk, so it's loud) |
| Unchanged | none | Normal surface |

Use the same glyphs in the unified DDL diff gutter, the change list, ER nodes and edges (a removed FK edge is dotted, an added one thick), and the report.

## 7. Layouts

- **Landing**: pill header → hero (h1 + lead + two CTAs; to the right, a real-looking but **actual** analysis summary rendered from the demo fixture through the engine at build or request time) → 4-step "how it works" → one dark panel of capabilities (6 tiles, with the rehearsal tile marked "requires PostgreSQL") → dark CTA → footer saying "Demo mode: static analysis and schema simulation. No SQL is executed."
- **Studio shell**: sidebar (Dashboard, Projects, Settings, plus a mode box: "Demo mode · data resets on restart") and the main column (max-width 1240px, padding 32px clamp(16px, 3vw, 40px)). A top bar holds the breadcrumb and the theme toggle.
- **Workbench**: a sticky header (name, version select, status pill, score, actions) → a 220px left rail of workflow steps (✓ done, ○ pending, ⊘ unavailable) → the content area with a horizontal pill tab bar. Under 900px the rail becomes a horizontal status strip and the tabs scroll horizontally.

## 8. Copy rules

- Never claim execution that didn't happen. Use "Expected", "Static simulation", "Heuristic" and "Requires a PostgreSQL rehearsal".
- Name PostgreSQL concepts precisely, with a tooltip glossary for: ACCESS EXCLUSIVE lock, table rewrite, NOT VALID, CONCURRENTLY, SQLSTATE, CASCADE, search_path, PITR.
- Use sentence case and short labels.
