"""Regression for search history, per-new-tab result scope, and result clearing.

Runs the built MV3 extension with local fixtures. Search tab creation is stubbed,
so the script never visits an external site or sends a real AI prompt.
"""
import os
import time
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"


def fixture(source_tab_id: int):
    now = int(time.time() * 1000)
    base = {"status": "complete", "content": "", "links": [], "updatedAt": now}
    return {
        "batchId": "batch_current_page_only",
        "query": "仅当前启页可见的结果",
        "sourceTabId": source_tab_id,
        "createdAt": now,
        "updatedAt": now,
        "items": {
            engine: {**base, "engine": engine}
            for engine in ["google", "chatgpt", "grok", "gemini", "deepseek"]
        },
    }


def main():
    with TemporaryDirectory(prefix="qipage-history-scope-") as profile, sync_playwright() as p:
        executable = os.environ.get("QIPAGE_CHROMIUM", p.chromium.executable_path)
        context = p.chromium.launch_persistent_context(
            profile,
            headless=False,
            executable_path=executable,
            args=["--headless=new", f"--disable-extensions-except={DIST}", f"--load-extension={DIST}"],
            viewport={"width": 1440, "height": 900},
        )
        try:
            worker = context.service_workers[0] if context.service_workers else context.wait_for_event("serviceworker", timeout=15000)
            extension_id = worker.url.split("/")[2]
            url = f"chrome-extension://{extension_id}/src/newtab/index.html"
            first = context.new_page()
            first.goto(url)
            first.wait_for_selector("#shortcuts-grid .shortcut-card")
            first.wait_for_timeout(250)

            # Record two searches through the real UI while intercepting tab creation.
            first.evaluate("""() => {
                window.__openedSearchTabs = [];
                chrome.tabs.create = async props => {
                    window.__openedSearchTabs.push(props);
                    return { id: 9000 + window.__openedSearchTabs.length };
                };
            }""")
            for query in ["第一条历史记录", "第二条历史记录"]:
                first.locator("#search-input").fill(query)
                first.locator("#search-input").press("Enter")
                first.wait_for_timeout(30)

            first.locator("#search-history-toggle").click()
            history_items = first.locator(".search-history-item")
            assert history_items.count() == 2, history_items.count()
            panel_position = first.evaluate("""() => {
                const input = document.querySelector('.search-box-wrapper').getBoundingClientRect();
                const panel = document.querySelector('#search-history-panel').getBoundingClientRect();
                return {inputBottom: input.bottom, panelTop: panel.top};
            }""")
            assert panel_position["panelTop"] >= panel_position["inputBottom"] + 7, panel_position
            assert "第二条历史记录" in history_items.nth(0).inner_text()
            assert "第一条历史记录" in history_items.nth(1).inner_text()
            history_items.nth(1).click()
            assert first.locator("#search-input").input_value() == "第一条历史记录"

            # Turning history off hides the entry point and stops new writes while retaining old entries.
            first.locator("#settings-open-btn").click()
            first.locator("#search-history-enabled").uncheck()
            first.wait_for_function("() => document.querySelector('#search-history-toggle').classList.contains('hidden')")
            first.locator("#settings-close-btn").click()
            first.locator("#search-input").fill("关闭后不记录")
            first.locator("#search-input").press("Enter")
            first.wait_for_timeout(80)
            stored_count = first.evaluate("""async () => {
                const value = (await chrome.storage.local.get('qipage_search_history')).qipage_search_history;
                return Array.isArray(value) ? value.length : 0;
            }""")
            assert stored_count == 2, stored_count

            first.locator("#settings-open-btn").click()
            first.locator("#search-history-enabled").check()
            first.wait_for_function("() => !document.querySelector('#search-history-toggle').classList.contains('hidden')")
            first.locator("#settings-close-btn").click()

            # Broadcast one synthetic batch. Only its source new-tab page may render it.
            source_tab_id = first.evaluate("async () => (await chrome.tabs.getCurrent()).id")
            second = context.new_page()
            second.goto(url)
            second.wait_for_selector("#shortcuts-grid .shortcut-card")
            second.wait_for_timeout(250)
            result = fixture(source_tab_id)
            first.evaluate("async b => chrome.storage.session.set({['qipage_result_batch_' + b.batchId]: b})", result)
            worker.evaluate("async b => chrome.runtime.sendMessage({type: 'RESULT_BATCH_UPDATED', batch: b})", result)
            first.locator("#result-workspace").wait_for(state="visible")
            second.wait_for_timeout(120)
            assert second.locator("#result-workspace").is_hidden(), "another new-tab page must not inherit the batch"

            # Collapse exposes Close; Close removes the batch and ignores delayed stale broadcasts.
            first.locator("[data-result-close]").click()
            assert first.locator("#result-workspace-clear").is_visible()
            first.locator("#result-workspace-clear").click()
            first.wait_for_function("() => document.querySelector('#result-workspace-collapsed').classList.contains('hidden')")
            stored = first.evaluate("async id => (await chrome.storage.session.get('qipage_result_batch_' + id))['qipage_result_batch_' + id]", result["batchId"])
            assert stored is None, stored
            worker.evaluate("async b => chrome.runtime.sendMessage({type: 'RESULT_BATCH_UPDATED', batch: b})", result)
            first.wait_for_timeout(120)
            assert first.locator("#result-workspace").is_hidden(), "a cleared batch must not reappear"

            # The old concave pseudo arcs are gone; the remaining top edge is a crisp two-segment join.
            seam = first.evaluate("""() => {
                const tabs = document.querySelector('.search-engine-tabs');
                const box = document.querySelector('.search-box-wrapper');
                const before = getComputedStyle(box, '::before');
                const tabBefore = getComputedStyle(tabs, '::before');
                return {
                    tabPseudoDisplay: tabBefore.display,
                    topSegmentStyle: before.borderTopStyle,
                    topSegmentWidth: before.borderTopWidth,
                    shadow: getComputedStyle(box).boxShadow,
                    horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                };
            }""")
            assert seam["tabPseudoDisplay"] == "none", seam
            assert seam["topSegmentStyle"] == "solid" and seam["topSegmentWidth"] == "1px", seam
            assert seam["horizontalOverflow"] <= 0, seam
            print("HISTORY, RESULT SCOPE, AND SEAM REGRESSION PASSED")
        finally:
            context.close()


if __name__ == "__main__":
    main()
