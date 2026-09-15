import json,base64,io
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image
from fixtures import FixtureServer
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'artifacts'/'icon-styles';OUT.mkdir(parents=True,exist_ok=True)
with TemporaryDirectory(prefix='qipage-styles-') as profile,FixtureServer() as site,sync_playwright() as p:
 c=p.chromium.launch_persistent_context(profile,headless=True,executable_path=p.chromium.executable_path,args=[f'--disable-extensions-except={ROOT/"dist"}',f'--load-extension={ROOT/"dist"}'],viewport={'width':1280,'height':900})
 try:
  w=c.service_workers[0] if c.service_workers else c.wait_for_event('serviceworker');url=f'chrome-extension://{w.url.split("/")[2]}/src/newtab/index.html'
  page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url);page.wait_for_selector('.shortcut-card')
  assert page.locator('.top-actions #add-shortcut-btn').count()==1
  assert page.locator('.shortcut-toolbar #add-shortcut-btn').count()==0
  page.locator('#add-shortcut-btn').click();page.locator('#sc-name-input').fill('Style test');page.locator('#sc-url-input').fill('https://example.org');c.set_offline(True)
  page.locator('#btn-library-icon').click();page.wait_for_selector('.library-icon')
  for collection,query,style in [('lucide','主页','line'),('ph','house','duotone'),('flat-color-icons','home','color'),('simple-icons','github','brand'),('ant','主页','line')]:
   page.locator('#library-search').fill('');page.locator('#library-collection').select_option(collection)
   expect(page.locator('#library-count')).to_contain_text('离线可用')
   page.locator('#library-search').fill(query);page.locator('#library-style').select_option(style)
   assert page.locator('.library-icon').count()>0,(collection,query)
   page.locator('.library-icon').first.click()
   assert page.locator('#dialog-icon-preview-box img').evaluate('(img)=>img.complete&&img.naturalWidth>0')
  page.locator('#library-collection').select_option('ph');expect(page.locator('#library-count')).to_contain_text('离线可用')
  page.locator('#library-search').fill('house');page.locator('#library-style').select_option('duotone');page.get_by_role('button',name='house-duotone',exact=True).click()
  page.locator('#library-color').fill('#22c55e');page.screenshot(path=str(OUT/'green-duotone.png'))
  page.locator('#dialog-save-btn').click();page.wait_for_timeout(200);page.reload();page.wait_for_selector('.shortcut-card')
  saved=page.evaluate("async()=> (await chrome.storage.local.get('qipage_user_config')).qipage_user_config.shortcuts.at(-1)")
  assert saved['libraryIcon']=={'collection':'ph','name':'house-duotone','color':'#22c55e'},saved
  page.locator('.shortcut-card').last.hover();page.locator('.shortcut-edit-trigger').last.click();page.locator('#btn-library-icon').click();page.wait_for_selector('.library-icon')
  assert page.locator('#library-color').input_value()=='#22c55e'
  page.locator('#library-color').fill('#ef4444');page.locator('#dialog-save-btn').click();page.wait_for_timeout(200)
  saved=page.evaluate("async()=> (await chrome.storage.local.get('qipage_user_config')).qipage_user_config.shortcuts.at(-1)")
  assert '#ef4444' in base64.b64decode(saved['customIcon'].split(',')[1]).decode()
  c.set_offline(False)
  page.locator('#add-shortcut-btn').click();page.locator('#sc-url-input').fill(site.origin+'/expanded')
  page.evaluate("chrome.permissions.request=async()=>true;chrome.permissions.contains=async()=>true")
  page.locator('#btn-fetch-icon').click();expect(page.locator('#icon-status')).to_contain_text('找到',timeout=30000)
  sources=page.locator('#icon-candidates').inner_text()
  assert '网站品牌标志' in sources and '网站标志图片' in sources and '网站磁贴图标' in sources,sources
  page.locator('#sc-url-input').fill('https://github.com')
  page.evaluate("chrome.permissions.request=async()=>false")
  page.locator('#btn-fetch-icon').click();expect(page.locator('#icon-status')).to_contain_text('找到',timeout=10000)
  assert '品牌图库 · github' in page.locator('#icon-candidates').inner_text()
  page.locator('#dialog-cancel-btn').click()
  page.locator('#settings-open-btn').click();page.locator('[data-background=default]').click();page.locator('[data-theme-val=system]').click();page.locator('#settings-close-btn').click();page.wait_for_timeout(200)
  facts=[]
  for scheme,expected in [('light',[255,255,255]),('dark',[18,18,18])]:
   c.set_default_timeout(10000);page.emulate_media(color_scheme=scheme);page.wait_for_timeout(200)
   tab=c.new_page();tab.emulate_media(color_scheme=scheme);pending=[];tab.route('**/assets/newtab.js',lambda r:pending.append(r));tab.goto(url,wait_until='commit');tab.wait_for_timeout(100)
   assert tab.evaluate('document.documentElement.style.background')=='canvas'
   session=c.new_cdp_session(tab);pixels=[]
   for i in range(4):
    raw=base64.b64decode(session.send('Page.captureScreenshot',{'format':'png'})['data']);pixel=list(Image.open(io.BytesIO(raw)).convert('RGB').getpixel((4,4)));pixels.append(pixel)
    if i==1:pending[0].continue_()
    tab.wait_for_timeout(50)
   assert all(pixel==expected for pixel in pixels),(scheme,pixels)
   facts.append({'scheme':scheme,'pixels':pixels});tab.close()
  assert not errors,errors
  (OUT/'results.json').write_text(json.dumps({'catalogs':5,'offlineColorPersistence':True,'browserCanvas':facts,'pageErrors':errors},indent=2));print('PASS 5 offline catalogs, color persistence/re-edit, top-right add, browser Canvas before/after main module',facts)
 finally:c.close()
