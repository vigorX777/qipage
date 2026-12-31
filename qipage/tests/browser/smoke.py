"""Actual unpacked MV3 extension acceptance for Qi v3.5.0.
Uses deterministic local fixtures and explicit Chrome API doubles where native UI
dialogs or external AI sites would otherwise be hit; zero real AI or external network traffic.
Run after npm run build: python3 tests/browser/smoke.py
"""
import json
import os
import time
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, quote, urlsplit
from playwright.sync_api import sync_playwright, expect
from fixtures import FixtureServer

ROOT = Path(__file__).resolve().parents[2]
MANIFEST_VERSION = json.loads((ROOT / 'public' / 'manifest.json').read_text(encoding='utf-8'))['version']
ARTIFACTS_ENV = os.environ.get('QIPAGE_SMOKE_ARTIFACTS_DIR')
ARTIFACTS = Path(ARTIFACTS_ENV) if ARTIFACTS_ENV else None
if ARTIFACTS:
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
results = []


def passed(name):
    results.append(name)
    print('PASS', name, flush=True)


def stored(page):
    return page.evaluate(
        "async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config"
    )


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


def verify_background_tabs(page, initial_ids, count):
    tabs = page.evaluate("async () => (await chrome.tabs.query({})).map(({id, active}) => ({id, active}))")
    opened = [tab for tab in tabs if tab['id'] not in initial_ids]
    assert len(opened) == count and all(not tab['active'] for tab in opened), opened
    deadline = time.monotonic() + 5
    while len(page.context.pages) < len(tabs) and time.monotonic() < deadline:
        page.wait_for_timeout(50)
    assert len(page.context.pages) == len(tabs) == len(initial_ids) + count, (len(page.context.pages), len(tabs), count)


def verify_settings_nav(page):
    nav = page.get_by_test_id('settings-nav')
    scroll = page.get_by_test_id('settings-scroll')
    expect(nav).to_be_in_viewport()
    expect(nav.get_by_role('button')).to_have_count(4)
    assert nav.evaluate("""nav => [...nav.querySelectorAll('button')].every(button =>
        button.scrollWidth <= button.clientWidth && button.getBoundingClientRect().right <= innerWidth &&
        button.offsetTop === nav.querySelector('button').offsetTop)""")
    assert scroll.evaluate("el => el.scrollWidth <= el.clientWidth")
    expect(scroll.locator(':scope > section')).to_have_count(4)
    for old in ['跟随系统（当前', '柔雾 ·', '推荐', '点击重新录入', '本机最多保留', '高级数据源配置', '导出与导入配置备份']:
        expect(scroll).not_to_contain_text(old)
    expect(page.get_by_test_id('settings-version')).to_have_text(f'v{MANIFEST_VERSION}')
    expect(page.get_by_test_id('settings-mist-gallery').get_by_role('button')).to_have_count(10)
    expect(page.get_by_test_id('settings-nav-appearance')).to_have_attribute('aria-current', 'location')
    for key in ['search', 'home', 'data', 'appearance']:
        anchor = page.get_by_test_id(f'settings-nav-{key}')
        anchor.click()
        page.wait_for_function("""key => {
            const section = document.querySelector(`[data-testid="settings-section-${key}"]`);
            const scroll = section.parentElement;
            return Math.abs(section.getBoundingClientRect().top - scroll.getBoundingClientRect().top) <= 1;
        }""", arg=key)
        expect(anchor).to_have_attribute('aria-current', 'location')
        expect(nav).to_be_in_viewport()
    scroll.evaluate("root => root.scrollTop = root.scrollHeight")
    expect(page.get_by_test_id('settings-nav-data')).to_have_attribute('aria-current', 'location')
    scroll.evaluate("root => root.scrollTop = 0")
    expect(page.get_by_test_id('settings-nav-appearance')).to_have_attribute('aria-current', 'location')


