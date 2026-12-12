# muse-charm-apps

Apps for the **Muse Charm** — the small, square, wearable Muse device —
built as plain, shareable web code. No build step, no dependencies: open the
HTML and it runs.

The repo has three parts:

- **`kit/`** — a shared layout kit that bakes the Charm's screen rules into
  CSS custom properties and classes, so every app built on it inherits the
  right sizes instead of re-learning them.
- **`apps/flow-state-tasks/`** — a tasks app built on the kit: today's
  [Flow State](https://flowstate.shluv.com) tasks on your Charm.
- **`tools/check.py`** — a static self-check that fails if any text drops
  below the kit's minimum sizes or any calibrated screen constant drifts.

## Why a kit? The photo-calibration story

The community demo repo
([jdtimothy/muse-charm-apps-demo](https://github.com/jdtimothy/muse-charm-apps-demo),
MIT — the starting point for the geometry here, thank you) documents a 48px
safe box for the Charm's 480×480 screen. That turned out to be true in the
preview and false on the physical device: the real squircle corners curve
deeper than the preview clip. A tasks app header set at a 56px side inset
clipped on the actual Charm — "13 left today" rendered as "‹3 left today",
and the date line lost its first letters. It only read cleanly at an
**88px symmetric header inset with the header top at y=72**.

So the kit encodes the photo-calibrated values, not just the demo values,
and `tools/check.py` pins them. Trust the device over the preview — and if
you change a constant, photograph the result on a real Charm first.

## The kit rules

| Rule | Value | Notes |
| --- | --- | --- |
| Stage | 480 × 480 CSS px, fixed | translate-centered, scaled to fit; panel is 466 × 466 physical |
| Corner radius | 144px | squircle clip |
| Safe box (general) | 48px inset | from the demo repo |
| Header side inset | **88px** | photo-calibrated — see above |
| Header top | **72px** | photo-calibrated |
| Camera keep-clear | x 176–304, y 0–64 | never draw a fake lens |
| Full-width elements | only y 144–336 | outside that band, inset your content |
| Label text | ≥ 13px (kit: 14px) | hard minimum |
| Body / task titles | ≥ 17px (kit titles: 21px) | hard minimum |
| Values / counts | ≥ 28px | hard minimum |
| Hero numbers | ≥ 48px (kit: 56px) | hard minimum |
| Tap targets | ≥ 48px | hard minimum |
| Color scheme | declared dark | the Charm WebView is locked dark and auto-darkens undeclared pages |

`kit/charm-kit.js` is a runtime guard: include it and it console-warns
about any visible element that breaks the font floors, escapes the safe
box, or enters the camera band. Add `?debug=1` to the URL to outline
offenders in red.

## Preview an app

Open the file in any browser — the stage renders at exactly 480×480:

```
apps/flow-state-tasks/index.html
```

On a real Charm, apps run as full-screen web views (Spaces). Build yours
the same way this one is built and it will fit.

## Run the self-check

```
python3 tools/check.py
```

Python 3, standard library only. It verifies the calibrated constants in
`kit/charm-kit.css`, the type-token floors, and every font size declared in
the kit and the apps, and prints a PASS/FAIL report. Run it before you
ship anything; it must pass.

## Use the tasks app

Out of the box the app runs in **demo mode**: clearly-labeled sample tasks,
so you can try the layout instantly. Check-offs and adds are local-only.

To see your real tasks there is **one manual step**:

1. In Flow State, create an API key for your account.
2. Open `apps/flow-state-tasks/app.js` and paste it into the CONFIG block
   at the top:

   ```js
   const CONFIG = {
     FLOWSTATE_BASE_URL: "https://flowstate.shluv.com/api/external",
     FLOWSTATE_API_KEY: "" // <-- your key here
   };
   ```

3. Reload the app. It loads your open tasks from
   `GET /tasks?status=open`, check-offs post to `/tasks/{id}/complete`,
   and quick-adds post to `/tasks`.

Never commit a real API key to a public repo.

Why does this step exist? The hosted Muse version of this app syncs
through Muse's own actions, so no key is ever pasted anywhere. A copy
running from this repo has no Muse behind it, so it talks to the Flow
State API directly — and that needs your key. The data layer is a small
adapter at the bottom of `app.js` (`loadTasks`, `completeTaskRemote`,
`createTaskRemote`); swap those three functions to plug in a different
task source without touching the UI.

Features: header with date, hero count of tasks left today, and an
"N of M done" progress bar; task pages of two large rows ordered overdue
first (red), then today's timed tasks by time, then untimed, then future;
tap a row to check it off; quick-add with an optional time; a Done view
to un-check; prev/next paging with page dots and swipe.

## Make your own app from the kit

1. Copy `apps/flow-state-tasks/` to `apps/your-app/`.
2. Keep the two includes — `kit/charm-kit.css` and `kit/charm-kit.js` —
   and lay out inside `.charm-stage > .charm-clip`.
3. Use the kit's type roles (`.t-label`, `.t-body`, `.t-title`,
   `.t-value`, `.t-hero`) and `.charm-header` for your header instead of
   inventing sizes.
4. Run `python3 tools/check.py`, then test on a real Charm and
   photograph it. If the photo shows clipping the preview didn't, the
   photo is right.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Michael Le.

Geometry and design guidance credited to
[jdtimothy/muse-charm-apps-demo](https://github.com/jdtimothy/muse-charm-apps-demo)
(MIT), calibrated against a physical Muse Charm.
