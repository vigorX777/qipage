# 启页项目规则

## 项目与命令

Chrome MV3 新标签页扩展，原生 TypeScript/CSS + Vite。源码在 `qipage/`。
在 `qipage/` 执行 `npm test`、`npm run build`；浏览器回归脚本见根 README。
`npm run dev` 是 watch build，不是 HTTP 开发服务器。扩展构建目录为 `qipage/dist`。

## 当前入口

当前产品规则见 `docs/v1.1/优化规格.md`。只在改动涉及该页面时读取相关章节。

## 架构与约束

`src/newtab/index.ts` 组织页面和搜索状态；`brand-hero-config.ts` 提供品牌素材；`flip-transition.ts` 管理翻转；`shortcut-grid.ts` 管理排序分页。
沿用原生技术栈，不新增框架、动画库、远程字体、权限和网络请求。不改用户配置 schema、后台消息与 AI 适配契约。
保留已有用户自定义图标、背景、布局；只调整展示，不能重置配置。
修改前读取最新文件，保留任务范围外的人工改动。

## 版本与验证

- **版本号命名规则（X.Y.Z）**：
  - **第三位（Patch，`x.y.Z`）**：修复 Bug、体验细节优化、样式微调；
  - **第二位（Minor，`x.Y.0`）**：新增小功能、小调整、轻量功能增强（第三位归零）；
  - **第一位（Major，`X.0.0`）**：大功能变动、重大改造或整体重构（第二、三位归零）。
- **迭代与分支**：迭代分支 `codex/atmosphere-v1.1`；只暂存任务相关文件，不 amend、不强推。
- **安全红线**：不向真实 AI 账号发送测试消息。敏感配置和用户浏览资料不得写入日志或版本库。
- **验证与发布流程**：实现变更后运行 `npm test` 和 `npm run build`；再按改动范围选择一个相关浏览器回归，不要求重复采集全量截图、性能样本或过程文档。确认通过后再按上述规则更新 `package.json` 与 `manifest.json` 版本；不自动远程推送、打标签或商店发布。
