# 品牌人格、天气锚点与 3D 折叠切换 (Brand Personalities & 3D Fold Transition) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将新标签页升级为具备 Apple 工业设计水准与四大品牌人格的现代化 Startpage，实现 BrandHero 统一骨架与四品牌独立人格、WeatherVisual 视觉锚点与微动效、Liquid Glass 搜索框与胶囊指示器、Squircle 快捷入口 Dock，以及类 iPhone Duo 的 3D 中轴双面板折叠切换动画（Fold Transition）。

**Architecture:** 
将中心交互区抽象为独立的 `SearchStage`（约 850×280px），内含 BrandHero、EngineSwitcher 与 SearchBox。常态下保持原生 DOM 零开销交互；引擎切换时激活硬件加速的双半区快照折叠层（Dual-Panel Clone Overlay），以中轴为 hinge 执行 3D 向内折叠（86°）、表面暗化、中轴折痕阴影与高光反射线，在视角死角（88°）瞬间置换内容并反向展开；同时联动背景 750ms 环境光呼吸过渡。左上角 WeatherVisual 建立 46px 图标 + 80px 径向光晕与微动效，快捷入口升级为 54px Squircle 与分层悬浮。

**Tech Stack:** TypeScript, CSS 3D Transforms (`perspective`, `rotateY`, `transform-origin`), CSS Clip-Path, Liquid Glass (`backdrop-filter`, multi-layer box-shadows), Vitest, Playwright.

## Global Constraints

- 保持极简留白结构，不改变核心架构（左上天气/时间 → 中心 BrandHero/Switcher/Search → 底部快捷入口 → 右上操作）。
- 盒模型稳定性：BrandHero 固定尺寸为 `760px × 130px`，切换时绝对零布局抖动。
- Google 按照已批准的方案 B，采用纯品牌词（无 G 徽标），文字居中呈现。
- 3D 折叠仅作用于 `SearchStage`（850×280px），天气、快捷方式与顶部操作绝对不动。
- 必须支持 `prefers-reduced-motion` 降级（200ms `opacity + translateY(6px)`）与高频点击防抖。
- 保证已有的 11 套单元测试（68 个用例）持续 100% 通过。

---

### Task 1: 抽象 Design Tokens 与 SearchStage 骨架重构

**Files:**
- Modify: `src/newtab/style.css:1-120`
- Modify: `src/newtab/index.html:75-135`
- Test: `tests/brand-hero.test.ts` (新建)

**Interfaces:**
- Consumes: CSS 根变量、现有 `.search-section` 结构
- Produces: `--glass-bg`, `--glass-blur`, `--glass-border`, `--glass-specular`, `--stage-w`, `--stage-h`, `#search-stage` 容器

- [ ] **Step 1: 编写 BrandHero 规范单元测试**

创建 `tests/brand-hero.test.ts`，验证四个品牌的 Lockup 规范（Google 仅文本，ChatGPT/Grok/Gemini 包含图标与文本）：

```typescript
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
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/brand-hero.test.ts`
Expected: FAIL (Cannot find module `../src/newtab/brand-hero-config`)

- [ ] **Step 3: 创建 `src/newtab/brand-hero-config.ts`**

编写四大品牌的数据配置模块：

```typescript
export interface BrandConfig {
  engine: 'google' | 'chatgpt' | 'grok' | 'gemini';
  hasLogo: boolean;
  wordmark: string;
  svgSymbol?: string;
  placeholder: string;
  accentColor: string;
}

export const BRAND_HERO_CONFIG: Record<'google' | 'chatgpt' | 'grok' | 'gemini', BrandConfig> = {
  google: {
    engine: 'google',
    hasLogo: false,
    wordmark: 'Google',
    placeholder: '搜索 Google 或输入网址...',
    accentColor: '#4285f4'
  },
  chatgpt: {
    engine: 'chatgpt',
    hasLogo: true,
    wordmark: 'ChatGPT',
    placeholder: '向 ChatGPT 提问并自动发送...',
    accentColor: '#10a37f',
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
    svgSymbol: `<svg viewBox="0 0 512 512" fill="none" class="brand-hero-svg">
      <defs>
        <linearGradient id="grok-hero-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="50%" stop-color="#475569"/>
          <stop offset="100%" stop-color="#64748b"/>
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
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/brand-hero.test.ts`
Expected: PASS (4 tests passed)

- [ ] **Step 5: 在 `index.html` 中引入 `search-stage` 容器**

更新 `src/newtab/index.html` 中的主结构，把 BrandHero、Switcher 和 SearchBox 打包在 `#search-stage`：

