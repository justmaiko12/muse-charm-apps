#!/usr/bin/env python3
"""Display calibration gate and static self-check for muse-charm-apps.

FAILS (exit 1) if any of these are true:

  1. A font-size declared anywhere in kit/charm-kit.css or
     apps/**/*.css / apps/**/*.html is below the minimum for its role.
     Absolute floor: 13px for anything. Role floors come from the
     selector: hero >= 48px, value/count >= 28px, title >= 17px,
     label/date/meta >= 13px. In app code the default floor is 17px
     (body text) unless the selector names a label-ish role.
     var(--font-*) references are resolved against the kit's values.

  2. A kit type token (--font-label / --font-body / --font-title /
     --font-value / --font-hero) is configured below its floor.

  3. A calibrated constant is missing or wrong in kit/charm-kit.css:
     stage 480, radius 144, header inset 88, header top 72, safe box 48,
     camera band x 176-304 / h 64, tap minimum 48, full-width band
     y 144-336. (The 88px header inset is photo-calibrated from a real
     device — the demo repo's 48px box clipped on the physical screen.
     See docs/CHARM-REAL-DIMENSIONS.md.)

  4. The example tasks app stops using the kit (no charm-kit.css link,
     or the hero / title / value role classes disappear).

  5. The example habits app (apps/example-habits/index.html) breaks
     its spec: it must stay one self-contained file, inline the kit's
     calibrated geometry unchanged, keep the header at the calibrated
     top/inset, keep full-width rows inside y 144-336, keep refresh an
     icon-only SVG button, keep the 5-second undo, include the runtime
     scale compensation (visualViewport + --charm-comp), and drive its
     list from the data pipeline (displayOrder sort, isArchived /
     isPaused filtering).

  6. Any file under kit/ or apps/ mentions a private data source
     (this repo is a public kit: no personal endpoints, service names
     or credentials may appear in the kit or the examples).

Run:  python3 tools/check.py
Install the browser test dependency with npm ci before running directly.
"""

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KIT_CSS = ROOT / "kit" / "charm-kit.css"
APPS_DIR = ROOT / "apps"

ABSOLUTE_MIN = 13

# Calibrated constants that must appear, with these exact values,
# as CSS custom properties in kit/charm-kit.css.
CONSTANTS = {
    "--stage": 480,
    "--radius": 144,
    "--inset-safe": 48,
    "--inset-header-x": 88,   # photo-calibrated, NOT the demo 48
    "--header-top": 72,       # photo-calibrated
    "--camera-x-min": 176,
    "--camera-x-max": 304,
    "--camera-h": 64,
    "--tap-min": 48,
    "--fullwidth-top": 144,
    "--fullwidth-bottom": 336,
}

# Kit type tokens and their floors.
VAR_FLOORS = {
    "--font-label": 13,
    "--font-body": 17,
    "--font-title": 17,
    "--font-value": 28,
    "--font-hero": 48,
}

VAR_DEF_RE = re.compile(r"(--[\w-]+)\s*:\s*(\d+(?:\.\d+)?)px")
FONT_PX_RE = re.compile(r"font-size\s*:\s*(\d+(?:\.\d+)?)px")
FONT_VAR_RE = re.compile(r"font-size\s*:\s*var\((--[\w-]+)\)")

# Strings that must never appear in the public kit or examples.
PRIVATE_MARKERS = ("flowstate", "shluv")

failures = []
verified = []


def floor_for(selector: str, in_app: bool) -> int:
    s = selector.lower()
    if "hero" in s:
        return 48
    if "value" in s or "count" in s:
        return 28
    if "title" in s:
        return 17
    if any(tok in s for tok in ("label", "date", "meta", "sub", "caption", "badge")):
        return 13
    return 17 if in_app else ABSOLUTE_MIN


