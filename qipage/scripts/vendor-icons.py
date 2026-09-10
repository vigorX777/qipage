"""Reproduce offline icon sets from pinned Iconify npm packages, with license provenance."""
import io,json,re,tarfile,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]/'public'/'icons'
PACKAGES={'lucide':'1.2.130','ph':'1.2.2','simple-icons':'1.2.95','flat-color-icons':'1.2.3'}
for name,version in PACKAGES.items():
 url=f'https://registry.npmjs.org/@iconify-json/{name}/-/{name}-{version}.tgz'
 with tarfile.open(fileobj=io.BytesIO(urllib.request.urlopen(url).read()),mode='r:gz') as tar:
  data=json.load(tar.extractfile('package/icons.json'))
  info=json.load(tar.extractfile('package/info.json'))
  # Icons remain inert SVG images; exclude any unexpected active/external markup.
  for icon in data['icons'].values():
   body=icon['body'].lower()
   assert not any(token in body for token in ['<script','<foreignobject','<image','onload='])
   assert not re.search(r'''(?:href=["'](?!#)|url\((?!#))''',body)
  (ROOT/f'{name}.json').write_text(json.dumps(data,separators=(',',':')))
  (ROOT/f'{name}-source.json').write_text(json.dumps({'package':name,'version':version,'tarball':url,'info':info},ensure_ascii=False,indent=2))
  for member in tar.getmembers():
   if Path(member.name).name.lower().startswith('license'):
    (ROOT/f'{name}-{Path(member.name).name}').write_bytes(tar.extractfile(member).read())
  license_url=info['license'].get('url', 'https://github.com/icons8/flat-color-icons/blob/master/LICENSE.md').replace('https://github.com/','https://raw.githubusercontent.com/').replace('/blob/','/')
  (ROOT/f'{name}-UPSTREAM-LICENSE.txt').write_bytes(urllib.request.urlopen(license_url).read())
  print(name,len(data['icons']),info.get('license'))
