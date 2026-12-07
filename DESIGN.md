# Design: MEDICARE

The locked system. Every Hallmark run reads this first and pages share it. Change it on purpose; the file is the rule.

## System
- Genre: modern-minimal
- Shape of the first page: Bento Grid (with Counter hero, edge-aligned nav, letter close footer)
- Theme: Dose (deal 1/3, seed `medication-administration-prescription-scheduling-7951·0a1c8bd9·2026-12-07·r0`)
- Axes: light/grotesk-sans/chromatic-green · posture: committed

## Tokens
`client/src/tokens.css` is the source of truth. Key roles:
- Paper (Daylight): `--color-paper: oklch(97.6% 0.011 88)`, `--color-paper-2: oklch(96.5% 0.02 160)`, `--color-paper-3: oklch(93% 0.036 160)`
- Ink (Daylight): `--color-ink: oklch(21% 0.025 170)`, `--color-ink-2: oklch(31% 0.02 170)`, `--color-muted: oklch(49% 0.024 165)`, `--color-rule: oklch(86.5% 0.022 140)`
- Accent: `--color-accent: oklch(50% 0.13 160)`, `--color-accent-deep: oklch(42% 0.11 162)`, `--color-accent-soft: oklch(88% 0.08 160)`, `--color-accent-ink: oklch(99% 0.006 160)`, `--color-focus: oklch(45% 0.14 160)`
- Fonts: `--font-display: "Schibsted Grotesk", ui-sans-serif, sans-serif`, `--font-body: "Instrument Sans", ui-sans-serif, sans-serif`, `--font-outlier: "DM Mono", ui-monospace, monospace`
- Radii: `--radius-card: 14px`, `--radius-input: 10px`, `--radius-pill: 999px`, `--rule-hair: 1px`

## Controls
- Marketing Primary: `--color-accent` to `--color-accent-deep` moulded control · `10px` radius · `48-52px` height · `3px` bottom rim (`translateY(3px)` on press)
- App Primary: `36-40px` height (`44px` hit target, `48px` on coarse pointers) · `10px` radius
- Secondary: paper surface with `1px` `--color-rule` border and top `--glint` · same radius and height

## Motion
- Character: calm; `--dur-micro: 120ms`, `--dur-short: 220ms`, `--dur-long: 420ms`, `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`
- Only `transform` and `opacity` animated; zero `transition: all`, zero `animate-pulse` on skeletons; under `prefers-reduced-motion: reduce` everything resolves at once.

## Variants
- **Public Scope (`/`, `/about`, `/features`, `/how-it-works`, `/contact`, `/login`)**: Always renders in Dose Daylight (morning paper).
- **App Scope (`/app/*`)**: Supports Daylight and Night-Shift Dark Mode (`[data-mode="dark"]`, `--color-paper: oklch(14% 0.012 170)`, `+3%` L surface ladder, reduced accent chroma `0.10`, zero drop shadows) with compact `1.15` typographic scale (`[data-scope="app"]`) and clinical safety semantic tokens (`--color-warning`, `--color-error`, `--color-success`) always paired with icons and text labels.

## Exports
`client/src/tokens.css`, `client/src/base.css`, and `client/tailwind.config.js`.
