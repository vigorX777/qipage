import argparse
import hashlib
import json
import os
import subprocess
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"
EVIDENCE_DIR = ROOT.parent / "docs" / "v1.1" / "evidence"
ARTIFACTS_DIR = ROOT / "artifacts" / "v1.1" / "candidate"

EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

def compute_sha256(filepath: Path) -> str:
    h = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()

def get_dist_fingerprints(dist_dir: Path) -> dict:
    fingerprints = {}
    target_rel_paths = [
        "assets/newtab.js",
        "assets/newtab.css",
        "background.js",
        "src/newtab/index.html"
    ]
    for rel in target_rel_paths:
        p = dist_dir / rel
        if p.exists():
            fingerprints[rel] = compute_sha256(p)
    return fingerprints

def get_git_info(commit_override=None, branch_override=None):
    commit = commit_override
    if not commit:
        try:
            commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=str(ROOT), text=True).strip()
        except Exception:
            commit = "unknown"
    branch = branch_override
    if not branch:
        try:
            branch = subprocess.check_output(["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=str(ROOT), text=True).strip()
        except Exception:
            branch = "codex/atmosphere-v1.1"
    return commit, branch

def run_capture():
    parser = argparse.ArgumentParser(description="Capture R02 candidate evidence and performance samples.")
    parser.add_argument("--commit", help="Git commit SHA for candidate", default=None)
    parser.add_argument("--branch", help="Git branch for candidate", default=None)
    parser.add_argument("--dist", help="Dist directory path", default=str(DIST))
    args = parser.parse_args()

    dist_dir = Path(args.dist).resolve()
    assert dist_dir.exists(), f"Dist directory does not exist: {dist_dir}"

    commit_sha, branch_name = get_git_info(args.commit, args.branch)
    fingerprints = get_dist_fingerprints(dist_dir)
    print(f"Candidate Git Commit: {commit_sha} ({branch_name})")
    print(f"Dist Fingerprints:\n{json.dumps(fingerprints, indent=2)}")

    executable_path = os.environ.get("QIPAGE_CHROMIUM")

    with TemporaryDirectory(prefix="qipage-candidate-") as profile, sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            profile,
            headless=False,
            executable_path=executable_path or p.chromium.executable_path,
            args=[
                "--headless=new",
                f"--disable-extensions-except={dist_dir}",
                f"--load-extension={dist_dir}",
            ],
            viewport={"width": 1440, "height": 900},
            device_scale_factor=1,
        )

        browser_version = ctx.browser.version if ctx.browser else "Chromium (Playwright)"
        print(f"Browser version: {browser_version}")

        worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=10000)
        ext_id = worker.url.split("/")[2]
        url = f"chrome-extension://{ext_id}/src/newtab/index.html"
        print(f"Extension ID: {ext_id}")

        # 1. Warm-up and capture 1440x900 standard candidate screenshot
        page = ctx.new_page()
        page.goto(url)
        page.wait_for_selector("#shortcuts-grid .shortcut-card")
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(600)

        active_tab = page.locator(".engine-tab.active").inner_text()
        theme = page.locator("html").get_attribute("data-theme")
        print(f"Active tab: {active_tab}, theme: {theme}")

        screenshot_1440_path = EVIDENCE_DIR / "候选-Google浅色-1440x900.png"
        page.screenshot(path=str(screenshot_1440_path))
        page.screenshot(path=str(ARTIFACTS_DIR / "candidate-google-light-1440x900.png"))
        print(f"Saved 1440x900 candidate screenshot: {screenshot_1440_path}")

        # 2. Capture 1640x960 supplementary candidate screenshot
        page.set_viewport_size({"width": 1640, "height": 960})
        page.wait_for_timeout(300)
        screenshot_1640_path = EVIDENCE_DIR / "候选-Google浅色-1640x960.png"
        page.screenshot(path=str(screenshot_1640_path))
        page.screenshot(path=str(ARTIFACTS_DIR / "candidate-google-light-1640x960.png"))
        print(f"Saved 1640x960 candidate screenshot: {screenshot_1640_path}")

        # 3. Responsive narrow viewports V07 (1280x800, 768x900, 480x800, 390x844, 320x800)
        responsive_sizes = [
            ("候选-Google浅色-1280x800.png", 1280, 800),
            ("候选-Google浅色-768x900.png", 768, 900),
            ("候选-Google浅色-480x800.png", 480, 800),
            ("候选-Google浅色-390x844.png", 390, 844),
            ("候选-Google浅色-320x800.png", 320, 800),
        ]
        for fname, w, h in responsive_sizes:
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(250)
            p_path = EVIDENCE_DIR / fname
            page.screenshot(path=str(p_path))
            print(f"Saved responsive screenshot {w}x{h}: {p_path}")

        # 4. V01 Matrix: 4 brands x 2 themes x 2 states = 16 screenshots
        brands = [
            ("google", "Google"),
            ("chatgpt", "ChatGPT"),
            ("grok", "Grok"),
            ("gemini", "Gemini")
        ]
        themes = [
            ("light", "浅色"),
            ("dark", "深色")
        ]

        v01_page = ctx.new_page()
        v01_page.set_viewport_size({"width": 1440, "height": 900})
        v01_page.goto(url)
        v01_page.wait_for_selector("#shortcuts-grid .shortcut-card")
        v01_page.wait_for_timeout(400)

        for engine_key, engine_name in brands:
            v01_page.locator(f'.engine-tab[data-engine="{engine_key}"]').click()
            v01_page.wait_for_timeout(750)

            for theme_key, theme_name in themes:
                v01_page.evaluate(f"t => document.documentElement.setAttribute('data-theme', t)", theme_key)
                v01_page.wait_for_timeout(200)

                # State 1: Default (blur search input)
                v01_page.evaluate("() => document.getElementById('search-input')?.blur()")
                v01_page.wait_for_timeout(200)
                default_filename = f"候选-{engine_name}-{theme_name}-默认.png"
                v01_page.screenshot(path=str(EVIDENCE_DIR / default_filename))
                print(f"Saved V01 screenshot: {default_filename}")

                # State 2: Focused search input
                v01_page.evaluate("() => document.getElementById('search-input')?.focus()")
                v01_page.wait_for_timeout(200)
                focus_filename = f"候选-{engine_name}-{theme_name}-聚焦.png"
                v01_page.screenshot(path=str(EVIDENCE_DIR / focus_filename))
                print(f"Saved V01 screenshot: {focus_filename}")

        # Reset theme to light, switch back to google, blur input
        v01_page.evaluate("() => document.documentElement.setAttribute('data-theme', 'light')")
        v01_page.locator('.engine-tab[data-engine="google"]').click()
        v01_page.wait_for_timeout(750)
        v01_page.evaluate("() => document.getElementById('search-input')?.blur()")

        # 5. Background mode screenshots: browser, image, solid, gradient (UI-03 verification)
        bg_modes = [
            ("候选-Google-背景-browser默认.png", "browser"),
            ("候选-Google-背景-image.png", "image"),
            ("候选-Google-背景-solid.png", "solid"),
            ("候选-Google-背景-gradient.png", "gradient"),
        ]
        for bg_filename, bg_val in bg_modes:
            v01_page.evaluate(f"val => document.documentElement.dataset.bgType = val", bg_val)
            v01_page.wait_for_timeout(250)
            bg_path = EVIDENCE_DIR / bg_filename
            v01_page.screenshot(path=str(bg_path))
            print(f"Saved background mode screenshot ({bg_val}): {bg_path}")

        v01_page.close()
        page.close()

        # 6. 200% Zoom screenshot V08 (Standard: viewport 720x450 with DPR=2)
        print("Capturing 200% zoom screenshot with standard 720x450 @ DPR2...")
        with TemporaryDirectory(prefix="qipage-zoom-") as zoom_profile:
            zoom_ctx = p.chromium.launch_persistent_context(
                zoom_profile,
                headless=False,
                executable_path=executable_path or p.chromium.executable_path,
                args=[
                    "--headless=new",
                    f"--disable-extensions-except={dist_dir}",
                    f"--load-extension={dist_dir}",
                ],
                viewport={"width": 720, "height": 450},
                device_scale_factor=2,
            )
            zoom_page = zoom_ctx.new_page()
            zoom_page.goto(url)
            zoom_page.wait_for_selector("#shortcuts-grid .shortcut-card")
            zoom_page.wait_for_load_state("networkidle")
            zoom_page.wait_for_timeout(500)
            zoom_path = EVIDENCE_DIR / "候选-Google浅色-1440x900-200%缩放.png"
            zoom_page.screenshot(path=str(zoom_path))
            print(f"Saved standard 200% zoom screenshot: {zoom_path}")
            zoom_ctx.close()

        # 7. Collect 5 first-paint performance samples under 1440x900
        print("Collecting 5 first-paint performance samples...")
        samples = []
        for i in range(5):
            sample_page = ctx.new_page()
            sample_page.set_viewport_size({"width": 1440, "height": 900})
            t0 = time.perf_counter()
            sample_page.goto(url, wait_until="commit")
            sample_page.wait_for_selector("#shortcuts-grid .shortcut-card")
            t_card = (time.perf_counter() - t0) * 1000

            timing = sample_page.evaluate("""() => {
                const nav = performance.getEntriesByType('navigation')[0];
                const paints = performance.getEntriesByType('paint');
                const fp = paints.find(p => p.name === 'first-paint');
                const fcp = paints.find(p => p.name === 'first-contentful-paint');
                return {
                    domContentLoaded: nav ? nav.domContentLoadedEventEnd : null,
                    loadEventEnd: nav ? nav.loadEventEnd : null,
                    firstPaint: fp ? fp.startTime : null,
                    firstContentfulPaint: fcp ? fcp.startTime : null,
                    responseStart: nav ? nav.responseStart : null,
                };
            }""")
            sample = {
                "attempt": i + 1,
                "wallClockToCardMs": round(t_card, 2),
                "domContentLoadedMs": round(timing["domContentLoaded"], 2) if timing["domContentLoaded"] else None,
                "firstPaintMs": round(timing["firstPaint"], 2) if timing["firstPaint"] else None,
                "firstContentfulPaintMs": round(timing["firstContentfulPaint"], 2) if timing["firstContentfulPaint"] else None,
                "loadEventEndMs": round(timing["loadEventEnd"], 2) if timing["loadEventEnd"] else None,
            }
            samples.append(sample)
            print(f"Sample {i+1}: {sample}")
            sample_page.close()

        def median(values):
            s = sorted([v for v in values if v is not None])
            if not s: return None
            mid = len(s) // 2
            return s[mid] if len(s) % 2 != 0 else (s[mid - 1] + s[mid]) / 2

        med_wall = median([s["wallClockToCardMs"] for s in samples])
        med_fcp = median([s["firstContentfulPaintMs"] for s in samples])
        med_fp = median([s["firstPaintMs"] for s in samples])
        med_dcl = median([s["domContentLoadedMs"] for s in samples])

        summary = {
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
            "browser": browser_version,
            "dpr": 1,
            "viewport": "1440x900",
            "supplementaryViewport": "1640x960",
            "extensionId": ext_id,
            "loadDirectory": str(dist_dir),
            "gitCommitCandidate": commit_sha,
            "gitBranch": branch_name,
            "distFingerprints": fingerprints,
            "condition": "warm cache, default initial fixtures (5 shortcuts, Google light)",
            "samples": samples,
            "medians": {
                "wallClockToCardMs": round(med_wall, 2) if med_wall else None,
                "firstContentfulPaintMs": round(med_fcp, 2) if med_fcp else None,
                "firstPaintMs": round(med_fp, 2) if med_fp else None,
                "domContentLoadedMs": round(med_dcl, 2) if med_dcl else None,
            }
        }

        json_path = EVIDENCE_DIR / "候选-性能样本.json"
        json_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False))
        (ARTIFACTS_DIR / "candidate-samples.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False))
        print(f"Candidate collection completed successfully! Summary:\n{json.dumps(summary['medians'], indent=2)}")

        ctx.close()

if __name__ == "__main__":
    run_capture()