def verify_web_providers(page):
    hub = page.locator('[data-web-provider]')
    textarea = hub.locator('textarea')
    trigger = hub.locator('[aria-label^="切换网页搜索引擎"]')
    menu = page.get_by_role('menu', name='网页搜索引擎')
    history = hub.get_by_role('button', name='搜索历史', exact=True)
    recent = hub.locator('[aria-label="最近搜索历史"]')
    brand = page.locator('[data-qipage-brand-toggle]')
    qi = brand.locator('[data-qipage-brand-wordmark="qi"]')
    halo = page.locator('[data-qipage-brand-halo]')

    def ambient():
        return halo.evaluate('el => getComputedStyle(el).backgroundImage')

    def geometry():
        return [round(brand.bounding_box()['height']), round(hub.bounding_box()['y'])]

    expect(qi).to_have_text('Qi')
    expect(qi.locator('svg')).to_have_count(1)
    page.emulate_media(reduced_motion='reduce')
    brand.hover()
    assert qi.evaluate("el => getComputedStyle(el).transform === 'none'")
    page.mouse.move(10, 10)
    page.emulate_media(reduced_motion='no-preference')
    passed('Qi dawn seed + geometric wordmark lockup and static reduced-motion hover')
    expect(hub).to_have_attribute('data-web-provider', 'default')
    expect(textarea).to_have_attribute('placeholder', '搜索网页或输入网址...')
    page.evaluate("""() => {
        window.__webTabs = [];
        window.__browserCalls = [];
        chrome.tabs.create = async opts => window.__webTabs.push(opts);
        chrome.search.query = async opts => window.__browserCalls.push(opts);
    }""")
    textarea.fill('保留输入')
    trigger.click()
    expect(menu).to_contain_text('跟随浏览器设置')
    page.keyboard.press('Escape')
    expect(menu).not_to_be_visible()
    expect(textarea).to_have_value('保留输入')
    history.click()
    expect(recent).to_be_visible()
    trigger.click()
    expect(menu).to_be_visible()
    expect(recent).not_to_be_visible()
    history.click()
    expect(menu).not_to_be_visible()
    expect(recent).to_be_visible()
    page.keyboard.press('Escape')
    expect(recent).not_to_be_visible()
    expect(textarea).to_have_value('保留输入')
    trigger.click()
    expect(menu).to_be_visible()
    page.mouse.click(100, 150)
    expect(menu).not_to_be_visible()
    passed('provider/history exclusion, outside click and Escape preserve input')

    for width, height, theme in [(390, 844, 'dark'), (320, 568, 'light')]:
        page.emulate_media(color_scheme=theme)
        page.set_viewport_size({'width': width, 'height': height})
        wait_theme(page, theme)
        settle(page, 600)
        trigger.click()
        expect(menu).to_be_visible()
        settle(page, 400)
        bounds = menu.bounding_box()
        assert bounds['x'] >= 0 and bounds['x'] + bounds['width'] <= width, bounds
        assert bounds['y'] >= 0 and bounds['y'] + bounds['height'] <= height, bounds
        assert hub.evaluate("""hub => {
            const controls = [...hub.querySelectorAll('[data-qipage-search-cabin] button, textarea')]
                .filter(el => !el.closest('[role=menu]')).map(el => el.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth &&
                [...hub.querySelectorAll('[role=radio]')].every(el => {
                    const rect = el.getBoundingClientRect();
                    return rect.left >= 0 && rect.right <= innerWidth;
                }) && controls.every((rect, index) => rect.width >= 30 && rect.left >= 0 &&
                    rect.right <= innerWidth && (!index || rect.left >= controls[index-1].right - 1));
        }"""), width
        page.keyboard.press('Escape')
        expect(menu).not_to_be_visible()
        page.get_by_role('button', name='打开完整设置').click()
        verify_settings_nav(page)
        checklist = page.get_by_role('group', name='显示的 AI 标签')
        checklist.scroll_into_view_if_needed()
        expect(checklist.get_by_role('checkbox')).to_have_count(5)
        assert checklist.evaluate("""group => [...group.querySelectorAll('[role=checkbox]')].every(el => {
            const label = el.getBoundingClientRect();
            const toggle = el.parentElement.querySelector('[role=switch]').getBoundingClientRect();
            const canvas = el.parentElement.querySelector('canvas').getBoundingClientRect();
            return el.scrollWidth <= el.clientWidth && label.left >= 0 && label.right <= toggle.left &&
                toggle.right <= innerWidth && canvas.left >= 0 && canvas.right <= innerWidth;
        })""")
        page.keyboard.press('Escape')
        expect(checklist).not_to_be_visible()
    page.set_viewport_size({'width': 1440, 'height': 900})
    settle(page, 650)
    passed('390px dark and 320px light: menu, AI rows, four settings anchors and manual scrollspy fit')

    inspector = page.locator('aside[aria-label="设置检查器"]')

    def switch_theme(target, label):
        page.get_by_role('button', name='打开完整设置').click()
        expect(inspector).to_be_visible()
        inspector.locator('[aria-label="主题模式"]').get_by_role('radio', name=label).click()
        wait_theme(page, target)
        panel = inspector.evaluate("el => getComputedStyle(el).backgroundColor")
        assert (color_lightness(panel) >= 0.85 if target == 'light' else color_lightness(panel) <= 0.35), panel
        page.keyboard.press('Escape')
        expect(inspector).not_to_be_visible()
        settle(page, 260)

    def color_lightness(css_color):
        import re
        nums = [float(x) for x in re.findall(r'[\d.]+', css_color)[:3]]
        if css_color.startswith(('oklab(', 'oklch(')) and nums:
            return nums[0]
        if len(nums) == 3:
            return (nums[0] * 0.299 + nums[1] * 0.587 + nums[2] * 0.114) / 255
        return 0

    samples = []
    for theme, label in [('light', '浅色'), ('dark', '深色'), ('light', '浅色')]:
        switch_theme(theme, label)
        samples.append((ambient(), qi.evaluate("""el => [
            [...el.querySelectorAll('linearGradient[id^="qi-wordmark-"] stop')].map(stop => getComputedStyle(stop).stopColor),
            [...el.querySelectorAll('linearGradient[id^="qi-dawn-fade-"] stop')].map(stop => getComputedStyle(stop).stopOpacity)
        ]"""),
            trigger.evaluate("el => getComputedStyle(el).color")))
    assert samples[0] == samples[2] and samples[0][0] != samples[1][0], samples
    assert all(samples[0][1][index] != samples[1][1][index] for index in [0, 1]), samples
    passed('same-page light -> dark -> light Qi wordmark fill, dawn fade, ambient and drawer theme')

    for step_theme, step_label, pick_label, expected_provider in [
        ('light', '浅色', 'DuckDuckGo', 'duckduckgo'),
        ('dark', '深色', '必应', 'bing'),
        ('light', '浅色', '默认搜索', 'default'),
    ]:
        switch_theme(step_theme, step_label)
        state = trigger.evaluate("""el => {
            const style = getComputedStyle(el);
            return {
                hasGlassHost: el.hasAttribute('data-glass-host'),
                glassTone: el.getAttribute('data-glass-tone'),
                hasCanvas: Boolean(el.querySelector('canvas')),
                bg: style.backgroundColor,
                color: style.color,
            };
        }""")
        assert not state['hasGlassHost'] and state['glassTone'] is None, state
        assert not state['hasCanvas'], state
        assert state['bg'] in ('rgba(0, 0, 0, 0)', 'transparent'), state
        trigger.click()
        expect(menu).to_be_visible()
        settle(page, 220)
        menu_bg = menu.evaluate("el => getComputedStyle(el).backgroundColor")
        menu_lum = color_lightness(menu_bg)
        if step_theme == 'light':
            assert menu_lum >= 0.85, (step_theme, menu_bg, menu_lum)
        else:
            assert menu_lum <= 0.35, (step_theme, menu_bg, menu_lum)
        menu.get_by_role('menuitem', name=pick_label).click()
        expect(menu).not_to_be_visible()
        expect(hub).to_have_attribute('data-web-provider', expected_provider)
        mark = 'qi' if expected_provider == 'default' else expected_provider
        expect(brand.locator(f'[data-qipage-brand-wordmark="{mark}"]')).to_be_visible()
    page.emulate_media(color_scheme='light')
    passed('same-page light -> dark -> light switch keeps provider trigger transparent without dark tone lag')

    search_text = '启 & #1'
    expected_tabs = []
    initial_geometry = geometry()
    assert initial_geometry[0] == 122
    backgrounds = {ambient()}
    for provider, label, prefix in [
        ('bing', '必应', 'https://www.bing.com/search?q='),
        ('baidu', '百度', 'https://www.baidu.com/s?wd='),
        ('google', 'Google', 'https://www.google.com/search?q='),
        ('duckduckgo', 'DuckDuckGo', 'https://duckduckgo.com/?q='),
    ]:
        trigger.click()
        menu.get_by_role('menuitem', name=label).click()
        expect(menu).not_to_be_visible()
        expect(hub).to_have_attribute('data-web-provider', provider)
        expect(textarea).to_have_attribute('placeholder', f'使用 {label} 搜索或输入网址...')
        provider_svgs = brand.locator(f'[data-qipage-brand-wordmark="{provider}"] svg')
        expect(provider_svgs).to_have_count(1 if provider == 'google' else 2)
        expect(provider_svgs.first).to_be_visible()
        assert geometry() == initial_geometry, (provider, geometry(), initial_geometry)
        assert ambient() not in backgrounds
        backgrounds.add(ambient())
        textarea.fill(search_text)
        textarea.press('Enter')
        expect(textarea).to_have_value('')
        expected_tabs.append({'url': prefix + quote(search_text), 'active': True})
        assert page.evaluate('window.__webTabs') == expected_tabs
        textarea.fill('example.org/path')
        textarea.press('Enter')
        expect(textarea).to_have_value('')
        expected_tabs.append({'url': 'https://example.org/path', 'active': True})
        assert page.evaluate('window.__webTabs') == expected_tabs
        if provider == 'bing':
            trigger.click()
            menu.get_by_role('menuitem', name='默认搜索').click()
            expect(hub).to_have_attribute('data-web-provider', 'default')
            expect(qi).to_have_text('Qi')
    assert not page.evaluate('window.__browserCalls')
    assert 'webSearchProvider' not in (stored(page) or {})
    page.reload(wait_until='domcontentloaded')
    expect(hub).to_have_attribute('data-web-provider', 'default')
    expect(qi).to_have_text('Qi')
    expect(textarea).to_have_attribute('placeholder', '搜索网页或输入网址...')
    assert page.evaluate('window.__geoCalls') == 0
    passed('Bing/Baidu/Google/DuckDuckGo encoded searches, direct URLs and ephemeral selection')


