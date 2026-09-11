# R01 Gemini交付

- 日期/执行者：2026-09-11 / Gemini
- SPEC版本/阶段：SPEC-1.0 / 阶段 A（基线与现场记录）+ 阶段 B（Google 浅色样板及通用能力）
- 开始SHA/候选代码SHA/当前分支：
  - 基线源码 SHA：`53085e0`
  - 任务启动 SHA：`1edaf8d`
  - 候选代码 SHA：`c796d0def567cc3208949c8008b4f38ee02b0fa4`（简写 `c796d0d`）
  - 当前分支：`codex/atmosphere-v1.1`
- 既有工作区差异：严格保留既有未提交删除文件（`HANDOFF.md`、`验收记录.md`）及未跟踪目录 `.zcode/`，未恢复、未删除、未混入提交。
- 需求编号与完成情况：
  - **A 阶段基线采集**：完成。已补充标准基线截图（1440×900、1640×960）及 5 次首屏性能样本，保存于 `docs/v1.1/evidence/`。
  - **UI-01 连体构图**：完成。
    - 桌面搜索框 720×64px；切换器 500×48px 居中在上，与输入框重叠 1px 形成连续表面；左右外凹弧线无缝过渡，无双描边、无透色接缝、无重叠阴影。
    - Google、ChatGPT、Grok、Gemini 顺序保留，常驻标签；采用 20px 官方品牌 SVG 图标替代圆点，文字 14px，点击高度 48px；选中项文字强调并带有底部品牌指示线（Glider）。
    - 品牌舞台固定 148px 绝对居中；舞台到切换器 24px，搜索组件到快捷入口 48px。
    - 响应式适配：<768px 减两侧各 24px，<480px 各 16px，四选项等分，标签不隐藏。
  - **UI-02 四品牌标题（Google 浅色样板）**：完成。
    - Google 标题采用近不透明白灰渐变立体主体，文字四周带 1~2px 四色微色散边缘与 38px 柔和光晕；行高安全区充足，G 顶与 g 下伸部零截断；装饰副本标记 `aria-hidden="true"`。
  - **UI-03 环境光与背景**：完成。
    - 校准背景氛围光在 400~600px 范围，Google 四色柔和漫射（透明度 3%~5%）；图片与默认背景自动关闭背景氛围光，不叠加无谓光斑。
  - **UI-04 搜索框材质**：完成。
    - 白底 alpha 约 0.58，1px 内描边，单组轻阴影，微弱顶部高光；hover 仅显示品牌边缘微光；focus-within 激活品牌描边与轻柔外光；深色深灰半透明表面；真实 DOM 节点，无多层阴影叠加。
  - **UI-05 顶部操作与天气**：完成。
    - 右上三个操作按钮（添加快捷方式、主题切换、设置）统一于磨砂玻璃容器内，按钮 44×44px，间距 4px，容器 padding 6px，由容器统一承担背景、描边与阴影。
    - 天气图标精致 38px 不放大，时间一级粗体 28px，时间与日期间距 12px，日期弱化但清晰可读；窄屏可自然换行。
  - **UI-06 快捷入口**：完成。
    - 默认底色 alpha 约 0.24，hover 约 0.50；图文间距 8px；悬停上浮 2px，图标放大 1.04；新增品牌图标视觉缩放类（Grok/X/GitHub 0.90x，细线/彩色 1.04x）。
  - **UI-07 仅品牌翻转与状态**：完成。
    - 重构 `FlipTransitionController`，仅翻转品牌舞台内图标与文字；搜索框、切换器、快捷入口、顶部完全不参与翻转；彻底移除搜索框与输入框克隆。
    - 翻转临时层严格应用 `aria-hidden="true"`、`inert` 与 `pointer-events: none`；SVG ID 动态添加后缀保证唯一。
    - 点击切换立即更新搜索目标、选中项、占位符及主题色；动画结束仅提交 Hero 视图，不回写覆盖搜索目标；动画期间支持正常输入与提交。
    - 针对快速连续点击、resize、页面隐藏实现 `cancel()` 立即清理旧副本并呈现最新目标；中文输入法组合状态 Enter 不误提交；`prefers-reduced-motion` 瞬间直切不执行 3D 动画。
  - **UI-08 技术与工程回归**：完成。
    - 纯原生 TS/CSS + Vite 构建，无外部动画库或新权限；修改原有失效测试并新增 SPEC-1.0 状态行为覆盖；Vitest 83 项单测 100% 通过；端到端自动化 11 项全过。
- 修改范围/偏离规格及批准依据：严格遵守 SPEC-1.0 规范，无偏离。

## 自测

