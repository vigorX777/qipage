import type { SearchEngine } from '../types';

export interface BrandConfig {
  engine: SearchEngine;
  hasLogo: boolean;
  wordmark: string;
  placeholder: string;
  accentColor: string;
  focusBorderColor: string;
  focusGlowColor: string;
  svgSymbol?: string;
}

export const BRAND_HERO_CONFIG: Record<SearchEngine, BrandConfig> = {
  google: {
    engine: 'google',
    hasLogo: false,
    wordmark: 'Google',
    placeholder: '搜索 Google 或输入网址...',
    accentColor: '#4285f4',
    focusBorderColor: 'rgba(66, 133, 244, 0.45)',
    focusGlowColor: 'rgba(66, 133, 244, 0.08)'
  },
  chatgpt: {
    engine: 'chatgpt',
    hasLogo: true,
    wordmark: 'ChatGPT',
    placeholder: '向 ChatGPT 提问并自动发送...',
    accentColor: '#10a37f',
    focusBorderColor: 'rgba(16, 163, 127, 0.45)',
    focusGlowColor: 'rgba(16, 163, 127, 0.08)',
    svgSymbol: `<svg viewBox="0 0 24 24" fill="none" class="brand-hero-svg">
      <defs>
        <linearGradient id="chatgpt-hero-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#14b8a6"/>
          <stop offset="50%" stop-color="#10b981"/>
          <stop offset="100%" stop-color="#34d399"/>
        </linearGradient>
      </defs>
      <path fill="url(#chatgpt-hero-grad)" d="M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6.06 6.06 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5Z"/>
    </svg>`
  },
  grok: {
    engine: 'grok',
    hasLogo: true,
    wordmark: 'Grok',
    placeholder: '向 Grok 提问并自动发送...',
    accentColor: '#475569',
    focusBorderColor: 'rgba(100, 116, 139, 0.45)',
    focusGlowColor: 'rgba(100, 116, 139, 0.08)',
    svgSymbol: `<svg viewBox="0 0 512 512" fill="none" class="brand-hero-svg">
      <defs>
        <linearGradient id="grok-hero-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="var(--grok-grad-0, #1e293b)"/>
          <stop offset="50%" stop-color="var(--grok-grad-50, #475569)"/>
          <stop offset="100%" stop-color="var(--grok-grad-100, #64748b)"/>
        </linearGradient>
      </defs>
      <path class="grok-path" fill="url(#grok-hero-grad)" d="M210.484 312.759L343.465 210.383C349.984 205.364 359.302 207.322 362.408 215.117C378.758 256.231 371.454 305.64 338.925 339.563C306.397 373.487 261.137 380.927 219.768 363.983L174.577 385.803C239.394 432.008 318.104 420.581 367.289 369.251C406.303 328.564 418.386 273.104 407.088 223.091L407.19 223.198C390.807 149.726 411.218 120.359 453.03 60.3072C454.02 58.8833 455.01 57.4595 456 56L400.978 113.382V113.204L210.45 312.794"/>
      <path class="grok-path" fill="url(#grok-hero-grad)" d="M183.042 337.641C136.519 291.294 144.54 219.567 184.236 178.203C213.59 147.59 261.683 135.096 303.666 153.464L348.755 131.75C340.632 125.627 330.221 119.042 318.275 114.414C264.277 91.2407 199.63 102.774 155.735 148.516C113.513 192.549 100.236 260.254 123.036 318.027C140.069 361.206 112.148 391.748 84.0229 422.575C74.0561 433.503 64.0553 444.431 56 456L183.007 337.677"/>
    </svg>`
  },
  gemini: {
    engine: 'gemini',
    hasLogo: true,
    wordmark: 'Gemini',
    placeholder: '向 Gemini 提问并自动发送...',
    accentColor: '#8b5cf6',
    focusBorderColor: 'rgba(139, 92, 246, 0.45)',
    focusGlowColor: 'rgba(139, 92, 246, 0.08)',
    svgSymbol: `<svg viewBox="0 0 24 24" fill="none" class="brand-hero-svg">
      <defs>
        <linearGradient id="gemini-hero-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#8b5cf6"/>
          <stop offset="40%" stop-color="#a78bfa"/>
          <stop offset="70%" stop-color="#c084fc"/>
          <stop offset="100%" stop-color="#60a5fa"/>
        </linearGradient>
      </defs>
      <path fill="url(#gemini-hero-grad)" d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68q.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58a12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68q-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96q2.19.93 3.81 2.55t2.55 3.81"/>
    </svg>`
  }
};
