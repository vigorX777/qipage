"""Visual and interaction regression for the aggregated result workspace.

Uses a loaded MV3 extension and synthetic local result data. It never opens an
AI website or sends a real prompt.
"""
import json
import os
import time
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"


def batch(source_tab_id=1):
    now = int(time.time() * 1000)
    base = {"status": "complete", "content": "", "links": [], "updatedAt": now}
    return {
        "batchId": "batch_visual_fixture",
        "query": "如何设计一个清晰的多引擎结果页面？",
        "sourceTabId": source_tab_id,
        "createdAt": now,
        "updatedAt": now,
        "items": {
            "google": {**base, "engine": "google", "tabId": 11, "links": [
                {"title": "设计系统参考", "url": "https://example.com/design", "snippet": "结果摘要示例"}
            ]},
            "chatgpt": {**base, "engine": "chatgpt", "tabId": 12,
                        "content": "# 核心建议\n\n先明确阅读顺序。\n\n- 保持状态清晰\n- 避免滚动跳动"},
            "grok": {**base, "engine": "grok", "tabId": 13, "status": "streaming",
                     "content": "正在生成中的回答内容，卡片应持续更新。"},
            "gemini": {**base, "engine": "gemini", "tabId": 14, "status": "submitted_unconfirmed",
                       "error": "尚未确认发送，打开 Gemini 继续",
                       "errorCode": "submission_unconfirmed"},
            "deepseek": {**base, "engine": "deepseek", "tabId": 15, "status": "failed",
                         "error": "模拟读取失败，可在原页面查看"},
        },
    }