def verify_ai_tabs(page):
    hub = page.locator('[data-web-provider]')
    tabs = hub.locator('[aria-label="选择搜索引擎或 AI 助手"]')
    multi = hub.locator('[data-multi-engine-toggle]')
    textarea = hub.locator('textarea')
    cabin = hub.locator('[data-qipage-search-cabin]')
    brand = page.locator('[data-qipage-brand-toggle]')
    inspector = page.locator('aside[aria-label="设置检查器"]')
    toggle = inspector.get_by_role('switch', name='显示搜索栏 AI 标签')
    shortcut = inspector.locator('[aria-label="多 AI 并发快捷键录入框"]')

    def settings():
        page.get_by_role('button', name='打开完整设置').click()
        expect(inspector).to_be_visible()
        page.get_by_test_id('settings-nav-search').click()
        expect(page.get_by_test_id('settings-nav-search')).to_have_attribute('aria-current', 'location')
        expect(toggle).to_be_in_viewport()

    def close():
        page.keyboard.press('Escape')
        expect(inspector).not_to_be_visible()

    def flip(name):
        inspector.get_by_role('checkbox', name=name, exact=True).click()

    def assert_web_only():
        expect(tabs).to_have_count(0)
        expect(multi).to_have_count(0)
        expect(hub).to_have_attribute('data-engine', 'default')
        expect(hub).to_have_attribute('data-multi-engine', 'false')
        expect(textarea).to_have_attribute('placeholder', '搜索网页或输入网址...')

    def assert_centered():
        settle(page, 700)
        rect = cabin.bounding_box()
        assert abs(rect['y'] + rect['height'] / 2 - page.viewport_size['height'] / 2) <= 1, rect

    brand.click()
    assert_centered()
    tabs.get_by_role('radio', name='DeepSeek').click()
    expect(hub).to_have_attribute('data-engine', 'deepseek')
    expect(brand.locator('[data-qipage-brand-wordmark="deepseek"]')).to_be_visible()
    settings()
    toggle.click()
    assert_web_only()
    expect(shortcut).to_have_count(0)
    expect(inspector.get_by_role('checkbox')).to_have_count(0)
    assert_centered()
    close()
    wait_js(page, "async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config.searchTabsEnabled === false")
    page.reload(wait_until='domcontentloaded')
    expect(textarea).to_be_visible()
    assert_web_only()
    assert_centered()
    assert stored(page)['enabledAiServices'] == ['chatgpt', 'grok', 'gemini', 'deepseek', 'claude']
    settings()
    toggle.click()
    expect(tabs.get_by_role('radio')).to_have_count(6)
    expect(hub).to_have_attribute('data-engine', 'default')
    assert_centered()
    checklist = inspector.get_by_test_id('settings-ai-list')
    expect(checklist.locator('[data-testid^="settings-ai-row-"]')).to_have_count(5)
    expect(checklist.get_by_role('checkbox')).to_have_count(5)
    expect(checklist.get_by_role('switch')).to_have_count(5)
    flip('DeepSeek')
    expect(checklist.get_by_role('switch', name='DeepSeek 参与多 AI 并发')).to_be_disabled()
    flip('Grok')
    flip('Claude')
    expect(checklist.get_by_role('switch', name='Claude 参与多 AI 并发')).to_be_disabled()
    expect(tabs.get_by_role('radio')).to_have_count(3)
    expect(shortcut).to_be_visible()
    shortcut.focus()
    expect(inspector).to_contain_text('请按下组合键或连按两键，按 Esc 取消')
    page.keyboard.press('Escape')
    expect(inspector).not_to_contain_text('请按下组合键')
    chat = checklist.get_by_role('switch', name='ChatGPT 参与多 AI 并发')
    gemini = checklist.get_by_role('switch', name='Gemini 参与多 AI 并发')
    gemini.click()
    wait_js(page, """async () => (await chrome.storage.local.get('qipage_user_config'))
        .qipage_user_config.multiEngineTargets.join() === 'chatgpt,deepseek,claude'""")
    expect(chat).to_be_disabled()
    expect(gemini).to_have_attribute('aria-checked', 'false')
    assert stored(page)['enabledAiServices'] == ['chatgpt', 'gemini']
    gemini.click()
    wait_js(page, """async () => (await chrome.storage.local.get('qipage_user_config'))
        .qipage_user_config.multiEngineTargets.join() === 'chatgpt,gemini,deepseek,claude'""")
    expect(chat).to_be_enabled()
    passed('merged AI rows: hidden switch disabled, independent persisted targets, last-visible protection and shortcut Escape')
    close()
    brand.click()
    settle(page, 700)
    passed('AI tabs off/on, disabled active AI fallback, reload and zen optical centering')

    textarea.focus()
    page.keyboard.press('Tab')
    page.keyboard.press('Tab')
    expect(multi).to_have_attribute('aria-checked', 'true')
    expect(brand.locator('[data-qipage-brand-wordmark="qi"]')).to_have_text('Qi')
    expect(hub.locator('[data-multi-ai-targets] button')).to_have_text(['ChatGPT', 'Gemini'])
    expect(textarea).to_have_attribute('placeholder', '同时向 2 个已选 AI 平台并发提问...')
    settings()
    flip('Gemini')
    expect(tabs.get_by_role('radio')).to_have_count(2)
    expect(multi).to_have_count(0)
    expect(hub.locator('[data-multi-ai-targets]')).to_have_count(0)
    expect(hub).to_have_attribute('data-multi-engine', 'false')
    expect(shortcut).to_have_count(0)
    expect(inspector).to_contain_text('启用至少 2 个 AI 后可用')
    expect(chat).to_be_disabled()
    close()
    textarea.focus()
    page.keyboard.press('Tab')
    page.keyboard.press('Tab')
    expect(hub).to_have_attribute('data-multi-engine', 'false')
    page.evaluate("""async () => {
        const {qipage_search_history} = await chrome.storage.local.get('qipage_search_history');
        await chrome.storage.local.set({qipage_search_history: [
            {id: 'hidden', query: 'hidden AI', engine: 'deepseek', multiEngine: false, searchedAt: Date.now()},
            {id: 'multi', query: 'old multi', engine: 'chatgpt', multiEngine: true, searchedAt: Date.now()},
            ...qipage_search_history
        ]});
    }""")
    for query in ['hidden AI', 'old multi']:
        hub.locator('[aria-label^="切换网页搜索引擎"]').click()
        page.get_by_role('menuitem', name='Google').click()
        expect(brand.locator('[data-qipage-brand-wordmark="google"]')).to_be_visible()
        tabs.get_by_role('radio', name='ChatGPT').click()
        expect(brand.locator('[data-qipage-brand-wordmark="chatgpt"]')).to_be_visible()
        hub.get_by_role('button', name='搜索历史', exact=True).click()
        hub.get_by_role('option', name=query).click()
        expect(textarea).to_have_value(query)
        expect(hub).to_have_attribute('data-engine', 'default')
        expect(hub).to_have_attribute('data-multi-engine', 'false')
        expect(hub).to_have_attribute('data-web-provider', 'default')
        expect(brand.locator('[data-qipage-brand-wordmark="qi"]')).to_have_text('Qi')
    settings()
    flip('ChatGPT')
    expect(inspector).to_contain_text('未启用 AI 时仅保留网页搜索')
    expect(textarea).to_have_value('old multi')
    expect(tabs).to_have_count(0)
    close()
    wait_js(page, "async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config.enabledAiServices.length === 0")
    page.reload(wait_until='domcontentloaded')
    expect(textarea).to_be_visible()
    assert_web_only()
    assert stored(page)['searchTabsEnabled'] and stored(page)['enabledAiServices'] == []
    settings()
    for name in ['Gemini', 'DeepSeek', 'Grok', 'ChatGPT', 'Claude']:
        flip(name)
    expect(tabs.get_by_role('radio')).to_have_count(6)
    expect(multi).to_have_attribute('aria-checked', 'false')
    close()
    wait_js(page, "async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config.enabledAiServices.length === 5")
    assert stored(page)['multiEngineTargets'] == ['chatgpt', 'gemini', 'deepseek', 'claude']
    passed('2/1/0 AI tabs, target intersection, shortcut gating, history fallback and persisted empty selection')


