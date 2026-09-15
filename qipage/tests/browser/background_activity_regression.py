"""Real Chromium regression for marked background AI tabs.

The temporary extension copy grants the five engine origins. Every HTTP URL is
intercepted and fulfilled locally, so the test exercises Chrome's actual MV3
registration/injection/tab APIs without contacting an AI service or account.
"""

import json
import os
import re
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"
AI_URL = re.compile(
    r"https://(?:www\.google\.com|chatgpt\.com|grok\.com|gemini\.google\.com|chat\.deepseek\.com)/.*"
)

STARTUP_HEAD = """<head><meta charset="utf-8">
<script>
window.__startupState = {
  hidden: document.hidden,
  visibilityState: document.visibilityState,
  focused: document.hasFocus(),
  hash: location.hash
};
</script></head>"""

MOCK_PAGES = {
    "chatgpt.com": f"""<!doctype html><html>{STARTUP_HEAD}<body>
<div id="prompt-textarea" contenteditable="true"></div>
<button data-testid="send-button">Send</button>
<script>
const input = document.querySelector('#prompt-textarea');
document.querySelector('[data-testid="send-button"]').addEventListener('click', () => requestAnimationFrame(() => {{
  document.body.dataset.submitCount = String(Number(document.body.dataset.submitCount || 0) + 1);
  document.body.dataset.submitted = input.textContent;
  input.textContent = '';
  input.dispatchEvent(new Event('input', {{ bubbles: true }}));
  const answer = document.createElement('div');
  answer.setAttribute('data-message-author-role', 'assistant');
  answer.innerHTML = '<div class="markdown">chatgpt final answer</div>';
  document.body.append(answer);
}}));
</script></body></html>""",
    "grok.com": f"""<!doctype html><html>{STARTUP_HEAD}<body>
<textarea data-testid="chat-input"></textarea>
<button data-testid="chat-submit">Send</button>
<script>
const input = document.querySelector('[data-testid="chat-input"]');
document.querySelector('[data-testid="chat-submit"]').addEventListener('click', () => requestAnimationFrame(() => {{
  document.body.dataset.submitCount = String(Number(document.body.dataset.submitCount || 0) + 1);
  document.body.dataset.submitted = input.value;
  input.value = '';
  input.dispatchEvent(new Event('input', {{ bubbles: true }}));
  const answer = document.createElement('article');
  answer.setAttribute('aria-label', 'Grok');
  answer.textContent = 'mock streaming';
  document.body.append(answer);
  requestAnimationFrame(() => {{
    answer.textContent = 'grok final answer';
    const regenerate = document.createElement('button');
    regenerate.setAttribute('aria-label', 'Regenerate');
    answer.append(regenerate);
  }});
}}));
</script></body></html>""",
    "gemini.google.com": f"""<!doctype html><html>{STARTUP_HEAD}<body>
<rich-textarea><div class="ql-editor" contenteditable="true" role="textbox"></div></rich-textarea>
<button aria-label="Send">Send</button>
<script>
const input = document.querySelector('.ql-editor');
const renderSubmittedTurn = (question) => {{
  document.body.dataset.submitCount = sessionStorage.getItem('mock-gemini-submit-count') || '0';
  document.body.dataset.submitted = question;
  const userQuery = document.createElement('user-query');
  userQuery.innerHTML = '<div class="query-text"></div>';
  userQuery.querySelector('.query-text').textContent = question;
  document.body.append(userQuery);
  requestAnimationFrame(() => {{
    const response = document.createElement('model-response');
    response.innerHTML = '<div class="markdown-main-panel"><p>gemini final answer</p></div>';
    const target = response.querySelector('p');
    const stalled = {{
      animationName: 'fade-in-text', currentTime: 0, playState: 'running',
      effect: {{ target, getComputedTiming: () => ({{ endTime: 400, activeDuration: 400, iterations: 1 }}) }},
      finish() {{ this.playState = 'finished'; this.currentTime = 400; }}
    }};
    response.getAnimations = () => [stalled];
    target.addEventListener('animationend', () => {{
      if (response.querySelector('[aria-label="重做"]')) return;
      const redo = document.createElement('button');
      redo.setAttribute('aria-label', '重做');
      response.append(redo);
    }});
    document.body.append(response);
  }});
}};
const resumedQuestion = sessionStorage.getItem('mock-gemini-question');
if (resumedQuestion) {{
  sessionStorage.removeItem('mock-gemini-question');
  renderSubmittedTurn(resumedQuestion);
}}
const submit = () => {{
  const question = input.textContent;
  sessionStorage.setItem('mock-gemini-question', question);
  sessionStorage.setItem('mock-gemini-submit-count', String(Number(sessionStorage.getItem('mock-gemini-submit-count') || 0) + 1));
  // A real submission can replace the document before executeScript resolves. The
  // persisted dispatched task must make the next document collect without resending.
  location.href = '/app/mock-session';
}};
// Starvation model, not a veto: Enter is accepted at once, but the real send
// continuation waits for the composer's own finite animation to end. In a hidden
// tab that animation never advances, so only the bridge's stall compensation
// (finish + completion event) can let the submission proceed. A synthetic click is
// still recorded and never submits, so no click path can mask the stall.
let pendingSubmit = false;
const armStalledComposerAnimation = () => {{
  if (pendingSubmit) return;
  pendingSubmit = true;
  document.body.dataset.pendingTransition = '1';
  // Submission replaces this document, so the starvation evidence lives in
  // sessionStorage where the resumed document can still assert on it.
  sessionStorage.setItem('mock-gemini-pending-transition', '1');
  const stalled = {{
    animationName: 'composer-send-ready', currentTime: 0, playState: 'running',
    effect: {{ target: sendButton, getComputedTiming: () => ({{ endTime: 400, activeDuration: 400, iterations: 1 }}) }},
    finish() {{ this.playState = 'finished'; this.currentTime = 400; }}
  }};
  sendButton.getAnimations = () => {{
    sessionStorage.setItem('mock-gemini-animations-queried', '1');
    return pendingSubmit ? [stalled] : [];
  }};
  sendButton.addEventListener('animationend', () => {{
    if (!pendingSubmit) return;
    pendingSubmit = false;
    document.body.dataset.transitionCompleted = '1';
    sessionStorage.setItem('mock-gemini-transition-completed', '1');
    submit();
  }}, {{ once: true }});
}};
// The real submit affordance is the send control, not the editor. A click on it
// arms the stalled composer animation; Enter deliberately does nothing, so the run
// proves the extension reached the site's actual entry point.
const sendButton = document.querySelector('button[aria-label="Send"]');
sendButton.addEventListener('click', () => {{
  document.body.dataset.buttonClickCount = String(Number(document.body.dataset.buttonClickCount || 0) + 1);
  sessionStorage.setItem('mock-gemini-button-clicks', String(Number(sessionStorage.getItem('mock-gemini-button-clicks') || 0) + 1));
  armStalledComposerAnimation();
}});
input.addEventListener('keydown', event => {{
  if (event.key !== 'Enter') return;
  event.preventDefault();
  document.body.dataset.enterCount = String(Number(document.body.dataset.enterCount || 0) + 1);
  sessionStorage.setItem('mock-gemini-enter-count', String(Number(sessionStorage.getItem('mock-gemini-enter-count') || 0) + 1));
}});
</script></body></html>""",
    "chat.deepseek.com": f"""<!doctype html><html>{STARTUP_HEAD}<body>
<div class="ds-virtual-list" style="width:800px;height:600px"><div class="ds-virtual-list-items"></div></div>
<div><div><textarea id="chat-input"></textarea></div><div><div role="button" class="ds-button--primary ds-button--circle">Send</div></div></div>
<script>
const input = document.querySelector('#chat-input');
document.querySelector('.ds-button--primary').addEventListener('click', () => requestAnimationFrame(() => {{
  document.body.dataset.submitCount = String(Number(document.body.dataset.submitCount || 0) + 1);
  document.body.dataset.submitted = input.value;
  input.value = '';
  input.dispatchEvent(new Event('input', {{ bubbles: true }}));
  const list = document.querySelector('.ds-virtual-list');
  new ResizeObserver(() => {{
    if (document.querySelector('.ds-assistant-message-main-content')) return;
    const boundary = document.createElement('div');
    boundary.setAttribute('data-virtual-list-item-key', 'assistant-message');
    boundary.innerHTML = '<div class="ds-assistant-message-main-content"><div class="ds-think-content">deepseek private reasoning</div><div class="ds-markdown">deepseek final answer</div></div><div role="button" aria-label="重新生成"></div>';
    document.querySelector('.ds-virtual-list-items').append(boundary);
  }}).observe(list);
}}));
</script></body></html>""",
}

