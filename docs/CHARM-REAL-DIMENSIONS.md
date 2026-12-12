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
