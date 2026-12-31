import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandHeroTitle, OpticalBackdropStage } from '../src/newtab/components/stage/OpticalBackdropStage';
import { DEFAULT_CONFIG } from '../src/storage/config';
import type { BrandState } from '../src/newtab/types-ui';

function renderBrand(overrides: Partial<BrandState> = {}, effectiveTheme: 'light' | 'dark' = 'light') {
  const state: BrandState = {
    currentEngine: 'default', multiEngineEnabled: false, webSearchProvider: 'default', ...overrides
  };
  const mark = renderToStaticMarkup(
    <BrandHeroTitle {...state} effectiveTheme={effectiveTheme} shortcutsHidden={false} onToggleShortcuts={() => {}} />
  );
  const backdrop = renderToStaticMarkup(
    <OpticalBackdropStage {...state} config={DEFAULT_CONFIG} effectiveTheme={effectiveTheme} opticalGrid={false}
      mistBreathing={false} mistCursorFollow={false} wallpaperUrl={null} />
  );
  return { mark, backdrop };
}

describe('transient search brand', () => {
  it('pairs each provider with its own mark and ambient light, returning to Qi by default', () => {
    const initial = renderBrand();
    const initialDark = renderBrand({}, 'dark');
    expect(initial.mark).toContain('data-qipage-brand-wordmark="qi"');
    expect(initial.mark).toContain('<span class="sr-only">Qi</span>');
    expect(initial.mark).toContain('viewBox="0 0 204 104"');
    expect(initial.mark).toContain('cx="70.98" cy="30.02" r="8.1"');
    expect(initial.mark).toContain('cx="181.3" cy="31.3" r="5.4"');
    expect(initial.mark).not.toContain('cx="256" cy="147" r="118"');
    expect(initial.mark).not.toContain('qi-clover');
    expect(initialDark.mark).not.toBe(initial.mark);
    expect(initial.mark).not.toContain('qi-glyph');
    expect(initial.mark).not.toContain('>启</text>');
    const lights = new Set([initial.backdrop]);
    for (const webSearchProvider of ['google', 'bing', 'baidu', 'duckduckgo'] as const) {
      const { mark, backdrop } = renderBrand({ webSearchProvider });
      const dark = renderBrand({ webSearchProvider }, 'dark');
      expect(mark).toContain(`data-qipage-brand-wordmark="${webSearchProvider}"`);
      expect(mark).not.toContain('qi-glyph');
      expect(mark).not.toContain('qi-badge-light');
      expect(dark.mark).not.toContain('qi-badge-light');
      expect(dark.mark).not.toBe(mark);
      lights.add(backdrop);
    }
    expect(lights.size).toBe(5);
    expect(renderBrand()).toEqual(initial);
  });

  it('ignores the web provider for a single AI or multi-AI', () => {
    const single = renderBrand({ currentEngine: 'deepseek', webSearchProvider: 'bing' });
    expect(single.mark).toContain('data-qipage-brand-wordmark="deepseek"');
    expect(single).toEqual(renderBrand({ currentEngine: 'deepseek' }));
    const claude = renderBrand({ currentEngine: 'claude', webSearchProvider: 'google' });
    expect(claude.mark).toContain('data-qipage-brand-wordmark="claude"');
    expect(claude.mark).toContain('>Claude</text>');
    expect(claude).toEqual(renderBrand({ currentEngine: 'claude' }));
    expect(claude.backdrop).not.toBe(renderBrand().backdrop);
    const multi = renderBrand({ multiEngineEnabled: true, currentEngine: 'grok', webSearchProvider: 'baidu' });
    expect(multi.mark).toContain('data-qipage-brand-wordmark="qi"');
    expect(multi).toEqual(renderBrand({ multiEngineEnabled: true }));
  });
});
