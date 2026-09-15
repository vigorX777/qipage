"""Actual unpacked MV3 extension acceptance. Permission UI branches use explicit doubles.
Run after npm run build: python3 tests/browser/smoke.py
Requires Playwright Chromium and Pillow; QIPAGE_CHROMIUM optionally selects an executable.
"""
import json
import io
from PIL import Image
import os
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from fixtures import FixtureServer, png
ROOT = Path(__file__).resolve().parents[2]
ARTIFACTS = ROOT / 'artifacts' / 'browser'
ARTIFACTS.mkdir(parents=True, exist_ok=True)
results = []
def passed(name):
    results.append(name); print('PASS', name, flush=True)

def stored(page):
    return page.evaluate("async () => (await chrome.storage.local.get('qipage_user_config')).qipage_user_config")

def settle(page): page.wait_for_timeout(120)
def wait_js(page, expression, timeout=10):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        if page.evaluate(expression): return
        page.wait_for_timeout(50)
    raise AssertionError('Timed out: '+expression)


with TemporaryDirectory(prefix='qipage-qa-') as profile, FixtureServer() as site, sync_playwright() as p:
    launch = dict(headless=True, executable_path=os.environ.get('QIPAGE_CHROMIUM',p.chromium.executable_path), args=[f'--disable-extensions-except={ROOT / "dist"}',f'--load-extension={ROOT / "dist"}'], viewport={'width':1280,'height':900})
    context = p.chromium.launch_persistent_context(profile, **launch)
    context.add_init_script("""if (!localStorage.getItem('qipage_weather_data_v1')) localStorage.setItem('qipage_weather_data_v1', JSON.stringify({
      city:'广州天河',lat:23.1,lon:113.3,temperature:26,apparentTemperature:27,humidity:60,windSpeed:8,pressure:1013,
      uvIndex:2,precipitationProb:10,weatherCode:2,conditionText:'多云',conditionType:'cloudy',isDay:true,
      tempMax:28,tempMin:22,sunrise:'06:00',sunset:'18:00',hourly:[],daily:[],updatedAt:Date.now(),providerId:'open-meteo'
    }));
    localStorage.setItem('qipage_custom_location_v1', JSON.stringify({city:'广州天河',lat:23.1,lon:113.3}));""")
    version = context.browser.version if context.browser else 'persistent Chromium'
    errors=[]
    try:
        worker = context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
        ext = worker.url.split('/')[2]
        url = f'chrome-extension://{ext}/src/newtab/index.html'
        page = context.new_page();page.on('pageerror',lambda error: errors.append(str(error)))
        page.goto(url,wait_until="domcontentloaded");page.wait_for_selector('#shortcuts-grid .shortcut-card');page.wait_for_load_state('networkidle')
        assert page.locator('.shortcut-card').count()==5
        page.screenshot(path=str(ARTIFACTS/'light.png'),full_page=True)
        page.evaluate("window.__firstCard = document.querySelector('.shortcut-card')")
        page.locator('#theme-toggle-btn').click()
        wait_js(page, "document.documentElement.dataset.theme === 'dark'")
        page.wait_for_timeout(300)
        expect(page.locator('#bg-layer')).to_have_css('background-color', 'rgb(15, 23, 42)')
        assert page.evaluate("window.__firstCard === document.querySelector('.shortcut-card')")
        page.evaluate("document.getElementById('theme-toggle-btn').click();document.getElementById('theme-toggle-btn').click()")
        settle(page);assert stored(page)['theme']=='dark'
        passed('theme switch, rapid double toggle, no shortcut DOM rebuild')

        page.locator('#settings-open-btn').click()
        page.keyboard.press('Shift+Tab')
        expect(page.locator('#weather-advanced summary')).to_be_focused()
        page.keyboard.press('Tab')
        expect(page.locator('#settings-close-btn')).to_be_focused()
        assert page.locator('#background-cards button').count() == 9
        assert page.locator('#settings-drawer > .drawer-content > section').count() == 3
        assert page.locator('#settings-drawer').bounding_box()['width'] == 412
        assert page.locator('#settings-drawer [data-bg-type],#layout-rows,#layout-columns,[data-provider=amap]').count() == 0
        page.locator('[data-background=custom]').click()
        page.locator('#custom-color-input').fill('#020617');page.locator('#custom-color-input').dispatch_event('input')
        page.wait_for_timeout(300)
        expect(page.locator('#bg-layer')).to_have_css('background-color', 'rgb(2, 6, 23)')
        pixel=Image.open(io.BytesIO(page.screenshot())).convert('RGB').getpixel((20,850))
        assert all(abs(actual-selected)<=3 for actual,selected in zip(pixel,(2,6,23))), pixel
        overlay = page.locator('#bg-layer').evaluate("el => getComputedStyle(el, '::before').backgroundImage")
        assert '0.1)' in overlay and '0.08)' in overlay
        expect(page.locator('#settings-overlay')).to_have_css('background-color', 'rgba(0, 0, 0, 0)')
        page.locator('[data-theme-val=light]').click();page.wait_for_timeout(300)
        expect(page.locator('#bg-layer')).to_have_css('background-color', 'rgb(248, 250, 252)')
        page.locator('[data-background="2"]').click();settle(page)
        light_gradient=page.locator('#bg-layer').evaluate('(el)=>el.style.backgroundImage')
        page.locator('[data-theme-val=dark]').click();settle(page)
        assert page.locator('#bg-layer').evaluate('(el)=>el.style.backgroundImage')!=light_gradient
        page.locator('[data-theme-val=light]').click();settle(page)
        assert page.locator('#bg-layer').evaluate('(el)=>el.style.backgroundImage')==light_gradient
        page.locator('[data-background=default]').click()
        page.locator('[data-theme-val=system]').click();page.emulate_media(color_scheme='dark');page.wait_for_timeout(300)
        assert stored(page)['bgType']=='browser'
        assert page.locator('#bg-layer').evaluate('el=>el.style.background')=='canvas'
        page.emulate_media(color_scheme='light');page.wait_for_timeout(300)
        expect(page.locator('html')).to_have_attribute('data-theme', 'light')
        passed('six background cards, transparent preview, subtle solid overlay and unified automatic appearance')

        # Advanced provider editing stays folded and cannot silently alter active configuration.
        assert not page.locator('#qweather-key-input').is_visible()
        page.locator('#weather-advanced summary').click()
        page.locator('[data-provider=qweather]').click()
        assert 'Open-Meteo' in page.locator('#current-weather-provider-tag').inner_text()
        page.locator('#qweather-key-input').fill('')
        page.locator('#save-weather-provider-btn').click()
        expect(page.locator('#provider-verify-feedback')).to_contain_text('API Key')
        assert stored(page).get('weatherProvider') == 'open-meteo'
        page.locator('#qweather-key-input').fill('fixture-key')
        page.locator('#qweather-host-input').fill('fixture.xy.qweatherapi.com')
        page.locator('[data-theme-val=dark]').click();settle(page)
        assert page.locator('#qweather-key-input').input_value() == 'fixture-key'
        q_requests=[]
        def qweather(route):
            request=route.request
            q_requests.append(request.url)
            assert 'fixture-key' not in request.url and request.headers.get('x-qw-api-key')=='fixture-key'
            route.fulfill(content_type='application/json', body=json.dumps({'code':'200','now':{'temp':'25','feelsLike':'26','humidity':'50','pressure':'1010','windSpeed':'5','icon':'100'},'daily':[],'hourly':[]}))
        context.route('https://*.qweatherapi.com/**', qweather)
        page.locator('#save-weather-provider-btn').click()
        expect(page.locator('#provider-verify-feedback')).to_contain_text('已保存并应用')
        assert len(q_requests)>=3
        assert stored(page)['weatherProvider']=='qweather'
        page.locator('#weather-enabled').uncheck();settle(page)
        expect(page.locator('#weather-widget')).not_to_be_visible()
        page.locator('#weather-enabled').check();settle(page)
        expect(page.locator('#weather-widget')).to_be_visible()
        page.locator('#settings-weather-location').click()
        expect(page.locator('#weather-dialog')).to_be_visible()
        page.locator('#weather-dialog-close-btn').click()
        page.locator('#qweather-key-input').fill('')
        page.locator('#qweather-host-input').fill('')
        page.locator('[data-provider=open-meteo]').click()
        page.locator('#save-weather-provider-btn').click()
        expect(page.locator('#save-weather-provider-btn')).to_be_enabled()
        assert stored(page)['weatherProvider']=='open-meteo'
        context.unroute('https://*.qweatherapi.com/**', qweather)
        page.locator('#weather-advanced summary').click()
        passed('weather toggle, location entry, advanced draft retention, validation and header authentication (fixture only)')

        page.locator('[data-density=compact]').click();settle(page)
        assert stored(page)['layout']['columns']==8
        page.locator('[data-layout-key=iconSize][data-value="68"]').click()
        page.locator('[data-layout-key=iconRadius][data-value="50"]').click();settle(page)
        expect(page.locator('.shortcut-icon-box').first).to_have_css('width','68px')
        expect(page.locator('.shortcut-icon-box').first).to_have_css('border-radius','50%')
        # A legacy 1x2 layout still works even though numeric controls are removed.
        page.evaluate("""async () => { const key='qipage_user_config'; const config=(await chrome.storage.local.get(key))[key]; await chrome.storage.local.set({[key]:{...config, layout:{iconSize:68,iconRadius:50,rows:1,columns:2}}}); }""")
        settle(page)
        page.screenshot(path=str(ARTIFACTS/'settings.png'))
        for w in [390, 320]:
            page.set_viewport_size({'width':w,'height':844});page.wait_for_timeout(350)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.locator('#settings-close-btn').is_visible()
            page.locator('#weather-advanced').scroll_into_view_if_needed()
            assert page.locator('.drawer-header').bounding_box()['y']==0
        page.locator('#settings-close-btn').click();settle(page)
        assert '1 / 3' in page.locator('#shortcut-pages').inner_text()
        assert stored(page)['layout']['columns']==2
        page.set_viewport_size({'width':1280,'height':900});settle(page)
        passed('compact layout cards, legacy layout preservation, fixed drawer header and narrow viewport')

        first=page.locator('.shortcut-link').first
        first.focus();page.keyboard.press('Space');page.keyboard.press('ArrowRight');page.keyboard.press('Space');settle(page)
        assert page.locator('.shortcut-title').all_text_contents()==['GitHub','Google']
        original=stored(page)['shortcuts']
        first=page.locator('.shortcut-link').first
        first.focus();page.keyboard.press('Space');page.keyboard.press('ArrowRight');page.keyboard.press('Escape');settle(page)
        assert stored(page)['shortcuts']==original
        box1=page.locator('.shortcut-icon-box').first.bounding_box();box2=page.locator('.shortcut-icon-box').nth(1).bounding_box()
        page.mouse.move(box1['x']+15,box1['y']+15);page.mouse.down()
        page.mouse.move(box2['x']+box2['width']-2,box2['y']+15,steps=15);page.mouse.up();settle(page)
        assert page.locator('.shortcut-title').all_text_contents()==['Google','GitHub']
        expect(page.locator('#shortcuts-grid')).to_have_attribute('aria-busy','false')
        # Hover next page while holding a pointer drag, then drop before its first card.
        box1=page.locator('.shortcut-icon-box').first.bounding_box()
        next_box=page.get_by_role('button',name='下一页').bounding_box()
        page.mouse.move(box1['x']+15,box1['y']+15);page.mouse.down()
        page.mouse.move(next_box['x']+20,next_box['y']+15,steps=15);page.wait_for_timeout(700)
        assert '2 / 3' in page.locator('#shortcut-pages').inner_text(), page.evaluate("({pages:document.querySelector('#shortcut-pages').innerText,ghosts:document.querySelectorAll('.drag-ghost').length,buttons:[...document.querySelectorAll('#shortcut-pages button')].map(e=>({text:e.textContent,disabled:e.disabled,rect:e.getBoundingClientRect().toJSON()}))})")
        target=page.locator('.shortcut-icon-box').first.bounding_box()
        page.mouse.move(target['x']+2,target['y']+15,steps=10);page.mouse.up();settle(page)
        assert [s['name'] for s in stored(page)['shortcuts']][:3]==['GitHub','Google','哔哩哔哩']
        expect(page.locator('#shortcuts-grid')).to_have_attribute('aria-busy','false')
        # Drop outside cancels; Escape also cancels without navigation.
        original=stored(page)['shortcuts'];box=page.locator('.shortcut-icon-box').first.bounding_box()
        page.mouse.move(box['x']+15,box['y']+15);page.mouse.down();page.mouse.move(30,40,steps=10);page.mouse.up();settle(page)
        assert stored(page)['shortcuts']==original and page.url==url
        box=page.locator('.shortcut-icon-box').first.bounding_box()
        page.mouse.move(box['x']+15,box['y']+15);page.mouse.down();page.mouse.move(box['x']+35,box['y']+15,steps=5)
        page.keyboard.press('Escape');page.mouse.move(box['x']+15,box['y']+15);page.mouse.up();settle(page)
        assert stored(page)['shortcuts']==original and page.url==url
        passed('pointer drag on image, cross-page hover, keyboard confirm/cancel, outside drop cancellation')

        # Verify another real extension page tracks storage changes.
        second=context.new_page();second.goto(url,wait_until="domcontentloaded");second.wait_for_selector('.shortcut-card')
        page.locator('#theme-toggle-btn').click();settle(page)
        assert second.evaluate('document.documentElement.dataset.theme')==page.evaluate('document.documentElement.dataset.theme')
        second.close();passed('multi-tab theme and storage synchronization')

        assert page.evaluate("origin => chrome.permissions.contains({origins:[origin+'/*']})",site.origin) is False
        # Browser permission UI cannot be automated in headless mode. Doubles only affect this test page.
        page.evaluate("""() => {
          window.__allow=true; window.__grants=new Set();
          chrome.permissions.request=async ({origins}) => { if(!window.__allow)return false;origins.forEach(o=>window.__grants.add(o));return true; };
          chrome.permissions.contains=async ({origins}) => origins.every(o=>window.__grants.has(o));
        }""")
        page.locator('#add-shortcut-btn').click();page.locator('#sc-name-input').fill('Fixture official')
        page.locator('#sc-url-input').fill(site.origin+'/')
        page.evaluate('window.__allow=false');page.locator('#btn-fetch-icon').click()
        expect(page.locator('#icon-status')).to_contain_text('未授权')
        page.evaluate('window.__allow=true');page.locator('#btn-fetch-icon').click()
        expect(page.locator('#icon-status')).to_contain_text('找到',timeout=15000)
        assert page.locator('.icon-candidate').count()==4, page.locator('.icon-candidate').all_text_contents()
        assert page.locator('.icon-candidate').first.inner_text().startswith('192×192')
        assert page.locator('#icon-permissions button').count()==1
        page.locator('#icon-permissions button').click()
        expect(page.locator('.icon-candidate')).to_have_count(5,timeout=15000)
        assert '矢量' in page.locator('.icon-candidate').first.inner_text()
        page.locator('.icon-candidate').first.click()
        page.screenshot(path=str(ARTIFACTS/'icon-candidates.png'),full_page=True)
        page.locator('#dialog-save-btn').click();expect(page.locator('#shortcut-dialog')).not_to_be_visible();settle(page)
        config=stored(page);custom=config['shortcuts'][-1]['customIcon'];assert custom.startswith('data:image/png;base64,')
        assert 'Fixture official' in page.locator('.shortcut-title').all_text_contents()
        assert '3 / 3' in page.locator('#shortcut-pages').inner_text()
        assert page.locator('#sc-move-left-btn,#sc-move-right-btn').count()==0
        passed('fixture discovery, relative/base/manifest, duplicates, broken icon, CDN permission, selection and add last page (permission API doubled)')

        page.locator('#add-shortcut-btn').click();page.locator('#sc-name-input').fill('cancel')
        page.locator('#sc-url-input').fill(site.origin+'/slow');page.locator('#btn-fetch-icon').click()
        page.locator('#sc-url-input').fill('https://different.example/');page.wait_for_timeout(1800)
        assert page.locator('.icon-candidate').count()==0 and page.locator('#icon-status').inner_text()==''
        page.locator('#shortcut-icon-file-input').set_input_files({'name':'broken.png','mimeType':'image/png','buffer':b'bad'})
        expect(page.locator('#toast-container')).to_contain_text('图标')
        page.locator('#shortcut-icon-file-input').set_input_files({'name':'local.png','mimeType':'image/png','buffer':png(128,'purple')})
        expect(page.locator('#dialog-icon-preview-box img')).to_be_visible()
        assert page.locator('#dialog-icon-preview-box img').get_attribute('src').startswith('data:')
        page.locator('#dialog-cancel-btn').click()
        passed('stale request cancellation and local icon upload')

        page.locator('#settings-open-btn').click();page.locator('[data-background=custom]').click()
        page.locator('#image-file-input').set_input_files({'name':'wallpaper.png','mimeType':'image/png','buffer':png(800,'#c2410c')})
        wait_js(page, "document.querySelector('#bg-layer').style.backgroundImage.includes('blob:')")
        before=page.locator('#bg-layer').evaluate('(el)=>el.style.backgroundImage')
        page.locator('[data-theme-val=light]').click();settle(page)
        page.locator('[data-theme-val=dark]').click();settle(page)
        assert page.locator('#bg-layer').evaluate('(el)=>el.style.backgroundImage')==before
        assert page.evaluate("localStorage.getItem('qipage_wallpaper_preview_v1')")
        revision=stored(page)['wallpaperRevision']
        page.locator('[data-background="1"]').click();settle(page)
        page.locator('[data-background=custom]').click()
        page.locator('#use-saved-image-btn').click()
        wait_js(page, "document.querySelector('#bg-layer').style.backgroundImage.includes('blob:')")
        assert stored(page)['wallpaperRevision']==revision
        page.locator('#settings-close-btn').click()
        passed('wallpaper decode, retained object URL on theme change, synchronous thumbnail cache')

        # Offline reload must display the selected icon without rediscovery.
        context.set_offline(True);page.reload(wait_until='domcontentloaded');page.wait_for_selector('.shortcut-card');settle(page)
        while page.get_by_role('button',name='下一页').is_enabled(): page.get_by_role('button',name='下一页').click()
        expect(page.locator('.shortcut-card').filter(has_text='Fixture official').locator('img')).to_be_visible()
        assert page.locator('.shortcut-card').filter(has_text='Fixture official').locator('img').get_attribute('src')==custom
        context.set_offline(False);passed('offline reload uses saved selected icon')

        # Capture earliest RAF state on repeated actual chrome://newtab navigations.
        frames=[]
        for theme in ['light','dark']:
            page.locator('#settings-open-btn').click();page.locator('[data-background=default]').click();page.locator(f'[data-theme-val={theme}]').click();settle(page);page.locator('#settings-close-btn').click()
            for attempt in range(3):
                fresh=context.new_page()
                fresh.add_init_script("""(() => { window.__paint=[]; function sample(){const root=document.documentElement,bg=document.getElementById('bg-layer'),scrim=document.getElementById('bg-scrim');if(root&&bg&&scrim)window.__paint.push({theme:root.dataset.theme,bg:getComputedStyle(bg).backgroundColor,scrim:getComputedStyle(scrim).display});if(window.__paint.length<12)requestAnimationFrame(sample);}requestAnimationFrame(sample);})()""")
                fresh.goto('chrome://newtab/',wait_until='domcontentloaded');fresh.wait_for_selector('.shortcut-card');wait_js(fresh, 'window.__paint.length >= 12')
                samples=fresh.evaluate('window.__paint');assert all(x['theme']==theme and x['scrim']=='none' for x in samples),samples
                expected='rgb(248, 250, 252)' if theme=='light' else 'rgb(15, 23, 42)'
                assert all(x['bg']==expected for x in samples),samples
                fresh.screenshot(path=str(ARTIFACTS/f'newtab-{theme}-{attempt}.png'))
                frames.append({'theme':theme,'attempt':attempt,'samples':samples});fresh.close()
        (ARTIFACTS/'first-paint.json').write_text(json.dumps(frames,ensure_ascii=False,indent=2))
        passed('6 actual newtab opens: first 12 RAF samples retain theme/background without initial scrim')
        assert not errors,errors
        preserved=stored(page)
        context.close()
        context=p.chromium.launch_persistent_context(profile,**launch)
        context.route('https://*.qweatherapi.com/**', qweather)
        page=context.new_page();page.goto(url,wait_until="domcontentloaded");page.wait_for_selector('.shortcut-card')
        assert stored(page)==preserved
        passed('browser restart preserves config, order and selected icon')
    finally:
        context.close()
        (ARTIFACTS/'results.json').write_text(json.dumps({'version':version,'passed':results,'pageErrors':errors,'limitations':['Native Chrome permission accept/deny dialogs are not exercised; permission API branches use a fixture double.','First RAF samples begin after the extension document exists; browser pre-navigation compositing is outside this check.']},ensure_ascii=False,indent=2))
print('COMPLETED',len(results),'checks')
