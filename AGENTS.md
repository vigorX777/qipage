# 启页项目协作规则

## 项目与命令

Chrome MV3 新标签页扩展，原生 TypeScript/CSS + Vite。源码在 `qipage/`。
在 `qipage/` 执行 `npm test`、`npm run build`；浏览器回归脚本见根 README。
`npm run dev` 是 watch build，不是 HTTP 开发服务器。扩展构建目录为 `qipage/dist`。

## 当前入口

先读 `docs/v1.1/迭代台账.md`，再读 `docs/v1.1/优化规格.md` 和当轮任务。
规格是本版本唯一完整规则来源；旧开发计划是历史功能背景，不能覆盖新规格。
Codex 负责规格、验收评分及台账；Gemini 负责代码、自测和候选交付。用户明确调整分工时遵从用户。
同一时间只有一名执行者修改工作区。候选提交后 Gemini 暂停写入，等待 Codex 反馈。

## 架构与约束

`src/newtab/index.ts` 组织页面和搜索状态；`brand-hero-config.ts` 提供品牌素材；`flip-transition.ts` 管理翻转；`shortcut-grid.ts` 管理排序分页。
沿用原生技术栈，不新增框架、动画库、远程字体、权限和网络请求。不改用户配置 schema、后台消息与 AI 适配契约。
保留已有用户自定义图标、背景、布局；只调整展示，不能重置配置。
修改前读取最新文件。既有未提交删除及 `.zcode/` 不属于本轮，不恢复、不删除、不混入提交。

## 版本与证据

迭代分支 `codex/atmosphere-v1.1`；按阶段提交，只暂存明确文件。
每轮关联 SPEC 版本、R 编号、基线及候选 SHA。提交后不 amend、不强推；修复另建提交。
Gemini 不得将自测标记为 Codex 已验收，不得修改 Codex 既有评分记录。
每轮 Codex 必须按规格评分并列出可执行修复要求，未验证不等于失败也不计通过分。
证据须区分源码、构建、Chromium 自动化、用户 Chrome；不得以截图证明全部功能通过。
不向真实 AI 账号发送测试消息。敏感配置和用户浏览资料不得写入日志或版本库。
最终验收通过后才更新 package/manifest 版本、重建并打标签；不自动远程推送或商店发布。