```html
<section class="search-section" aria-label="网页搜索">
  <div class="brand-ambient-glow" id="brand-ambient-glow" aria-hidden="true"></div>
  <div id="search-stage" class="search-stage">
    <div class="brand-hero-stage" id="brand-hero-stage" aria-hidden="true"></div>
    <div class="search-engine-tabs" id="search-engine-tabs" role="tablist" aria-label="搜索源选择">...</div>
    <div class="search-box-wrapper">...</div>
  </div>
</section>
```

- [ ] **Step 6: 提交任务更改**

```bash
git add src/newtab/brand-hero-config.ts tests/brand-hero.test.ts src/newtab/index.html
git commit -m "feat(newtab): scaffold SearchStage container and BrandHero config"
```

---

### Task 2: BrandHero 固定舞台与四大品牌人格样式

**Files:**
- Modify: `src/newtab/style.css`
- Modify: `src/newtab/index.ts`
- Test: `tests/brand-hero.test.ts`

**Interfaces:**
- Consumes: `BRAND_HERO_CONFIG`
- Produces: `.brand-hero-stage` (760×130px), `.brand-item-google`, `.brand-item-chatgpt`, `.brand-item-grok`, `.brand-item-gemini`

- [ ] **Step 1: 在 `style.css` 中实现固定舞台与品牌人格视觉样式**