def main():
    with TemporaryDirectory(prefix="qipage-results-") as profile, sync_playwright() as p:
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
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(f"chrome-extension://{extension_id}/src/newtab/index.html", wait_until="domcontentloaded")
            page.wait_for_selector("#shortcuts-grid .shortcut-card")
            page.bring_to_front()
            source_tab_id = page.evaluate("async () => (await chrome.tabs.getCurrent()).id")

            worker.evaluate("async b => { await chrome.runtime.sendMessage({type: 'RESULT_BATCH_UPDATED', batch: b}); }", batch(source_tab_id))
            workspace = page.locator("#result-workspace")
            workspace.wait_for(state="visible")
            cards = page.locator(".result-card")
            assert cards.count() == 5, f"expected five result cards, got {cards.count()}"
            assert "如何设计" in page.locator("[data-result-question]").inner_text()
            assert "设计系统参考" in page.locator(".result-card-google").inner_text()
            assert "结果摘要示例" in page.locator(".result-card-google").inner_text()
            assert page.locator(".result-card-google .result-snippet").inner_text() == "结果摘要示例"
            assert "正在生成" in page.locator(".result-card-grok").inner_text()
            assert "提交未确认" in page.locator(".result-card-gemini").inner_text()
            assert "尚未确认发送，打开 Gemini 继续" in page.locator(".result-card-gemini").inner_text()
            assert page.locator(".result-card-gemini [data-result-open]").inner_text() == "打开 Gemini 继续"
            assert page.locator(".result-card-chatgpt [data-result-open]").inner_text() == "查看原页"
            assert "模拟读取失败" in page.locator(".result-card-deepseek").inner_text()

            # One-click diagnostics: without opening the Service Worker console, the
            # toolbar button must hand a JSON snapshot to the clipboard API.
            copy_diagnostics = page.locator("[data-result-copy-diagnostics]")
            assert copy_diagnostics.count() == 1, "diagnostics copy button must exist in the toolbar"
            captured = page.evaluate("""async () => {
                const original = navigator.clipboard.writeText.bind(navigator.clipboard);
                let captured = null;
                navigator.clipboard.writeText = async text => { captured = text; };
                document.querySelector('[data-result-copy-diagnostics]').click();
                await new Promise(resolve => setTimeout(resolve, 50));
                navigator.clipboard.writeText = original;
                return captured;
            }""")
            assert captured, "clicking the diagnostics button must copy a report"
            report = json.loads(captured)
            # Read the expected version from the built manifest so a version bump
            # never silently turns this into a stale assertion.
            expected_version = json.loads((DIST / "manifest.json").read_text())["version"]
            assert report["v"] == expected_version, (report.get("v"), expected_version)
            assert report["engines"]["gemini"]["status"] == "submitted_unconfirmed", report["engines"]["gemini"]
            assert report["engines"]["gemini"]["errorCode"] == "submission_unconfirmed"
            # The report must never carry the question, answers, or any URL.
            assert "如何设计" not in captured and "核心建议" not in captured and "example.com" not in captured
            screenshot_path = os.environ.get("QIPAGE_RESULT_SCREENSHOT")
            if screenshot_path:
                page.screenshot(path=screenshot_path, full_page=True)

            before = cards.nth(1).bounding_box()["width"]
            page.locator(".result-card-chatgpt").hover()
            page.wait_for_timeout(220)
            page.evaluate("document.getAnimations().filter(animation => animation.effect.getComputedTiming().endTime !== Infinity).forEach(animation => animation.finish())")
            state = page.locator("[data-result-grid]").get_attribute("class")
            expanded_engine = page.locator(".result-card.is-expanded").get_attribute("data-engine") if page.locator(".result-card.is-expanded").count() else None
            computed = page.locator(".result-card-chatgpt").evaluate("el => ({grow: getComputedStyle(el).flexGrow, basis: getComputedStyle(el).flexBasis, transition: getComputedStyle(el).transition})")
            inline_style = page.locator(".result-card-chatgpt").get_attribute("style")
            expanded = page.locator(".result-card-chatgpt").bounding_box()["width"]
            contracted = page.locator(".result-card-grok").bounding_box()["width"]
            assert expanded > before * 1.8, (before, expanded, state, expanded_engine, computed, inline_style)
            assert expanded > contracted * 3.5, (expanded, contracted)
            if screenshot_path:
                shot = Path(screenshot_path)
                page.screenshot(path=str(shot.with_name(f"{shot.stem}-expanded{shot.suffix}")), full_page=True)

            page.mouse.move(4, 4)
            page.wait_for_timeout(160)
            page.evaluate("document.getAnimations().filter(animation => animation.effect.getComputedTiming().endTime !== Infinity).forEach(animation => animation.finish())")
            widths = [round(cards.nth(i).bounding_box()["width"]) for i in range(5)]
            assert max(widths) - min(widths) <= 2, widths

            page.locator("#theme-toggle-btn").click()
            page.wait_for_selector("html[data-theme='dark']")
            dark_background = page.locator(".result-card-chatgpt").evaluate("el => getComputedStyle(el).backgroundColor")
            assert dark_background.startswith("rgba(30, 41, 59"), dark_background
            if screenshot_path:
                shot = Path(screenshot_path)
                page.screenshot(path=str(shot.with_name(f"{shot.stem}-dark{shot.suffix}")), full_page=True)

            page.locator(".result-card-deepseek").focus()
            page.wait_for_timeout(40)
            page.evaluate("document.getAnimations().filter(animation => animation.effect.getComputedTiming().endTime !== Infinity).forEach(animation => animation.finish())")
            assert page.locator(".result-card-deepseek").evaluate("el => el.classList.contains('is-expanded')")

            page.locator("[data-result-close]").click()
            assert workspace.is_hidden()
            restore = page.locator("#result-workspace-restore")
            assert restore.is_visible(), "collapsed results must expose a reopen control"
            assert page.locator("[data-result-refresh]").count() == 1
            assert page.locator("[data-result-reread]").count() == 0
            updated = batch(source_tab_id)
            updated["items"]["grok"]["content"] = "更新后的流式内容"
            worker.evaluate("async b => { await chrome.runtime.sendMessage({type: 'RESULT_BATCH_UPDATED', batch: b}); }", updated)
            page.wait_for_timeout(200)
            assert workspace.is_hidden(), "a dismissed batch must stay collapsed while updates arrive"
            assert "更新" not in restore.inner_text(), "restore control should show progress rather than result content"
            restore.click()
            workspace.wait_for(state="visible")
            assert restore.is_hidden()

            page.set_viewport_size({"width": 390, "height": 844})
            mobile = batch(source_tab_id)
            mobile["batchId"] = "batch_visual_mobile"
            mobile["query"] = "移动端最新批次"
            worker.evaluate("async b => { await chrome.runtime.sendMessage({type: 'RESULT_BATCH_UPDATED', batch: b}); }", mobile)
            workspace.wait_for(state="visible")
            # Persistent desktop Chromium keeps `(hover: hover)` after a viewport resize,
            # so use the shared keyboard/touch expansion path deterministically here.
            page.locator(".result-card-chatgpt").focus()
            page.wait_for_timeout(40)
            page.evaluate("document.getAnimations().filter(animation => animation.effect.getComputedTiming().endTime !== Infinity).forEach(animation => animation.finish())")
            expanded_height = page.locator(".result-card-chatgpt").bounding_box()["height"]
            collapsed_height = page.locator(".result-card-grok").bounding_box()["height"]
            assert expanded_height > collapsed_height * 1.5, (expanded_height, collapsed_height)
            assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
            page.emulate_media(reduced_motion="reduce")
            reduced_duration = page.locator(".result-card-chatgpt").evaluate("el => getComputedStyle(el).transitionDuration")
            reduced_seconds = float(reduced_duration.split(",", 1)[0].removesuffix("s"))
            assert reduced_seconds <= 0.00001, reduced_duration
            stale = batch(source_tab_id)
            stale["batchId"] = "batch_visual_stale"
            stale["query"] = "不应覆盖页面的旧批次"
            stale["createdAt"] = mobile["createdAt"] - 1000
            worker.evaluate("async b => { await chrome.runtime.sendMessage({type: 'RESULT_BATCH_UPDATED', batch: b}); }", stale)
            page.wait_for_timeout(80)
            assert page.locator("[data-result-question]").inner_text() == "移动端最新批次"
            assert not errors, errors
            print("RESULT WORKSPACE REGRESSION PASSED")
        finally:
            context.close()


if __name__ == "__main__":
    main()
