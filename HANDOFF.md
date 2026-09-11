# 启页 (qipage) 阶段交接与技术交接文档 (HANDOFF)

> **致新会话的 AI Agent / 工程师**：  
> 本文档旨在让你在 **零上下文** 状态下，快速、准确、无遗漏地接手「启页 (qipage)」项目。请在开始任何新任务之前完整阅读本文档，尤其是末尾的 **「踩坑血泪史与绝不可再犯指南」**。

---

## 1. 我们在做什么任务 (Project Overview & Mission)

### 1.1 项目定位
- **项目名称**：启页 (qipage)
- **定位**：一款兼具 **极简极速** 与 **Apple 级高级拟物微交互** 的现代 Chrome 浏览器新标签页扩展（Manifest V3）。
- **设计哲学**：
  - **极简骨架**：左上角时钟/天气 → 顶部书签栏（可收拢） → 居中品牌舞台与拟物切换器 → 核心搜索框 → 底部快捷入口 Dock。
  - **四大品牌独立人格**：Google（空灵纯文字四色流光）、ChatGPT（薄荷青绿+官方矢量微摆动）、Grok（工业冷灰金属+xAI官方矢量Logo+冷光掠过）、Gemini（天体蓝紫星芒微脉冲）。
  - **原生纯净高性能**：坚持 **Vanilla TypeScript + 纯原生 CSS**，拒绝 React/Vue 等框架运行时开销，追求 0ms 瞬间冷启动与 60fps 丝滑动画。

### 1.2 目录与工程架构
- **仓库根目录**：`/Users/vigor/Vibecoding/chrome startpage/`（Git 仓库根节点）
- **核心代码目录**：`/Users/vigor/Vibecoding/chrome startpage/qipage/`（所有的 TS 代码、配置与构建脚本）
```text
qipage/
├── public/
│   ├── manifest.json         # Chrome MV3 清单 (权限: storage, bookmarks, favicon)
│   ├── icons/                # 扩展图标 (16, 48, 128)
│   └── weather-icons/        # 官方矢量气象图标库
├── src/
│   ├── newtab/
│   │   ├── index.html        # 新标签页主体骨架
│   │   ├── index.ts          # 状态总线、生命周期调度与抽屉联动
│   │   ├── style.css         # 现代化视觉体系全套样式表
│   │   ├── bookmarks-bar.ts  # 顶部书签栏控制器 (Chrome Bookmarks API + 文件夹下拉)
│   │   ├── brand-hero.ts     # 居中固定品牌舞台与动效
│   │   ├── flip-transition.ts# 3D 双面卡片翻转平滑过渡引擎
│   │   ├── switcher.ts       # Apple 动效引擎切换胶囊
│   │   ├── shortcuts.ts      # 快捷方式 Dock (Squircle 卡片 + 双层视差)
│   │   ├── weather.ts        # 气象定位与数据获取
│   │   └── weather-visual.ts # 气象锚点视觉与微动效
│   ├── storage/              # chrome.storage 本地持久化封装
│   ├── types/                # 全局 TypeScript 类型定义 (UserConfig 等)
│   └── utils/                # 通用工具函数 (Favicon 解析、URL 处理等)
├── tests/                    # 14 套 Vitest 单元测试套件 (87 个用例，全部绿灯)
├── package.json              # 依赖与脚本定义 (Vite 6, TypeScript 5.7, Vitest 3)
└── vite.config.ts            # Chrome Extension 打包配置
```

### 1.3 核心开发与验证命令
> **注意**：所有命令均在 `qipage/` 目录下执行！
- **安装依赖**：`npm install`
- **运行单元测试**：`npm test`（运行全部 14 套 Vitest 测试套件）
- **类型检查与构建**：`npm run build`（`tsc --noEmit && vite build`）
- **打包分发 ZIP**：`npm run package`（自动构建并生成 `qipage/qipage.zip`）

---

## 2. 已经完成了什么 (Completed Deliverables)

截至最新提交，项目已完成全部规划功能与多轮高精度打磨，Git 状态干净（分支：`main`）：

### 2.1 品牌人格与视觉系统（25 项设计规范完整落地）
- **四大品牌独立人格（BrandHero）**：
  - **Google**：移除了 G Logo，展示纯净 `Google` 品牌文字，支持四色透明度纵向渐变与 Bloom 光晕；
  - **ChatGPT**：集成官方矢量 Logo，薄荷浅青流体，叠加大字内高光与 24s 呼吸摆动；
  - **Grok**：修正为官方 xAI 锐利矢量 Logo，工业冷灰金属质感与 8s 周期对角线冷光扫掠；
  - **Gemini**：官方 4 角星徽标，天体蓝紫渐变，600px 极淡光晕与 5s 脉冲。
