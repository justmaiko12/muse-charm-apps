# muse-charm-apps

A starter kit for building apps for the **Muse Charm** — the small,
square, wearable Muse device — as plain, shareable web code. Open the HTML directly to run an app. The release check uses Python and Chromium.

**Fork this repo and build your own Charm app.** Everything here is
generic starter code: a layout kit with the device's real, measured
screen rules baked in, a scale-compensation module, a calibration
screen you can run on your own device, and two small example apps
running on clearly-labeled sample data.

## RULES

1. Load **`kit/charm-scale.js` and `kit/charm-kit.css` in every app**. A single-file app must inline both canonical files. Put all app UI inside one `body > .charm-stage > .charm-clip`. Keep the header at y=72 with 88px on each side.
2. Open every view with **`?comp=2.04`**, including the longest titles, lists and controls. Window-size scaling alone leaves text at half size and headers clipped on a physical Charm. A 480×480 emulator at scale 1 will miss this.
3. **Photograph the app on a real Charm before calling it done.** Check the header, camera cutout, readable type and reachable controls in the photo.
4. Run the shipping checks below with Node 20+ and Python 3.9+.

## What blocks shipping

- **Install and build.** `npm ci`, `npm install`, and `npm run build` run the same Python and Chromium gate. A failed measurement or missing runtime exits nonzero. npm itself can suppress install hooks with `--ignore-scripts`. CI explicitly runs the build, which still executes the gate with install hooks disabled.
- **Merge.** Every PR to `main` and every merge group runs **Charm calibration gate**. The active [main ruleset](https://github.com/justmaiko12/muse-charm-apps/rules/29383826) requires a PR, an up-to-date branch, and that check from GitHub Actions. Its bypass list is empty.
- **Tag and release.** In **Actions ? Release calibrated Charm apps ? Run workflow**, select `main` and enter a new version such as `v1.2.3`. The workflow reruns the full calibration before its write job can tag and publish the exact tested commit. The [tag ruleset](https://github.com/justmaiko12/muse-charm-apps/rules/29385697) also requires a passing check on the target commit for direct tag creation and blocks tag updates. The npm package is private. Local `npm version` and the npm publish hook also run the gate.
- **Forks and downstream apps.** Put each app under `apps/<name>/` so the gate measures its pages. Copy the workflow and configure **Settings ? Rules ? Rulesets** on the repository that actually ships the app. Require **Charm calibration gate** from GitHub Actions for the release branch and on tag creation. A kit check only measures files in its own checkout.

### Launching without a target fragment

The real Charm can open the app with a bare URL. A dual-target app must select its Charm view without `#hatch_target=charm`. Use the measured host signals (480 x 480 layout, 233 x 233 screen, DPR 2, visual viewport scale about 0.49) during startup. Set `document.documentElement.dataset.target` to `charm` when mounting the Charm view. Dedicated Charm pages can declare `<html data-target="charm">`. Mark a separate phone view with `data-view="phone"` so CI can detect it even inside a calibrated shell.

The gate opens every entry without a hash or query in a mobile Chromium host. It checks the selected target, visible view, active compensation, and painted text, controls, headers, footers and rows against the visible rounded screen and camera band. Use semantic regions or `data-charm-row` on a custom row. The stage scales text and controls while its centered clip stays the size of the host window. Scrollable lists can extend beyond their scrollport.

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
- **`tools/check.py`** checks every app entry in Chromium at the measured host scale, on resize and with the device factor forced. It also checks the kit constants, type floors, examples and public-data rules.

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

## Make your own app from the kit

```sh
npm ci
npm run new:app -- my-app
npm run build
```

Edit `apps/my-app/index.html`. The starter already loads the kit, positions the header and wraps content in the calibrated stage. For a single-file build, copy `apps/example-habits/` and keep its canonical inline stylesheet and scale script. Develop against sample data and keep credentials outside the repository.

Open your app with `?comp=2.04`, exercise every view, then take the real-device photo required above. See the [measured dimensions and gate contract](docs/CHARM-REAL-DIMENSIONS.md).

## License

MIT — see [LICENSE](LICENSE).

Geometry and design guidance credited to
[jdtimothy/muse-charm-apps-demo](https://github.com/jdtimothy/muse-charm-apps-demo)
(MIT), calibrated against a physical Muse Charm.
