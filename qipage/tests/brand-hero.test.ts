import { describe, it, expect } from 'vitest';
import { BRAND_HERO_CONFIG } from '../src/newtab/brand-hero-config';

describe('BrandHero Lockup Specifications', () => {
  it('Google should use pure wordmark without logo symbol (Option B)', () => {
    const google = BRAND_HERO_CONFIG.google;
    expect(google).toBeDefined();
    expect(google.hasLogo).toBe(false);
    expect(google.wordmark).toBe('Google');
  });

  it('ChatGPT should have OpenAI logo and ChatGPT wordmark', () => {
    const chatgpt = BRAND_HERO_CONFIG.chatgpt;
    expect(chatgpt.hasLogo).toBe(true);
    expect(chatgpt.wordmark).toBe('ChatGPT');
    expect(chatgpt.svgSymbol).toContain('<svg');
  });

  it('Grok should have official xAI slash emblem and Grok wordmark with CSS variable stops', () => {
    const grok = BRAND_HERO_CONFIG.grok;
    expect(grok.hasLogo).toBe(true);
    expect(grok.wordmark).toBe('Grok');
    expect(grok.svgSymbol).toContain('grok-path');
    expect(grok.svgSymbol).toContain('var(--grok-grad-0');
  });

  it('DeepSeek should have whale logo and DeepSeek wordmark', () => {
    const deepseek = BRAND_HERO_CONFIG.deepseek;
    expect(deepseek).toBeDefined();
    expect(deepseek.hasLogo).toBe(true);
    expect(deepseek.wordmark).toBe('DeepSeek');
    expect(deepseek.svgSymbol).toContain('<svg');
  });

  it('All 5 engines should define valid accent colors and placeholders', () => {
    const engines = ['google', 'chatgpt', 'grok', 'gemini', 'deepseek'] as const;
    for (const engine of engines) {
      const cfg = BRAND_HERO_CONFIG[engine];
      expect(cfg.accentColor).toBeTruthy();
      expect(cfg.placeholder).toBeTruthy();
      expect(cfg.focusBorderColor).toBeTruthy();
      expect(cfg.focusGlowColor).toBeTruthy();
    }
  });
});
