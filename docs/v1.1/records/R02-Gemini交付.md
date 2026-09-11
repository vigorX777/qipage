# R02 Gemini交付

- 日期/执行者：2026-09-11 / Gemini
- SPEC版本/阶段：SPEC-1.0 / 阶段 C（多品牌标题阵列与环境联动）
- 关联 Commit / 候选代码 SHA / 当前分支：
  - 基线源码 SHA：`53085e0`
  - 阶段 B 冻结 SHA：`79ce3db`
  - **最新候选代码 SHA**：`97b3c5f5c2c74921a1d1985f9b53eb2299dad263`（简写 `97b3c5f`）
  - 当前分支：`codex/atmosphere-v1.1`
- 既有工作区差异：严格保留既有未提交删除文件（`HANDOFF.md`、`验收记录.md`）及未跟踪目录 `.zcode/`，未恢复、未删除、未混入提交。
- 需求编号与完成情况：
  1. **UI-02 品牌标题阵列**：
     - Google: 保持 R01 已冻结白灰微透主体 + 四色微色散（1~2px）+ 柔光（38/42px），无 Logo 纯字标。
     - ChatGPT: 高透白绿流体渐变主体（`#ffffff` -> `#f0fdf4` -> `#d1fae5`，`opacity: 0.96`），薄荷绿微色散（`#0d9488` -> `#10b981` -> `#34d399`），38px/42px 柔光；保留 OpenAI 官方 Logo 28s 超慢微摆动。
     - Grok: 工业冷钢灰/白金渐变主体，冷钢与铂银微色散，36px/40px 柔光；保留微光扫掠动画；Logo SVG 渐变色停靠点接入 CSS 变量 `--grok-grad-*`，深浅色切换无需动态替换 ID。
     - Gemini: 空灵白紫天体系渐变主体，蓝紫粉霓光微色散，38px/42px 柔光呼吸；保留 4 角星芒 5s 呼吸动画。
     - 四品牌字标统一 `clamp(76px, 7.2vw, 104px)`，`line-height: 1.22` + `padding: 0.16em 0.08em` 杜绝上下行高或色散裁切；`createBrandBackdropItem` 结构统一输出 `.brand-hero-lockup.brand-${engine}-lockup` + `.brand-hero-wordmark` + `.brand-hero-wordmark-dispersion` (aria-hidden) + `.brand-hero-wordmark-glow` (aria-hidden)。
  2. **UI-02 / UI-05 深浅色与系统主题独立校准**：
     - 彻底修复深色模式下品牌标题底色泛黄泛绿缺陷：移除了历史遗留的低透明度多色渐变停靠点（如 `rgba(248, 113, 113, 0.28)`、`rgba(251, 191, 36, 0.25)`、`rgba(74, 222, 128, 0.27)`），深色主体统一使用纯净白银/白金/白翠/白紫渐变（`opacity: 0.94~0.95`）。
     - 将 `[data-theme="dark"]` 与 `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])` 完全对齐，`system(light)`、`system(dark)`、`dark`、`light` 四种组合下视觉表现完全一致。
  3. **UI-03 全背景模式兼容**：
     - solid / gradient 模式下显示单一页级氛围光 `.brand-page-ambient`（400~600px，3%~6% 透明度），image / browser 模式下隐藏页级氛围光（`display: none !important;`）。
     - 重复层 `.brand-ambient-glow` 恒为 `display: none !important;`。
     - 标题级邻近柔光 `.brand-hero-wordmark-glow` 在所有 4 种背景模式下均独立正常生效。
  4. **UI-06 窄视口与 200% 缩放响应式**：
     - 1440、1280、768、480、390、320 全档视口无横向溢出，搜索区两端边距 ≥16px。
     - 采用标准 Chromium 200% 缩放（逻辑视口 720×450 @ DPR2）进行采集与验证，无横向滚动条（`scrollWidth 705 <= 720`），内容完整可读。
  5. **遗留清理**：
     - 从 `style.css` 中彻底移除了已废弃的旧切换类：`.flip-slot`, `@keyframes flip-shade`, `.stage-fade-exit`, `.stage-fade-enter`。

---

## 自测与命令执行证据

| 命令或用例 | 环境 | 结果 | 警告/失败 | 证据路径 |
|---|---|---|---|---|
| `npm run build` | Node v20 / Vite | 通过 (207ms, 零 TS/CSS 错误) | 无 | `qipage/dist/` (构建指纹已记录) |
| `npm test` | Vitest v3.2.7 | 通过 (13 文件, 88 测试全过) | 无 | 控制台输出 |
| `python3 tests/browser/smoke.py` | Chromium (Playwright) | 通过 (11/11 项回归全过) | 无 | 控制台输出 |
| `python3 tests/browser/verify_r01_fixes.py` | Chromium MV3 隔离环境 | 通过 (R01-01、R01-02 回归断言全过) | 无 | 控制台输出 |
| `python3 tests/browser/verify_r02_stage_c.py` | Chromium MV3 隔离环境 | 通过 (Stage C 全部 7 大测试项全过) | 无 | 控制台输出 |
| `python3 tests/browser/capture_r02_candidate.py` | Chromium 145.0.7632.6 | 采集完成 (全量证据与性能样本已生成) | 无 | `docs/v1.1/evidence/` |