```css
/* BrandHero 舞台固定盒模型 */
.brand-hero-stage {
  position: relative;
  width: 100%;
  max-width: 760px;
  height: 130px;
  margin: 0 auto 12px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  pointer-events: none;
  user-select: none;
  z-index: 1;
}

.brand-hero-item {
  position: absolute;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  opacity: 0;
  transition: opacity 300ms cubic-bezier(0.2, 0.8, 0.2, 1), transform 300ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.brand-hero-item.active {
  opacity: 1;
}

/* 统一 Logo Anchor 规范 */
.brand-hero-symbol {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  margin-right: 22px;
  flex-shrink: 0;
}

.brand-hero-svg {
  width: 100%;
  height: 100%;
  display: block;
}

/* 统一 Wordmark 基线与尺寸规范 */
.brand-hero-wordmark {
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Segoe UI", sans-serif;
  font-size: clamp(84px, 9.5vw, 122px);
  line-height: 0.95;
  letter-spacing: -0.025em;
  display: inline-block;
  vertical-align: bottom;
}

/* 1. Google: 纯字符 + 纵向渐变 + 柔和四色 bloom */
.brand-item-google .brand-hero-wordmark {
  font-weight: 650;
  background: linear-gradient(180deg, rgba(66, 133, 244, 0.16) 0%, rgba(234, 67, 53, 0.13) 35%, rgba(251, 188, 5, 0.11) 70%, rgba(52, 168, 83, 0.05) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 4px 20px rgba(66, 133, 244, 0.06));
}

/* 2. ChatGPT: 青绿渐变 + 内高光 + 24s 超慢徽标微摆动 */
.brand-item-chatgpt .brand-hero-wordmark {
  font-weight: 600;
  background: linear-gradient(135deg, rgba(16, 163, 127, 0.16) 0%, rgba(52, 211, 153, 0.12) 50%, rgba(255, 255, 255, 0.18) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.35), 0 8px 32px rgba(16, 163, 127, 0.08);
}
.brand-item-chatgpt .brand-hero-symbol {
  animation: chatgpt-float 24s ease-in-out infinite alternate;
}
@keyframes chatgpt-float {
  0% { transform: rotate(-2deg); }
  100% { transform: rotate(2deg); }
}

/* 3. Grok: 冷灰金属渐变 + 8s 一次对角线光掠 */
.brand-item-grok .brand-hero-wordmark {
  font-weight: 700;
  letter-spacing: -0.035em;
  background: linear-gradient(135deg, #111827 0%, #64748b 50%, #111827 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  opacity: 0.14;
}
html[data-theme="dark"] .brand-item-grok .brand-hero-wordmark {
  background: linear-gradient(135deg, #f8fafc 0%, #94a3b8 50%, #f8fafc 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  opacity: 0.16;
}
.brand-item-grok .brand-hero-item-inner {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.brand-item-grok .brand-hero-item-inner::after {
  content: "";
  position: absolute;
  top: -20%;
  left: -40%;
  width: 30%;
  height: 140%;
  background: linear-gradient(105deg, transparent 0%, rgba(255, 255, 255, 0.28) 50%, transparent 100%);
  transform: skewX(-25deg);
  pointer-events: none;
  animation: grok-sweep 8s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}
@keyframes grok-sweep {
  0%, 75% { transform: translateX(0) skewX(-25deg); opacity: 0; }
  80% { opacity: 0.8; }
  90% { transform: translateX(500px) skewX(-25deg); opacity: 0; }
  100% { opacity: 0; }
}

/* 4. Gemini: 蓝紫粉渐变 + 5s 星芒呼吸脉冲 */
.brand-item-gemini .brand-hero-wordmark {
  font-weight: 600;
  background: linear-gradient(135deg, rgba(139, 92, 246, 0.18) 0%, rgba(192, 132, 252, 0.15) 50%, rgba(96, 165, 250, 0.14) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.brand-item-gemini .brand-hero-symbol {
  animation: gemini-pulse 5s ease-in-out infinite;
}
@keyframes gemini-pulse {
  0%, 100% { transform: scale(1); opacity: 0.12; }
  50% { transform: scale(1.04); opacity: 0.18; }
}
```

- [ ] **Step 2: 在 `src/newtab/index.ts` 中挂载并渲染 BrandHero**

更新 `updateBrandBackdrop` 为 `updateBrandHero`，使用 `BRAND_HERO_CONFIG` 生成具有统一 Lockup 的 DOM：

```typescript
function renderBrandHeroItem(engine: SearchEngine): HTMLDivElement {
  const cfg = BRAND_HERO_CONFIG[engine];
  const item = document.createElement('div');
  item.className = `brand-hero-item brand-item-${engine}`;
  item.dataset.engine = engine;

  let content = '';
  if (cfg.hasLogo && cfg.svgSymbol) {
    content += `<span class="brand-hero-symbol" aria-hidden="true">${cfg.svgSymbol}</span>`;
  }
  content += `<span class="brand-hero-wordmark">${cfg.wordmark}</span>`;

  item.innerHTML = `<div class="brand-hero-item-inner">${content}</div>`;
  return item;
}
```

- [ ] **Step 3: 运行自动化测试确保无编译或逻辑错误**

Run: `npm test`
Expected: PASS (所有测试通过)

- [ ] **Step 4: 提交更改**

```bash
git add src/newtab/style.css src/newtab/index.ts
git commit -m "feat(brand): implement unified BrandHero stage and four brand personalities"
```

---

### Task 3: WeatherVisual 视觉锚点与排印层级升级

**Files:**
- Modify: `src/newtab/index.html:20-45`
- Modify: `src/newtab/style.css`
- Modify: `src/newtab/index.ts`
- Test: `tests/weather.test.ts`

**Interfaces:**
- Consumes: 天气 API 数据、时间刷新逻辑
- Produces: `.weather-visual-icon` (46px 图标 + 80px 柔和径向暖光外晕)、`.weather-time` (22px/700)、微动效（太阳旋转与脉冲、夜间月晕、多云漂移）

