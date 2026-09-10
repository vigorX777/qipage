"""Capture actual compositor snapshots before/after new-tab initialization.
Complements the RAF timeline in smoke.py; does not sample browser-owned pre-navigation frames.
"""
import base64
import io
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'artifacts'/'first-paint'
OUT.mkdir(parents=True,exist_ok=True)
summary=[]
with TemporaryDirectory(prefix='qipage-paint-') as profile, sync_playwright() as p:
    context=p.chromium.launch_persistent_context(profile,headless=True,executable_path=os.environ.get('QIPAGE_CHROMIUM',p.chromium.executable_path),args=[f'--disable-extensions-except={ROOT/"dist"}',f'--load-extension={ROOT/"dist"}'],viewport={'width':1280,'height':900})
    try:
        worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
        url=f'chrome-extension://{worker.url.split("/")[2]}/src/newtab/index.html'
        seed=context.new_page();seed.goto(url);seed.wait_for_selector('.shortcut-card')
        for theme in ['light','dark']:
            seed.evaluate("theme=>chrome.storage.local.set({qipage_user_config:{theme,bgType:'solid',bgColorLight:'#e2e8f0',bgColorDark:'#020617'}})",theme)
            seed.wait_for_timeout(200)
            for attempt in range(3):
                tab=context.new_page();tab.bring_to_front();session=context.new_cdp_session(tab)
                frames=[]
                pending=[]
                tab.route('**/assets/newtab.js',lambda route: pending.append(route))
                tab.goto('chrome://newtab/',wait_until='commit')
                tab.wait_for_timeout(100)
                assert len(pending)==1, 'main module was not intercepted'
                expected=[226,232,240] if theme=='light' else [2,6,23]
                for index in range(8):
                    screenshot=session.send('Page.captureScreenshot',{'format':'png'})
                    raw=base64.b64decode(screenshot['data'])
                    name=f'{theme}-{attempt}-{index}.png';(OUT/name).write_bytes(raw)
                    image=Image.open(io.BytesIO(raw)).convert('RGB')
                    frames.append({'file':name,'ready':tab.evaluate("document.documentElement.classList.contains('appearance-ready')"),'cornerPixel':list(image.getpixel((4,4)))})
                    if index == 2:
                        for route in pending: route.continue_()
                    tab.wait_for_timeout(50)
                assert any(not f['ready'] for f in frames),frames
                assert all(f['cornerPixel']==expected for f in frames),frames
                tab.wait_for_selector('.shortcut-card')
                summary.append({'theme':theme,'attempt':attempt,'frames':frames});tab.close()
        (OUT/'frames.json').write_text(json.dumps(summary,indent=2))
        print(json.dumps({'opens':len(summary),'snapshots':sum(len(x['frames']) for x in summary),'result':'all corner pixels match cached custom background, including delayed main-module initialization'},ensure_ascii=False))
    finally: context.close()
