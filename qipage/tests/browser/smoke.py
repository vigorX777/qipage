"""Actual unpacked MV3 extension acceptance for QiPage v3.0.0 Liquid Glass.
Permission UI branches use explicit doubles; zero real AI or external network traffic.
Run after npm run build: python3 tests/browser/smoke.py
Requires Playwright Chromium and Pillow; QIPAGE_CHROMIUM optionally selects an executable.
"""
import json
import os
import time
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from fixtures import FixtureServer, png

ROOT = Path(__file__).resolve().parents[2]
ARTIFACTS = ROOT / 'artifacts' / 'browser'
ARTIFACTS.mkdir(parents=True, exist_ok=True)
results = []


def passed(name):
    results.append(name)
    print('PASS', name, flush=True)


def stored(page):
    return page.evaluate("async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config")


def settle(page, ms=160):
    page.wait_for_timeout(ms)


def wait_js(page, expression, timeout=10):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if page.evaluate(expression):
            return
        page.wait_for_timeout(60)
    raise AssertionError('Timed out: ' + expression)


def wait_theme(page, target_theme, timeout=10):
    wait_js(
        page,
        f"document.documentElement.dataset.theme === '{target_theme}' && !document.documentElement.hasAttribute('data-sweep')",
        timeout=timeout,
    )
    settle(page, 250)


def build_weather_fixture():
    today = date.today()
    weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
    daily = []
    for i in range(7):
        d = today + timedelta(days=i)
        label = '今天' if i == 0 else ('明天' if i == 1 else weekdays[d.weekday()])
        daily.append({
            'date': f'{label} · {d.strftime("%m-%d")}',
            'weatherCode': 2,
            'conditionText': '多云',
            'conditionType': 'cloudy',
            'tempMax': 28 - (i % 3),
            'tempMin': 21 - (i % 2),
            'rainProb': 15 if i % 2 == 0 else 40,
        })
    return {
        'city': '广州天河',
        'lat': 23.1,
        'lon': 113.3,
        'temperature': 26,
        'apparentTemperature': 27,
        'humidity': 60,
        'windSpeed': 8,
        'pressure': 1013,
        'uvIndex': 2,
        'precipitationProb': 10,
        'weatherCode': 2,
        'conditionText': '多云',
        'conditionType': 'cloudy',
        'isDay': True,
        'tempMax': 28,
        'tempMin': 22,
        'sunrise': '06:00',
        'sunset': '18:00',
        'hourly': [],
        'daily': daily,
        'updatedAt': int(time.time() * 1000),
        'providerId': 'open-meteo',
        'providerName': 'Open-Meteo',
    }


def build_mock_batch(source_tab_id):
    now_ms = int(time.time() * 1000)
    created_ms = now_ms - 12 * 60 * 1000
    return {
        'batchId': f'batch_smoke_{now_ms}',
        'query': 'WebGL2 折射着色器如何实现静止零功耗？',
        'sourceTabId': source_tab_id,
        'createdAt': created_ms,
        'updatedAt': now_ms,
        'createdVersion': '3.0.0',
        'items': {
            'google': {
                'engine': 'google',
                'status': 'complete',
                'tabId': 99001,
                'content': '',
                'links': [
                    {
                        'title': 'WebGL2 Rendering Context',
                        'url': 'https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext',
                        'snippet': '按需帧调度与共享上下文可将闲置 GPU 占用降至 0%。',
                    }
                ],
                'updatedAt': now_ms,
            },
            'chatgpt': {
                'engine': 'chatgpt',
                'status': 'complete',
                'tabId': 99002,
                'content': '### 要点\n\n```ts\nexport const idle = true;\n```\n',
                'links': [],
                'updatedAt': now_ms,
            },
            'grok': {
                'engine': 'grok',
                'status': 'complete',
                'tabId': 99003,
                'content': '收敛后停止 `requestAnimationFrame`。',
                'links': [],
                'updatedAt': now_ms,
            },
            'gemini': {
                'engine': 'gemini',
                'status': 'submitted_unconfirmed',
                'tabId': 99004,
                'content': '',
                'links': [],
                'error': '已尝试发送问题，但未能观察到回复。',
                'updatedAt': now_ms,
            },
            'deepseek': {
                'engine': 'deepseek',
                'status': 'complete',
                'tabId': 99005,
                'content': '使用解析 SDF 完成单 Pass 折射。',
                'links': [],
                'updatedAt': now_ms,
            },
        },
    }


