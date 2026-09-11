# 启页项目规则

## 项目与命令

Chrome MV3 新标签页扩展，原生 TypeScript/CSS + Vite。源码在 `qipage/`。
在 `qipage/` 执行 `npm test`、`npm run build`；浏览器回归脚本见根 README。
`npm run dev` 是 watch build，不是 HTTP 开发服务器。扩展构建目录为 `qipage/dist`。

## 当前入口

先读 `docs/v1.1/当前状态.md` 和 `docs/v1.1/优化规格.md`。
规格是本版本唯一完整规则来源；旧开发计划是历史功能背景，不能覆盖新规格。

## 架构与约束

`src/newtab/index.ts` 组织页面和搜索状态；`brand-hero-config.ts` 提供品牌素材；`flip-transition.ts` 管理翻转；`shortcut-grid.ts` 管理排序分页。
沿用原生技术栈，不新增框架、动画库、远程字体、权限和网络请求。不改用户配置 schema、后台消息与 AI 适配契约。
保留已有用户自定义图标、背景、布局；只调整展示，不能重置配置。
修改前读取最新文件。既有未提交删除及 `.zcode/` 不属于本轮，不恢复、不删除、不混入提交。

## 版本与验证

迭代分支 `codex/atmosphere-v1.1`；只暂存任务相关文件，不 amend、不强推。
证据须区分源码、构建、Chromium 自动化、用户 Chrome；不得以截图证明全部功能通过。
不向真实 AI 账号发送测试消息。敏感配置和用户浏览资料不得写入日志或版本库。
实现变更后完成对应单测、构建和浏览器检查；未验证项明确说明。确认通过后再更新 package/manifest 版本；不自动远程推送、打标签或商店发布。