- [ ] **Step 1: 扩展 `index.html` 的天气组件排印层级**

更新左上角天气结构，增加清晰排印层级与 WeatherVisual 容器：

```html
<div id="weather-widget" class="weather-compact-card" role="button" tabindex="0" title="点击查看完整天气与时钟卡片" aria-label="天气状况与当前时间">
  <div id="weather-loading" class="weather-card-loading">
    <span class="weather-dot-pulse"></span>
    <span class="weather-loading-text">天气获取中...</span>
  </div>
  <div id="weather-content" class="weather-compact-content hidden">
    <div id="weather-visual-box" class="weather-visual-box" aria-hidden="true">
      <div id="weather-compact-icon" class="weather-compact-icon"></div>
    </div>
    <div class="weather-compact-meta">
      <div class="weather-compact-clock-row">
        <span id="weather-live-time" class="weather-compact-time">--:--</span>
        <span id="weather-live-date" class="weather-compact-date">--月--日 --</span>
      </div>
      <div class="weather-compact-weather-row">
        <span id="weather-compact-temp" class="weather-compact-temp">--°</span>
        <span class="weather-compact-sep">·</span>
        <span id="weather-compact-desc" class="weather-compact-desc">--</span>
        <span class="weather-compact-sep">·</span>
        <span id="weather-compact-city" class="weather-compact-city">广州天河</span>
      </div>
    </div>
  </div>
</div>
```

- [ ] **Step 2: 添加 WeatherVisual 视觉与微动画 CSS**

在 `style.css` 中增加：
- 图标尺寸 46px，居中于 52px 盒子。
- 外层感知光晕：`radial-gradient(circle, rgba(255, 190, 40, 0.18), rgba(255, 190, 40, 0.06) 45%, transparent 70%)`，视觉感知扩展至 ~80px。
- 晴天微动效：光线匀速慢转 `rotate(360deg)`（45s linear infinite），主体 5s 微脉冲（`scale(1.03)`）。
- 排印层级规范：时间 `22px / 700`，日期 `13px / 500`，温度 `16px / 650`，描述 `13px / 400`。

- [ ] **Step 3: 运行天气测试并确保通过**

Run: `npx vitest run tests/weather.test.ts tests/weather-icons.test.ts`
Expected: PASS (31 tests passed)

- [ ] **Step 4: 提交更改**

```bash
git add src/newtab/index.html src/newtab/style.css src/newtab/index.ts
git commit -m "feat(weather): upgrade WeatherVisual anchor with 80px radial aura and subtle micro-motions"
```

---

### Task 4: Liquid Glass 搜索框、按钮与 Switcher 胶囊升级

**Files:**
- Modify: `src/newtab/style.css`
- Modify: `src/newtab/index.ts`
- Test: `tests/config.test.ts`

**Interfaces:**
- Consumes: 当前激活引擎状态
- Produces: Liquid Glass 搜索框材质、解耦边框与焦点态发光、触感反馈提交按钮、Liquid Glass 指示器胶囊

- [ ] **Step 1: 在 `style.css` 中重塑搜索框材质与指示器胶囊**

