"""Distribution contract regression for single- and multi-engine search.

Runs the real background handlers in a loaded MV3 extension, with the tab APIs
stubbed inside the service worker so the checks are deterministic and never
touch the network or a real AI account.
"""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"

# 在 service worker 内替换 chrome.tabs 的创建/更新，记录调用而不真正开页。
STUB = """() => {
    self.__calls = [];
    self.__nextId = 1000;
    self.__origCreate = chrome.tabs.create;
    self.__origUpdate = chrome.tabs.update;
    self.__origGet = chrome.tabs.get;
    self.__origExecuteScript = chrome.scripting.executeScript;
    self.__origContains = chrome.permissions.contains;
    self.__grantedOrigins = [];
    chrome.tabs.create = async (props) => {
        const id = self.__nextId++;
        self.__calls.push({ kind: 'create', id, url: props.url, active: !!props.active, index: props.index });
        return { id, index: props.index };
    };
    chrome.tabs.update = async (tabId, props) => {
        self.__calls.push({ kind: 'update', id: tabId, active: props.active === true, url: props.url });
        return { id: tabId };
    };
    chrome.tabs.get = async (tabId) => tabId === self.__pumpTabId
        ? { id: tabId, url: self.__pumpUrl || 'https://chatgpt.com/', index: 0, windowId: 1 }
        : self.__origGet(tabId);
    chrome.scripting.executeScript = async (options) => {
        self.__calls.push({ kind: 'script', id: options.target.tabId, fn: options.func?.name || 'anonymous' });
        return [{ result: { success: true, status: 'stubbed' } }];
    };
    chrome.permissions.contains = async ({ origins = [] }) => origins.every(origin => self.__grantedOrigins.includes(origin));
    return true;
}"""

RESTORE = """() => {
    chrome.tabs.create = self.__origCreate;
    chrome.tabs.update = self.__origUpdate;
    chrome.tabs.get = self.__origGet;
    chrome.scripting.executeScript = self.__origExecuteScript;
    chrome.permissions.contains = self.__origContains;
    return true;
}"""

RESET = "() => { self.__calls = []; self.__nextId = 1000; self.__grantedOrigins = []; return true; }"


def send(page, message):
    return page.evaluate("async (m) => await chrome.runtime.sendMessage(m)", message)


def calls(worker):
    return worker.evaluate("() => self.__calls")


