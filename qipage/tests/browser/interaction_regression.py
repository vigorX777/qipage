"""Chromium regression checks for search, brand switching and input stability."""
import os
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"

def test_interactions():
    with TemporaryDirectory(prefix="qipage-interaction-") as profile, sync_playwright() as p:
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

            print("[Test 1] Rapid click ChatGPT -> Google during flip...")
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

            # The final selection must win after the animation ends.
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

            print("PASS [Test 1] Rapid click back retains Google without overwrite")

            print("[Test 2] Single background atmosphere layer and background modes...")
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

            print("PASS [Test 2] Background modes use the expected ambient layer")

            centered_probe = """() => {
                const center = (r) => [r.x + r.width / 2, r.y + r.height / 2];
                const lockupCenter = (root) => {
                    const parts = ['.brand-hero-symbol', '.brand-hero-wordmark']
                        .map(sel => root.querySelector(sel)).filter(Boolean)
                        .map(e => e.getBoundingClientRect());
                    const left = Math.min(...parts.map(r => r.left));
                    const right = Math.max(...parts.map(r => r.right));
                    const top = Math.min(...parts.map(r => r.top));
                    const bottom = Math.max(...parts.map(r => r.bottom));
                    return [(left + right) / 2, (top + bottom) / 2];
                };
                const stage = center(document.querySelector('#brand-backdrop').getBoundingClientRect());
                const real = document.querySelector('#brand-backdrop > .brand-backdrop-item.active');
                const faces = [...document.querySelectorAll('.flip-overlay .flip-face')];
                // 规格允许品牌字形相对舞台中心有意上移（--hero-lift，桌面最多 12px），
                // 用于减少下缘被玻璃遮挡；校验时按该值还原，避免把设计位移误判为未居中。
                const stageEl = document.querySelector('#brand-backdrop');
                const liftEl = real && (real.querySelector('.brand-hero-lockup') || real.querySelector('.brand-hero-symbol'));
                const resolvedTranslate = liftEl ? getComputedStyle(liftEl).translate : '0px';
                const lift = Math.abs(parseFloat((resolvedTranslate || '0px').split(/\s+/).pop()) || 0);
                return {
                    stageCenter: stage,
                    lift,
                    realCenter: real ? lockupCenter(real) : null,
                    realEngine: real ? real.dataset.engine : null,
                    faceCenters: faces.map(lockupCenter),
                    faceEngines: faces.map(f => f.dataset.engine),
                };
            }"""

            # 3a. 四品牌：翻转结束后的静止位置必须落在舞台中心（水平居中，垂直为设计上移量）
            print("[Test 3a] Every provider settles centered after its flip...")
            for engine in ["chatgpt", "grok", "gemini", "google"]:
                page.locator(f'.engine-tab[data-engine="{engine}"]').click()
                page.wait_for_timeout(900)
                probe = page.evaluate(centered_probe)
                lift = probe["lift"]
                dx = abs(probe["realCenter"][0] - probe["stageCenter"][0])
                dy = abs((probe["realCenter"][1] + lift) - probe["stageCenter"][1])
                assert probe["realEngine"] == engine, f"expected {engine} settled, got {probe['realEngine']}"
                assert dx <= 2 and dy <= 2, (
                    f"[{engine}] settled brand must sit at stage center (minus the designed lift {lift}px), "
                    f"got realCenter={probe['realCenter']} stageCenter={probe['stageCenter']} (dx={dx:.1f}, dy={dy:.1f})"
                )
                print(f"  PASS[{engine}] settled center={probe['realCenter']} stage={probe['stageCenter']} lift={lift} (dx={dx:.1f}, dy={dy:.1f})")

            # 3b. 翻转面在 0% 时必须与舞台中心对齐（阻止 620ms 收口后暂停取样）
            print("[Test 3b] Both flip faces align with the stage center...")
            # 每轮重载复位状态；最后一轮的 sequence 覆盖 google 作为目标面
            flip_sequences = [["chatgpt"], ["grok"], ["gemini"], ["chatgpt", "google"]]
            for sequence in flip_sequences:
                page.reload()
                page.wait_for_selector("#shortcuts-grid .shortcut-card")
                page.wait_for_timeout(500)
                for engine in sequence[:-1]:
                    page.locator(f'.engine-tab[data-engine="{engine}"]').click()
                    page.wait_for_timeout(900)
                page.evaluate("""() => {
                    const orig = window.setTimeout;
                    window.setTimeout = (fn, ms, ...rest) => (ms >= 600 ? 0 : orig(fn, ms, ...rest));
                }""")
                engine = sequence[-1]
                page.locator(f'.engine-tab[data-engine="{engine}"]').click()
                page.wait_for_selector(".flip-overlay.is-active .flip-card", timeout=3000)
                probe = page.evaluate("""() => {
                    document.querySelector('.flip-card').getAnimations().forEach(a => { a.pause(); a.currentTime = 0; });
                    const readProbe = %s;
                    return readProbe();
                }""" % centered_probe)
                for face_engine, face_center in zip(probe["faceEngines"], probe["faceCenters"]):
                    dx = abs(face_center[0] - probe["stageCenter"][0])
                    dy = abs((face_center[1] + probe["lift"]) - probe["stageCenter"][1])
                    assert dx <= 2 and dy <= 2, (
                        f"[{face_engine}] flip face must align with the settled brand position "
                        f"(stage center minus designed lift {probe['lift']}px), "
                        f"got faceCenter={face_center} stageCenter={probe['stageCenter']} (dx={dx:.1f}, dy={dy:.1f})"
                    )
                print(f"  PASS[-> {engine}] faces centered: {[e for e in probe['faceEngines']]} (lift={probe['lift']})")
            print("PASS [Test 3] All providers stay centered while flipping and after settling")

            print("[Test 4] Input identity, composition and submission during glass/brand animation...")
            page.wait_for_timeout(750)
            page.evaluate("""() => {
                window.__input = document.querySelector('#search-input');
                window.__calls = [];
                chrome.permissions.contains = async () => true;
                chrome.runtime.sendMessage = async message => { window.__calls.push(message); return {success:true}; };
                __input.value = '保留输入内容'; __input.focus(); __input.setSelectionRange(1,3);
                document.querySelector('.engine-tab[data-engine="chatgpt"]').click();
            }""")
            assert page.evaluate("""() => document.querySelector('#search-input') === __input &&
                document.activeElement === __input && __input.value === '保留输入内容' &&
                __input.selectionStart === 1 && __input.selectionEnd === 3""")
            assert page.locator('.flip-overlay input').count() == 0
            page.evaluate("""() => {
                __input.dispatchEvent(new CompositionEvent('compositionstart'));
                __input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,isComposing:true}));
            }""")
            assert page.evaluate('window.__calls.length') == 0
            page.evaluate("() => __input.dispatchEvent(new CompositionEvent('compositionend'))")
            page.locator('#search-input').press('Enter')
            page.wait_for_timeout(80)
            assert page.evaluate("() => __calls.length===1 && __calls[0].service==='chatgpt' && __calls[0].query==='保留输入内容'")
            page.evaluate("() => document.querySelector('.engine-tab[data-engine=gemini]').click()")
            page.evaluate("""() => { window.__resizeResult = null; window.addEventListener('resize', () => {
                window.__resizeResult = {overlays:document.querySelectorAll('.flip-overlay').length};
            }, {once:true}); }""")
            page.set_viewport_size({'width':1280,'height':720})
            page.wait_for_function('() => window.__resizeResult !== null')
            assert page.evaluate('window.__resizeResult.overlays') == 0
            assert page.locator('.brand-hero-wordmark').inner_text() == 'Gemini'
            page.locator('#search-input').fill('')
            page.locator('#search-input').press('Enter')
            assert page.evaluate('window.__calls.length') == 1
            page.emulate_media(reduced_motion='reduce')
            page.locator('.engine-tab[data-engine=grok]').click()
            assert page.locator('.flip-overlay').count() == 0
            assert page.locator('.brand-hero-wordmark').inner_text() == 'Grok'
            page.locator('#search-input').fill('清空检查')
            page.locator('#search-clear-btn').click()
            assert page.locator('#search-input').input_value() == ''
            assert page.locator('#search-input').evaluate('el=>document.activeElement===el')
            print('PASS [Test 4] Input, IME, mocked AI dispatch, resize cancellation, reduced motion and clear focus')

            print('[Test 5] Google text/URL opens a new tab and preserves the start page...')
            # 扩展后台创建的标签页不经过 Playwright 路由，真实导航会触发外部请求与反爬重定向；
            # 这里拦截 chrome.tabs.create 断言派发契约（URL 与 active），并确认原启页未被替换。
            # 真实标签页打开已在加载扩展的独立验证中覆盖。
            page.reload()
            page.wait_for_selector('#shortcuts-grid .shortcut-card')
            page.wait_for_timeout(400)
            page.evaluate("""() => {
                window.__opened = [];
                chrome.tabs.create = async (props) => { window.__opened.push(props); return { id: 999 }; };
            }""")
            page.locator('.engine-tab[data-engine=google]').click()
            page.wait_for_timeout(900)
            startpage_url = page.url
            page.locator('#search-input').fill('qipage glass test')
            page.wait_for_timeout(250)
            page.locator('#search-input').press('Enter')
            page.wait_for_timeout(300)
            opened = page.evaluate('window.__opened')
            assert opened == [{'url': 'https://www.google.com/search?q=qipage%20glass%20test', 'active': True}], \
                f'expected a new Google search tab, got {opened}'
            assert page.url == startpage_url, 'start page must be retained when opening a search tab'

            page.locator('#search-input').fill('https://example.test/glass')
            page.wait_for_timeout(250)
            page.locator('#search-input').press('Enter')
            page.wait_for_timeout(300)
            opened = page.evaluate('window.__opened')
            assert opened[-1] == {'url': 'https://example.test/glass', 'active': True}, \
                f'expected normalized URL tab, got {opened[-1]}'
            assert page.url == startpage_url, 'start page must be retained when opening a URL tab'
            print('PASS [Test 5] Google query opens a new tab; URL normalized; start page preserved')

            print('[Test 6] Shortcut recorder: no presets, clear disables, two-step and persistence...')
            page.reload()
            page.wait_for_selector('#shortcuts-grid .shortcut-card')
            page.wait_for_timeout(400)
            page.locator('#settings-open-btn').click()
            page.wait_for_timeout(300)
            recorder = page.locator('#multi-engine-shortcut-input')
            assert recorder.input_value() == 'Tab + Tab', f'default should be Tab + Tab, got {recorder.input_value()}'

            # 单步组合键
            recorder.click()
            page.wait_for_timeout(120)
            page.keyboard.press('Alt+m')
            page.wait_for_timeout(250)
            assert recorder.input_value() == 'Alt + M', f'expected Alt + M, got {recorder.input_value()}'

            # 两步按键序列（450ms 内两次）
            recorder.click()
            page.wait_for_timeout(120)
            page.keyboard.press('Tab')
            page.wait_for_timeout(120)
            page.keyboard.press('Tab')
            page.wait_for_timeout(250)
            assert recorder.input_value() == 'Tab + Tab', f'expected Tab + Tab, got {recorder.input_value()}'

            # 清空即禁用，并持久化
            page.locator('#multi-engine-shortcut-clear').click()
            page.wait_for_timeout(300)
            assert recorder.input_value() == '已禁用', f'clear should disable, got {recorder.input_value()}'
            page.reload()
            page.wait_for_selector('#shortcuts-grid .shortcut-card')
            page.wait_for_timeout(400)
            page.locator('#settings-open-btn').click()
            page.wait_for_timeout(300)
            assert recorder.input_value() == '已禁用', 'cleared shortcut must persist across reload'

            # 重新录入两步序列，并在普通使用中触发多引擎切换
            recorder.click()
            page.wait_for_timeout(120)
            page.keyboard.press('Tab')
            page.wait_for_timeout(120)
            page.keyboard.press('Tab')
            page.wait_for_timeout(300)
            assert recorder.input_value() == 'Tab + Tab', f'expected Tab + Tab, got {recorder.input_value()}'
            page.locator('#settings-close-btn').click()
            page.wait_for_timeout(300)
            before = page.locator('#search-multi-toggle').get_attribute('aria-checked')
            page.keyboard.press('Tab')
            page.wait_for_timeout(100)
            page.keyboard.press('Tab')
            page.wait_for_timeout(350)
            after = page.locator('#search-multi-toggle').get_attribute('aria-checked')
            assert before != after, 'double Tab should toggle multi-engine mode'
            # 录入期间不得触发搜索或多引擎切换
            page.locator('#settings-open-btn').click()
            page.wait_for_timeout(300)
            state = page.locator('#search-multi-toggle').get_attribute('aria-checked')
            recorder.click()
            page.wait_for_timeout(120)
            page.keyboard.press('F6')
            page.wait_for_timeout(250)
            assert recorder.input_value() == 'F6', f'expected F6, got {recorder.input_value()}'
            assert page.locator('#search-multi-toggle').get_attribute('aria-checked') == state, \
                'recording must not toggle multi-engine mode'
            page.locator('#settings-close-btn').click()
            print('PASS [Test 6] Recorder entry, two-step timing, clear/persistence and isolation')

        finally:
            ctx.close()

if __name__ == "__main__":
    test_interactions()
    print("ALL INTERACTION REGRESSION CHECKS PASSED")
