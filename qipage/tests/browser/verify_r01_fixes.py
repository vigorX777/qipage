"""Chromium browser verification for R01-01 and R01-02 fixes."""
import os
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"

def test_r01_fixes():
    with TemporaryDirectory(prefix="qipage-r01-verify-") as profile, sync_playwright() as p:
        executable_path = os.environ.get("QIPAGE_CHROMIUM", p.chromium.executable_path)
        ctx = p.chromium.launch_persistent_context(
            profile,
            headless=False,
            executable_path=executable_path,
            args=[
                "--headless=new",
                f"--disable-extensions-except={DIST}",
                f"--load-extension={DIST}",
            ],
            viewport={"width": 1440, "height": 900},
        )
        try:
            worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=10000)
            ext_id = worker.url.split("/")[2]
            url = f"chrome-extension://{ext_id}/src/newtab/index.html"
            page = ctx.new_page()
            page.goto(url)
            page.wait_for_selector("#shortcuts-grid .shortcut-card")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(300)

            print("[Test 1] Verifying R01-01: Rapid click ChatGPT -> Google during flip...")
            # Verify initial state: Google
            active_tab = page.locator(".engine-tab.active").get_attribute("data-engine")
            assert active_tab == "google", f"Initial active tab should be google, got {active_tab}"

            # Step 1: Click ChatGPT tab
            page.locator('.engine-tab[data-engine="chatgpt"]').click()

            # Step 2: 100ms later, click Google tab
            page.wait_for_timeout(100)
            page.locator('.engine-tab[data-engine="google"]').click()

            # Step 3: Wait 800ms (exceeding the 620ms flip animation time)
            page.wait_for_timeout(800)

            # Assertions for R01-01
            final_tab = page.locator(".engine-tab.active").get_attribute("data-engine")
            assert final_tab == "google", f"Final tab should be google, got {final_tab}"

            placeholder = page.locator("#search-input").get_attribute("placeholder")
            assert "Google" in placeholder, f"Search placeholder should mention Google, got: {placeholder}"

            # Verify Hero element in DOM
            hero_text = page.locator("#brand-backdrop").inner_text()
            assert "Google" in hero_text, f"Hero text should contain Google, got: {hero_text}"
            assert "ChatGPT" not in hero_text, f"Hero text should NOT contain ChatGPT, got: {hero_text}"

            # Verify flip classes and overlays are cleanly removed
            has_flip_in_progress = page.locator("html").evaluate("el => el.classList.contains('flip-in-progress')")
            assert not has_flip_in_progress, "html should not retain flip-in-progress class"

            is_stage_flipping = page.locator("#brand-backdrop").evaluate("el => el.classList.contains('is-flipping')")
            assert not is_stage_flipping, "stage should not retain is-flipping class"

            overlay_count = page.locator(".flip-overlay").count()
            assert overlay_count == 0, f"No flip overlay should remain in DOM, found {overlay_count}"

            print("PASS [Test 1] R01-01: Rapid click back to original brand correctly retains Google without overwrite!")

            print("[Test 2] Verifying R01-02: Single background atmosphere layer & background modes...")
            # 1. Verify .brand-ambient-glow is display: none everywhere
            glow_display = page.locator(".brand-ambient-glow").evaluate("el => getComputedStyle(el).display")
            assert glow_display == "none", f".brand-ambient-glow must be display:none, got: {glow_display}"

            # 2. Solid background (default): .brand-page-ambient is visible
            ambient_display = page.locator(".brand-page-ambient").evaluate("el => getComputedStyle(el).display")
            assert ambient_display != "none", f"On solid background, .brand-page-ambient must be visible, got: {ambient_display}"

            # 3. Switch to browser background
            page.evaluate("""() => {
                document.documentElement.dataset.bgType = 'browser';
            }""")
            page.wait_for_timeout(100)
            ambient_browser = page.locator(".brand-page-ambient").evaluate("el => getComputedStyle(el).display")
            glow_browser = page.locator(".brand-ambient-glow").evaluate("el => getComputedStyle(el).display")
            assert ambient_browser == "none", f"On browser background, .brand-page-ambient must be none, got: {ambient_browser}"
            assert glow_browser == "none", f"On browser background, .brand-ambient-glow must be none, got: {glow_browser}"

            # 4. Switch to image background
            page.evaluate("""() => {
                document.documentElement.dataset.bgType = 'image';
            }""")
            page.wait_for_timeout(100)
            ambient_image = page.locator(".brand-page-ambient").evaluate("el => getComputedStyle(el).display")
            glow_image = page.locator(".brand-ambient-glow").evaluate("el => getComputedStyle(el).display")
            assert ambient_image == "none", f"On image background, .brand-page-ambient must be none, got: {ambient_image}"
            assert glow_image == "none", f"On image background, .brand-ambient-glow must be none, got: {glow_image}"

            # 5. Switch to gradient background: .brand-page-ambient is visible again
            page.evaluate("""() => {
                document.documentElement.dataset.bgType = 'gradient';
            }""")
            page.wait_for_timeout(100)
            ambient_gradient = page.locator(".brand-page-ambient").evaluate("el => getComputedStyle(el).display")
            assert ambient_gradient != "none", f"On gradient background, .brand-page-ambient must be visible, got: {ambient_gradient}"

            print("PASS [Test 2] R01-02: Single ambient layer verified; image and browser backgrounds correctly hide all background ambient glows!")

        finally:
            ctx.close()

if __name__ == "__main__":
    test_r01_fixes()
    print("ALL R01 FIX VERIFICATIONS PASSED!")