def selector_before(text: str, pos: int) -> str:
    """Pragmatic enclosing-selector lookup: text between the previous
    '}' (or file start) and the '{' that precedes pos."""
    start = text.rfind("}", 0, pos) + 1
    brace = text.rfind("{", 0, pos)
    if brace == -1:
        return ""
    return text[start:brace].strip()


def check_font_sizes(path: Path, kit_vars: dict, in_app: bool) -> None:
    text = path.read_text(encoding="utf-8")
    if in_app:
        # A self-contained app may define its own copies of the kit
        # tokens. Resolve var() against the file's own values first,
        # and hold those copies to the same floors as the kit's.
        local_vars = {name: float(val) for name, val in VAR_DEF_RE.findall(text)}
        for name, floor in VAR_FLOORS.items():
            if name in local_vars and local_vars[name] < floor:
                failures.append(
                    f"{path.relative_to(ROOT)}: {name} is {local_vars[name]:g}px, "
                    f"below its floor of {floor}px"
                )
        kit_vars = {**kit_vars, **local_vars}
    for m in FONT_PX_RE.finditer(text):
        size = float(m.group(1))
        sel = selector_before(text, m.start())
        floor = floor_for(sel, in_app)
        if size < ABSOLUTE_MIN:
            failures.append(
                f"{path.relative_to(ROOT)}: font-size {size:g}px in '{sel}' "
                f"is below the 13px absolute floor"
            )
        elif size < floor:
            failures.append(
                f"{path.relative_to(ROOT)}: font-size {size:g}px in '{sel}' "
                f"is below its role floor of {floor}px"
            )
    for m in FONT_VAR_RE.finditer(text):
        var = m.group(1)
        sel = selector_before(text, m.start())
        floor = floor_for(sel, in_app)
        if var not in kit_vars:
            failures.append(
                f"{path.relative_to(ROOT)}: font-size var({var}) in '{sel}' "
                f"is not defined in kit/charm-kit.css"
            )
        elif kit_vars[var] < floor:
            failures.append(
                f"{path.relative_to(ROOT)}: font-size var({var}) = {kit_vars[var]:g}px "
                f"in '{sel}' is below its role floor of {floor}px"
            )


HABITS_HTML = APPS_DIR / "example-habits" / "index.html"

# Geometry tokens the habits example inlines; they must equal the kit's.
HABITS_GEOMETRY = (
    "--stage", "--radius", "--inset-safe", "--inset-header-x", "--header-top",
    "--camera-x-min", "--camera-x-max", "--camera-h", "--tap-min",
    "--fullwidth-top", "--fullwidth-bottom",
)

# The computed browser checks validate the post-transform dimensions too.
ROW_LENGTH = r"\s*:\s*calc\((\d+)px\s*/\s*var\(--charm-comp\)\)\s*;"



