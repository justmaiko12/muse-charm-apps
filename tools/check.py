#!/usr/bin/env python3
"""Static self-check for muse-charm-apps.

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
     device — the demo repo's 48px box clipped on the physical screen.)
  4. The tasks app stops using the kit (no charm-kit.css link, or the
     hero / title role classes disappear from its markup).

Run:  python3 tools/check.py
Python 3, standard library only.
"""

import re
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

    # --- 4. tasks app still uses the kit ------------------------------
    tasks_html = APPS_DIR / "flow-state-tasks" / "index.html"
    if not tasks_html.exists():
        failures.append("apps/flow-state-tasks/index.html is missing")
    else:
        html = tasks_html.read_text(encoding="utf-8")
        if "charm-kit.css" not in html:
            failures.append("apps/flow-state-tasks/index.html does not link kit/charm-kit.css")
        for cls in ("t-hero", "t-title", "t-value"):
            if cls not in html and cls not in (APPS_DIR / "flow-state-tasks" / "app.js").read_text(encoding="utf-8"):
                failures.append(f"tasks app no longer uses the kit role class .{cls}")
        verified.append("tasks app links charm-kit.css and uses kit role classes")

    # --- report --------------------------------------------------------
    print("muse-charm-apps self-check")
    print("==========================")
    for line in verified:
        print(f"  ok  {line}")
    if failures:
        print()
        for line in failures:
            print(f"  FAIL  {line}")
        print(f"\nFAIL — {len(failures)} problem(s)")
        return 1
    print("\nPASS — all kit constants, type floors, and app rules verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
