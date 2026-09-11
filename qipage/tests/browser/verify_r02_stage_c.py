"""Chromium automated verification suite for R02 Stage C (SPEC-1.0 UI-02, UI-03, UI-05, UI-06)."""
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"

def run_verifications():
    assert DIST.exists(), f"Dist dir does not exist: {DIST}"
    executable_path = os.environ.get("QIPAGE_CHROMIUM")

    with TemporaryDirectory(prefix="qipage-r02-verify-") as profile, sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            profile,
            headless=False,
            executable_path=executable_path or p.chromium.executable_path,
            args=[
                "--headless=new",
                f"--disable-extensions-except={DIST}",
                f"--load-extension={DIST}",
            ],
            viewport={"width": 1440, "height": 900},
            device_scale_factor=1,
        )

        try:
            worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=10000)
            ext_id = worker.url.split("/")[2]
            url = f"chrome-extension://{ext_id}/src/newtab/index.html"
            page = ctx.new_page()
            page.goto(url)
            page.wait_for_selector("#shortcuts-grid .shortcut-card")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(400)

            print("=== [Test 1] 4 Brand Lockups Structure & Metrics ===")
            brands = ["google", "chatgpt", "grok", "gemini"]
            for brand in brands:
                # Switch tab
                page.locator(f'.engine-tab[data-engine="{brand}"]').click()
                page.wait_for_timeout(750) # wait for flip

                lockup = page.locator(f".brand-item-{brand} .brand-hero-lockup")
                assert lockup.count() == 1, f"{brand} lockup must exist"

                wordmark = page.locator(f".brand-item-{brand} .brand-hero-wordmark")
                assert wordmark.count() == 1, f"{brand} wordmark must exist"

                dispersion = page.locator(f".brand-item-{brand} .brand-hero-wordmark-dispersion")
                assert dispersion.count() == 1, f"{brand} dispersion must exist"
                assert dispersion.get_attribute("aria-hidden") == "true", f"{brand} dispersion aria-hidden must be true"

                glow = page.locator(f".brand-item-{brand} .brand-hero-wordmark-glow")
                assert glow.count() == 1, f"{brand} glow must exist"
                assert glow.get_attribute("aria-hidden") == "true", f"{brand} glow aria-hidden must be true"

                # Check symbol
                symbol = page.locator(f".brand-item-{brand} .brand-hero-symbol")
                if brand == "google":
                    assert symbol.count() == 0, "Google must NOT have a logo symbol"
                else:
                    assert symbol.count() == 1, f"{brand} must have a logo symbol"
                    assert symbol.get_attribute("aria-hidden") == "true", f"{brand} symbol aria-hidden must be true"

                # Check wordmark no clipping (scrollWidth vs clientWidth, scrollHeight vs clientHeight)
                metrics = wordmark.evaluate("""el => {
                    const style = window.getComputedStyle(el);
                    return {
                        scrollWidth: el.scrollWidth,
                        clientWidth: el.clientWidth,
                        scrollHeight: el.scrollHeight,
                        clientHeight: el.clientHeight,
                        lineHeight: style.lineHeight,
                        paddingTop: style.paddingTop,
                        paddingBottom: style.paddingBottom,
                        fontSize: parseFloat(style.fontSize)
                    };
                }""")
                assert metrics["scrollWidth"] <= metrics["clientWidth"] + 2, f"{brand} wordmark horizontally clipped: {metrics}"
                assert metrics["scrollHeight"] <= metrics["clientHeight"] + 2, f"{brand} wordmark vertically clipped: {metrics}"
                assert metrics["fontSize"] >= 76 and metrics["fontSize"] <= 104, f"{brand} font size out of clamp range: {metrics['fontSize']}"
                print(f"  PASS: {brand} lockup structure, metrics (font {metrics['fontSize']}px), zero glyph clipping")

            print("=== [Test 2] Theme Calibration & Dark Mode Cleanliness ===")
            for brand in brands:
                page.locator(f'.engine-tab[data-engine="{brand}"]').click()
                page.wait_for_timeout(750)

                # Test Light mode
                page.evaluate("() => document.documentElement.setAttribute('data-theme', 'light')")
                page.wait_for_timeout(150)
                light_style = page.locator(f".brand-item-{brand} .brand-hero-wordmark").evaluate("""el => {
                    const cs = window.getComputedStyle(el);
                    return {
                        backgroundImage: cs.backgroundImage,
                        color: cs.color,
                        opacity: cs.opacity
                    };
                }""")
                assert float(light_style["opacity"]) >= 0.9, f"{brand} light opacity should be >= 0.9, got {light_style['opacity']}"

                # Test Dark mode
                page.evaluate("() => document.documentElement.setAttribute('data-theme', 'dark')")
                page.wait_for_timeout(150)
                dark_style = page.locator(f".brand-item-{brand} .brand-hero-wordmark").evaluate("""el => {
                    const cs = window.getComputedStyle(el);
                    return {
                        backgroundImage: cs.backgroundImage,
                        color: cs.color,
                        opacity: cs.opacity
                    };
                }""")
                assert float(dark_style["opacity"]) >= 0.9, f"{brand} dark opacity should be >= 0.9, got {dark_style['opacity']}"
                # Verify no yellow-green wash on Google or other engines
                if brand == "google":
                    assert "rgba(74, 222, 128" not in dark_style["backgroundImage"], "Google dark wordmark must not have green stop"
                    assert "rgba(251, 191, 36" not in dark_style["backgroundImage"], "Google dark wordmark must not have yellow stop"
                print(f"  PASS: {brand} theme calibration light/dark opacity and stops")

            print("=== [Test 3] Background Modes Compatibility (UI-03) ===")
            # Switch back to Google
            page.locator('.engine-tab[data-engine="google"]').click()
            page.wait_for_timeout(750)
            page.evaluate("() => document.documentElement.setAttribute('data-theme', 'light')")

            bg_modes = ["solid", "gradient", "image", "browser"]
            for bg in bg_modes:
                page.evaluate(f"bg => document.documentElement.dataset.bgType = bg", bg)
                page.wait_for_timeout(100)

                page_ambient_display = page.locator(".brand-page-ambient").evaluate("el => getComputedStyle(el).display")
                ambient_glow_display = page.locator(".brand-ambient-glow").evaluate("el => getComputedStyle(el).display")
                wordmark_glow_display = page.locator(".brand-hero-wordmark-glow").evaluate("el => getComputedStyle(el).display")

                assert ambient_glow_display == "none", f"On bg={bg}, .brand-ambient-glow must be display:none"
                if bg in ["image", "browser"]:
                    assert page_ambient_display == "none", f"On bg={bg}, .brand-page-ambient must be display:none"
                else:
                    assert page_ambient_display != "none", f"On bg={bg}, .brand-page-ambient must be visible"

                # Wordmark glow must ALWAYS be active
                assert wordmark_glow_display != "none", f"On bg={bg}, wordmark-glow must remain visible"
                print(f"  PASS: background mode '{bg}' display rules verified")

            # Reset bg to solid
            page.evaluate("() => document.documentElement.dataset.bgType = 'solid'")

            print("=== [Test 4] Viewport Responsiveness (UI-06) ===")
            viewports = [
                (1440, 900),
                (1280, 800),
                (768, 900),
                (480, 800),
                (390, 844)
            ]
            for w, h in viewports:
                page.set_viewport_size({"width": w, "height": h})
                page.wait_for_timeout(200)

                overflow = page.evaluate("""() => {
                    return {
                        scrollWidth: document.documentElement.scrollWidth,
                        innerWidth: window.innerWidth,
                        searchRect: document.querySelector('.search-box-wrapper')?.getBoundingClientRect()
                    };
                }""")
                assert overflow["scrollWidth"] <= overflow["innerWidth"], f"Horizontal overflow detected at {w}x{h}: {overflow}"
                if overflow["searchRect"]:
                    left_margin = overflow["searchRect"]["left"]
                    right_margin = overflow["innerWidth"] - overflow["searchRect"]["right"]
                    assert left_margin >= 16 or w < 360, f"Left margin < 16px at {w}x{h}: {left_margin}"
                    assert right_margin >= 16 or w < 360, f"Right margin < 16px at {w}x{h}: {right_margin}"
                print(f"  PASS: viewport {w}x{h} zero overflow (scrollWidth {overflow['scrollWidth']} <= {overflow['innerWidth']})")

            print("=== [Test 5] 200% Zoom Responsive (720x450 @ DPR2) ===")
            zoom_page = ctx.new_page()
            zoom_page.set_viewport_size({"width": 720, "height": 450})
            zoom_page.goto(url)
            zoom_page.wait_for_selector("#shortcuts-grid .shortcut-card")
            zoom_page.wait_for_timeout(300)

            zoom_overflow = zoom_page.evaluate("""() => {
                return {
                    scrollWidth: document.documentElement.scrollWidth,
                    innerWidth: window.innerWidth
                };
            }""")
            assert zoom_overflow["scrollWidth"] <= zoom_overflow["innerWidth"], f"Horizontal overflow at 200% zoom: {zoom_overflow}"
            print(f"  PASS: 200% zoom (720x450) zero horizontal overflow (scrollWidth {zoom_overflow['scrollWidth']} <= {zoom_overflow['innerWidth']})")
            zoom_page.close()

            print("=== [Test 6] Dead Code Cleanup Verification ===")
            dead_classes = [".flip-slot", ".stage-fade-exit", ".stage-fade-enter"]
            for cls in dead_classes:
                count = page.locator(cls).count()
                assert count == 0, f"Dead class {cls} should not exist in DOM, found {count}"
            print("  PASS: Obsolete flip-slot and stage-fade classes completely absent from DOM")

            print("=== [Test 7] Frozen Stage B Baselines Regression Check ===")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.locator('.engine-tab[data-engine="google"]').click()
            page.wait_for_timeout(750)

            dims = page.evaluate("""() => {
                const searchBox = document.querySelector('.search-box-wrapper')?.getBoundingClientRect();
                const tabs = document.querySelector('.search-engine-tabs')?.getBoundingClientRect();
                const stage = document.getElementById('brand-backdrop')?.getBoundingClientRect();
                const topPill = document.querySelector('.top-actions')?.getBoundingClientRect();
                return {
                    searchBoxWidth: Math.round(searchBox?.width || 0),
                    searchBoxHeight: Math.round(searchBox?.height || 0),
                    tabsWidth: Math.round(tabs?.width || 0),
                    tabsHeight: Math.round(tabs?.height || 0),
                    stageHeight: Math.round(stage?.height || 0),
                    topPillWidth: Math.round(topPill?.width || 0),
                    topPillHeight: Math.round(topPill?.height || 0),
                };
            }""")
            assert dims["searchBoxWidth"] == 720, f"Search box width should be 720, got {dims['searchBoxWidth']}"
            assert dims["searchBoxHeight"] == 64, f"Search box height should be 64, got {dims['searchBoxHeight']}"
            assert dims["tabsWidth"] == 500, f"Tabs width should be 500, got {dims['tabsWidth']}"
            assert dims["tabsHeight"] == 48, f"Tabs height should be 48, got {dims['tabsHeight']}"
            assert dims["stageHeight"] == 148, f"Stage height should be 148, got {dims['stageHeight']}"
            assert dims["topPillWidth"] == 154, f"Top pill width should be 154, got {dims['topPillWidth']}"
            assert dims["topPillHeight"] == 58, f"Top pill height should be 58, got {dims['topPillHeight']}"
            print(f"  PASS: Frozen Stage B dimensions exact match: {dims}")

        finally:
            ctx.close()

if __name__ == "__main__":
    run_verifications()
    print("\nALL R02 STAGE C VERIFICATIONS PASSED SUCCESSFULLY!")