def check_habits_example(kit_vars: dict) -> None:
    """Rules for apps/example-habits/index.html (the generic example)."""
    rel = "apps/example-habits/index.html"
    if not HABITS_HTML.exists():
        failures.append(f"{rel} is missing")
        return
    html = HABITS_HTML.read_text(encoding="utf-8")
    before = len(failures)

    # Single file: publishable verbatim, so nothing may be linked.
    if re.search(r"<link\b[^>]*rel=[\"']?stylesheet", html, re.I) or re.search(
        r"<script\b[^>]*\bsrc=", html, re.I
    ) or "@import" in html:
        failures.append(f"{rel}: must be self-contained (no linked CSS/JS)")
    if 'name="color-scheme" content="dark"' not in html:
        failures.append(f"{rel}: must declare color-scheme dark")

    # Inlined geometry equals the photo-calibrated kit values.
    local = {name: float(val) for name, val in VAR_DEF_RE.findall(html)}
    for name in HABITS_GEOMETRY:
        if local.get(name) != kit_vars.get(name):
            failures.append(
                f"{rel}: {name} is {local.get(name)}, kit value is {kit_vars.get(name)}"
            )

    # Kit type roles in use.
    for cls in ("t-hero", "t-value"):
        if f'class="{cls}' not in html and f" {cls}" not in html:
            failures.append(f"{rel}: kit role class .{cls} is not used")

    # Header region: starts at the calibrated header top, uses the header inset.
    hdr = re.search(r"\.hdr\s*\{([^}]*)\}", html)
    if not hdr or "var(--header-top)" not in hdr.group(1) or "var(--inset-header-x)" not in hdr.group(1):
        failures.append(f"{rel}: .hdr must sit at var(--header-top) with var(--inset-header-x) on both sides")
    elif "text-align: center" not in hdr.group(1):
        failures.append(f"{rel}: .hdr must be centered")

    # Rows (full width) stay inside the 144-336 band.
    lst = re.search(r"\.list\s*\{([^}]*)\}", html)
    if lst:
        top = re.search(r"\btop" + ROW_LENGTH, lst.group(1))
        height = re.search(r"\bheight" + ROW_LENGTH, lst.group(1))
        if not top or not height:
            failures.append(f"{rel}: .list needs a fixed top and height")
        else:
            y0, y1 = int(top.group(1)), int(top.group(1)) + int(height.group(1))
            if y0 < kit_vars["--fullwidth-top"] or y1 > kit_vars["--fullwidth-bottom"]:
                failures.append(f"{rel}: full-width rows span y {y0}-{y1}, outside 144-336")
    else:
        failures.append(f"{rel}: .list block is missing")

    # Refresh is an icon-only button: an SVG, an aria-label, no text.
    btn = re.search(r"<button\b[^>]*\bid=\"refreshBtn\"[^>]*>(.*?)</button>", html, re.S)
    if not btn:
        failures.append(f"{rel}: refresh button (#refreshBtn) is missing")
    else:
        inner = btn.group(1)
        text = re.sub(r"<[^>]+>", "", inner).strip()
        if "<svg" not in inner or text:
            failures.append(f"{rel}: refresh must be an SVG icon with no text label (found {text!r})")
        if "aria-label=" not in btn.group(0):
            failures.append(f"{rel}: refresh button needs an aria-label")

    # 5-second undo pill.
    if not re.search(r"\bUNDO_MS\s*=\s*5000\b", html):
        failures.append(f"{rel}: the Undo pill must last 5 seconds (UNDO_MS = 5000)")

    # Runtime scale compensation is part of the example's spec.
    if "visualViewport" not in html or "--charm-comp" not in html:
        failures.append(f"{rel}: scale compensation missing (visualViewport + --charm-comp)")

    # The data pipeline is part of the spec: order + visibility from data.
    for marker in ("displayOrder", "isArchived", "isPaused"):
        if marker not in html:
            failures.append(f"{rel}: data-pipeline marker {marker} is missing")

    if len(failures) == before:
        verified.append(
            "habits example: self-contained, kit geometry inlined, header at 72/88 and centered, "
            "rows in y 144-336, icon-only refresh, 5 s undo, scale compensation, data pipeline"
        )


def check_no_private_markers() -> None:
    """The public kit and examples must not reference private sources."""
    for base in (ROOT / "kit", APPS_DIR):
        if not base.exists():
            continue
        for path in sorted(base.rglob("*")):
            if path.is_file() and path.suffix in (".css", ".js", ".html", ".py", ".md"):
                text = path.read_text(encoding="utf-8", errors="ignore").lower()
                for marker in PRIVATE_MARKERS:
                    if marker in text:
                        failures.append(
                            f"{path.relative_to(ROOT)}: contains private marker {marker!r} "
                            f"(this repo is a public kit)"
                        )
    verified.append("no private data-source markers in kit/ or apps/")