GOOGLE_PAGE = """<!doctype html><html><body><div id="search"><div class="g">
<a href="https://example.test/result"><h3>local google result</h3></a>
<div class="VwiC3b">local google snippet</div>
</div></div></body></html>"""


def send(page, message):
    return page.evaluate("async m => chrome.runtime.sendMessage(m)", message)


def main():
    with TemporaryDirectory(prefix="qipage-activity-extension-") as extension_dir, \
            TemporaryDirectory(prefix="qipage-activity-profile-") as profile, \
            sync_playwright() as playwright:
        extension = Path(extension_dir)
        shutil.copytree(DIST, extension, dirs_exist_ok=True)
        # Fault injection: native frame and ResizeObserver callbacks never run.
        # The product bridge must recover submission, virtual-list layout and
        # Gemini's stalled response-finalization animation from its own heartbeat.
        bridge_path = extension / "page-activity-main.js"
        bridge_source = bridge_path.read_text()
        # QIPAGE_NO_STALL_FIX removes only the composer-region stall compensation from
        # the product bridge, so the identical run must fail: fail->fix contrast.
        if os.environ.get("QIPAGE_NO_STALL_FIX") == "1":
            # `[] && [x]` would still evaluate to [x]; assign the real roots to an
            # unused binding instead so the composer loop genuinely iterates nothing.
            patched = bridge_source.replace(
                "    const composerRoots = [",
                "    const composerRoots = []; const _qipageDisabledComposerRoots = [",
                1,
            )
            assert patched != bridge_source, "composerRoots marker not found; contrast disabled"
            bridge_source = patched
        bridge_path.write_text("const hiddenDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden'); "
                               "Object.defineProperty(Document.prototype, 'hidden', {...hiddenDescriptor, get: () => true}); "
                               "let frameId = 0; window.requestAnimationFrame = () => ++frameId; "
                               "window.cancelAnimationFrame = () => {}; window.setTimeout = () => ++frameId; "
                               "window.ResizeObserver = class { constructor(callback) { this.callback = callback; } "
                               "observe() {} unobserve() {} disconnect() {} };\n" + bridge_source)
        manifest_path = extension / "manifest.json"
        manifest = json.loads(manifest_path.read_text())
        manifest["host_permissions"] = [
            "https://www.google.com/*",
            "https://chatgpt.com/*",
            "https://grok.com/*",
            "https://gemini.google.com/*",
            "https://chat.deepseek.com/*",
        ]
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False))

        executable = os.environ.get("QIPAGE_CHROMIUM", playwright.chromium.executable_path)
        context = playwright.chromium.launch_persistent_context(
            profile,
            headless=True,
            executable_path=executable,
            args=[
                f"--disable-extensions-except={extension}",
                f"--load-extension={extension}",
            ],
            ignore_default_args=[
                "--disable-background-timer-throttling",
                "--disable-backgrounding-occluded-windows",
                "--disable-renderer-backgrounding",
            ],
            viewport={"width": 1280, "height": 800},
        )

        def fulfill(route):
            host = route.request.url.split("/")[2]
            body = GOOGLE_PAGE if host == "www.google.com" else MOCK_PAGES[host]
            if host == "grok.com" and os.environ.get("QIPAGE_RECOVERY_PROBE") == "1":
                body = body.replace("</body>", """<script>
const loads = Number(sessionStorage.getItem('composer-recovery-probe') || 0) + 1;
sessionStorage.setItem('composer-recovery-probe', String(loads));
if (loads === 1) {
  document.querySelector('textarea').remove();
  document.querySelector('[data-testid="chat-submit"]').remove();
}
</script></body>""")
            route.fulfill(status=200, content_type="text/html", body=body)

        context.route("**/*", lambda route: fulfill(route) if AI_URL.fullmatch(route.request.url) else route.continue_())
        try:
            worker = context.service_workers[0] if context.service_workers else context.wait_for_event(
                "serviceworker", timeout=15000
            )
            extension_id = worker.url.split("/")[2]
            source = context.new_page()
            page_errors = []
            source.on("pageerror", lambda error: page_errors.append(str(error)))
            source.goto(f"chrome-extension://{extension_id}/src/newtab/index.html")
            source.wait_for_load_state("networkidle")
            source.wait_for_timeout(1000)

            assert source.locator('#search-multi-toggle').get_attribute('aria-checked') == 'false'
            source.locator('#search-multi-toggle').click()
            assert source.locator('#search-multi-toggle').get_attribute('aria-checked') == 'true', {
                "errors": page_errors,
                "resources": source.evaluate("() => performance.getEntriesByType('resource').map(item => item.name)"),
                "shortcuts": source.locator("#shortcuts-grid .shortcut-card").count(),
            }
            granted = source.evaluate("async origins => chrome.permissions.contains({origins})", manifest["host_permissions"])
            assert granted is True
            source.locator('#search-input').fill('background bridge probe')
            source.locator('#search-submit-btn').click()
            current = None
            for _ in range(100):
                stored = source.evaluate("async () => chrome.storage.session.get(null)")
                current = next((value for key, value in stored.items()
                                if key.startswith("qipage_result_batch_")), None)
                if current:
                    break
                source.wait_for_timeout(50)
            assert current, {
                "storage": stored,
                "input": source.locator('#search-input').input_value(),
                "tabs": source.evaluate("async () => chrome.tabs.query({})"),
            }
            batch_id = current["batchId"]

            pages = {}
            for _ in range(400 if os.environ.get("QIPAGE_RECOVERY_PROBE") == "1" else 80):
                pages = {
                    host: next((page for page in context.pages if page.url.startswith(f"https://{host}/")), None)
                    for host in MOCK_PAGES
                }
                if all(page and page.locator("body").get_attribute("data-submitted") for page in pages.values()):
                    break
                source.wait_for_timeout(100)
            assert all(pages.values()), [page.url for page in context.pages]

            tabs = source.evaluate("async () => chrome.tabs.query({})")
            assert sum(1 for tab in tabs if tab["active"]) == 1, tabs
            stored_batch = source.evaluate(
                "async id => (await chrome.storage.session.get('qipage_result_batch_' + id))['qipage_result_batch_' + id]",
                batch_id,
            )
            target_ids = {item["tabId"] for item in stored_batch["items"].values() if item.get("tabId")}
            target_tabs = [tab for tab in tabs if tab["id"] in target_ids]
            assert len(target_tabs) == 5 and all(tab["active"] is False for tab in target_tabs), target_tabs

            for host, page in pages.items():
                startup = page.evaluate("window.__startupState")
                assert startup == {
                    "hidden": False,
                    "visibilityState": "visible",
                    "focused": True,
                    "hash": "",
                }, (host, startup)
                assert page.locator("body").get_attribute("data-submitted") == "background bridge probe", host
                assert "qipage-activity" not in page.url, page.url
                if host == "gemini.google.com":
                    # 提交走真实发送控件（断言见下方 sessionStorage 计数）；
                    # 该属性在提交引发的文档导航后不再存在，不能在这里断言。
                    assert page.locator("body").get_attribute("data-button-click-count") is None
                    # Fail->fix contrast: submit was armed behind a stalled composer
                    # animation, the bridge inspected it, and only its compensation
                    # could fire the completion event that let submission proceed.
                    gemini_state = page.evaluate(
                        """() => ({
                            pending: sessionStorage.getItem('mock-gemini-pending-transition'),
                            queried: sessionStorage.getItem('mock-gemini-animations-queried'),
                            completed: sessionStorage.getItem('mock-gemini-transition-completed'),
                            enters: sessionStorage.getItem('mock-gemini-enter-count'),
                            clicks: sessionStorage.getItem('mock-gemini-button-clicks'),
                        })"""
                    )
                    assert gemini_state["pending"] == "1", gemini_state
                    assert gemini_state["queried"] == "1", gemini_state
                    assert gemini_state["completed"] == "1", gemini_state
                    # 提交必须走站点真实发送控件；Enter 不是提交路径。
                    assert gemini_state["clicks"] == "1", gemini_state
                    assert gemini_state["enters"] is None, gemini_state

            if os.environ.get("QIPAGE_RECOVERY_PROBE") == "1":
                assert pages["grok.com"].evaluate("sessionStorage.getItem('composer-recovery-probe')") == "2"

            registrations = worker.evaluate("async () => chrome.scripting.getRegisteredContentScripts()")
            activity_registrations = [item for item in registrations if item["id"].startswith("qipage-activity-")]
            assert len(activity_registrations) == 4, activity_registrations
            assert all(item["runAt"] == "document_start" for item in activity_registrations)
            assert all(item["world"] == "MAIN" for item in activity_registrations)

            batch = None
            for _ in range(80):
                stored = source.evaluate(
                    "async id => chrome.storage.session.get('qipage_result_batch_' + id)", batch_id
                )
                batch = stored.get(f"qipage_result_batch_{batch_id}")
                if batch and all(item["status"] == "complete" for item in batch["items"].values()):
                    break
                source.wait_for_timeout(100)
            assert batch is not None
            assert all(item["status"] == "complete" for item in batch["items"].values()), batch["items"]
            assert "chatgpt final answer" in batch["items"]["chatgpt"]["content"]
            assert "grok final answer" in batch["items"]["grok"]["content"]
            assert "gemini final answer" in batch["items"]["gemini"]["content"]
            assert "deepseek final answer" in batch["items"]["deepseek"]["content"]
            assert "deepseek private reasoning" not in batch["items"]["deepseek"]["content"]
            assert batch["items"]["google"]["links"][0]["title"] == "local google result"
            gemini_diagnostics = batch["items"]["gemini"].get("diagnostics", [])
            dispatched = next(item for item in gemini_diagnostics if item["stage"] == "submission_dispatched")
            assert dispatched["nativeVisibility"] in ("hidden", "visible"), dispatched
            assert 0 <= dispatched["schedulingDelayMs"] <= 60000, dispatched
            completed = next(item for item in gemini_diagnostics if item["stage"] == "complete")
            assert completed["resultLength"] == len("gemini final answer"), completed
            diagnostic_json = json.dumps(gemini_diagnostics, ensure_ascii=False)
            assert "background bridge probe" not in diagnostic_json and "gemini final answer" not in diagnostic_json

            # Reinstall after collector loss, while the full response is already in DOM.
            # Clear cached results so old success cannot conceal a broken recovery.
            worker.evaluate("""async batch => {
              for (const item of Object.values(batch.items)) {
                await chrome.scripting.executeScript({target: {tabId: item.tabId},
                  func: () => window.__qipageCollector?.stop()});
                item.status = 'waiting'; item.content = ''; item.links = [];
              }
              await chrome.storage.session.set({['qipage_result_batch_' + batch.batchId]: batch});
            }""", batch)
            refreshed = send(source, {"type": "RE_COLLECT_BATCH", "batchId": batch_id})
            assert refreshed.get("success"), refreshed
            source.wait_for_function("""async id => {
              const key = 'qipage_result_batch_' + id;
              const batch = (await chrome.storage.session.get(key))[key];
              return Object.values(batch.items).every(item => item.status === 'complete');
            }""", arg=batch_id, timeout=15000)
            for page in pages.values():
                assert page.locator("body").get_attribute("data-submit-count") == "1"
            print("BACKGROUND ACTIVITY AND COLLECTOR RECOVERY REGRESSION PASSED")
        finally:
            context.close()


if __name__ == "__main__":
    main()
