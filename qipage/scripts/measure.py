#!/usr/bin/env python3
"""Measure Search Hub vertical rhythm + dock box + search width; capture hover state."""
import json
from pathlib import Path
import importlib.util
from playwright.sync_api import sync_playwright

spec = importlib.util.spec_from_file_location("shot", str(Path(__file__).with_name("shot.py")))
shot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shot)
OUT = Path(__file__).resolve().parents[1] / "artifacts" / "visual-audit"
OUT.mkdir(parents=True, exist_ok=True)

PROBE = """
(() => {
  const r = (sel) => { const e=document.querySelector(sel); if(!e) return null; const b=e.getBoundingClientRect(); return {x:+b.x.toFixed(1), y:+b.y.toFixed(1), w:+b.width.toFixed(1), h:+b.height.toFixed(1), bottom:+b.bottom.toFixed(1), right:+b.right.toFixed(1)}; };
  const grid = document.querySelector('#shortcuts-grid');
  const dock = document.querySelector('.shortcut-dock');
  const sec = document.querySelector('.shortcuts-section');
  const box = document.querySelector('.shortcut-icon-box');
  return {
    viewport: {w: innerWidth, h: innerHeight},
    heroStage: r('.brand-backdrop, .brand-hero-stage'),
    lockup: r('.brand-hero-item.active'),
    tabs: r('.search-engine-tabs'),
    searchBox: r('.search-box-wrapper'),
    shortcutsSection: r('.shortcuts-section'),
    dock: r('.shortcut-dock'),
    grid: r('#shortcuts-grid'),
    gridMinHeightInline: grid ? grid.style.minHeight : null,
    iconBox: r('.shortcut-icon-box'),
    iconBoxRadius: box ? getComputedStyle(box).borderRadius : null,
    iconBoxSize: box ? getComputedStyle(box).width : null,
    rowGap: (() => { const row=document.querySelector('.shortcut-row'); return row?getComputedStyle(row).gap:null; })(),
    docScrollH: document.documentElement.scrollHeight,
    greeting: !!document.getElementById('weather-compact-greeting')
  };
})()
"""


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        shot.seed(page, "light")
        page.goto(shot.URL, wait_until="load")
        page.wait_for_timeout(900)
        data = page.evaluate(PROBE)
        print(json.dumps(data, indent=2, ensure_ascii=False))
        # hover the dock to prove no giant white card
        page.hover(".shortcut-dock")
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / "dock-hover.png"))
        page.mouse.move(20, 700)
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / "dock-idle.png"))
        page.close()
        browser.close()


if __name__ == "__main__":
    main()
