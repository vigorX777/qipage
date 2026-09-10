import { describe, it, expect, vi } from 'vitest';
import { absoluteHttpUrl, uniqueSources, manifestSources, sortCandidates, readLimited, discoverIcons } from '../src/utils/icon-discovery';
describe('icon discovery', () => {
  it('resolves relative/CDN urls and excludes executable or credential urls', () => {
    expect(absoluteHttpUrl('../icon.png#v', 'https://a.test/app/site')).toBe('https://a.test/icon.png');
    expect(absoluteHttpUrl('//cdn.test/a.svg', 'https://a.test')).toBe('https://cdn.test/a.svg');
    expect(absoluteHttpUrl('javascript:alert(1)', 'https://a.test')).toBeNull();
    expect(absoluteHttpUrl('https://user:pass@a.test', 'https://a.test')).toBeNull();
  });
  it('extracts valid manifest images and deduplicates bounded candidates', () => {
    const items = manifestSources({ icons: [{ src: './a.png' }, { src: './a.png' }, { src: '/b.svg', type: 'image/svg+xml' }, null] }, 'https://a.test/app/site.webmanifest');
    expect(items.map(x => x.url)).toEqual(['https://a.test/app/a.png', 'https://a.test/b.svg']);
    expect(uniqueSources(Array.from({ length: 100 }, (_, i) => ({ url: String(i), source: 'site', vector: false })))).toHaveLength(48);
  });
  it('ranks vector then actual resolution', () => {
    const input = [32, 192, 64].map(width => ({ url: String(width), source: 'site', vector: width === 64, dataUrl: '', width, height: width }));
    expect(sortCandidates(input).map(x => x.width)).toEqual([64, 192, 32]);
  });
  it('bounds streaming resources even without Content-Length', async () => {
    await expect(readLimited(new Response('abcdef'), 3, new AbortController().signal)).rejects.toThrow('资源过大');
    await expect(readLimited(new Response('', { status: 404 }), 20, new AbortController().signal)).rejects.toThrow('404');
  });
  it('does not fetch denied origins and returns CDN permission requests', async () => {
    vi.stubGlobal('chrome', { permissions: { contains: async () => false } });
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const result = await discoverIcons('https://a.test/', new AbortController().signal);
    expect(fetch).not.toHaveBeenCalled(); expect(result.permissionOrigins).toEqual(['https://a.test/*']);
    vi.unstubAllGlobals();
  });
  it('aborts stale discovery rather than publishing results', async () => {
    vi.stubGlobal('chrome', { permissions: { contains: async () => true } });
    const controller = new AbortController(); controller.abort();
    await expect(discoverIcons('https://a.test/', controller.signal)).rejects.toThrow();
    vi.unstubAllGlobals();
  });
  it('cancels a pending response stream when the request is aborted', async () => {
    const controller = new AbortController();
    const task = readLimited(new Response(new ReadableStream({ start() {} })), 100, controller.signal);
    controller.abort();
    await expect(task).rejects.toThrow();
  });
});