```css
/* Liquid Glass 搜索框 */
.search-box-wrapper {
  background: rgba(255, 255, 255, 0.76);
  backdrop-filter: blur(24px) saturate(130%);
  -webkit-backdrop-filter: blur(24px) saturate(130%);
  border: 1px solid rgba(255, 255, 255, 0.75);
  box-shadow: 
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 1px 2px rgba(25, 40, 70, 0.03),
    0 10px 30px rgba(25, 40, 70, 0.06);
  border-radius: 999px;
  transition: border-color 220ms ease, box-shadow 220ms ease;
}

html[data-theme="dark"] .search-box-wrapper {
  background: rgba(30, 41, 59, 0.72);
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.12),
    0 4px 20px rgba(0, 0, 0, 0.25);
}

/* 解耦：默认态仅保留 12% 极弱品牌微调，聚焦态激活 45% 品牌色边框与 6% 外发光 */
.search-box-wrapper:focus-within {
  border-color: var(--engine-focus-border, rgba(66, 133, 244, 0.45));
  box-shadow: 
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 0 0 3px var(--engine-focus-glow, rgba(66, 133, 244, 0.08)),
    0 12px 36px rgba(25, 40, 70, 0.08);
}

/* 搜索提交按钮微触感动效 */
.search-action-btn.search-submit {
  transition: transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1), background-color 150ms ease;
}
.search-action-btn.search-submit:hover {
  transform: scale(1.08) translateX(2px);
}
.search-action-btn.search-submit:active {
  transform: scale(0.94);
}

/* Engine Switcher 指示器胶囊 */
.engine-tab-glider {
  background: rgba(255, 255, 255, 0.75);
  backdrop-filter: blur(20px) saturate(160%);
  -webkit-backdrop-filter: blur(20px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.8);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 4px 14px rgba(30, 50, 80, 0.1);
  transition: transform 400ms cubic-bezier(0.22, 1, 0.36, 1), width 400ms cubic-bezier(0.22, 1, 0.36, 1);
}
```

- [ ] **Step 2: 绑定品牌色动态变量到 SearchBox**

在 `src/newtab/index.ts` 切换引擎时，动态注入 `--engine-focus-border` 与 `--engine-focus-glow`，保持解耦与聚焦态一致性。

- [ ] **Step 3: 运行现有单元测试**

Run: `npm test`
Expected: PASS

- [ ] **Step 4: 提交更改**

```bash
git add src/newtab/style.css src/newtab/index.ts
git commit -m "feat(ui): upgrade Liquid Glass search box, tactile submit button and engine glider"
```

---

### Task 5: Shortcut Dock 升级为 Squircle 与分层悬浮

**Files:**
- Modify: `src/newtab/style.css`
- Modify: `src/newtab/index.html`
- Test: `tests/layout.test.ts`

**Interfaces:**
- Consumes: 快捷方式渲染逻辑
- Produces: `.shortcut-icon-box` (54px Squircle，圆角 17px)、双层 Hover 动效（盒子 translateY(-4px) scale(1.04) + Logo scale(1.06)）、Dock 浮动底板

- [ ] **Step 1: 在 `style.css` 中重构快捷方式 Squircle 与分层悬浮**

```css
/* Squircle 54px，圆角 17px */
.shortcut-icon-box {
  width: 54px;
  height: 54px;
  border-radius: 17px;
  background: rgba(255, 255, 255, 0.68);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.7);
  box-shadow: 
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 2px 8px rgba(25, 40, 70, 0.04);
  transition: transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

html[data-theme="dark"] .shortcut-icon-box {
  background: rgba(30, 41, 59, 0.7);
  border-color: rgba(255, 255, 255, 0.1);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 4px 16px rgba(0, 0, 0, 0.2);
}

/* 分层 Hover 动效：容器上浮 4px、放大 1.04 */
.shortcut-item:hover .shortcut-icon-box {
  transform: translateY(-4px) scale(1.04);
  box-shadow: 
    inset 0 1px 0 rgba(255, 255, 255, 0.95),
    0 8px 24px rgba(25, 40, 70, 0.09);
}

/* 内部 Logo 单独放大 1.06，产生视差立体感 */
.shortcut-icon-box img,
.shortcut-icon-box svg,
.shortcut-icon-letter {
  transition: transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.shortcut-item:hover .shortcut-icon-box img,
.shortcut-item:hover .shortcut-icon-box svg,
.shortcut-item:hover .shortcut-icon-letter {
  transform: scale(1.06);
}

/* 快捷方式 Dock 浮动底板（鼠标移入快捷区时平滑显现） */
.shortcuts-section {
  position: relative;
  padding: 16px 24px;
  border-radius: 28px;
  transition: background-color 280ms ease, box-shadow 280ms ease;
}
.shortcuts-section:hover {
  background: rgba(255, 255, 255, 0.25);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.02);
}
html[data-theme="dark"] .shortcuts-section:hover {
  background: rgba(15, 23, 42, 0.25);
}
```