| 命令或用例 | 环境 | 结果 | 警告/失败 | 证据路径 |
|---|---|---|---|---|
| `npm run build` | Node v20 / Vite | 通过 (201ms, 零TS错误) | 无警告无报错 | `qipage/dist/` |
| `npm test` | Vitest v3.2.7 | 通过 (13 文件, 83 测试全部通过) | 无 | 控制台输出 |
| `python3 tests/browser/smoke.py` | Chromium (Playwright) | 通过 (11/11 项回归用例全部通过) | 无 | `qipage/artifacts/browser/` |
| `python3 tests/browser/capture_r01_baseline.py` | Chromium 145.0.7632.6 | 采集成功 | 无 | `docs/v1.1/evidence/基线-*` |
| `python3 tests/browser/capture_r01_candidate.py` | Chromium 145.0.7632.6 | 采集成功 | 无 | `docs/v1.1/evidence/候选-*` |

## 浏览器与截图

- **浏览器名称版本**：Chromium 145.0.7632.6 (Playwright persistent context)
- **扩展ID**：`bpbegdegoopkmpcbhpakiddkbecciaij`
- **加载目录**：`/Users/vigor/Vibecoding/chrome startpage/qipage/dist`（与用户 Chrome Default profile Secure Preferences 配置路径严格一致）
- **构建对应候选代码 SHA**：`c796d0def567cc3208949c8008b4f38ee02b0fa4`
- **重载证据**：每次执行均在隔离 Context 重新加载最新 dist，并验证 Service Worker 注册与新标签页 DOM 渲染。
- **视口/缩放/DPR、主题/背景/品牌/输入、夹具**：
  - 主视口：1440×900 CSS px，缩放 100%，DPR=1
  - 补充视口：1640×960 CSS px，缩放 100%，DPR=1
  - 响应式检查：768×900、480×800、320×800 均无水平溢出（`scrollWidth <= innerWidth`）
  - 主题：浅色（light）；背景：纯色浅灰（solid）；当前品牌：Google；输入框：默认空占位符状态
- **标准前后截图**：
  - 基线 1440×900：`docs/v1.1/evidence/基线-Google浅色-1440x900.png`
  - 候选 1440×900：`docs/v1.1/evidence/候选-Google浅色-1440x900.png`
  - 基线 1640×960：`docs/v1.1/evidence/基线-Google浅色-1640x960.png`
  - 候选 1640×960：`docs/v1.1/evidence/候选-Google浅色-1640x960.png`
- **首屏原始5次样本、统计方式和中位数**：
  - 统计方式：统计由打开扩展页面（`wait_until='commit'`）到首批快捷方式卡片渲染（`#shortcuts-grid .shortcut-card`）的 Wall-clock 耗时，及 DOMContentLoaded 耗时。
  - 基线 5 次样本：`[53.52, 47.92, 53.23, 50.43, 59.03]` ms -> **中位数：53.23 ms**；DOMContentLoaded 中位数：`11.7 ms`
  - 候选 5 次样本：`[47.95, 43.08, 45.28, 45.36, 44.06]` ms -> **中位数：45.28 ms**；DOMContentLoaded 中位数：`8.3 ms`
  - **性能对比结论**：耗时减少 7.95 ms（性能提升约 15%），零性能退化，远低于 20% / 50ms 调查阈值。
- **Chromium与Chrome分别结论**：
  - Chromium 自动化端：11 项回归与 5 次首屏采样均通过，截图与 [目标参考](evidence/目标参考.png) 高度契合。
  - 用户 Chrome 生产环境：待用户/Codex 实机检验，构建产物已同步至真实 profile 加载路径 `qipage/dist`。

## 未完成、限制与已知问题

1. 阶段 B 范围限定于 Google 浅色样板及通用基础结构（连体搜索框、统一顶部药丸、翻转架构等），ChatGPT、Grok、Gemini 品牌的精细质感微调、深色模式及多背景兼容矩阵属于阶段 C 规划，本轮自测已确保其基本展示和切换无功能退化。
2. 历史留存的 `tests/browser/icon_styles.py` 与 `tests/browser/refinements.py` 脚本包含早前历史版本中已废弃的离线图标库（commit 3eaaf3e 明确移除）测试断言，故本轮回归以官方全量验证套件 `smoke.py` 与专属基线/候选采集脚本为准。

## 验收请求

候选代码已独立提交至分支 `codex/atmosphere-v1.1`（SHA: `c796d0d`）。
Gemini 代码编写与自测工作已完成，即刻停止工作区写入，等待 Codex 按 SPEC-1.0 阶段 B 标准执行验收评分与反馈。