def main():
    with TemporaryDirectory(prefix="qipage-distribution-") as profile, sync_playwright() as p:
        exe = os.environ.get("QIPAGE_CHROMIUM", p.chromium.executable_path)
        ctx = p.chromium.launch_persistent_context(
            profile, headless=False, executable_path=exe,
            args=["--headless=new", f"--disable-extensions-except={DIST}", f"--load-extension={DIST}"],
            viewport={"width": 1440, "height": 900},
        )
        try:
            worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=15000)
            ext_id = worker.url.split("/")[2]
            page = ctx.new_page()
            page.goto(f"chrome-extension://{ext_id}/src/newtab/index.html")
            page.wait_for_selector("#shortcuts-grid .shortcut-card")
            page.wait_for_timeout(300)

            worker.evaluate(STUB)

            print("[1] Single engine: create blank tab, bind task, then navigate")
            worker.evaluate(RESET)
            resp = send(page, {"type": "START_AI_QUERY", "service": "deepseek", "query": "single probe"})
            assert resp.get("success") and resp.get("taskId"), f"single dispatch failed: {resp}"
            seq = calls(worker)
            assert [c["kind"] for c in seq] == ["create", "update"], f"expected create-then-update, got {seq}"
            assert seq[0]["url"] == "about:blank", f"task must bind before navigation, got {seq[0]}"
            assert seq[1]["url"].startswith("https://chat.deepseek.com/#qipage-activity="), f"unexpected target: {seq[1]}"
            assert seq[1]["id"] == seq[0]["id"], "navigation must target the created tab"
            print("  PASS single-engine create -> bind -> navigate sequence")

            print("[2] Multi engine: exactly five background targets, source new tab stays active")
            worker.evaluate(RESET)
            worker.evaluate("() => { self.__grantedOrigins = ['https://www.google.com/*', 'https://chatgpt.com/*', 'https://grok.com/*', 'https://gemini.google.com/*', 'https://chat.deepseek.com/*']; }")
            resp = send(page, {"type": "START_MULTI_AI_QUERY", "query": "multi probe",
                               "selectedEngine": "gemini", "authorizedEngines": []})
            assert resp.get("batchId"), f"aggregation batch missing: {resp}"
            res = resp["results"]
            assert list(res.keys()) == ["google", "chatgpt", "grok", "gemini", "deepseek"], list(res.keys())
            assert all(v["opened"] for v in res.values()), res
            created = [c for c in calls(worker) if c["kind"] == "create"]
            assert len(created) == 5, f"expected 5 created tabs, got {len(created)}"
            assert all(item["url"] == "about:blank" for item in created), "authorized engines should bind before navigating"
            assert all(res[engine]["taskCreated"] for engine in ["chatgpt", "grok", "gemini", "deepseek"]), res
            updates = [c for c in calls(worker) if c["kind"] == "update" and c["active"]]
            assert not updates, f"result tabs must stay in background, got {updates}"
            navigations = [c for c in calls(worker) if c["kind"] == "update" and c.get("url")]
            ai_navigations = [c for c in navigations if not c["url"].startswith("https://www.google.com/")]
            assert len(ai_navigations) == 4, ai_navigations
            assert all("#qipage-activity=" in c["url"] for c in ai_navigations), ai_navigations
            gemini_navigation = ai_navigations[2]["url"]
            assert gemini_navigation.startswith("https://gemini.google.com/app#"), gemini_navigation
            assert "/prompt?" not in gemini_navigation and "q=multi%20probe" not in gemini_navigation, gemini_navigation
            print("  PASS 5 targets opened in background; aggregation batch created")

            print("[3] Multi engine: one failure does not block the rest, activation falls back safely")
            worker.evaluate("""() => {
                self.__calls = []; self.__nextId = 2000;
                const orig = chrome.tabs.create;
                let n = 0;
                chrome.tabs.create = async (props) => {
                    n++;
                    if (n === 3) throw new Error('simulated create failure');
                    return orig(props);
                };
            }""")
            resp = send(page, {"type": "START_MULTI_AI_QUERY", "query": "isolation probe",
                               "selectedEngine": "grok", "authorizedEngines": []})
            res = resp["results"]
            failed = [k for k in res if not res[k]["opened"]]
            assert failed == ["grok"], f"expected only grok to fail, got {failed}"
            assert sum(1 for v in res.values() if v["opened"]) == 4
            assert "error" in res["grok"], res["grok"]
            created = [c for c in calls(worker) if c["kind"] == "create"]
            active = [c for c in calls(worker) if c["kind"] == "update" and c["active"]]
            assert not active, f"source tab must remain active after partial failure, got {active}"
            print("  PASS failure isolated; 4 opened; source tab preserved")

            print("[4] Unknown/empty payloads do not throw")
            resp = send(page, {"type": "START_MULTI_AI_QUERY", "query": "missing fields"})
            assert isinstance(resp, dict) and "results" in resp, resp
            print("  PASS defensive payload handling")

            print("[5] Visible result workspace wakes the MV3 worker and stops after completion")
            source_tab_id = page.evaluate("async () => (await chrome.tabs.getCurrent()).id")
            worker.evaluate("id => { self.__calls = []; self.__pumpTabId = id; self.__grantedOrigins = ['https://chatgpt.com/*']; }", source_tab_id)
            now = page.evaluate("Date.now()")
            pump_batch = {
                "batchId": "batch_pump_regression", "query": "pump probe", "sourceTabId": source_tab_id,
                "createdAt": now, "updatedAt": now,
                "items": {
                    "google": {"engine": "google", "status": "complete", "content": "", "links": [], "updatedAt": now},
                    "chatgpt": {"engine": "chatgpt", "status": "waiting", "tabId": source_tab_id, "content": "", "links": [], "updatedAt": now},
                    "grok": {"engine": "grok", "status": "complete", "content": "", "links": [], "updatedAt": now},
                    "gemini": {"engine": "gemini", "status": "complete", "content": "", "links": [], "updatedAt": now},
                    "deepseek": {"engine": "deepseek", "status": "complete", "content": "", "links": [], "updatedAt": now},
                },
            }
            page.evaluate("async b => chrome.storage.session.set({['qipage_result_batch_' + b.batchId]: b})", pump_batch)
            worker.evaluate("async b => { await chrome.runtime.sendMessage({type: 'RESULT_BATCH_UPDATED', batch: b}); }", pump_batch)
            page.wait_for_timeout(1200)
            script_calls = [c for c in calls(worker) if c["kind"] == "script"]
            assert len(script_calls) >= 2, f"expected repeated visible-page pulses, got {script_calls}"

            send(page, {"type": "RESULT_COLLECTOR_UPDATE", "batchId": pump_batch["batchId"],
                        "engine": "chatgpt", "status": "complete", "content": "done", "links": []})
            page.wait_for_timeout(300)
            stopped_at = len([c for c in calls(worker) if c["kind"] == "script"])
            page.wait_for_timeout(900)
            stopped_after = len([c for c in calls(worker) if c["kind"] == "script"])
            assert stopped_after == stopped_at, (stopped_at, stopped_after)
            print("  PASS foreground workspace wakes the worker; terminal tasks stop pulsing")

            print("[6] Refresh restores collection and never calls the submit adapter")
            worker.evaluate("() => { self.__calls = []; self.__pumpUrl = 'https://chatgpt.com/'; self.__grantedOrigins = ['https://chatgpt.com/*']; }")
            failed_batch = {
                "batchId": "batch_refresh_no_resend", "query": "must not resend", "sourceTabId": source_tab_id,
                "createdAt": now, "updatedAt": now,
                "items": {
                    "google": {"engine": "google", "status": "complete", "content": "", "links": [], "updatedAt": now},
                    "chatgpt": {"engine": "chatgpt", "status": "failed", "errorCode": "send_failed",
                                "tabId": source_tab_id, "content": "", "links": [], "updatedAt": now},
                    "grok": {"engine": "grok", "status": "complete", "content": "", "links": [], "updatedAt": now},
                    "gemini": {"engine": "gemini", "status": "complete", "content": "", "links": [], "updatedAt": now},
                    "deepseek": {"engine": "deepseek", "status": "complete", "content": "", "links": [], "updatedAt": now},
                },
            }
            page.evaluate("""async ([b, tabId]) => chrome.storage.session.set({
              ['qipage_result_batch_' + b.batchId]: b,
              ['qipage_ai_task_' + tabId]: {
                taskId: 'task_no_resend', service: 'chatgpt', query: b.query, targetTabId: tabId,
                createdAt: Date.now(), status: 'failed', batchId: b.batchId, sourceTabId: tabId
              }
            })""", [failed_batch, source_tab_id])
            refreshed = send(page, {"type": "RE_COLLECT_RESULT", "batchId": failed_batch["batchId"], "engine": "chatgpt"})
            assert refreshed.get("success"), refreshed
            refresh_calls = calls(worker)
            assert not any(call.get("fn") == "injectAIAdapter" for call in refresh_calls), refresh_calls
            assert not any(call.get("kind") == "update" for call in refresh_calls), refresh_calls
            print("  PASS refresh only restores collection; failed submission is not retried")

            print("[7] Five-minute timeout preserves submitted_unconfirmed and late answers recover")
            unconfirmed_batch = {
                **failed_batch,
                "batchId": "batch_unconfirmed_collection",
                "items": {**failed_batch["items"], "gemini": {
                    "engine": "gemini", "status": "waiting", "submissionDispatchedAt": now - 31_000,
                    "tabId": source_tab_id, "content": "", "links": [], "updatedAt": now
                }},
            }
            page.evaluate("""async ([b, tabId]) => chrome.storage.session.set({
              ['qipage_result_batch_' + b.batchId]: b,
              ['qipage_ai_task_' + tabId]: {
                taskId: 'task_unconfirmed', service: 'gemini', query: b.query, targetTabId: tabId,
                createdAt: Date.now(), status: 'dispatched', batchId: b.batchId, sourceTabId: tabId
              }
            })""", [unconfirmed_batch, source_tab_id])
            threshold = send(page, {"type": "PULSE_RESULT_BATCH", "batchId": unconfirmed_batch["batchId"]})
            assert threshold.get("success"), threshold
            ack = send(page, {"type": "RESULT_COLLECTOR_UPDATE", "batchId": unconfirmed_batch["batchId"],
                              "engine": "gemini", "status": "failed", "content": "", "links": [],
                              "error": "等待回答超时，可在原页面查看", "errorCode": "timeout",
                              "diagnostics": [{"stage": "failed", "ms": 300000, "resultLength": 0}]})
            assert ack.get("success"), ack
            preserved = page.evaluate("async id => (await chrome.storage.session.get('qipage_result_batch_' + id))['qipage_result_batch_' + id]", unconfirmed_batch["batchId"])
            assert preserved["items"]["gemini"]["status"] == "submitted_unconfirmed", preserved["items"]["gemini"]
            assert preserved["items"]["gemini"]["errorCode"] == "submission_unconfirmed", preserved["items"]["gemini"]
            assert not any(item["stage"] == "failed" for item in preserved["items"]["gemini"].get("diagnostics", [])), preserved["items"]["gemini"]
            late = send(page, {"type": "RESULT_COLLECTOR_UPDATE", "batchId": unconfirmed_batch["batchId"],
                               "engine": "gemini", "status": "streaming", "content": "late answer",
                               "plainText": "late answer", "links": [],
                               "diagnostics": [{"stage": "answer_detected", "ms": 301000, "resultLength": 11}]})
            assert late.get("success"), late
            recovered = page.evaluate("async id => (await chrome.storage.session.get('qipage_result_batch_' + id))['qipage_result_batch_' + id]", unconfirmed_batch["batchId"])
            assert recovered["items"]["gemini"]["status"] == "streaming", recovered["items"]["gemini"]
            assert recovered["items"]["gemini"]["content"] == "late answer", recovered["items"]["gemini"]
            assert "errorCode" not in recovered["items"]["gemini"], recovered["items"]["gemini"]
            print("  PASS 5-minute timeout preserves unconfirmed collection; a late answer resumes streaming")

            print("[8] Unconfirmed Gemini stops at the 10-minute task deadline and restores the page bridge")
            expired_batch = {
                **unconfirmed_batch,
                "batchId": "batch_unconfirmed_expired",
                "items": {**unconfirmed_batch["items"],
                  "chatgpt": {**unconfirmed_batch["items"]["chatgpt"], "status": "complete", "errorCode": ""},
                  "gemini": {
                    **unconfirmed_batch["items"]["gemini"], "status": "submitted_unconfirmed",
                    "submissionDispatchedAt": now - 10 * 60_000 - 1
                }},
            }
            worker.evaluate("() => { self.__calls = []; }")
            page.evaluate("""async ([b, tabId]) => chrome.storage.session.set({
              ['qipage_result_batch_' + b.batchId]: b,
              ['qipage_ai_task_' + tabId]: {
                taskId: 'task_unconfirmed_expired', service: 'gemini', query: b.query, targetTabId: tabId,
                createdAt: Date.now() - 10 * 60 * 1000 - 1, status: 'submitted_unconfirmed',
                batchId: b.batchId, sourceTabId: tabId
              }
            })""", [expired_batch, source_tab_id])
            worker.evaluate("async b => { await chrome.runtime.sendMessage({type: 'RESULT_BATCH_UPDATED', batch: b}); }", expired_batch)
            stopped = None
            for _ in range(40):
                stopped = page.evaluate("async id => (await chrome.storage.session.get('qipage_result_batch_' + id))['qipage_result_batch_' + id]", expired_batch["batchId"])
                if stopped and stopped["items"]["gemini"]["status"] == "failed":
                    break
                page.wait_for_timeout(100)
            assert stopped is not None
            assert stopped["items"]["gemini"]["status"] == "failed", stopped["items"]["gemini"]
            assert stopped["items"]["gemini"]["errorCode"] == "submission_unconfirmed_timeout", stopped["items"]["gemini"]
            expiry_calls = calls(worker)
            assert len(expiry_calls) == 2 and all(call.get("kind") == "script" for call in expiry_calls), expiry_calls
            print("  PASS task expiry ends collection and restores the page bridge")

            worker.evaluate(RESTORE)
            print("\nALL DISTRIBUTION REGRESSION CHECKS PASSED")
        finally:
            ctx.close()


if __name__ == "__main__":
    main()
