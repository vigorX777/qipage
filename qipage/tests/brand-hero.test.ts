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

  it('Grok should have official xAI slash emblem and Grok wordmark', () => {
    const grok = BRAND_HERO_CONFIG.grok;
    expect(grok.hasLogo).toBe(true);
    expect(grok.wordmark).toBe('Grok');
    expect(grok.svgSymbol).toContain('grok-path');
  });

  it('Gemini should have celestial 4-pointed star and Gemini wordmark', () => {
    const gemini = BRAND_HERO_CONFIG.gemini;
    expect(gemini.hasLogo).toBe(true);
    expect(gemini.wordmark).toBe('Gemini');
    expect(gemini.svgSymbol).toContain('<svg');
  });
});
