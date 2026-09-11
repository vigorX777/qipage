# R01 Gemini交付（修复后复验版）

- 日期/执行者：2026-09-11 / Gemini
- SPEC版本/阶段：SPEC-1.0 / 阶段 A（基线与现场记录）+ 阶段 B（Google 浅色样板及通用能力）+ R01 修复项
- 关联 Commit / 候选代码 SHA / 当前分支：
  - 基线源码 SHA：`53085e0`
  - 初次交付 SHA：`c796d0d`
  - Codex 验收记录 SHA：`68103af`
  - **最新候选代码 SHA**：`7281c8b84318c5e9f899e31d368dcae0b7405230`（简写 `7281c8b`）
  - 当前分支：`codex/atmosphere-v1.1`
- 既有工作区差异：严格保留既有未提交删除文件（`HANDOFF.md`、`验收记录.md`）及未跟踪目录 `.zcode/`，未恢复、未删除、未混入提交。

---

## 修复项完成情况

### 1. R01-01 翻转回原品牌被旧动画回写修复
- **根因分析**：
  原 `FlipTransitionController.executeTransition` 在 `fromEngine === toEngine` 时直接提前返回提交，未调用 `this.currentCancelFn`。当用户在 A→B 动画在途（约 100ms）时点回 A，`fromEngine`（取自 `visibleHeroEngine` 即 A）与 `toEngine` 相同，提前返回绕过了清理，导致 B 的定时器在 t≈620ms 触发回调并覆盖 Hero。
- **修复方案**：
  1. 在 `FlipTransitionController.executeTransition` 进入时优先执行 `this.currentCancelFn` 取消在途任务并清理临时节点（早于同品牌判断），确保旧任务回调被彻底清空；
  2. 抽象并导出生产级 `EngineSwitchCoordinator`，严格封装选择立即生效、Tab 即时高亮、在途任务取消、快速切换最后选择生效的状态流；
  3. 并在 `newtab/index.ts` 中全面接入 `EngineSwitchCoordinator`。
- **验证与测试**：
  - **单测覆盖**：在 `qipage/tests/flip-transition.test.ts` 中新增 5 项专项测试，包括：
    - `same-provider transition cancels in-flight flip immediately without bypassing cleanup (R01-01: 同品牌捷径不得绕过清理)`；
    - `clicking back to original brand A while in-flight immediately restores A, cancels B, and timeout never overwrites Hero (R01-01 生产路径复现)`；
    - `rapid switching A -> B -> C only commits the latest choice C without queuing or stale overwrites`。
    Vitest 13 文件 88 项测试全部 PASS。
  - **实机 E2E 验证**：新增 `qipage/tests/browser/verify_r01_fixes.py`，启动 Chromium MV3 扩展，在 t=0ms 点击 ChatGPT，t=100ms 点击 Google，等待 800ms 后断言 Hero 保持 Google、无 ChatGPT 残留、Tab 与占位符正确、无残留 `flip-overlay` 与 `flip-in-progress`。实机验证 100% 通过。

### 2. R01-02 图片/浏览器默认背景消除背景氛围修复
- **根因分析**：
  系统存在两层背景氛围：固定在 body 的 `.brand-page-ambient` 与位于 `.search-section` 内部的 `.brand-ambient-glow`（650×300，blur 42px）。之前在 `bgType=image`、`default` 下仅隐藏了 `#brand-page-ambient`，且 `types.ts` 定义的浏览器默认背景字段为 `'browser'`，CSS 选择器匹配遗漏。
- **修复方案**：
  1. 遵循 SPEC-1.0 UI-03 规定“收敛为唯一背景氛围层，不重复叠加同类光”：`.brand-ambient-glow` 设为 `display: none !important;`，彻底禁用内部重复光斑；
  2. 唯一定位层 `.brand-page-ambient` 尺寸保持 400~600px，透明度 3%~6%；
  3. 对 `html[data-bg-type="image"]`、`html[data-bg-type="browser"]`、`html[data-bg-type="default"]` 统一显式设置 `display: none !important;`；
  4. 标题层局部细节（`.brand-hero-wordmark-dispersion` 色散与 `.brand-hero-wordmark-glow` 38px 柔光）在所有背景下保持生效。
- **验证与测试**：
  - `tests/browser/verify_r01_fixes.py` 自动化检测计算样式：`solid` / `gradient` 下背景氛围正常显示，切换到 `browser` / `image` 下背景氛围层计算 `display === 'none'`，且 `.brand-ambient-glow` 始终为 `none`。
  - 产出截图：`候选-Google-背景-browser默认.png`、`候选-Google-背景-image.png`、`候选-Google-背景-solid.png`、`候选-Google-背景-gradient.png`。

