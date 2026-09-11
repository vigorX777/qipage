#!/usr/bin/env python3
"""Capture the single-axis flip: mid-flip frames + state-sync assertions."""
from pathlib import Path
import importlib.util
from playwright.sync_api import sync_playwright

spec = importlib.util.spec_from_file_location("shot", str(Path(__file__).with_name("shot.py")))
shot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shot)
OUT = Path(__file__).resolve().parents[1] / "artifacts" / "visual-audit"
OUT.mkdir(parents=True, exist_ok=True)

STATE = """
(() => ({
  engine: document.documentElement.dataset.engine,
  activeTab: (document.querySelector('.engine-tab.active') || {}).dataset?.engine || null,
  heroEngine: (document.querySelector('.brand-hero-item.active') || {}).dataset?.engine || null,
  placeholder: (document.getElementById('search-input') || {}).placeholder || null,
  overlays: document.querySelectorAll('.flip-overlay').length,
  stageFlipping: document.getElementById('search-stage')?.classList.contains('is-flipping') || false,
  ambientOpacity: getComputedStyle(document.querySelector('.brand-page-ambient')).opacity
}))()
"""


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        shot.seed(page, "light")
        page.goto(shot.URL, wait_until="load")
        page.wait_for_timeout(900)

        # click ChatGPT, then sample frames + state during the flip
        page.click('.engine-tab[data-engine="chatgpt"]')
        samples = [
            (60, "flip-060"),
            (150, "flip-150"),
            (310, "flip-310"),
            (470, "flip-470"),
            (700, "flip-700-done"),
        ]
        elapsed = 0
        for t, name in samples:
            page.wait_for_timeout(t - elapsed)
            elapsed = t
            st = page.evaluate(STATE)
            print(f"{name:15} engine={st['engine']:8} tab={st['activeTab']:8} hero={st['heroEngine']:8} "
                  f"ph={str(st['placeholder'])[:14]:14} overlays={st['overlays']} flipping={st['stageFlipping']}")
            page.screenshot(path=str(OUT / f"{name}.png"), clip={"x": 260, "y": 150, "width": 920, "height": 360})

        print("--- final ---")
        print(page.evaluate(STATE))
        page.close()

        # rapid clicks: google -> chatgpt -> gemini -> grok quickly; must settle on last
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        shot.seed(page, "light")
        page.goto(shot.URL, wait_until="load")
        page.wait_for_timeout(900)
        for eng in ["chatgpt", "gemini", "grok"]:
            page.click(f'.engine-tab[data-engine="{eng}"]')
            page.wait_for_timeout(70)
        page.wait_for_timeout(2400)
        print("rapid-click settle:", page.evaluate(STATE))
        page.screenshot(path=str(OUT / "flip-rapid-settled.png"))
        page.close()
        browser.close()


if __name__ == "__main__":
    main()
