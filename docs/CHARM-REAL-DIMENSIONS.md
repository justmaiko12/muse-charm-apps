# Charm — Real Device Dimensions (measured, not spec)

Measured on Michael's real Muse Charm on 2026-12-12 using an in-app calibration screen (nested colored inset frames + a live viewport readout), photographed on the device.

## Measured values

| Measure | Value |
|---|---|
| window.innerWidth x innerHeight | 480 x 480 CSS px |
| clientWidth x clientHeight | 480 x 480 |
| screen.width x screen.height | 233 x 233 logical units |
| devicePixelRatio | 2 (physical panel 466 x 466) |
| visualViewport | 480 x 480 @ scale 0.49 |

## The finding

The Charm host lays the page out at 480x480 CSS px, then fit-scales it by ~0.49 to the real 233x233 logical display. Everything therefore renders at roughly HALF its CSS size: 24px text reads as ~12 logical px, and a 48px tap target feels like ~24.

Any pixel guidance written assuming 1 CSS px = 1 device unit does NOT hold on this host. This was the root cause of repeated "too small / clipped" reports on the Habit Checker while sandbox verification at scale 1 kept passing: the sandbox reports visualViewport scale 1; the real device reports 0.49.

## Safe-area evidence

From the same calibration screenshot: inset frames at 60px and 80px are fully visible with margin on all flat edges. Outer frames (0-40px) are cut only at the rounded corners and the top-center camera cutout. Working rule: content at >=60px insets is safe on flat edges; corners and the top-center cutout zone stay clear regardless.

## Design rules

1. Read visualViewport.scale at runtime (fallback: screen.width / innerWidth) and compensate all sizes by 1/scale (~2.04 on the measured device; clamp 1-2.2) through a single root scale variable. Never hand-tweak individual elements.
2. Verify builds with the compensation factor FORCED to the measured device value in simulation, not only at natural scale 1.
3. Keep a calibration screen (frames + readout) in Charm apps so these numbers can be re-measured from a device screenshot at any time.
4. Treat the panel's documented dimensions as physical facts only. The logical layout numbers above are what layouts must be designed against.

## Release calibration gate

Every app lives in `apps/<name>/index.html`. The check loads the starter and every HTML entry under `apps/`. Link `kit/charm-kit.css` and `kit/charm-scale.js`, or embed each canonical file verbatim in its own style or script element. Keep every view inside one centered `body > .charm-stage > .charm-clip`. The centered clip must fill the visible 480 x 480 host window after the stage transform and retain its 144px rounded mask. Sizing the clip to the entire enlarged stage puts content outside the screen.

The gate measures the active root factor and rendered stage at host scale 0.49, through viewport resize (including both clamp limits), and at scale 1 with `?comp=2.04`. A separate mobile Chromium launch fits a 480px host page to the 233-point screen at DPR 2. The embedded entry receives the native host scale (233/480, about 0.49) before its first script. Its URL has no hash or query. The gate checks the mounted target and painted geometry against the host mask after fonts and layout settle. Use a semantic header or `.charm-header` for headers. Content starts at y=72 with symmetric 88px insets. General content stays inside the 48px safe box; only the middle band permits full width. Keep the top-center camera band clear.

### Pinned stage geometry

| CSS token | CSS pixels |
| --- | ---: |
| `--stage` | 480 |
| `--radius` | 144 |
| `--inset-safe` | 48 |
| `--inset-header-x` | 88 |
| `--header-top` | 72 |
| `--camera-x-min` | 176 |
| `--camera-x-max` | 304 |
| `--camera-h` | 64 |
| `--tap-min` | 48 |
| `--fullwidth-top` | 144 |
| `--fullwidth-bottom` | 336 |

Both `npm ci` and `npm run build` run `tools/check.py`. CI also creates a fresh app and verifies that the pre-fix Today scaling pattern fails. The gate samples the initial rendered state of each HTML page. Exercise every interactive view with the forced factor and photograph it on a real Charm before sign-off.