- **BrandHero 舞台几何固定**：固定高度 `148px`，子元素采用绝对居中 `translate(-50%, -50%)`，切换引擎时下方搜索框与快捷入口 **0 像素抖动**。

### 2.2 搜索与切换交互
- **Apple Liquid Glass 切换器**：胶囊滑动高光、毛玻璃材质、自适应品牌主色。
- **Liquid Glass 搜索框**：解耦式边框（平时极简透明，Focus 时品牌色外发光）、触感交互按钮。
- **3D 轴向透视翻转过渡（Flip Transition）**：切换引擎时搜索舞台做真实 3D 轴向空间旋转，侧向压暗 `brightness(0.86)`。

### 2.3 气象与快捷方式
- **WeatherVisual 气象锚点**：图标实体放大至 `46px`，叠加 `82px` 柔和径向暖光外晕；时间/日期/气温排印层级分明。
- **Shortcut Squircle Dock**：54px × 54px 苹果平滑圆角卡片，双层视差悬浮交互（容器上浮 + 图标微缩放）。

### 2.4 细节修复（此前反馈问题已彻底根治）
- **谷歌标题边缘截断修复 (Google Title Clipping Fix)**：
  - 彻底解决了 `line-height: 0.95` 和 `background-clip: text` 导致的 G 顶部与 g 底部切平问题；字盒高度增加内边距，文字饱满完整。
- **3D 翻转白线去除 (Flip Transition Midpoint Edge Removal)**：
  - 彻底移除了 2D 绝对定位的 `.flip-edge` 假反光细线，3D 旋转过渡纯净通透。

### 2.5 最新功能：顶部 Apple 级毛玻璃书签栏 (Bookmarks Bar)
- **Manifest 授权**：已添加官方 `"bookmarks"` 权限。
- **通栏视觉**：`height: 34px`，`backdrop-filter: blur(16px)`，与浏览器原生顶栏无缝契合。
- **Chrome Bookmarks API 真实对接**：自动解析书签栏树结构。
- **文件夹多级悬浮窗**：点击展开半透明 Apple 风格下拉菜单，支持子文件夹与书签递归展示，失焦自动收起。
- **高清 Favicon**：调用 Chrome 官方内部解析服务，支持彩色首字母平滑降级。
- **自适应视口折叠**：超出屏幕宽度的书签自动聚拢入右侧 `»` 更多菜单。
- **设置抽屉开关**：在右侧设置抽屉中提供开关，状态写入 `chrome.storage.sync`（默认开启）。
- **Mock 兜底**：在测试或非扩展环境下自动启用拟真 Mock 数据，不阻断渲染。

---

## 3. 当前卡在哪 / 当前状态 (Current Status & Blockers)

- **当前状态**：**零阻塞 (Zero Blockers)，处于里程碑交付就绪状态**。
- **代码库健康度**：
  - `git status` 干净，所有特性均已提交到 `main` 分支。
  - `npm test`：14 个测试文件，87 个测试用例全部通过（0 失败）。
  - `npm run build`：`tsc --noEmit` 0 错误，Vite 构建 0 警告。
  - `npm run package`：已重新构建并更新 `qipage/qipage.zip`。
- **目前没有卡点**。若继续推进，属于**下一阶段的功能扩展与体验调优**。

---

## 4. 下一步计划建议 (Next Steps & Recommended Backlog)

接手新会话时，可建议用户从以下方向选择推进：

1. **真实环境加载与用户反馈收集**：
   - 指导用户在 Chrome 扩展管理界面 (`chrome://extensions`) 开启「开发者模式」，选择「加载已解压的扩展程序」指向 `qipage/dist`，或者解压 `qipage/qipage.zip` 进行实机体验。
2. **书签栏进阶能力（按需）**：
   - 支持书签快速模糊搜索（如快捷键唤起快速书签过滤弹窗）；
   - 书签项右键菜单（在新标签页打开、在新窗口打开、复制链接）；
   - 书签排序自定义或隐藏特定文件夹。
3. **搜索引擎自定义与扩展**：
   - 当前内置 Google / ChatGPT / Grok / Gemini；
   - 支持用户在设置抽屉中添加自定义搜索引擎（如 Bing, DuckDuckGo, 百度, Perplexity 等）及品牌色。
4. **天气定位增强**：
   - 增强逆地理编码容错与城市手动搜索切换功能（目前依赖 IP/GPS 自动定位）。
5. **打包上架 Chrome Web Store 准备**：
   - 截取 1280x800 高清宣传图、编写多语言描述与隐私权规范（已遵循纯本地存储、无第三方数据上报）。

---

## 5. 踩过的坑与绝不可再犯指南 (Critical Pitfalls & Lessons Learned)

