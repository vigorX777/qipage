import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandHeroTitle, OpticalBackdropStage } from '../src/newtab/components/stage/OpticalBackdropStage';
import { DEFAULT_CONFIG } from '../src/storage/config';
import type { BrandState } from '../src/newtab/types-ui';

function renderBrand(overrides: Partial<BrandState> = {}) {
  const state: BrandState = {
    currentEngine: 'default', multiEngineEnabled: false, webSearchProvider: 'default', ...overrides
  };
  const mark = renderToStaticMarkup(
    <BrandHeroTitle {...state} effectiveTheme="light" shortcutsHidden={false} onToggleShortcuts={() => {}} />
  );
  const backdrop = renderToStaticMarkup(
    <OpticalBackdropStage {...state} config={DEFAULT_CONFIG} effectiveTheme="light" opticalGrid={false}
      mistBreathing={false} mistCursorFollow={false} wallpaperUrl={null} />
  );
  return { mark, backdrop };
}

describe('transient search brand', () => {
  it('pairs each provider with its own mark and ambient light, returning to Qi by default', () => {
    const initial = renderBrand();
    expect(initial.mark).toContain('data-qipage-brand-wordmark="qi"');
    expect(initial.mark).toContain('启');
    const lights = new Set([initial.backdrop]);
    for (const webSearchProvider of ['google', 'bing', 'baidu', 'duckduckgo'] as const) {
      const { mark, backdrop } = renderBrand({ webSearchProvider });
      expect(mark).toContain(`data-qipage-brand-wordmark="${webSearchProvider}"`);
      expect(mark).not.toContain('qi-glyph');
      lights.add(backdrop);
    }
    expect(lights.size).toBe(5);
    expect(renderBrand()).toEqual(initial);
  });

  it('ignores the web provider for a single AI or multi-AI', () => {
    const single = renderBrand({ currentEngine: 'deepseek', webSearchProvider: 'bing' });
    expect(single.mark).toContain('data-qipage-brand-wordmark="deepseek"');
    expect(single).toEqual(renderBrand({ currentEngine: 'deepseek' }));
    const multi = renderBrand({ multiEngineEnabled: true, currentEngine: 'grok', webSearchProvider: 'baidu' });
    expect(multi.mark).toContain('data-qipage-brand-wordmark="qi"');
    expect(multi).toEqual(renderBrand({ multiEngineEnabled: true }));
  });
});
