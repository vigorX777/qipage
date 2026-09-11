#!/usr/bin/env python3
"""Verify per-brand ambient tint (numeric) and capture fold frames + reduced-motion."""
from pathlib import Path
import importlib.util
from playwright.sync_api import sync_playwright

spec = importlib.util.spec_from_file_location("shot", str(Path(__file__).with_name("shot.py")))
shot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shot)
OUT = Path(__file__).resolve().parents[1] / "artifacts" / "visual-audit"

# sample points in CSS px on a 1440x900 viewport, chosen in empty background areas
POINTS = [(300, 200), (1140, 200), (300, 620), (1140, 620)]


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # --- per-brand ambient sampling (screenshot then read pixels) ---
        from PIL import Image
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        shot.seed(page, "light")
        page.goto(shot.URL, wait_until="load")
        page.wait_for_timeout(800)
        rows = {}
        for engine in ["google", "chatgpt", "grok", "gemini"]:
            page.click(f'.engine-tab[data-engine="{engine}"]')
            page.wait_for_timeout(1000)
            f = OUT / f"ambient-{engine}.png"
            page.screenshot(path=str(f))
            im = Image.open(f).convert("RGB")
            rows[engine] = [im.getpixel(pt) for pt in POINTS]
        print("== ambient samples (R,G,B) at fixed empty points ==")
        for engine, px in rows.items():
            print(f"{engine:8} " + "  ".join(f"{c}" for c in px))

        # --- fold frames (verify signature motion still intact) ---
        page2 = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        shot.seed(page2, "light")
        page2.goto(shot.URL, wait_until="load")
        page2.wait_for_timeout(800)
        page2.click('.engine-tab[data-engine="gemini"]')
        page2.wait_for_timeout(190)
        page2.screenshot(path=str(OUT / "fold-check.png"), clip={"x": 260, "y": 100, "width": 920, "height": 340})

        # --- reduced motion ---
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1, reduced_motion="reduce")
        page3 = ctx.new_page()
        shot.seed(page3, "light")
        page3.goto(shot.URL, wait_until="load")
        page3.wait_for_timeout(800)
        page3.click('.engine-tab[data-engine="chatgpt"]')
        page3.wait_for_timeout(500)
        page3.screenshot(path=str(OUT / "rm-check.png"))
        ctx.close()

        browser.close()
    print("done")


if __name__ == "__main__":
    main()