with TemporaryDirectory(prefix='qipage-qa-') as profile, FixtureServer() as site, sync_playwright() as p:
    launch = dict(
        headless=True,
        executable_path=os.environ.get('QIPAGE_CHROMIUM', p.chromium.executable_path),
        args=[
            f'--disable-extensions-except={ROOT / "dist"}',
            f'--load-extension={ROOT / "dist"}',
            '--enable-webgl',
            '--ignore-gpu-blocklist',
        ],
        viewport={'width': 1440, 'height': 900},
    )
    context = p.chromium.launch_persistent_context(profile, **launch)
    weather_fixture = build_weather_fixture()
    context.add_init_script(f"""
        if (!localStorage.getItem('qipage_weather_data_v1')) {{
            localStorage.setItem('qipage_weather_data_v1', {json.dumps(json.dumps(weather_fixture))});
        }}
        localStorage.setItem('qipage_custom_location_v1', JSON.stringify({{city:'广州天河',lat:23.1,lon:113.3}}));
    """)

    q_requests = []

    def route_handler(route):
        req_url = route.request.url
        if req_url.startswith(('chrome-extension://', 'data:', 'blob:', site.origin, 'http://127.0.0.1:', 'http://localhost:')):
            route.continue_()
            return
        if 'qweatherapi.com' in req_url:
            q_requests.append(req_url)
            assert 'fixture-key' not in req_url and route.request.headers.get('x-qw-api-key') == 'fixture-key'
            route.fulfill(
                content_type='application/json',
                body=json.dumps({
                    'code': '200',
                    'now': {'temp': '25', 'feelsLike': '26', 'humidity': '50', 'pressure': '1010', 'windSpeed': '5', 'icon': '100'},
                    'daily': [],
                    'hourly': [],
                }),
            )
            return
        route.abort('blockedbyclient')

    context.route('**/*', route_handler)
    version = context.browser.version if context.browser else 'persistent Chromium'
    errors = []
    console_errors = []

    try:
        worker = context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
        ext = worker.url.split('/')[2]
        url = f'chrome-extension://{ext}/src/newtab/index.html'
        page = context.new_page()
        page.on('pageerror', lambda err: errors.append(str(err)))

        def on_console(msg):
            if msg.type != 'error':
                return
            text = msg.text
            if 'ERR_BLOCKED_BY_CLIENT' in text or 'status of 404' in text:
                return
            console_errors.append(text)

        page.on('console', on_console)

        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_selector('[data-shortcut-id]')
        settle(page, 600)

        # 1. Centerline symmetry, grid-free stage, single 3-icon top-right capsule & theme switch
        assert page.locator('[data-shortcut-id]').count() == 5
        assert page.locator('[data-qipage-stage]').count() == 1
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth')
        sym = page.evaluate("""() => {
            const cx = window.innerWidth / 2;
            const tabs = document.querySelector('[aria-label="选择搜索引擎或 AI 助手"]')?.getBoundingClientRect();
            const ta = document.querySelector('section[aria-label="液态多维指令中枢"] textarea');
            const cap = ta?.closest('[class*="rounded-"]')?.getBoundingClientRect();
            const cards = [...document.querySelectorAll('[data-shortcut-id]')].map(e => e.getBoundingClientRect());
            const scCx = (Math.min(...cards.map(r => r.left)) + Math.max(...cards.map(r => r.right))) / 2;
            return {
                tabsErr: tabs ? Math.abs(tabs.left + tabs.width / 2 - cx) : 999,
                capErr: cap ? Math.abs(cap.left + cap.width / 2 - cx) : 999,
                scErr: Math.abs(scCx - cx),
                topRightBtns: document.querySelectorAll('header [aria-label="页面快捷操作"] button').length,
                hasGrid: Boolean(document.querySelector('[style*="40px 40px"]')),
            };
        }""")
        assert sym['tabsErr'] <= 2 and sym['capErr'] <= 2 and sym['scErr'] <= 2, sym
        assert sym['topRightBtns'] == 3 and not sym['hasGrid'], sym
        page.screenshot(path=str(ARTIFACTS / 'light.png'))

        page.locator('[data-qipage-theme-toggle]').click()
        wait_theme(page, 'dark')
        assert stored(page)['theme'] == 'dark'
        page.locator('[data-qipage-theme-toggle]').click()
        wait_theme(page, 'light')
        assert stored(page)['theme'] == 'light'
        passed('centerline symmetry, grid-free stage, 3-icon top bar and light/dark switch')

        # 2. Adaptive single/multiline search capsule, inline history dropdown & multi-engine switch
        page.evaluate("""async () => {
            await chrome.storage.local.set({
                qipage_search_history: [
                    { id: 'h1', query: 'Liquid Glass WebGL2', engine: 'chatgpt', multiEngine: true, searchedAt: Date.now() - 60000 },
                    { id: 'h2', query: 'Chrome MV3', engine: 'google', multiEngine: false, searchedAt: Date.now() - 120000 }
                ]
            });
        }""")
        settle(page, 250)
        ta = page.locator('section[aria-label="液态多维指令中枢"] textarea').first
        h0 = ta.bounding_box()['height']
        ta.click()
        ta.fill('第一行问题\n第二行补充说明\n第三行要求')
        settle(page, 200)
        assert ta.bounding_box()['height'] > h0 + 20
        multi_sw = page.locator('[role="switch"][aria-label="多引擎并发搜索"]')
        multi_sw.click()
        expect(multi_sw).to_have_attribute('aria-checked', 'true')
        page.locator('button[aria-label="搜索历史"]').click()
        expect(page.locator('[aria-label="最近搜索历史"]')).to_be_visible()
        assert page.locator('[aria-label="搜索历史列表"] [role="option"]').count() == 2
        page.locator('button[aria-label="清空输入"]').click()
        assert ta.input_value() == ''
        multi_sw.click()
        expect(multi_sw).to_have_attribute('aria-checked', 'false')
        page.keyboard.press('Escape')
        page.mouse.click(720, 860)
        settle(page, 250)
        passed('adaptive multiline textarea, inline history popover & multi-engine switch')

        # 3. Direct 1-click open weather clock -> 440px single-card WeatherDialog + collapsed search + zero-overflow sun arc
        page.locator('header button').first.click()
        wait_js(page, "(() => { const d = document.querySelector('[role=dialog]'); return Boolean(d && getComputedStyle(d).opacity === '1' && d.getBoundingClientRect().width >= 435); })()")
        assert page.locator('input[aria-label="搜索天气城市"]').count() == 0
        arc_ok = page.evaluate("""() => {
            const dlg = document.querySelector('[role="dialog"]');
            const svg = [...dlg.querySelectorAll('svg')].find(s => s.getAttribute('viewBox') === '0 0 144 28');
            if (!svg) return false;
            const r = svg.getBoundingClientRect(), p = svg.parentElement.getBoundingClientRect();
            return r.top >= p.top - 1 && r.bottom <= p.bottom + 1 && r.left >= p.left - 1 && r.right <= p.right + 1;
        }""")
        assert arc_ok, 'Sunrise/sunset cosine arc must stay strictly inside its container'
        page.locator('button[aria-label="搜索并切换城市"]').click()
        expect(page.locator('input[aria-label="搜索天气城市"]')).to_be_visible()
        page.locator('button[aria-label="关闭天气窗口"]').click()
        settle(page, 400)
        passed('direct 1-click 440px WeatherDialog, collapsed city search & contained sun arc')

        # 4. SettingsInspector: pure title, soft-mist (10 presets + dual switches), legacy silk (7), solid, wallpaper, QWeather & layout
        page.get_by_role('button', name='打开完整设置').click()
        settle(page, 450)
        inspector = page.locator('aside[aria-label="设置检查器"]')
        expect(inspector).to_be_visible()
        assert round(inspector.bounding_box()['width']) == 420
        assert inspector.locator('h2').inner_text().strip() == '启页设置'
        assert '光学工作台' not in inspector.inner_text() and '光学舞台网格' not in inspector.inner_text()
        assert inspector.locator('[role="group"][aria-label="柔雾背景画廊"] button').count() == 10
        mist_canvas = page.locator('canvas[data-qipage-soft-mist]')
        expect(mist_canvas).to_be_visible()
        mist_dims = mist_canvas.evaluate('el => ({ w: el.width, h: el.height, preset: el.dataset.mistPreset, breathing: el.dataset.mistBreathing, pointer: el.dataset.mistPointer })')
        assert max(mist_dims['w'], mist_dims['h']) <= 240, mist_dims
        assert mist_dims['preset'] == 'glacier-mist' and mist_dims['breathing'] == 'on' and mist_dims['pointer'] == 'on', mist_dims

        inspector.get_by_role('button', name='珊瑚晓').click()
        settle(page, 250)
        assert stored(page)['bgType'] == 'mist' and stored(page)['bgMistPreset'] == 'coral-dawn'
        assert mist_canvas.get_attribute('data-mist-preset') == 'coral-dawn'

        # Independent switches: turn off breathing -> stays mounted for cursor follow; turn off both -> canvas fully unmounted
        breathing_switch = inspector.locator('[data-mist-toggle="breathing"] [role="switch"]')
        cursor_switch = inspector.locator('[data-mist-toggle="cursor-follow"] [role="switch"]')
        breathing_switch.click()
        settle(page, 200)
        assert mist_canvas.get_attribute('data-mist-breathing') == 'off'
        assert mist_canvas.get_attribute('data-mist-pointer') == 'on'
        cursor_switch.click()
        settle(page, 200)
        assert page.locator('canvas[data-qipage-soft-mist]').count() == 0
        breathing_switch.click()
        cursor_switch.click()
        settle(page, 220)
        expect(page.locator('canvas[data-qipage-soft-mist]')).to_be_visible()

        # Legacy 7 silk gradients preserved under「丝绸」category
        bg_tabs = inspector.locator('[aria-label="背景类型"]')
        bg_tabs.get_by_role('radio', name='丝绸').click()
        settle(page, 200)
        assert inspector.locator('[role="group"][aria-label="丝绸背景画廊"] button').count() == 7
        inspector.get_by_role('button', name='极光').click()
        settle(page, 250)
        assert stored(page)['bgType'] == 'gradient'
        assert page.locator('canvas[data-qipage-soft-mist]').count() == 0

        # Solid category (custom color + default solid)
        bg_tabs.get_by_role('radio', name='纯色').click()
        settle(page, 200)
        inspector.locator('#qipage-custom-color').fill('#020617')
        inspector.locator('#qipage-custom-color').dispatch_event('input')
        settle(page, 250)

        # Wallpaper category (upload, reuse after switching away)
        bg_tabs.get_by_role('radio', name='壁纸').click()
        settle(page, 200)
        inspector.locator('input[type="file"][accept*="image"]').set_input_files({
            'name': 'wallpaper.png',
            'mimeType': 'image/png',
            'buffer': png(800, '#c2410c'),
        })
        wait_js(page, "Boolean(document.querySelector('[data-qipage-stage] img')?.src?.startsWith('blob:'))")
        revision = stored(page)['wallpaperRevision']
        assert revision and page.evaluate("Boolean(localStorage.getItem('qipage_wallpaper_preview_v1'))")
        bg_tabs.get_by_role('radio', name='纯色').click()
        settle(page, 180)
        inspector.get_by_role('button', name='默认纯色').click()
        settle(page, 200)
        bg_tabs.get_by_role('radio', name='壁纸').click()
        settle(page, 180)
        inspector.get_by_role('button', name='复用已存壁纸').click()
        wait_js(page, "Boolean(document.querySelector('[data-qipage-stage] img')?.src?.startsWith('blob:'))")
        assert stored(page)['wallpaperRevision'] == revision
        bg_tabs.get_by_role('radio', name='柔雾').click()
        settle(page, 180)
        inspector.get_by_role('button', name='冰川雾').click()
        settle(page, 200)

        adv = inspector.get_by_text('高级数据源配置')
        adv.scroll_into_view_if_needed()
        adv.click()
        settle(page, 350)
        inspector.locator('[aria-label="气象数据源"]').get_by_role('radio', name='和风天气').click()
        settle(page, 180)
        inspector.get_by_role('button', name='保存并应用').click()
        expect(inspector).to_contain_text('API Key')
        assert stored(page).get('weatherProvider') == 'open-meteo'

        inspector.locator('input[placeholder="输入 API Key"]').fill('fixture-key')
        inspector.locator('input[placeholder*="qweatherapi.com"]').fill('fixture.xy.qweatherapi.com')
        inspector.get_by_role('button', name='保存并应用').click()
        wait_js(page, "async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config.weatherProvider === 'qweather'")
        assert len(q_requests) >= 1
        inspector.locator('[aria-label="气象数据源"]').get_by_role('radio', name='Open-Meteo').click()
        inspector.get_by_role('button', name='保存并应用').click()
        wait_js(page, "async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config.weatherProvider === 'open-meteo'")

        size_grp = inspector.locator('[aria-label="图标大小"]')
        size_grp.scroll_into_view_if_needed()
        inspector.locator('[aria-label="网格密度"]').get_by_role('radio', name='紧凑').click()
        settle(page, 180)
        assert stored(page)['layout']['columns'] == 8
        size_grp.get_by_role('radio', name='大').click()
        inspector.locator('[aria-label="圆角风格"]').get_by_role('radio', name='圆形').click()
        settle(page, 180)
        assert stored(page)['layout']['iconSize'] == 68 and stored(page)['layout']['iconRadius'] == 50

        page.evaluate("""async () => {
            const key = 'qipage_user_config';
            const cfg = (await chrome.storage.local.get(key))[key];
            await chrome.storage.local.set({ [key]: { ...cfg, layout: { iconSize: 68, iconRadius: 50, rows: 1, columns: 2 } } });
        }""")
        settle(page, 250)
        page.screenshot(path=str(ARTIFACTS / 'settings.png'))
        page.keyboard.press('Escape')
        expect(inspector).not_to_be_visible()
        assert page.locator('[aria-label="快捷方式分页"] [role="radio"]').count() == 3
        passed('SettingsInspector streamlined UI, silk/wallpaper, QWeather header auth & legacy 1x2 pagination')

        # 5. Narrow 390px & 320px viewport: no overflow & no header overlap
        for w in [390, 320]:
            page.set_viewport_size({'width': w, 'height': 844})
            settle(page, 350)
            metrics = page.evaluate("""() => {
                const header = document.querySelector('header');
                const l = header?.children[0]?.getBoundingClientRect();
                const r = header?.children[1]?.getBoundingClientRect();
                return {
                    noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
                    gap: l && r ? Math.round(r.left - l.right) : 0,
                };
            }""")
            assert metrics['noOverflow'], f'Horizontal overflow at {w}px'
            assert metrics['gap'] >= 8, f'Header overlap at {w}px: gap={metrics["gap"]}'
        page.set_viewport_size({'width': 1440, 'height': 900})
        settle(page, 300)
        passed('390px & 320px narrow viewport zero overflow and zero header overlap')

        # 6. Keyboard sort confirm & Escape cancel
        page.locator('[data-shortcut-id] a').first.focus()
        page.keyboard.press('Space')
        page.keyboard.press('ArrowRight')
        page.keyboard.press('Space')
        settle(page, 250)
        assert [s['name'] for s in stored(page)['shortcuts'][:2]] == ['GitHub', 'Google']
        before_cancel = stored(page)['shortcuts']
        page.locator('[data-shortcut-id] a').first.focus()
        page.keyboard.press('Space')
        page.keyboard.press('ArrowRight')
        page.keyboard.press('Escape')
        settle(page, 200)
        assert stored(page)['shortcuts'] == before_cancel
        passed('keyboard shortcut reorder confirm and Escape cancel')

        # 7. Multi-tab theme & storage sync
        second = context.new_page()
        second.goto(url, wait_until='domcontentloaded')
        second.wait_for_selector('[data-shortcut-id]')
        settle(second, 250)
        page.locator('[data-qipage-theme-toggle]').click()
        wait_theme(page, 'dark')
        wait_js(second, "document.documentElement.dataset.theme === 'dark'")
        second.close()
        page.locator('[data-qipage-theme-toggle]').click()
        wait_theme(page, 'light')
        passed('multi-tab theme and storage synchronization')

        # 8. ShortcutEditorDialog: zero horizontal clipping, 15,705 offline library & fixture icon discovery
        page.evaluate("""() => {
            window.__allow = true; window.__grants = new Set();
            chrome.permissions.request = async ({ origins }) => { if (!window.__allow) return false; origins.forEach(o => window.__grants.add(o)); return true; };
            chrome.permissions.contains = async ({ origins }) => origins.every(o => window.__grants.has(o));
        }""")
        page.get_by_role('button', name='添加快捷方式').click()
        wait_js(page, "(() => { const d = document.querySelector('[role=dialog]'); return Boolean(d && getComputedStyle(d).opacity === '1' && d.getBoundingClientRect().width >= 520); })()")
        dlg = page.locator('[role="dialog"]').first

        dlg.get_by_role('radio', name='离线图标').click()
        settle(page, 650)
        assert dlg.locator('img[src^="data:image/svg+xml"]').count() == 72
        no_h_clip = page.evaluate("""() => {
            const sc = document.querySelector('[role="dialog"] form > div');
            return Boolean(sc && sc.scrollWidth <= sc.clientWidth && sc.scrollLeft === 0);
        }""")
        assert no_h_clip, 'ShortcutEditorDialog form must never scroll/clip horizontally'
        dlg.locator('button[aria-haspopup="listbox"], [role="combobox"]').first.click()
        settle(page, 300)
        page.get_by_role('option', name='Phosphor').first.click()
        settle(page, 550)
        assert dlg.locator('img[src^="data:image/svg+xml"]').count() == 72

        dlg.get_by_role('radio', name='智能获取').click()
        settle(page, 250)
        dlg.locator('input[placeholder*="网站名称"]').fill('Fixture official')
        dlg.locator('input[placeholder*="网站地址"]').fill(site.origin + '/')
        page.evaluate('window.__allow = false')
        dlg.get_by_role('button', name='获取图标').click()
        expect(dlg).to_contain_text('未授权')
        page.evaluate('window.__allow = true')
        dlg.get_by_role('button', name='获取图标').click()
        expect(dlg.locator('button[title*="192×192"]').first).to_be_visible(timeout=15000)
        dlg.locator('button[title*="192×192"]').first.click()
        settle(page, 200)
        dlg.get_by_role('button', name='添加快捷方式').click()
        dlg.wait_for(state='hidden', timeout=5000)
        settle(page, 250)
        added = [s for s in stored(page)['shortcuts'] if s['name'] == 'Fixture official']
        assert len(added) == 1 and added[0].get('customIcon', '').startswith('data:image/'), added
        custom_icon = added[0]['customIcon']
        passed('ShortcutEditorDialog zero-clipping layout, offline library GlassSelect & fixture discovery')

        # 9. Config migration export + invalid JSON rejection + GlassSlideToConfirm restore
        page.evaluate("""async () => {
            const key = 'qipage_user_config';
            const cur = (await chrome.storage.local.get(key))[key];
            await chrome.storage.local.set({ [key]: { ...cur, theme: 'dark', bgType: 'gradient', multiEngineShortcut: 'Alt + M' } });
            localStorage.setItem('qipage_result_view_preferences', JSON.stringify({ width: 1040, height: 560, fontSize: 16 }));
        }""")
        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('[data-shortcut-id]')
        settle(page, 450)
        page.get_by_role('button', name='打开完整设置').click()
        settle(page, 400)
        inspector = page.locator('aside[aria-label="设置检查器"]')
        mig = inspector.get_by_text('导出与导入配置备份')
        mig.scroll_into_view_if_needed()
        mig.click()
        settle(page, 350)
        with page.expect_download() as dl_info:
            inspector.get_by_role('button', name='导出配置').click()
        dl = dl_info.value
        assert dl.suggested_filename.startswith('qipage-config-') and dl.suggested_filename.endswith('.json')
        export_path = Path(dl.path())
        exported = json.loads(export_path.read_text(encoding='utf-8'))
        assert exported['app'] == 'qipage' and exported['schemaVersion'] == 1
        assert exported['config']['multiEngineShortcut'] == 'Alt + M'
        assert any(s.get('customIcon') == custom_icon for s in exported['config']['shortcuts'])

        page.evaluate("""async () => {
            const key = 'qipage_user_config';
            const cur = (await chrome.storage.local.get(key))[key];
            await chrome.storage.local.set({ [key]: { ...cur, theme: 'light', bgType: 'solid', multiEngineShortcut: 'Tab + Tab', shortcuts: [{ id: 'sc_temp', name: 'TempOnly', url: 'https://temp.example', createdAt: 1 }] } });
        }""")
        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('[data-shortcut-id]')
        settle(page, 400)
        assert [s['name'] for s in stored(page)['shortcuts']] == ['TempOnly']
        page.get_by_role('button', name='打开完整设置').click()
        settle(page, 400)
        inspector = page.locator('aside[aria-label="设置检查器"]')
        inspector.locator('input[type="file"][accept*=".json"]').set_input_files({
            'name': 'broken.json',
            'mimeType': 'application/json',
            'buffer': b'{not-json',
        })
        settle(page, 350)
        assert page.get_by_text('确认覆盖导入配置？').count() == 0
        assert [s['name'] for s in stored(page)['shortcuts']] == ['TempOnly']

        inspector.locator('input[type="file"][accept*=".json"]').set_input_files(str(export_path))
        expect(page.get_by_text('确认覆盖导入配置？')).to_be_visible()
        slider = page.locator('[role="alertdialog"] [role="slider"], [role="dialog"] [role="slider"]').first
        slider.focus()
        page.keyboard.press('End')
        wait_js(page, "async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config.multiEngineShortcut === 'Alt + M'")
        wait_js(page, "!document.documentElement.hasAttribute('data-sweep')", timeout=10)
        restored = stored(page)
        assert restored['theme'] == 'dark' and restored['bgType'] == 'gradient'
        assert any(s.get('customIcon') == custom_icon for s in restored['shortcuts'])
        page.keyboard.press('Escape')
        expect(inspector).not_to_be_visible()
        settle(page, 200)
        passed('config migration export, invalid JSON rejection & GlassSlideToConfirm full restore')

        # 10. MultiEngineStudio: shortcuts above studio, 2 views [对比 | 精读], inline A-/14px/A+, single Gemini CTA & collapsed island
        tab_id = page.evaluate("async () => (await chrome.tabs.getCurrent())?.id")
        mock_batch = build_mock_batch(tab_id)
        batch_key = f"qipage_result_batch_{mock_batch['batchId']}"
        page.evaluate(f"async () => {{ await chrome.storage.session.set({{ {json.dumps(batch_key)}: {json.dumps(mock_batch)} }}); }}")
        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('section[aria-label="多引擎并发结果工作区"]')
        settle(page, 450)
        studio = page.locator('section[aria-label="多引擎并发结果工作区"]')
        assert studio.locator('article[data-engine]').count() == 5
        assert studio.locator('[aria-label="多引擎结果视图模式"] [role="radio"]').count() == 2
        assert 'LIVE' not in studio.inner_text()
        assert studio.get_by_text('打开 Gemini 继续').count() == 1
        above = page.evaluate("""() => {
            const sc = document.querySelector('[data-shortcut-id]')?.closest('section')?.getBoundingClientRect();
            const st = document.querySelector('section[aria-label="多引擎并发结果工作区"]')?.getBoundingClientRect();
            return Boolean(sc && st && sc.bottom <= st.top + 8);
        }""")
        assert above, 'CrystalShortcutDock must stay above MultiEngineStudio'
        studio.locator('button[aria-label="增大阅读字号"]').click()
        settle(page, 120)
        assert '17' in studio.locator('button[aria-label*="当前字号"]').first.inner_text()
        studio.locator('button[aria-label*="当前字号"]').first.click()
        settle(page, 120)
        assert '14' in studio.locator('button[aria-label*="当前字号"]').first.inner_text()
        studio.get_by_role('radio', name='精读').click()
        settle(page, 250)
        expect(studio.locator('article[aria-label*="精读内容"]')).to_be_visible()
        studio.get_by_role('button', name='收起结果工作区').click()
        settle(page, 300)
        expect(page.locator('[aria-label="已收起的多引擎结果"]')).to_be_visible()
        page.evaluate(f"async () => {{ await chrome.storage.session.remove({json.dumps(batch_key)}); }}")
        passed('MultiEngineStudio Compare/Focus 2-view, inline font controls, shortcuts-above-studio & collapsed island')

        # 11. First-paint RAF stability on chrome://newtab/ for light & dark (via real Settings UI)
        frames = []
        for theme, label in [('light', '浅色'), ('dark', '深色')]:
            page.get_by_role('button', name='打开完整设置').click()
            settle(page, 350)
            inspector = page.locator('aside[aria-label="设置检查器"]')
            inspector.locator('[aria-label="背景类型"]').get_by_role('radio', name='柔雾').click()
            settle(page, 180)
            inspector.get_by_role('button', name='冰川雾').click()
            settle(page, 180)
            inspector.locator('[aria-label="主题模式"]').get_by_role('radio', name=label).click()
            wait_theme(page, theme)
            page.keyboard.press('Escape')
            expect(inspector).not_to_be_visible()
            settle(page, 180)
            for attempt in range(2):
                fresh = context.new_page()
                fresh.add_init_script("""(() => {
                    window.__paint = [];
                    function sample() {
                        const root = document.documentElement;
                        if (root) window.__paint.push({ theme: root.dataset.theme });
                        if (window.__paint.length < 10) requestAnimationFrame(sample);
                    }
                    requestAnimationFrame(sample);
                })()""")
                fresh.goto('chrome://newtab/', wait_until='domcontentloaded')
                fresh.wait_for_selector('[data-shortcut-id]')
                wait_js(fresh, 'window.__paint.length >= 10')
                samples = fresh.evaluate('window.__paint')
                assert all(x['theme'] == theme for x in samples), samples
                frames.append({'theme': theme, 'attempt': attempt, 'samples': samples})
                fresh.close()
        (ARTIFACTS / 'first-paint.json').write_text(json.dumps(frames, ensure_ascii=False, indent=2))
        passed('chrome://newtab/ first 10 RAF frames retain light/dark theme without flash')

        assert not errors, errors
        assert not console_errors, console_errors

        # 12. Browser restart preserves config and saved icon
        preserved = stored(page)
        context.close()
        context = p.chromium.launch_persistent_context(profile, **launch)
        context.route('**/*', route_handler)
        page = context.new_page()
        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_selector('[data-shortcut-id]')
        assert stored(page) == preserved
        passed('browser restart preserves v3.0.0 config, order and selected icon')
    finally:
        context.close()
        (ARTIFACTS / 'results.json').write_text(
            json.dumps(
                {
                    'version': version,
                    'passed': results,
                    'pageErrors': errors,
                    'consoleErrors': console_errors,
                    'limitations': [
                        'Native Chrome permission accept/deny dialogs use a fixture double.',
                        'MultiEngineStudio uses a local chrome.storage.session mock batch; zero real AI traffic.',
                    ],
                },
                ensure_ascii=False,
                indent=2,
            )
        )

print('COMPLETED', len(results), 'checks')