- [ ] **Step 2: 运行测试验证**

Run: `npx vitest run tests/layout.test.ts`
Expected: PASS

- [ ] **Step 3: 提交更改**

```bash
git add src/newtab/style.css
git commit -m "feat(shortcuts): implement OS launcher style squircle dock with dual-layer hover"
```

---

### Task 6: 3D 中轴双面板折叠切换动画 (Signature Fold Transition)

**Files:**
- Create: `src/newtab/fold-transition.ts`
- Modify: `src/newtab/style.css`
- Modify: `src/newtab/index.ts`
- Create: `tests/fold-transition.test.ts`

**Interfaces:**
- Consumes: `#search-stage`, 切换目标引擎 `SearchEngine`
- Produces: `playFoldTransition(fromEngine, toEngine, onMidpointSwap, onComplete)`

- [ ] **Step 1: 编写 FoldTransition 状态机与防抖逻辑单元测试**

创建 `tests/fold-transition.test.ts`：

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FoldTransitionController } from '../src/newtab/fold-transition';

describe('FoldTransitionController', () => {
  let stageEl: HTMLElement;
  let controller: FoldTransitionController;

  beforeEach(() => {
    stageEl = document.createElement('div');
    stageEl.id = 'search-stage';
    controller = new FoldTransitionController(stageEl);
  });

  it('should not throw when stage element is present', () => {
    expect(controller).toBeDefined();
    expect(controller.isAnimating()).toBe(false);
  });

  it('should support instant completion when prefers-reduced-motion is enabled', () => {
    const onSwap = vi.fn();
    const onDone = vi.fn();
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: true,
      onSwap,
      onDone
    });
    expect(onSwap).toHaveBeenCalled();
  });

  it('should cancel previous animation when rapid-clicked', () => {
    const onSwap1 = vi.fn();
    const onDone1 = vi.fn();
    const onSwap2 = vi.fn();
    const onDone2 = vi.fn();

    controller.executeTransition('google', 'chatgpt', { reducedMotion: false, onSwap: onSwap1, onDone: onDone1 });
    expect(controller.isAnimating()).toBe(true);

    // Rapid switch to Grok
    controller.executeTransition('chatgpt', 'grok', { reducedMotion: false, onSwap: onSwap2, onDone: onDone2 });
    expect(onDone1).toHaveBeenCalledWith({ cancelled: true });
    expect(controller.isAnimating()).toBe(true);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/fold-transition.test.ts`
Expected: FAIL (Cannot find module `../src/newtab/fold-transition`)

- [ ] **Step 3: 编写 `src/newtab/fold-transition.ts`**

实现包含中轴阴影、镜面高光、86°视角死角置换与克隆双半区的折叠控制器：

```typescript
import type { SearchEngine } from '../types';

export interface TransitionOptions {
  reducedMotion?: boolean;
  onSwap: () => void;
  onDone?: (res: { cancelled: boolean }) => void;
}

export class FoldTransitionController {
  private stage: HTMLElement;
  private animating = false;
  private currentCancelFn: (() => void) | null = null;

  constructor(stageElement: HTMLElement) {
    this.stage = stageElement;
  }

  isAnimating(): boolean {
    return this.animating;
  }

  executeTransition(fromEngine: SearchEngine, toEngine: SearchEngine, options: TransitionOptions) {
    if (fromEngine === toEngine) {
      options.onSwap();
      options.onDone?.({ cancelled: false });
      return;
    }

    // 取消前一个进行中的折叠动画，高频防抖
    if (this.currentCancelFn) {
      this.currentCancelFn();
      this.currentCancelFn = null;
    }

    const isReduced = options.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isReduced) {
      this.animating = true;
      this.stage.classList.add('stage-fade-exit');
      const timer = setTimeout(() => {
        options.onSwap();
        this.stage.classList.remove('stage-fade-exit');
        this.stage.classList.add('stage-fade-enter');
        setTimeout(() => {
          this.stage.classList.remove('stage-fade-enter');
          this.animating = false;
          options.onDone?.({ cancelled: false });
        }, 120);
      }, 100);

      this.currentCancelFn = () => {
        clearTimeout(timer);
        this.stage.classList.remove('stage-fade-exit', 'stage-fade-enter');
        this.animating = false;
        options.onDone?.({ cancelled: true });
      };
      return;
    }

    this.animating = true;
    const overlay = document.createElement('div');
    overlay.className = 'fold-scene-overlay';

    const leftPanel = document.createElement('div');
    leftPanel.className = 'fold-panel fold-panel-left';
    const leftContent = document.createElement('div');
    leftContent.className = 'fold-panel-content';
    leftContent.innerHTML = this.stage.innerHTML;
    leftPanel.appendChild(leftContent);

    const rightPanel = document.createElement('div');
    rightPanel.className = 'fold-panel fold-panel-right';
    const rightContent = document.createElement('div');
    rightContent.className = 'fold-panel-content';
    rightContent.innerHTML = this.stage.innerHTML;
    rightPanel.appendChild(rightContent);

    const hingeShadow = document.createElement('div');
    hingeShadow.className = 'fold-hinge-shadow';

    const specularLine = document.createElement('div');
    specularLine.className = 'fold-specular-line';

    overlay.appendChild(leftPanel);
    overlay.appendChild(rightPanel);
    overlay.appendChild(hingeShadow);
    overlay.appendChild(specularLine);

    this.stage.style.visibility = 'hidden';
    this.stage.parentElement?.appendChild(overlay);

    let cancelled = false;
    this.currentCancelFn = () => {
      cancelled = true;
      overlay.remove();
      this.stage.style.visibility = '';
      this.animating = false;
      options.onDone?.({ cancelled: true });
    };

    // Phase 1: 0~280ms 向内折叠至 86deg
    requestAnimationFrame(() => {
      overlay.classList.add('folding');
    });

    // Midpoint Swap: 280ms 视角死角内容切换
    const swapTimer = setTimeout(() => {
      if (cancelled) return;
      options.onSwap();

      // 更新克隆体为新引擎内容
      leftContent.innerHTML = this.stage.innerHTML;
      rightContent.innerHTML = this.stage.innerHTML;

      overlay.classList.remove('folding');
      overlay.classList.add('unfolding');

      // Phase 2: 展开至 0deg 结束
      const endTimer = setTimeout(() => {
        if (cancelled) return;
        overlay.remove();
        this.stage.style.visibility = '';
        this.animating = false;
        this.currentCancelFn = null;
        options.onDone?.({ cancelled: false });
      }, 340);

    }, 280);
  }
}
```

- [ ] **Step 4: 在 `style.css` 中增加 3D 折叠场景与物理光影 CSS**

```css
/* 3D 折叠舞台与容器 */
.search-stage {
  position: relative;
  width: 100%;
  max-width: 850px;
  margin: 0 auto;
  perspective: 1400px;
}

.fold-scene-overlay {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 100%;
  max-width: 850px;
  height: 280px;
  perspective: 1400px;
  pointer-events: none;
  z-index: 50;
}

.fold-panel {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  backface-visibility: hidden;
  transition: transform 280ms cubic-bezier(0.35, 0, 0.25, 1), filter 280ms ease;
  will-change: transform, filter;
}

.fold-panel-left {
  clip-path: polygon(0 0, 50% 0, 50% 100%, 0 100%);
  transform-origin: 50% center;
}

.fold-panel-right {
  clip-path: polygon(50% 0, 100% 0, 100% 100%, 50% 100%);
  transform-origin: 50% center;
}

.fold-panel-content {
  width: 100%;
  height: 100%;
}

/* 折叠相位 */
.fold-scene-overlay.folding .fold-panel-left {
  transform: rotateY(86deg);
  filter: brightness(0.78);
}
.fold-scene-overlay.folding .fold-panel-right {
  transform: rotateY(-86deg);
  filter: brightness(0.78);
}

/* 展开相位 */
.fold-scene-overlay.unfolding .fold-panel-left {
  transform: rotateY(0deg);
  filter: brightness(1);
  transition: transform 340ms cubic-bezier(0.18, 0.9, 0.2, 1), filter 340ms ease;
}
.fold-scene-overlay.unfolding .fold-panel-right {
  transform: rotateY(0deg);
  filter: brightness(1);
  transition: transform 340ms cubic-bezier(0.18, 0.9, 0.2, 1), filter 340ms ease;
}

/* 中轴折痕阴影与镜面高光 */
.fold-hinge-shadow {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 0px;
  height: 100%;
  background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.25) 0%, transparent 80%);
  transition: width 280ms ease;
  opacity: 0;
}
.fold-scene-overlay.folding .fold-hinge-shadow {
  width: 24px;
  opacity: 1;
}