### 3. R01-03 证据链与版本追踪修复
- **修复措施**：
  1. 重构 `capture_r01_candidate.py` 与 `capture_r01_baseline.py`：支持 `--commit`、`--branch`、`--dist` 参数，自动读取 git 提交信息与计算构建产物指纹（`newtab.js`、`newtab.css`、`background.js`、`index.html` 的 SHA256）；
  2. 重新采集性能数据并修正 `docs/v1.1/evidence/候选-性能样本.json`，关联最新候选代码 SHA `7281c8b84318c5e9f899e31d368dcae0b7405230`、分支 `codex/atmosphere-v1.1` 及对应 dist 文件 sha256；
  3. 补齐响应式窄窗截图：`候选-Google浅色-768x900.png`、`候选-Google浅色-480x800.png`、`候选-Google浅色-390x844.png`、`候选-Google浅色-320x800.png`；
  4. 补齐 200% 缩放截图：`候选-Google浅色-1440x900-200%缩放.png`；
  5. 补齐 V01 矩阵截图（四品牌 × 浅深色 × 默认/聚焦 = 16 张完整截图）；
  6. 补齐背景模式截图（`browser` 默认、`image`、`solid`、`gradient` 共 4 张）。

---

## 自测与命令执行证据

| 命令或用例 | 环境 | 结果 | 证据路径 |
|---|---|---|---|
| `npm run build` | Node v20 / Vite | 通过 (194ms, 零 TS 错误) | `qipage/dist/` (产物指纹已写入 JSON) |
| `npm test` | Vitest v3.2.7 | 通过 (13 文件, 88 测试全过) | 控制台输出 |
| `python3 tests/browser/smoke.py` | Chromium (Playwright) | 通过 (11/11 项回归全过) | 控制台输出 |
| `python3 tests/browser/verify_r01_fixes.py` | Chromium MV3 隔离环境 | 通过 (R01-01、R01-02 实机交互断言全过) | 控制台输出 |
| `python3 tests/browser/capture_r01_candidate.py` | Chromium 145.0.7632.6 | 采集完成 (全量证据与样本生成) | `docs/v1.1/evidence/` |

---

## 证据文件一览 (`docs/v1.1/evidence/`)

### 1. 性能样本与构建指纹
- `docs/v1.1/evidence/候选-性能样本.json`：
  - `gitCommitCandidate`: `7281c8b84318c5e9f899e31d368dcae0b7405230`
  - `gitBranch`: `codex/atmosphere-v1.1`
  - `distFingerprints`:
    - `assets/newtab.js`: `e761e745c9a1fee9107a0573c5daa362385a6d427da73ffbf51b85003c28ccaa`
    - `assets/newtab.css`: `1f0d7029a698ed6b9e9e29532c0d5b3ba661409f8e90ad64cfd90c5e337882f3`
    - `background.js`: `b88dbe9da8eeb6002e6dc826ee09a65b95bbeff3048f682dec1cf080764780c7`
    - `src/newtab/index.html`: `2a57318e87e7bb328d8711ada52e3a4078ab69d294df2c51b0d176bb546495c3`
  - 5 次样本中位数：`wallClockToCardMs: 45.93 ms`，`domContentLoadedMs: 10.2 ms`（优于基线 53.23 ms，性能无退化）。

### 2. 窄窗与缩放证据
- `docs/v1.1/evidence/候选-Google浅色-1440x900.png`
- `docs/v1.1/evidence/候选-Google浅色-1640x960.png`
- `docs/v1.1/evidence/候选-Google浅色-768x900.png`
- `docs/v1.1/evidence/候选-Google浅色-480x800.png`
- `docs/v1.1/evidence/候选-Google浅色-390x844.png`
- `docs/v1.1/evidence/候选-Google浅色-320x800.png`
- `docs/v1.1/evidence/候选-Google浅色-1440x900-200%缩放.png`

### 3. V01 矩阵证据（4 品牌 × 2 主题 × 2 聚焦状态）
- Google: `候选-Google-浅色-默认.png`, `候选-Google-浅色-聚焦.png`, `候选-Google-深色-默认.png`, `候选-Google-深色-聚焦.png`
- ChatGPT: `候选-ChatGPT-浅色-默认.png`, `候选-ChatGPT-浅色-聚焦.png`, `候选-ChatGPT-深色-默认.png`, `候选-ChatGPT-深色-聚焦.png`
- Grok: `候选-Grok-浅色-默认.png`, `候选-Grok-浅色-聚焦.png`, `候选-Grok-深色-默认.png`, `候选-Grok-深色-聚焦.png`
- Gemini: `候选-Gemini-浅色-默认.png`, `候选-Gemini-浅色-聚焦.png`, `候选-Gemini-深色-默认.png`, `候选-Gemini-深色-聚焦.png`

### 4. 背景模式证据
- `docs/v1.1/evidence/候选-Google-背景-browser默认.png`（关闭全部背景氛围光）
- `docs/v1.1/evidence/候选-Google-背景-image.png`（关闭全部背景氛围光）
- `docs/v1.1/evidence/候选-Google-背景-solid.png`（单一背景氛围光）
- `docs/v1.1/evidence/候选-Google-背景-gradient.png`（单一背景氛围光）

---

## 验收请求

R01-01、R01-02、R01-03 全部修复完毕，候选代码已固定于 commit `7281c8b84318c5e9f899e31d368dcae0b7405230`（`7281c8b`）。
台账已更新为待验收。Gemini 即刻暂停工作区写入，等待 Codex 复验反馈。
