"""Exercise the shipping gate in a disposable checkout with good and broken apps."""
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]


def run_gate(root):
    result = subprocess.run([sys.executable, "tools/check.py"], cwd=root,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            encoding="utf-8", errors="replace")
    print(result.stdout)
    return result


def main():
    # Placing the copy here lets Node resolve the installed browser dependency.
    with TemporaryDirectory(dir=ROOT) as temp:
        root = Path(temp)
        for dirname in ("kit", "apps", "tools", "templates", "docs"):
            shutil.copytree(ROOT / dirname, root / dirname)
        subprocess.run(["node", "tools/new-app.mjs", "new-app"], cwd=root, check=True)
        today = (ROOT / "tools/fixtures/today-hash-only.html").read_text(encoding="utf-8")
        dual = root / "apps/dual-target"
        dual.mkdir()
        (dual / "index.html").write_text(today.replace("hashTarget === 'charm'",
            "hashTarget === 'charm' || (screen.width === 233 && innerWidth === 480)"), encoding="utf-8")
        good = run_gate(root)
        assert good.returncode == 0, "calibrated examples and generated app must pass"

        starter = (root / "apps/new-app/index.html").read_text(encoding="utf-8")
        bad = {
            "today": ((ROOT / "tools/fixtures/today-before-calibration.html").read_text(),
                      "include kit/charm-scale.js"),
            "inert": (starter.replace("defer src=", 'type="text/plain" src=', 1),
                      "compensation inactive"),
            "wrong-header": (starter.replace("</head>", "<style>header.charm-header { padding-left: 48px }</style></head>"),
                             "symmetric 88px insets"),
            "outside": (starter.replace("</body>", "<button>Outside</button></body>"),
                        "content outside the calibrated clip"),
            "no-transform": (starter.replace("</head>", "<style>.charm-stage { transform: none }</style></head>"),
                             "transformed by the active factor"),
            "camera": (starter.replace("</main>", '<button style="position:absolute;left:200px;top:49px">Go</button></main>'),
                       "enters camera keep-clear band"),
        }
        host = "no hash, host scale ~0.49: "
        bad.update({
            "today-hash-only": (today, host + "phone view mounted"),
            "unset-target": (starter.replace(' data-target="charm"', ''), host + 'expected html[data-target="charm"], got unset'),
            "wrong-view": (starter.replace('<main ', '<main data-view="phone" '), host + "phone view mounted"),
        })
        for name, markup in {
            "header": '<header>Today</header>',
            "footer": '<footer>Refresh</footer>',
            "row": '<div role="row">A row</div>',
        }.items():
            tag = "div" if name == "row" else name
            item = markup.replace(">", ' style="position:absolute;right:-24px;top:100px">', 1)
            bad["clipped-" + name] = (starter.replace("</main>", item + "</main>"),
                                     host + tag + " clipped by the host mask")
        for name, (html, _) in bad.items():
            app = root / "apps" / name
            app.mkdir()
            (app / "index.html").write_text(html, encoding="utf-8")
        rejected = run_gate(root)
        assert rejected.returncode == 1, "broken apps must block the build"
        for name, (_, expected) in bad.items():
            assert any(f"FAIL apps/{name}/index.html" in line and expected in line
                       for line in rejected.stdout.splitlines()), (name, expected)
        print("PASS: calibrated examples and scaffold accepted; all broken layouts and launch regressions rejected.")


if __name__ == "__main__":
    main()