.fold-specular-line {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 1.5px;
  height: 100%;
  background: rgba(255, 255, 255, 0.45);
  opacity: 0;
  transition: opacity 200ms ease;
}
.fold-scene-overlay.folding .fold-specular-line {
  opacity: 1;
}

/* 降级动画 */
.stage-fade-exit {
  opacity: 0;
  transform: translateY(-6px);
  transition: opacity 100ms ease, transform 100ms ease;
}
.stage-fade-enter {
  opacity: 1;
  transform: translateY(0);
  transition: opacity 120ms ease, transform 120ms ease;
}
```

- [ ] **Step 5: 在 `src/newtab/index.ts` 中接入 FoldTransitionController**

当用户点击 `engineTab` 切换引擎时，调用 `foldController.executeTransition`：

```typescript
const foldController = new FoldTransitionController(searchStage);

function switchEngineWithFold(newEngine: SearchEngine) {
  if (newEngine === currentEngine) return;
  const oldEngine = currentEngine;

  foldController.executeTransition(oldEngine, newEngine, {
    onSwap: () => {
      currentEngine = newEngine;
      updateActiveEngineUI(newEngine);
    },
    onDone: () => {
      searchInput.focus();
    }
  });
}
```

- [ ] **Step 6: 运行全部测试验证**

Run: `npm test`
Expected: PASS (所有 12 套测试通过)

- [ ] **Step 7: 提交更改**

```bash
git add src/newtab/fold-transition.ts tests/fold-transition.test.ts src/newtab/style.css src/newtab/index.ts
git commit -m "feat(transition): implement iPhone Duo inspired 3D dual-panel fold transition with specular light"
```

---

### Task 7: 统一 Motion 规范、视觉走查与回归验证

**Files:**
- Create: `scratch/verify_visuals.py`
- Test: Playwright 视觉走查与 `npm test`

**Interfaces:**
- Consumes: 本地运行的 Web 静态页面
- Produces: 四大引擎在浅色/深色模式下的无损截图、折叠关键帧、验证报告

- [ ] **Step 1: 编写 Playwright 自动化视觉采集脚本**

创建 `scratch/verify_visuals.py`，启动浏览器捕获：
1. Google (Light & Dark)
2. ChatGPT (Light & Dark)
3. Grok (Light & Dark)
4. Gemini (Light & Dark)
5. 折叠中间帧（86°折痕与高光线）

- [ ] **Step 2: 执行截图脚本并验证视觉细节**

Run: `python3 scratch/verify_visuals.py`
Expected: 生成截图并确认基线高度一致（130px）、无文字抖动、Squircle 快捷入口与光晕呈现完美。

- [ ] **Step 3: 运行全量测试套件与打包构建**

Run: `npm test && npm run build && npm run package`
Expected: 全部测试通过，打包无错误产出 `qipage.zip`。

- [ ] **Step 4: 提交最终成果**

```bash
git add .
git commit -m "chore(release): complete visual upgrade for brand personalities and fold transition"
```