def main() -> int:
    if not KIT_CSS.exists():
        print("FAIL: kit/charm-kit.css is missing")
        return 1
    kit_text = KIT_CSS.read_text(encoding="utf-8")
    kit_vars = {name: float(val) for name, val in VAR_DEF_RE.findall(kit_text)}

    # --- 3. calibrated constants -------------------------------------
    for name, want in CONSTANTS.items():
        got = kit_vars.get(name)
        if got is None:
            failures.append(f"kit/charm-kit.css: {name} is missing (expected {want}px)")
        elif got != want:
            failures.append(
                f"kit/charm-kit.css: {name} is {got:g}px, expected {want}px "
                f"(calibrated value — do not change without a real-device photo)"
            )
        else:
            verified.append(f"constant {name} = {want}px")

    doc = (ROOT / "docs/CHARM-REAL-DIMENSIONS.md").read_text(encoding="utf-8")
    rows = re.findall(r"^\| `(--[\w-]+)` \| (\d+) \|$", doc, re.M)
    if sorted(rows) != sorted((key, str(value)) for key, value in CONSTANTS.items()):
        failures.append("docs/CHARM-REAL-DIMENSIONS.md: pinned geometry table differs from kit contract")

    # --- 2. kit type tokens vs floors --------------------------------
    for name, floor in VAR_FLOORS.items():
        got = kit_vars.get(name)
        if got is None:
            failures.append(f"kit/charm-kit.css: {name} is missing (floor {floor}px)")
        elif got < floor:
            failures.append(f"kit/charm-kit.css: {name} is {got:g}px, below its floor of {floor}px")
        else:
            verified.append(f"type token {name} = {got:g}px (floor {floor}px)")

    # --- 1. font sizes in kit + apps ----------------------------------
    check_font_sizes(KIT_CSS, kit_vars, in_app=False)
    app_files = []
    if APPS_DIR.exists():
        app_files = sorted(
            p for p in APPS_DIR.rglob("*") if p.suffix in (".css", ".html")
        )
    for path in app_files:
        check_font_sizes(path, kit_vars, in_app=True)
    verified.append(f"font sizes scanned in kit/charm-kit.css + {len(app_files)} app file(s)")

    # --- 4. example tasks app still uses the kit ----------------------
    tasks_html = APPS_DIR / "example-tasks" / "index.html"
    if not tasks_html.exists():
        failures.append("apps/example-tasks/index.html is missing")
    else:
        html = tasks_html.read_text(encoding="utf-8")
        if "charm-kit.css" not in html:
            failures.append("apps/example-tasks/index.html does not link kit/charm-kit.css")
        for cls in ("t-hero", "t-title", "t-value"):
            if cls not in html and cls not in (APPS_DIR / "example-tasks" / "app.js").read_text(encoding="utf-8"):
                failures.append(f"tasks example no longer uses the kit role class .{cls}")
        verified.append("tasks example links charm-kit.css and uses kit role classes")

    # --- 5. example habits app ----------------------------------------
    check_habits_example(kit_vars)

    # --- 6. no private markers ----------------------------------------
    check_no_private_markers()

    # Exercise each actual entry page, including secondary pages and the scaffold.
    pages = [ROOT / "templates/starter/index.html"]
    for app in APPS_DIR.iterdir():
        if app.is_dir() and not (app / "index.html").is_file():
            failures.append(f"{app.relative_to(ROOT)}: missing index.html")
    pages.extend(sorted(p for p in APPS_DIR.rglob("*") if p.suffix.lower() in (".htm", ".html")))
    result = subprocess.run(
        ["node", str(ROOT / "tools/check-display.mjs")], cwd=ROOT,
        input=json.dumps({"pages": [p.relative_to(ROOT).as_posix() for p in pages],
                          "constants": CONSTANTS}), text=True,
    )
    if result.returncode:
        failures.append("rendered app calibration failed (see diagnostics above)")

    # --- report --------------------------------------------------------
    print("muse-charm-apps self-check")
    print("==========================")
    for line in verified:
        print("  ok   " + line)
    if failures:
        print()
        for line in failures:
            print("  FAIL " + line)
        print(f"\n{len(failures)} failure(s)")
        return 1
    print("\nPASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