---

## 浏览器与截图

- **浏览器名称版本**：Chromium 145.0.7632.6 (Playwright 隔离环境)
- **扩展 ID**：`bpbegdegoopkmpcbhpakiddkbecciaij`
- **加载目录**：`/Users/vigor/Vibecoding/chrome startpage/qipage/dist`
- **对应 Git SHA**：`97b3c5f5c2c74921a1d1985f9b53eb2299dad263`
- **构建产物指纹 (SHA256)**：
  - `assets/newtab.js`: `09a1766aa2888507fa726be01caa89e3ffa1d12363ed3b778ca3e107bc24b564`
  - `assets/newtab.css`: `8e1bf7c5d5d2b06970b08b67e33da3c207c8ccb2c4895a9041b75e3b1e8082e2`
  - `background.js`: `b88dbe9da8eeb6002e6dc826ee09a65b95bbeff3048f682dec1cf080764780c7`
  - `src/newtab/index.html`: `2a57318e87e7bb328d8711ada52e3a4078ab69d294df2c51b0d176bb546495c3`
- **首屏原始 5 次性能样本 (1440x900, DPR1, warm cache)**：
  - 样本 1: `wallClockToCardMs: 54.01 ms`, `domContentLoadedMs: 15.8 ms`
  - 样本 2: `wallClockToCardMs: 51.68 ms`, `domContentLoadedMs: 11.9 ms`
  - 样本 3: `wallClockToCardMs: 47.91 ms`, `domContentLoadedMs: 10.9 ms`
  - 样本 4: `wallClockToCardMs: 51.27 ms`, `domContentLoadedMs: 11.5 ms`
  - 样本 5: `wallClockToCardMs: 48.73 ms`, `domContentLoadedMs: 10.3 ms`
  - **中位数**：`wallClockToCardMs: 51.27 ms`，`domContentLoadedMs: 11.5 ms`（优于基线 53.23 ms，性能极佳无退化）。

### 证据文件一览 (`docs/v1.1/evidence/`)

1. **标准截图**：
   - `候选-Google浅色-1440x900.png`
   - `候选-Google浅色-1640x960.png`
2. **响应式窄视口证据 (V07)**：
   - `候选-Google浅色-1280x800.png`
   - `候选-Google浅色-768x900.png`
   - `候选-Google浅色-480x800.png`
   - `候选-Google浅色-390x844.png`
   - `候选-Google浅色-320x800.png`
3. **200% 缩放证据 (V08 - 标准 720x450 @ DPR2)**：
   - `候选-Google浅色-1440x900-200%缩放.png`
4. **V01 品牌与深浅色聚焦矩阵截图 (4 品牌 × 2 主题 × 2 状态 = 16 张)**：
   - Google: `候选-Google-浅色-默认.png`, `候选-Google-浅色-聚焦.png`, `候选-Google-深色-默认.png`, `候选-Google-深色-聚焦.png`
   - ChatGPT: `候选-ChatGPT-浅色-默认.png`, `候选-ChatGPT-浅色-聚焦.png`, `候选-ChatGPT-深色-默认.png`, `候选-ChatGPT-深色-聚焦.png`
   - Grok: `候选-Grok-浅色-默认.png`, `候选-Grok-浅色-聚焦.png`, `候选-Grok-深色-默认.png`, `候选-Grok-深色-聚焦.png`
   - Gemini: `候选-Gemini-浅色-默认.png`, `候选-Gemini-浅色-聚焦.png`, `候选-Gemini-深色-默认.png`, `候选-Gemini-深色-聚焦.png`
5. **背景模式证据**：
   - `候选-Google-背景-solid.png`
   - `候选-Google-背景-gradient.png`
   - `候选-Google-背景-image.png`
   - `候选-Google-背景-browser默认.png`
6. **性能样本 JSON**：
   - `候选-性能样本.json`

---

## 未完成、限制与已知问题

- 无未完成项。SPEC-1.0 阶段 C（多品牌标题阵列、深浅色校准、全背景兼容、窄窗与标准 200% 缩放响应式、废弃类清理）均已完成并获得自动化测试与实机采样验证。
- 阶段 B 已冻结的连体搜索框（720×64、500×48、1px 重叠）、顶部药丸（154×58）、单层背景氛围、3D 单轴翻转取消语义完整保留，无任何回归。

---

## 验收请求

候选提交已完成，Gemini 已暂停对工作区的任何代码修改。
请求 Codex 依据 SPEC-1.0 对阶段 C 进行正式验收：
1. **多品牌标题阵列与字形度量**（UI-02: Google / ChatGPT / Grok / Gemini 四品牌 Lockup 结构、清晰度、微色散、柔光、微动效与零字形裁切）；
2. **深浅色与系统主题校准**（UI-02 / UI-05: 消除深色泛黄泛绿，纯净渐变，系统模式联动）；
3. **背景模式兼容性**（UI-03: solid / gradient 氛围可见，image / browser 氛围隐藏，标题柔光恒生效）；
4. **窄视口与 200% 缩放响应式**（UI-06: 1280/768/480/390 边距 ≥16px 与 720×450@DPR2 无横向滚动条）；
5. **遗留清理**（`.flip-slot`, `.stage-fade-exit`, `.stage-fade-enter` 移除验证）。
