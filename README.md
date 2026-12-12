# muse-charm-apps

A starter kit for building apps for the **Muse Charm** — the small,
square, wearable Muse device — as plain, shareable web code. No build
step, no dependencies: open the HTML and it runs.

**Fork this repo and build your own Charm app.** Everything here is
generic starter code: a layout kit with the device's real, measured
screen rules baked in, a scale-compensation module, a calibration
screen you can run on your own device, and two small example apps
running on clearly-labeled sample data.

## The two things nobody tells you about the Charm screen

### 1. The host scales your page to about half size

The Charm host lays your page out at 480×480 CSS px, then fit-scales
it by `visualViewport.scale` — **0.49** on the device we measured —
down to the physical 233×233-logical display. Everything renders at
roughly **half its CSS size**: 24px text reads as ~12 logical px, and
a 48px tap target feels like ~24. Any pixel guidance written assuming
1 CSS px = 1 device unit is wrong on this host, and a desktop preview
(which reports scale 1) will happily hide the problem.

The fix is to read the scale at runtime and compensate through a
single root factor: `kit/charm-scale.js` sets `--charm-comp` to
`clamp(1 / scale, 1, 2.2)` (≈ 2.04 on the measured device), and the
kit's CSS applies it to the stage so fonts, tap targets and layout
all compensate together. Verify your app with the factor **forced**
to the device value (`?comp=2.04`), not only at natural scale 1.

Full measurements and the reasoning:
**[docs/CHARM-REAL-DIMENSIONS.md](docs/CHARM-REAL-DIMENSIONS.md)** —
inner/client/screen sizes, devicePixelRatio, the safe-area evidence,
and the four design rules that fall out of them.

### 2. The real corners curve deeper than the preview

The community demo repo
([jdtimothy/muse-charm-apps-demo](https://github.com/jdtimothy/muse-charm-apps-demo),
MIT — the starting point for the geometry here, thank you) documents
a 48px safe box for the 480×480 screen. That held in preview and
failed on the physical device: a header at a 56px side inset clipped
("13 left today" rendered as "‹3 left today"). It only read cleanly
at an **88px symmetric header inset with the header top at y=72**.

So the kit encodes the photo-calibrated values, not just the demo
values, and `tools/check.py` pins them. Trust the device over the
preview — and if you change a constant, photograph the result on a
real Charm first.

## What's in the repo

- **`kit/charm-kit.css`** — the layout kit: calibrated geometry
  (stage, squircle radius, safe areas, camera keep-clear band),
  the type roles (`.t-label`, `.t-body`, `.t-title`, `.t-value`,
  `.t-hero`) with hard minimum sizes, and ≥48px controls.
- **`kit/charm-scale.js`** — runtime scale compensation (above).
  Include it in every app; it maintains `--charm-comp` and keeps it
  fresh on viewport resizes.
- **`kit/charm-kit.js`** — a runtime layout guard: include it and it
  console-warns about any visible element that breaks the font
  floors, escapes the safe box, or enters the camera band. Add
  `?debug=1` to outline offenders in red.
- **`kit/calibrate.html`** — the calibration screen: nested inset
  frames, rulers, and a live readout of the viewport numbers
  (including `visualViewport.scale`). Open it on a real Charm,
  screenshot it, and you have your device's true dimensions. Keep a
  screen like this reachable in your own app so the numbers can be
  re-measured any time.
- **`apps/example-tasks/`** — a tasks app built on the kit: sample
  tasks (overdue first, then today's by time), paging, quick-add,
  a Done view. All data flows through a small adapter at the bottom
  of `app.js` — replace those three functions to plug in your own
  source; the UI never talks to the network directly.
- **`apps/example-habits/`** — a habit/routine checker in ONE
  self-contained HTML file (the pattern for apps that must publish
  exactly as they are). It demonstrates the scale compensation
  inlined, a data pipeline that sorts by an explicit `displayOrder`
  and filters out archived/paused items, a steps detail view, and
  a 5-second Undo pill — all on sample data.
- **`tools/check.py`** — a static self-check (Python 3, standard
  library only) that fails if any text drops below the kit's minimum
  sizes, any calibrated constant drifts, the examples stop following
  the kit, or a private data source ever sneaks into the public kit.

## The kit rules

| Rule | Value | Notes |
| --- | --- | --- |
| Stage | 480 × 480 CSS px, fixed | centered, compensated by `--charm-comp`; panel is 466 × 466 physical |
| Corner radius | 144px | squircle clip |
| Safe box (general) | 48px inset | from the demo repo |
| Header side inset | **88px** | photo-calibrated — see above |
| Header top | **72px** | photo-calibrated |
| Camera keep-clear | x 176–304, y 0–64 | never draw a fake lens |
| Full-width elements | only y 144–336 | outside that band, inset your content |
| Label text | ≥ 13px (kit: 14px) | hard minimum |
| Body / titles | ≥ 17px (kit titles: 21px) | hard minimum |
| Values / counts | ≥ 28px | hard minimum |
| Hero numbers | ≥ 48px (kit: 56px) | hard minimum |
| Tap targets | ≥ 48px | hard minimum |
| Color scheme | declared dark | the Charm WebView is locked dark and auto-darkens undeclared pages |
| Scale compensation | `clamp(1 / visualViewport.scale, 1, 2.2)` | one root factor — never hand-tweak elements |

## Try it

Open an example in any browser — the stage renders at exactly 480×480:

```
apps/example-tasks/index.html
apps/example-habits/index.html
```

Add `?comp=2.04` to either URL to preview it the way the real host's
scale makes it render. Open `kit/calibrate.html` on an actual Charm
to measure your device.

Run the self-check before you ship anything; it must pass:

```
python3 tools/check.py
```

## Make your own app from the kit

1. Copy `apps/example-tasks/` to `apps/your-app/` (or start from
   `apps/example-habits/` if you need a single self-contained file).
2. Keep the kit includes — `kit/charm-kit.css`, `kit/charm-scale.js`,
   `kit/charm-kit.js` — and lay out inside `.charm-stage > .charm-clip`.
3. Use the kit's type roles and `.charm-header` for your header
   instead of inventing sizes.
4. Replace the sample data adapter with your own source. Keep real
   credentials out of the repo: load them from your host environment,
   never commit them.
5. Run `python3 tools/check.py`, then test on a real Charm and
   photograph it. If the photo shows clipping the preview didn't,
   the photo is right.

## License

MIT — see [LICENSE](LICENSE).

Geometry and design guidance credited to
[jdtimothy/muse-charm-apps-demo](https://github.com/jdtimothy/muse-charm-apps-demo)
(MIT), calibrated against a physical Muse Charm.
