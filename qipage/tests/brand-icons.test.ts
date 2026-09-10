import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getBrandCandidates, getOnlineFaviconChannels, BRAND_CONFIGS } from '../src/utils/brand-icons';

describe('brand-icons engine', () => {
  beforeEach(() => {
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test-ext-id',
        getURL: (path: string) => `chrome-extension://test-ext-id/${path}`
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('matches domestic Chinese brands by URL and keyword', async () => {
    // Mock loadCatalog for simple-icons
    const mockCatalog = [
      { name: 'bilibili', width: 24, height: 24, body: '<path d="m1 1"/>', style: 'brand' },
      { name: 'zhihu', width: 24, height: 24, body: '<path d="m2 2"/>', style: 'brand' },
      { name: 'sinaweibo', width: 24, height: 24, body: '<path d="m3 3"/>', style: 'brand' }
    ];

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ icons: { bilibili: { body: '<path d="m1 1"/>' }, zhihu: { body: '<path d="m2 2"/>' }, sinaweibo: { body: '<path d="m3 3"/>' } } })
    }));

    const bili = await getBrandCandidates('https://www.bilibili.com/video/BV123');
    expect(bili.length).toBeGreaterThanOrEqual(1);
    expect(bili[0].source).toContain('哔哩哔哩');
    expect(bili[0].vector).toBe(true);
    expect(bili[0].dataUrl).toMatch(/^data:image\/svg\+xml/);

    const jd = await getBrandCandidates('https://www.jd.com');
    expect(jd.length).toBeGreaterThanOrEqual(1);
    expect(jd[0].source).toContain('京东');
    expect(jd[0].dataUrl).toMatch(/^data:image\/svg\+xml/);
  });

  it('generates multi-source online favicon channels', () => {
    const channels = getOnlineFaviconChannels('https://github.com/torvalds/linux');
    expect(channels.length).toBeGreaterThanOrEqual(3);
    const sources = channels.map(c => c.source);
    expect(sources).toContain('Chrome 本地缓存');
    expect(sources).toContain('Google S2 高清源');
    expect(sources).toContain('DuckDuckGo 图标源');
    expect(sources).toContain('Unavatar 聚合源');
  });

  it('covers extensive domestic and global brand configurations', () => {
    expect(BRAND_CONFIGS.length).toBeGreaterThan(30);
    const names = BRAND_CONFIGS.map(c => c.displayName);
    expect(names.some(n => n.includes('哔哩哔哩'))).toBe(true);
    expect(names.some(n => n.includes('ChatGPT'))).toBe(true);
    expect(names.some(n => n.includes('Claude'))).toBe(true);
    expect(names.some(n => n.includes('Gemini'))).toBe(true);
    expect(names.some(n => n.includes('微信'))).toBe(true);
    expect(names.some(n => n.includes('淘宝'))).toBe(true);
  });
});
