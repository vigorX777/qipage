#!/usr/bin/env python3
"""Render the built newtab page in a real Chromium with mocked chrome.* APIs."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8899/src/newtab/index.html"
OUT = ROOT / "artifacts" / "visual-audit"
OUT.mkdir(parents=True, exist_ok=True)

MOCK = r"""
(() => {
  const store = {};
  const listeners = [];
  const local = {
    get: (keys) => new Promise((res) => {
      if (keys == null) return res({ ...store });
      const list = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const k of list) if (k in store) out[k] = store[k];
      res(out);
    }),
    set: (obj) => new Promise((res) => { Object.assign(store, obj); res(); }),
    remove: (keys) => new Promise((res) => { (Array.isArray(keys) ? keys : [keys]).forEach(k => delete store[k]); res(); }),
    clear: () => new Promise((res) => { for (const k of Object.keys(store)) delete store[k]; res(); })
  };
  const area = { ...local, onChanged: { addListener: () => {}, removeListener: () => {} } };
  window.chrome = {
    storage: { local: area, session: area, sync: area, onChanged: { addListener: (fn) => listeners.push(fn), removeListener: () => {} } },
    runtime: { sendMessage: async () => ({ success: true }), onMessage: { addListener: () => {} }, lastError: null, getURL: (p) => p },
    permissions: { contains: async () => true, request: async () => true },
    favicon: { getFavicon: async () => ({}) },
    scripting: { executeScript: async () => [] },
    tabs: { query: async () => [], create: async () => ({}) }
  };
  window.__mock = true;
})();
"""

CONFIG = {
    "theme": "light",
    "bgType": "solid",
    "bgColorLight": "#f4f5f7",
    "bgColorDark": "#0f172a",
    "shortcuts": [
        {"id": "sc_google", "name": "Google", "url": "https://www.google.com", "createdAt": 1},
        {"id": "sc_github", "name": "GitHub", "url": "https://github.com", "createdAt": 2},
        {"id": "sc_bilibili", "name": "哔哩哔哩", "url": "https://www.bilibili.com", "createdAt": 3},
        {"id": "sc_v2ex", "name": "V2EX", "url": "https://www.v2ex.com", "createdAt": 4},
        {"id": "sc_chatgpt", "name": "ChatGPT", "url": "https://chatgpt.com", "createdAt": 5},
    ],
}


def seed(page, theme):
    cfg = dict(CONFIG)
    cfg["theme"] = theme
    page.add_init_script(MOCK)
    page.add_init_script(
        "localStorage.setItem('qipage_user_config', %s);" % json.dumps(json.dumps(cfg))
    )
    # appearance cache that the parser-blocking script reads
    page.add_init_script(
        "localStorage.setItem('qipage_appearance_v1', %s);"
        % json.dumps(json.dumps({
            "theme": theme, "bgType": "solid",
            "bgColorLight": "#f4f5f7", "bgColorDark": "#0f172a",
        }))
    )


def main():
    engines = ["google", "chatgpt", "grok", "gemini"]
    themes = ["light", "dark"]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for theme in themes:
            page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
            seed(page, theme)
            page.goto(URL, wait_until="load")
            page.wait_for_timeout(900)
            for engine in engines:
                page.click(f'.engine-tab[data-engine="{engine}"]')
                page.wait_for_timeout(1000)
                page.screenshot(path=str(OUT / f"{theme}-{engine}.png"))
                # cropped hero region
                stage = page.query_selector("#search-stage")
                if stage:
                    stage.screenshot(path=str(OUT / f"{theme}-{engine}-stage.png"))
            page.close()
        browser.close()
    print("wrote", OUT)


if __name__ == "__main__":
    main()
