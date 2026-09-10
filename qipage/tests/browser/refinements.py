"""Centered rows, offline catalog, and earliest theme bootstrap regression checks."""
import base64, io, json
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'artifacts'/'refinements';OUT.mkdir(parents=True,exist_ok=True)
with TemporaryDirectory(prefix='qipage-refine-') as profile, sync_playwright() as p:
 c=p.chromium.launch_persistent_context(profile,headless=True,executable_path=p.chromium.executable_path,args=[f'--disable-extensions-except={ROOT/"dist"}',f'--load-extension={ROOT/"dist"}'],viewport={'width':1280,'height':900})
 try:
  w=c.service_workers[0] if c.service_workers else c.wait_for_event('serviceworker')
  url=f'chrome-extension://{w.url.split("/")[2]}/src/newtab/index.html'
  page=c.new_page();page.goto(url);page.wait_for_selector('.shortcut-card')
  for total in [4,7,13]:
   page.evaluate('''total=>chrome.storage.local.set({qipage_user_config:{theme:'dark',shortcuts:Array.from({length:total},(_,i)=>({id:String(i),name:'Site '+i,url:'https://example.com/'+i})),layout:{rows:3,columns:6,iconSize:52,iconRadius:23}}})''',total)
   page.wait_for_timeout(200)
   centers=page.locator('.shortcut-row').evaluate_all('''rows=>rows.map(row=>{const cards=[...row.children];const a=cards[0].getBoundingClientRect(),b=cards.at(-1).getBoundingClientRect(),r=row.getBoundingClientRect();return Math.abs((a.left+b.right)/2-(r.left+r.right)/2)})''')
   assert centers and max(centers)<1,centers
  page.screenshot(path=str(OUT/'centered-dark.png'))
  page.locator('#add-shortcut-btn').click();page.locator('#sc-name-input').fill('Library test');page.locator('#sc-url-input').fill('https://example.org')
  c.set_offline(True)
  page.locator('#btn-library-icon').click();page.wait_for_selector('.library-icon')
  assert page.locator('#library-collection').input_value()=='lucide'
  assert page.locator('.library-icon').count()==96
  page.locator('#library-collection').select_option('ant')
  expect(page.locator('#library-count')).to_contain_text('599')
  page.locator('#library-search').fill('导航');assert page.locator('.library-icon').count()>=2
  page.locator('#library-style').select_option('fill');page.get_by_role('button',name='compass-fill',exact=True).click()
  assert page.locator('.library-icon[aria-pressed=true]').count()==1
  page.screenshot(path=str(OUT/'library-picker.png'))
  page.locator('#dialog-save-btn').click();page.wait_for_timeout(250)
  page.reload();page.wait_for_selector('.shortcut-card')
  saved=page.evaluate("async()=> (await chrome.storage.local.get('qipage_user_config')).qipage_user_config.shortcuts.at(-1).customIcon")
  assert saved.startswith('data:image/svg+xml;base64,')
  assert page.locator('.shortcut-card').last.locator('img').evaluate('(img)=>img.complete&&img.naturalWidth>0')
  c.set_offline(False)
  # Intentionally hold the parser-blocking theme file: inspect the document's initial canvas.
  tab=c.new_page();session=c.new_cdp_session(tab);pending=[]
  tab.route('**/appearance.js',lambda r:pending.append(r));tab.goto(url,wait_until='commit');tab.wait_for_timeout(150)
  assert len(pending)==1
  # Compositor snapshots wait for a first paint while this head script is held.
  # Inspect the parsed fallback rule, then release it before requesting snapshots.
  fallback=tab.evaluate("getComputedStyle(document.documentElement).backgroundColor")
  assert fallback=='rgb(255, 255, 255)',fallback
  pending[0].continue_();tab.wait_for_selector('.shortcut-card')
  frames=[]
  for i in range(5):
   raw=base64.b64decode(session.send('Page.captureScreenshot',{'format':'png'})['data']);(OUT/f'bootstrap-{i}.png').write_bytes(raw)
   pixel=list(Image.open(io.BytesIO(raw)).convert('RGB').getpixel((4,4)));frames.append(pixel)
   tab.wait_for_timeout(80)
  assert all(max(pixel)<100 for pixel in frames),frames
  (OUT/'results.json').write_text(json.dumps({'rowCenterTolerance':1,'catalog':599,'offlinePersisted':True,'preScriptComputedBackground':fallback,'bootstrapPixels':frames},indent=2))
  print('PASS centered 4/7/13 items; 599 offline icons; Chinese and style search; selected SVG persisted; pre-script CSS fallback and post-bootstrap dark pixels',frames)
 finally:c.close()