def build_open_meteo_payload():
    today = date.today()
    times = [(today + timedelta(days=i)).isoformat() for i in range(7)]
    return {
        'current': {
            'temperature_2m': 24.2,
            'apparent_temperature': 25.0,
            'relative_humidity_2m': 58,
            'weather_code': 2,
            'wind_speed_10m': 9.5,
            'surface_pressure': 1014,
            'is_day': 1,
        },
        'hourly': {
            'time': [f'{today.isoformat()}T{h:02d}:00' for h in range(24)],
            'temperature_2m': [20 + (h % 8) for h in range(24)],
            'weather_code': [2] * 24,
            'precipitation_probability': [15] * 24,
        },
        'daily': {
            'time': times,
            'weather_code': [2, 1, 3, 61, 0, 2, 1],
            'temperature_2m_max': [26, 27, 25, 22, 24, 26, 27],
            'temperature_2m_min': [18, 19, 17, 16, 17, 18, 19],
            'sunrise': [f'{t}T06:05' for t in times],
            'sunset': [f'{t}T18:15' for t in times],
            'uv_index_max': [5] * 7,
            'precipitation_probability_max': [15, 10, 20, 60, 5, 15, 10],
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
    geo_stub = """
        window.__geoCalls = 0;
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition = (ok, err) => {
                window.__geoCalls += 1;
                if (window.__mockGeoPosition) {
                    ok({ coords: window.__mockGeoPosition });
                    return;
                }
                err({code: 1, message: 'Denied'});
            };
        }
    """
    context.add_init_script(geo_stub)

    q_requests = []
    open_meteo_geo_requests = []
    open_meteo_forecast_requests = []
    nominatim_requests = []

    def route_handler(route):
        req_url = route.request.url
        if req_url.startswith((
            'chrome-extension://',
            'data:',
            'blob:',
            site.origin,
            'http://127.0.0.1:',
            'http://localhost:',
        )):
            route.continue_()
            return
        if 'nominatim.openstreetmap.org' in req_url:
            nominatim_requests.append(req_url)
            route.abort('blockedbyclient')
            return
        if 'geocoding-api.open-meteo.com' in req_url:
            open_meteo_geo_requests.append(req_url)
            route.fulfill(
                content_type='application/json',
                body=json.dumps({
                    'results': [
                        {'name': '杭州', 'admin1': '浙江省', 'latitude': 30.2741, 'longitude': 120.1551},
                        {'name': '杭锦后旗', 'admin1': '内蒙古', 'latitude': 40.8886, 'longitude': 107.1513},
                    ]
                }),
            )
            return
        if 'api.open-meteo.com' in req_url:
            open_meteo_forecast_requests.append(req_url)
            route.fulfill(
                content_type='application/json',
                body=json.dumps(build_open_meteo_payload()),
            )
            return
        if 'qweatherapi.com' in req_url:
            q_requests.append(req_url)
            assert 'fixture-key' not in req_url and route.request.headers.get('x-qw-api-key') == 'fixture-key'
            route.fulfill(
                content_type='application/json',
                body=json.dumps({
                    'code': '200',
                    'now': {
                        'temp': '25',
                        'feelsLike': '26',
                        'humidity': '50',
                        'pressure': '1010',
                        'windSpeed': '5',
                        'icon': '100',
                    },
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

        # 1. Fresh install: Qi brand, zero silent geolocation, no 广州天河, centerline symmetry
        assert page.evaluate("document.documentElement.dataset.engine") == 'default'
        brand_btn = page.locator('[data-qipage-brand-toggle]')
        expect(brand_btn.locator('[data-qipage-brand-wordmark="qi"]')).to_be_visible()
        brand_text = brand_btn.inner_text()
        assert brand_text.strip() == 'Qi', brand_text
        for obsolete in ['QiPage', '启页', 'Google']:
            assert obsolete not in page.locator('body').inner_text()
        assert page.evaluate('window.__geoCalls') == 0, 'Fresh install must never call geolocation silently'
        weather_trigger = page.locator('[data-qipage-weather-trigger]')
        expect(weather_trigger).to_contain_text('选择城市')
        assert '广州天河' not in page.locator('body').inner_text()
        assert len(open_meteo_forecast_requests) == 0 and len(nominatim_requests) == 0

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
        passed('fresh install Qi brand, zero silent geolocation, no Guangzhou fallback & centerline symmetry')
        verify_web_providers(page)

        # 2. Default search calls chrome.search.query & AI Scheme A single + multi-AI dispatch (zero permissions)
        page.evaluate("""() => {
            window.__searchQueries = [];
            window.__openedTabs = [];
            window.__multiCalls = [];
            window.__permRequests = 0;
            window.__copiedTexts = [];
            if (typeof chrome.search?.query !== 'function') throw new Error('Missing search permission');
            chrome.search.query = async (opts) => { window.__searchQueries.push(opts); };
            chrome.tabs.create = async (opts) => { window.__openedTabs.push(opts); return { id: 700 + window.__openedTabs.length }; };
            chrome.permissions.request = async (req) => { window.__permRequests += 1; return false; };
            const origSend = chrome.runtime.sendMessage.bind(chrome.runtime);
            chrome.runtime.sendMessage = async (msg) => {
                if (msg && msg.type === 'OPEN_MULTI_AI_TABS') {
                    window.__multiCalls.push(msg);
                }
                return origSend(msg);
            };
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: {
                    writeText: async (text) => {
                        if (window.__denyCopy) throw new Error('Clipboard denied');
                        window.__copiedTexts.push(text);
                    }
                }
            });
        }""")

        ta = page.locator('section[aria-label="液态多维指令中枢"] textarea').first
        ta.click()
        ta.fill('Qi browser default search')
        page.keyboard.press('Enter')
        wait_js(page, 'window.__searchQueries.length === 1')
        assert page.evaluate('window.__searchQueries') == [
            {'text': 'Qi browser default search', 'disposition': 'NEW_TAB'}
        ]
        assert page.evaluate('window.__openedTabs.length') == 0

        # Direct URL still navigates directly without chrome.search.query
        ta.fill('example.com')
        page.keyboard.press('Enter')
        wait_js(page, 'window.__openedTabs.length === 1')
        assert page.evaluate('window.__openedTabs[0].url') == 'https://example.com'
        assert page.evaluate('window.__searchQueries.length') == 1

        # Single AI (DeepSeek): opens entry page + copies prompt + toast
        page.locator('[aria-label="选择搜索引擎或 AI 助手"]').get_by_role('radio', name='DeepSeek').click()
        settle(page, 180)
        ta.fill('DeepSeek 方案 A 测试')
        page.keyboard.press('Enter')
        wait_js(page, 'window.__openedTabs.length === 2')
        assert page.evaluate('window.__openedTabs[1].url') == 'https://chat.deepseek.com/'
        assert 'DeepSeek 方案 A 测试' in page.evaluate('window.__copiedTexts')
        expect(page.locator('body')).to_contain_text('已打开 DeepSeek 并复制问题')
        page.evaluate('window.__denyCopy = true')
        page.get_by_role('radio', name='Gemini').click()
        ta.fill('clipboard fallback')
        ta.press('Enter')
        retry = page.get_by_role('button', name='复制问题', exact=True)
        expect(retry).to_be_visible()
        expect(ta).to_have_value('clipboard fallback')
        assert page.evaluate('window.__openedTabs[2]') == {'url': 'https://gemini.google.com/app', 'active': False}
        page.evaluate('window.__denyCopy = false')
        retry.click()
        wait_js(page, "window.__copiedTexts.includes('clipboard fallback')")

        # Multi-AI concurrent dispatch: pure 5 AIs, zero host permission prompts
        multi_sw = page.locator('[data-multi-engine-toggle]')
        multi_sw.click()
        expect(multi_sw).to_have_attribute('aria-checked', 'true')
        expect(page.locator('[data-multi-ai-targets] button')).to_have_count(5)
        worker.evaluate("""() => {
            self.requestedTabs = [];
            const create = chrome.tabs.create.bind(chrome.tabs);
            chrome.tabs.create = async options => {
                self.requestedTabs.push(options);
                return create({...options, url: 'about:blank'});
            };
        }""")
        initial_ids = page.evaluate("async () => (await chrome.tabs.query({})).map(tab => tab.id)")
        ta.fill('五个 AI 并发提问测试')
        page.keyboard.press('Enter')
        wait_js(page, 'window.__multiCalls.length === 1')
        multi_msg = page.evaluate('window.__multiCalls[0]')
        assert multi_msg['targets'] == ['chatgpt', 'grok', 'gemini', 'deepseek', 'claude'], multi_msg
        assert page.evaluate('window.__permRequests') == 0
        assert '五个 AI 并发提问测试' in page.evaluate('window.__copiedTexts')
        expect(page.locator('body')).to_contain_text('已向 5 个 AI 平台打开页面')
        requested = worker.evaluate('self.requestedTabs')
        encoded = quote('五个 AI 并发提问测试')
        assert [tab['url'] for tab in requested] == [
            f'https://chatgpt.com/?q={encoded}', f'https://grok.com/?q={encoded}',
            'https://gemini.google.com/app', 'https://chat.deepseek.com/', 'https://claude.ai/new'
        ]
        assert all(not tab['active'] for tab in requested)
        verify_background_tabs(page, initial_ids, 5)
        page.locator('[data-multi-ai-targets]').get_by_role('button', name='Grok').click()
        wait_js(page, """async () => (await chrome.storage.local.get('qipage_user_config'))
            .qipage_user_config?.multiEngineTargets?.join() === 'chatgpt,gemini,deepseek,claude'""")
        ta.fill('subset')
        ta.press('Enter')
        expect(page.locator('body')).to_contain_text('已向 4 个 AI 平台打开页面')
        assert page.evaluate('window.__multiCalls[1].targets') == ['chatgpt', 'gemini', 'deepseek', 'claude']
        verify_background_tabs(page, initial_ids, 9)
        assert page.evaluate('window.__permRequests') == 0

        multi_sw.click()
        expect(multi_sw).to_have_attribute('aria-checked', 'false')
        page.locator('[aria-label="选择搜索引擎或 AI 助手"]').get_by_role('radio', name='默认搜索').click()
        settle(page, 180)

        # Legacy google search history compatibility
        page.evaluate("""async () => {
            await chrome.storage.local.set({
                qipage_search_history: [
                    { id: 'h1', query: 'Legacy Google History', engine: 'google', multiEngine: false, searchedAt: Date.now() - 60000 }
                ]
            });
        }""")
        settle(page, 250)
        page.locator('button[aria-label="搜索历史"]').click()
        expect(page.locator('[aria-label="最近搜索历史"]')).to_be_visible()
        expect(page.locator('[aria-label="搜索历史列表"]')).to_contain_text('Legacy Google History')
        expect(page.locator('[aria-label="搜索历史列表"]')).to_contain_text('默认搜索')
        page.mouse.click(720, 860)
        settle(page, 180)
        passed('default search via chrome.search.query, AI Scheme A single/multi dispatch & legacy history compat')
        verify_ai_tabs(page)

        # 3. WeatherDialog: local-only typing (0 network), Enter -> Open-Meteo Geocoding, CC BY 4.0 attribution & select city
        weather_trigger.click()
        wait_js(page, "Boolean(document.querySelector('[role=dialog]'))")
        dlg = page.locator('[role="dialog"]').first
        expect(dlg).to_contain_text('Open-Meteo (CC BY 4.0)')
        city_input = dlg.locator('input[aria-label="搜索天气城市"]')
        expect(city_input).to_be_visible()
        city_input.fill('杭州')
        settle(page, 400)
        assert len(open_meteo_geo_requests) == 0, 'Typing in weather city input must not call external geocoding API'
        assert len(nominatim_requests) == 0
        expect(dlg.locator('[aria-label="城市搜索结果"]')).to_contain_text('杭州')

        city_input.dispatch_event('keydown', {'key': 'Enter', 'isComposing': True})
        assert not open_meteo_geo_requests
        with page.expect_request('https://geocoding-api.open-meteo.com/**'):
            city_input.press('Enter')
        expect(dlg.locator('[aria-label="城市搜索结果"]')).to_contain_text('杭锦后旗')
        assert len(open_meteo_geo_requests) == 1, open_meteo_geo_requests
        assert len(nominatim_requests) == 0
        dlg.locator('[aria-label="城市搜索结果"] button').first.click()
        wait_js(page, "document.querySelector('[data-qipage-weather-trigger]')?.innerText.includes('杭州')")
        assert len(open_meteo_forecast_requests) >= 1
        arc_ok = page.evaluate("""() => {
            const d = document.querySelector('[role="dialog"]');
            const svg = [...d.querySelectorAll('svg')].find(s => s.getAttribute('viewBox') === '0 0 144 28');
            if (!svg) return false;
            const r = svg.getBoundingClientRect(), p = svg.parentElement.getBoundingClientRect();
            return r.top >= p.top - 1 && r.bottom <= p.bottom + 1 && r.left >= p.left - 1 && r.right <= p.right + 1;
        }""")
        assert arc_ok, 'Sunrise/sunset cosine arc must stay strictly inside its container'
        assert page.evaluate('window.__geoCalls') == 0
        locate = dlg.get_by_role('button', name='重新定位当前位置')
        locate.click()
        expect(page.locator('body')).to_contain_text('定位权限未开启')
        expect(weather_trigger).to_contain_text('杭州')
        assert page.evaluate('window.__geoCalls') == 1
        page.evaluate('window.__mockGeoPosition = {latitude: 35.6871, longitude: 139.6982}')
        locate.click()
        expect(weather_trigger).to_contain_text('东京')
        assert page.evaluate('window.__geoCalls') == 2
        params = parse_qs(urlsplit(open_meteo_forecast_requests[-1]).query)
        assert params['latitude'] == ['35.6871'] and params['longitude'] == ['139.6982']
        assert len(open_meteo_geo_requests) == 1 and not nominatim_requests
        dlg.locator('button[aria-label="关闭天气窗口"]').click()
        settle(page, 350)
        passed('WeatherDialog local typing, explicit geocoding, CC BY 4.0, manual location denial and offline city resolution')

        # 4. SettingsInspector: bookmark bar FAQ, backup export strips plaintext QWeather API key, layout & theme
        page.get_by_role('button', name='打开完整设置').click()
        settle(page, 450)
        inspector = page.locator('aside[aria-label="设置检查器"]')
        expect(inspector).to_be_visible()
        assert round(inspector.bounding_box()['width']) == 420
        assert inspector.locator('h2').inner_text().strip() == '设置'
        verify_settings_nav(page)
        expect(inspector).to_contain_text('Chrome 148+')
        expect(inspector).to_contain_text('Shift + B')

        # Configure QWeather credentials so we can verify export strips the plaintext API key
        adv = inspector.get_by_test_id('settings-weather-source')
        adv.scroll_into_view_if_needed()
        adv.click()
        settle(page, 300)
        inspector.locator('[aria-label="气象数据源"]').get_by_role('radio', name='和风天气').click()
        settle(page, 180)
        inspector.locator('input[placeholder="输入 API Key"]').fill('fixture-key')
        inspector.locator('input[placeholder*="qweatherapi.com"]').fill('fixture.xy.qweatherapi.com')
        inspector.get_by_role('button', name='保存并应用').click()
        wait_js(page, "async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config?.weatherProvider === 'qweather'")
        assert len(q_requests) >= 1

        inspector.get_by_test_id('settings-nav-data').click()
        expect(inspector.get_by_test_id('settings-nav-data')).to_have_attribute('aria-current', 'location')
        expect(inspector.get_by_role('button', name='导入配置')).to_be_in_viewport()
        expect(inspector).to_contain_text('导出配置不含和风天气 API Key')
        with page.expect_download() as dl_info:
            inspector.get_by_role('button', name='导出配置').click()
        dl = dl_info.value
        assert dl.suggested_filename == f'qi-config-{date.today().isoformat()}.json', dl.suggested_filename
        export_text = Path(dl.path()).read_text(encoding='utf-8')
        exported = json.loads(export_text)
        assert exported['app'] == 'qipage' and 'webSearchProvider' not in exported['config']
        assert exported['config']['searchTabsEnabled'] is True
        assert exported['config']['enabledAiServices'] == ['chatgpt', 'grok', 'gemini', 'deepseek', 'claude']
        assert exported['config']['qweatherApiKey'] == ''
        assert 'fixture-key' not in export_text
        assert 'resultViewPreferences' not in exported and 'Legacy Google History' not in export_text
        assert exported['config']['multiEngineTargets'] == ['chatgpt', 'gemini', 'deepseek', 'claude']

        # Switch back to Open-Meteo cleanly
        inspector.locator('[aria-label="气象数据源"]').get_by_role('radio', name='Open-Meteo').click()
        inspector.get_by_role('button', name='保存并应用').click()
        wait_js(page, "async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config?.weatherProvider === 'open-meteo'")

        # Soft-mist preset + switches
        inspector.get_by_role('button', name='珊瑚晓').scroll_into_view_if_needed()
        inspector.get_by_role('button', name='珊瑚晓').click()
        settle(page, 220)
        assert stored(page)['bgMistPreset'] == 'coral-dawn'

        page.keyboard.press('Escape')
        expect(inspector).not_to_be_visible()
        settle(page, 250)
        passed('SettingsInspector FAQ, backup export strips plaintext QWeather API key & soft-mist switch')

        # 5. Shortcut creation with FixtureServer icon discovery + keyboard reorder
        page.evaluate("""() => {
            window.__allow = true; window.__grants = new Set();
            chrome.permissions.request = async ({ origins }) => { if (!window.__allow) return false; origins.forEach(o => window.__grants.add(o)); return true; };
            chrome.permissions.contains = async ({ origins }) => origins.every(o => window.__grants.has(o));
        }""")
        page.get_by_role('button', name='添加快捷方式').click()
        wait_js(page, "Boolean(document.querySelector('[role=dialog]'))")
        sdlg = page.locator('[role="dialog"]').first
        sdlg.get_by_role('radio', name='离线图标').click()
        settle(page, 600)
        assert sdlg.locator('img[src^="data:image/svg+xml"]').count() == 72
        sdlg.get_by_role('radio', name='智能获取').click()
        settle(page, 200)
        sdlg.locator('input[placeholder*="网站名称"]').fill('Fixture official')
        sdlg.locator('input[placeholder*="网站地址"]').fill(site.origin + '/')
        sdlg.get_by_role('button', name='获取图标').click()
        expect(sdlg.locator('button[title*="192×192"]').first).to_be_visible(timeout=15000)
        sdlg.locator('button[title*="192×192"]').first.click()
        settle(page, 180)
        sdlg.get_by_role('button', name='添加快捷方式').click()
        sdlg.wait_for(state='hidden', timeout=5000)
        settle(page, 250)
        added = [s for s in stored(page)['shortcuts'] if s['name'] == 'Fixture official']
        assert len(added) == 1 and added[0].get('customIcon', '').startswith('data:image/')

        before_names = [s['name'] for s in stored(page)['shortcuts'][:2]]
        page.locator('[data-shortcut-id] a').first.focus()
        page.keyboard.press('Space')
        page.keyboard.press('ArrowRight')
        page.keyboard.press('Space')
        settle(page, 250)
        after_names = [s['name'] for s in stored(page)['shortcuts'][:2]]
        assert after_names == [before_names[1], before_names[0]], (before_names, after_names)
        passed('shortcut offline library, fixture icon discovery & keyboard reorder')

        # 6. First-paint RAF stability on chrome://newtab/ for light & dark (zero flash)
        for theme, label in [('light', '浅色'), ('dark', '深色')]:
            page.get_by_role('button', name='打开完整设置').click()
            settle(page, 350)
            inspector = page.locator('aside[aria-label="设置检查器"]')
            inspector.locator('[aria-label="主题模式"]').get_by_role('radio', name=label).click()
            wait_theme(page, theme)
            page.keyboard.press('Escape')
            expect(inspector).not_to_be_visible()
            settle(page, 180)
            for _ in range(2):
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
                fresh.close()
        passed('chrome://newtab/ first 10 RAF frames retain light/dark theme without flash')

        assert not errors, errors
        assert not console_errors, console_errors
        assert len(nominatim_requests) == 0, nominatim_requests

        # 7. Browser restart persistence
        preserved = stored(page)
        context.close()
        context = p.chromium.launch_persistent_context(profile, **launch)
        context.add_init_script(geo_stub)
        context.route('**/*', route_handler)
        page = context.new_page()
        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_selector('[data-shortcut-id]')
        assert stored(page) == preserved
        expect(page.locator('[data-qipage-weather-trigger]')).to_contain_text('东京')
        assert page.evaluate('window.__geoCalls') == 0
        page.locator('[data-multi-engine-toggle]').click()
        expect(page.locator('[data-multi-ai-targets] [aria-pressed=true]')).to_have_count(4)
        passed(f'browser restart preserves v{MANIFEST_VERSION} config, shortcuts and order')
    finally:
        context.close()
        if ARTIFACTS:
            (ARTIFACTS / 'results.json').write_text(
                json.dumps(
                    {
                        'version': version,
                        'passed': results,
                        'pageErrors': errors,
                        'consoleErrors': console_errors,
                    },
                    ensure_ascii=False,
                    indent=2,
                )
            )

print('COMPLETED', len(results), 'checks')
