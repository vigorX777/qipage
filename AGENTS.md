# 启 (Qi) 项目规则

## 项目与命令

Chrome MV3 新标签页扩展，使用 React 19 + TypeScript + Tailwind CSS 4 + Vite。源码在 `qipage/`。
在 `qipage/` 执行 `npm test`、`npm run build`、`npm run check:release`；基础冒烟也在 `qipage/` 下执行 `python3 tests/browser/smoke.py`，环境准备见根 README。
`npm run dev` 是 watch build，不是 HTTP 开发服务器。扩展构建目录为 `qipage/dist`。

## 当前入口

主入口为 `qipage/src/newtab/main.tsx` 与 `qipage/src/newtab/App.tsx`。当前产品规则见 `docs/v1.1/优化规格.md`，只在改动涉及该页面时读取相关章节。

## 架构与约束

在 `qipage/` 下，`src/newtab/main.tsx` 挂载页面，`src/newtab/App.tsx` 组织界面，`src/newtab/hooks/useQipageStore.ts` 管理状态与持久化，`src/newtab/lib/search-actions.ts` 处理搜索与单平台分发。`src/utils/ai-launch.ts` 统一构造 AI 入口链接，`src/background/index.ts` 处理多 AI 后台开页。

搜索行为约定：默认搜索跟随浏览器默认引擎（通过 `chrome.search.query()` 调用 Chrome Search API，不硬编码搜索引擎 URL）；Google / 必应 / 百度 / DuckDuckGo 等常规引擎切换为搜索框内的非持久化临时切换，不修改浏览器默认搜索引擎设置。搜索栏 AI 标签支持通过配置开关与逐项勾选控制显示和分发目标。

沿用 React + TypeScript + Tailwind CSS 4 + Vite 技术栈，不新增框架、动画库、远程字体、权限和网络请求。不改用户配置 schema 与后台消息契约；AI 分发不注入脚本、不采集回答。
保留已有用户自定义图标、背景、布局；只调整展示，不能重置配置。
修改前读取最新文件，保留任务范围外的人工改动。

## 版本与验证

- **版本号命名规则（X.Y.Z）**：
  - **第三位（Patch，`x.y.Z`）**：修复 Bug、体验细节优化、样式微调；
  - **第二位（Minor，`x.Y.0`）**：新增小功能、小调整、轻量功能增强（第三位归零）；
  - **第一位（Major，`X.0.0`）**：大功能变动、重大改造或整体重构（第二、三位归零）。
- **分支与提交**：主分支 `main`；只暂存任务相关文件，不 amend、不强推。
- **安全红线**：不向真实 AI 账号发送测试消息。敏感配置和用户浏览资料不得写入日志或版本库。
- **验证与发布流程**：实现变更后运行 `npm test`、`npm run build` 与 `npm run check:release`；再按改动范围选择一个相关浏览器回归（基础冒烟为 `python3 tests/browser/smoke.py`），不要求重复采集全量截图、性能样本或过程文档。确认通过后再按上述规则更新 `package.json` 与 `manifest.json` 版本。
- **发布信息**：私有 Chrome 应用商店后台账号与自动发布操作见本机未入库的 `AGENTS.local.md`。