> **⚠️ 警告：以下问题已在开发中深入排查并根治，请务必严格遵守以下原则，切勿在重构或新增功能时再次踩坑！**

### 坑 1：`background-clip: text` 导致的文字上下截断
- **现象**：超大字号渐变文字（如 Google）顶部或底部的圆弧、字母字脚被水平切平。
- **原因**：CSS 的 `background-clip: text` 和 `-webkit-mask-image` 是以元素的 **Border-Box** 为边界裁切的。如果为了布局紧凑设置了很小的 `line-height`（如 0.95）且内边距为 0，字体的 Ascender 和 Descender 会超出容器外直接被切掉。
- **铁律**：大字号渐变艺术字必须：
  1. `line-height` 保持在 `1.15 ~ 1.2` 之间；
  2. 元素显式添加内边距（如 `padding: 0.12em 0.05em`）为字形留足溢出安全区；
  3. 如果使用了渐变蒙版（mask-image），蒙版的透明渐变截止点不要过早开始。

### 坑 2：3D 翻转过渡中叠加 2D 静态假高光线
- **现象**：卡片在做 3D 轴向旋转时，中间出现一条静止不动、很细很假的白色线条。
- **原因**：试图在 3D 翻转容器的 `overlay` 上放置一条绝对定位的 2D `.flip-edge` 竖线。卡片在按 Y 轴空间旋转，而该线条贴在平面的父层，导致视觉脱节。
- **铁律**：3D 拟物翻转过渡中，**绝对不要在外部贴静态 2D 假线**！拟物光影必须依托于真正的 3D 面明暗调控（例如翻转到侧面时赋予 `brightness(0.86)` 压暗、容器阴影变化），由几何透视自然产生立体感。

### 坑 3：BrandHero 舞台高度不固定导致页面布局抖动
- **现象**：切换 Google / ChatGPT / Grok / Gemini 时，下方的 Switcher、搜索框和快捷卡片发生微小的上下跳动。
- **原因**：每个品牌的 Logo 尺寸、文字字形、文字高度不同，如果使用普通流式高度，会导致外层高度发生几像素的变动。
- **铁律**：BrandHero 舞台必须设定绝对固定高度（当前锁定为 `height: 148px; margin-bottom: 14px`），各个品牌的展示项必须通过绝对定位 `position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%)` 水平垂直居中，确保外部边界尺寸恒定为 0 位移。

### 坑 4：Chrome 扩展中获取 Favicon 的跨域与权限问题
- **现象**：直接使用第三方接口抓取 favicon 速度极慢且会被 CSP 或网络环境阻断；直接访问 `chrome.bookmarks` 返回的节点并不包含 favicon URL。
- **原因**：Chrome 对本地书签的 Favicon 有严格的安全隔离机制。
- **铁律**：在 Chrome 扩展中获取 Favicon：
  1. `manifest.json` 必须声明 `"favicon"` 权限；
  2. 图标 URL 必须使用 Chrome 专用格式：  
     `chrome.runtime.getURL('/_favicon/?pageUrl=' + encodeURIComponent(url) + '&size=32')`；
  3. 任何时候都必须在 `<img>` 上监听 `onerror`，并准备好单字母彩色徽章（Chip Fallback）作为平滑兜底，绝对不能出现裂图。

### 坑 5：Vitest 运行环境中的 DOM 依赖
- **现象**：Vitest 默认运行在 Node 环境下，测试 UI 控制器（如 `BookmarksBarController`）时遇到 `document is not defined` 或 Element 类方法缺失。
- **铁律**：无需引入笨重的 jsdom 全局注入，只需在测试文件中编写轻量针对性的 Mock DOM 工厂函数，务必模拟好：
  - `classList`（add, remove, contains, toggle）；
  - `className` 的 setter（设置时自动同步分割为 `classList`）；
  - 能够根据选择器查找子节点的 `querySelector`；
  - `addEventListener` 与事件派发。  
  这样可以确保测试在毫秒级内跑完，且 CI 与本地零额外配置。

### 坑 6：严禁擅自引入重型前端框架
- **铁律**：本项目是极简新标签页，核心指标是 **打开即刻呈现，毫无白屏与卡顿**。严禁擅自引入 React, Vue, Tailwind CLI, Redux 等。所有逻辑以清晰的高内聚 TypeScript Controller 组织，样式统一收敛在 `src/newtab/style.css`。

---

## 6. 交接总结与快速上手指引

当你接手这个会话时，建议你的第一步动作是：
```bash
# 1. 切换到工程目录
cd "qipage"

# 2. 验证所有测试
npm test

# 3. 验证构建完整性
npm run build
```
验证全部绿灯后，向用户简要汇报交接文档已就绪，并询问下一步的具体开发期望即可。
