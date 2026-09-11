import json
import os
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

print(f"Collecting candidate from: {DIST}")

with TemporaryDirectory(prefix="qipage-candidate-") as profile, sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(
        profile,
        headless=False,
        args=[
            "--headless=new",
            f"--disable-extensions-except={DIST}",
            f"--load-extension={DIST}",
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
    page.wait_for_timeout(500) # settle animations
    
    # Verify candidate state: Google active, light theme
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
    page.close()
    
    # 3. Collect 5 first-paint samples under 1440x900
    samples = []
    for i in range(5):
        sample_page = ctx.new_page()
        sample_page.set_viewport_size({"width": 1440, "height": 900})
        t0 = time.perf_counter()
        sample_page.goto(url, wait_until="commit")
        sample_page.wait_for_selector("#shortcuts-grid .shortcut-card")
        t_card = (time.perf_counter() - t0) * 1000
        
        # Get Performance Timing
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
    
    # Calculate median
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
        "loadDirectory": str(DIST),
        "gitCommitCandidate": "53085e0",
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
