export interface IconSource { url: string; source: string; vector: boolean }
export interface IconCandidate extends IconSource { dataUrl: string; width: number; height: number }
export interface DiscoveryResult { candidates: IconCandidate[]; permissionOrigins: string[]; failures: number }
const MAX_SOURCES = 48;
export function absoluteHttpUrl(value: string, base: string): string | null {
  try {
    const url = new URL(value, base);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    return url.href;
  } catch { return null; }
}
export function uniqueSources(sources: IconSource[]): IconSource[] {
  const unique = new Map<string, IconSource>();
  for (const source of sources) if (!unique.has(source.url)) unique.set(source.url, source);
  return [...unique.values()].slice(0, MAX_SOURCES);
}
export function pageSources(html: string, pageUrl: string): { icons: IconSource[]; manifests: string[] } {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const base = absoluteHttpUrl(doc.querySelector('base[href]')?.getAttribute('href') || pageUrl, pageUrl) || pageUrl;
  const icons: IconSource[] = [], manifests: string[] = [];
  for (const link of doc.querySelectorAll('link[href]')) {
    const rel = (link.getAttribute('rel') || '').toLowerCase().split(/\s+/);
    const url = absoluteHttpUrl(link.getAttribute('href') || '', base);
    if (!url) continue;
    if (rel.includes('manifest')) manifests.push(url);
    if (rel.some(r => ['icon', 'apple-touch-icon', 'apple-touch-icon-precomposed', 'mask-icon'].includes(r))) {
      icons.push({ url, source: '网站声明', vector: link.getAttribute('type') === 'image/svg+xml' || /\.svg(?:\?|$)/i.test(url) });
    }
  }
  const addLogo = (value: unknown, source: string) => {
    if (typeof value !== 'string') return;
    const url = absoluteHttpUrl(value, base);
    if (url) icons.push({ url, source, vector: /\.svg(?:\?|$)/i.test(url) });
  };
  for (const meta of doc.querySelectorAll('meta[name="msapplication-TileImage" i]')) addLogo(meta.getAttribute('content'), '网站磁贴图标');
  // Organization logo declarations, not arbitrary large social-preview images.
  for (const script of [...doc.querySelectorAll('script[type="application/ld+json"]')].slice(0, 8)) {
    try {
      const queue: unknown[] = [JSON.parse(script.textContent || '')];
      for (let visited = 0; queue.length && visited < 1000; visited++) {
        const node = queue.pop();
        if (!node || typeof node !== 'object') continue;
        const object = node as Record<string, unknown>;
        const logo = object.logo;
        addLogo(typeof logo === 'object' && logo ? (logo as Record<string, unknown>).url || (logo as Record<string, unknown>).contentUrl : logo, '网站品牌标志');
        queue.push(...Object.values(object).filter(value => value && typeof value === 'object'));
      }
    } catch { /* Ignore malformed structured data. */ }
  }
  for (const img of [...doc.querySelectorAll('header img, img[alt*="logo" i], img[class*="logo" i]')].slice(0, 12)) {
    const src = img.getAttribute('src') || '';
    if (/logo|brand/i.test(src + (img.getAttribute('alt') || '') + img.className)) addLogo(src, '网站标志图片');
  }
  return { icons: uniqueSources(icons), manifests: [...new Set(manifests)].slice(0, 2) };
}
export function manifestSources(value: unknown, manifestUrl: string): IconSource[] {
  const icons = (value as { icons?: unknown[] })?.icons;
  if (!Array.isArray(icons)) return [];
  return uniqueSources(icons.flatMap(item => {
    const icon = item as { src?: string; type?: string };
    if (typeof icon?.src !== 'string') return [];
    const url = absoluteHttpUrl(icon.src, manifestUrl);
    return url ? [{ url, source: '网站 Manifest', vector: icon.type === 'image/svg+xml' || /\.svg(?:\?|$)/i.test(url) }] : [];
  }));
}
export function sortCandidates(items: IconCandidate[]): IconCandidate[] {
  return items.sort((a, b) => Number(b.vector) - Number(a.vector) || Math.min(b.width, b.height) - Math.min(a.width, a.height));
}
export async function readLimited(response: Response, limit: number, signal: AbortSignal): Promise<Blob> {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (Number(response.headers.get('content-length')) > limit) throw new Error('资源过大');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('空响应');
  const abort = () => { void reader.cancel(signal.reason).catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) throw new Error('资源过大');
      chunks.push(value);
    }
    signal.throwIfAborted();
    return new Blob(chunks as BlobPart[], { type: response.headers.get('content-type')?.split(';')[0] || '' });
  } finally { signal.removeEventListener('abort', abort); await reader.cancel().catch(() => {}); }
}
export async function discoverIcons(pageUrl: string, signal: AbortSignal): Promise<DiscoveryResult> {
  const pending = new Set<string>();
  let failures = 0;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(25000)]);
  async function resource(url: string, limit: number): Promise<{ blob: Blob; url: string } | null> {
    const origin = `${new URL(url).origin}/*`;
    if (!await chrome.permissions.contains({ origins: [origin] })) { pending.add(origin); return null; }
    const bounded = AbortSignal.any([deadline, AbortSignal.timeout(6000)]);
    // Do not silently follow redirects into another unapproved host.
    const response = await fetch(url, { signal: bounded, credentials: 'omit', redirect: 'error' });
    const blob = await readLimited(response, limit, bounded);
    return { blob, url: response.url || url };
  }
  let sources: IconSource[] = [];
  try {
    const page = await resource(pageUrl, 1024 * 1024);
    if (page) {
      const parsed = pageSources(await page.blob.text(), page.url);
      sources.push(...parsed.icons);
      const manifestUrls = [...new Set([...parsed.manifests, new URL('/site.webmanifest', page.url).href, new URL('/manifest.json', page.url).href])].slice(0, 4);
      for (const url of manifestUrls) {
        try {
          const manifest = await resource(url, 256 * 1024);
          if (manifest) sources.push(...manifestSources(JSON.parse(await manifest.blob.text()), manifest.url));
        } catch { signal.throwIfAborted(); failures++; }
      }
    }
  } catch { signal.throwIfAborted(); failures++; }
  const origin = new URL(pageUrl).origin;
  sources.push(...['/favicon.svg', '/favicon.ico', '/favicon.png', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png', '/apple-touch-icon-180x180.png', '/android-chrome-192x192.png', '/android-chrome-512x512.png', '/icon-192.png', '/icon-512.png', '/logo.svg'].map(path => ({
    url: origin + path, source: '站点常用路径', vector: path.endsWith('.svg')
  })));
  const candidates: IconCandidate[] = [];
  const queue = uniqueSources(sources);
  // Four workers bound simultaneous downloads and decoding memory.
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      signal.throwIfAborted();
      if (deadline.aborted) break;
      const source = queue.shift()!;
      try {
        const result = await resource(source.url, 2 * 1024 * 1024);
        if (!result) continue;
        const icon = await decodeIcon(result.blob, deadline);
        candidates.push({ ...source, vector: result.blob.type === 'image/svg+xml' || source.vector, ...icon });
      } catch { signal.throwIfAborted(); failures++; }
    }
  }));
  signal.throwIfAborted();
  const deduped = [...new Map(candidates.map(item => [item.dataUrl, item])).values()];
  return { candidates: sortCandidates(deduped), permissionOrigins: [...pending], failures };
}
/** Rasterize in an isolated img decoder; remote SVG never enters the page DOM. */
export async function decodeIcon(blob: Blob, signal: AbortSignal): Promise<{ dataUrl: string; width: number; height: number }> {
  signal.throwIfAborted();
  const objectUrl = URL.createObjectURL(blob);
  const img = new Image();
  const abort = () => { img.src = ''; };
  signal.addEventListener('abort', abort, { once: true });
  try {
    img.src = objectUrl;
    await img.decode();
    signal.throwIfAborted();
    const width = img.naturalWidth, height = img.naturalHeight;
    if (!width || !height || width * height > 16_000_000) throw new Error('无效图标尺寸');
    const factor = Math.min(1, 256 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * factor));
    canvas.height = Math.max(1, Math.round(height * factor));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('图标解码不可用');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/png'), width, height };
  } finally {
    signal.removeEventListener('abort', abort);
    URL.revokeObjectURL(objectUrl);
  }
}
