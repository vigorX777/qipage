# 启页 (qipage) - Chrome 自定义主页扩展

个人专属的 Chrome 扩展，基于 Manifest V3 + TypeScript + Vite + 原生 HTML/CSS 构建，集中提供搜索、网站快捷方式与主题背景设置。

## 当前版本

当前工程版本为 **`v3.0.1`**，完整演进与视觉/交互验收记录见 [CHANGELOG.md](CHANGELOG.md)；早期基线规格归档于 [docs/v1.1/优化规格.md](docs/v1.1/优化规格.md)。

## 项目特点

1. **新标签页与多引擎工作区**：接管新标签页，支持 Google、ChatGPT、Grok、Gemini、DeepSeek 单引擎搜索与多引擎并发分发，具备自定义快捷键（含两步组合键）；连体双 S-Curve 液态玻璃切换器配多行自适应弹性输入框（IME 组字保护）、本机最近 100 条搜索历史（含引擎小图标与 `↑/↓` 键盘导航）。多引擎回复在后台自动注入提交并增量回显至统一结果工作区，支持 Markdown 代码块语言栏一键复制、按发起标签页隔离与「查看原页」。
2. **多源高清图标发现与离线图标库**：内置主流站点高清透明矢量图标（深色无自定义底色时纯黑矢量自动反白提亮）；编辑快捷方式点击“获取图标”可按站点按需授权抓取网页 Manifest、结构化品牌 Logo 与 CDN 候选；内置 **15,705** 个离线图标／样式（Lucide、Phosphor、Icons8 彩色、Simple Icons、Ant Design），支持中英文检索与颜色/底色自定义，选定后离线保存于本机。
3. **响应式网格与跨页排序**：图标大小、圆角、每页行列数可调，窄窗口自动减列；支持直接拖拽排序、拖至翻页按钮停留 600ms 跨页移动，以及完整键盘拖拽排序（空格选中、方向键移动、空格确认、Esc 取消）。
4. **丝绸明暗背景与全站液态玻璃外观**：支持浅色、深色及跟随系统，内置 **7 套柔和丝绸多色标明暗渐变预设**、纯色及 IndexedDB 本地原图/缩略图双阶段背景加载；HTML 头部先同步读取外观缓存与系统 `Canvas` 画板色缓解首屏闪烁。设置抽屉、天气与编辑弹窗统一液态毛玻璃视觉体系。
5. **开放式动态天气与简洁设置**：开放式 116px 动态 SVG 天气与时钟布局，默认接入 Open-Meteo，可选在高级设置中本机填写和风天气 Key 与 Host（构建包不含默认凭据）。412px 设置侧栏聚合外观、快捷入口与天气，右上角“＋”添加快捷方式。

## 项目结构

```text
.
├── CHANGELOG.md              # 语义化版本变更日志（当前至 v3.0.1）
├── docs/v1.1/                # 早期规格与视觉参考
├── README.md                 # 项目说明文档
└── qipage/                   # 扩展源码、单元测试与浏览器回归脚本
```

## 安装与使用

1. 安装依赖并构建：
   ```bash
   cd qipage
   npm install
   npm run build
   ```
2. 在 Chrome 中加载扩展：
   - 打开 Chrome，在地址栏输入 `chrome://extensions/` 回车。
   - 开启右上角的“开发者模式”。
   - 点击“加载已解压的扩展程序”，选择 `qipage/dist` 目录。
3. 打开新标签页，即可体验启页！

已有安装：重新构建后，在 Chrome 扩展管理页点击启页的“重新加载”，再打开新标签页。构建不会自动更新已打开的页面。

Chrome 自带页脚可在“自定义 Chrome → 页脚”关闭（当前用户浏览器已关闭）；这是浏览器设置，扩展无法跨用户强制隐藏。扩展接管前的原生画面不受页面 CSS 控制，尤其在 Chrome 浅色外观与启页深色模式并存时，不承诺完全消除原生开页瞬间的白闪。需要减少底色差异时，选择“设置 → 外观 → 自动外观”，背景选“默认”；该模式会跟随明暗，保留自定义颜色供切回使用。Canvas 是网页默认画板，不是读取 Chrome 工具栏主题色。

扩展与新标签页图标为启页 v3.0 原创绘制的无框「四境折光」液态玻璃四瓣星芒矢量图标（`qipage/public/icons/icon.svg` 及 16/32/48/128px PNG），随构建分发。

启动页：Chrome 设置 → 启动时 → 打开新标签页。主页按钮：Chrome 设置 → 外观 → 显示主页按钮 → 新标签页。

## 图标访问权限

扩展声明 HTTP/HTTPS 网站的**可选**权限，安装时不申请全部网站访问。点击“获取图标”只申请对应网站；网页声明的其他图标域名另行点击授权。拒绝后仍可使用 Chrome favicon 或本地上传。图标请求不携带网站登录凭据，不接入 Google 图标代理，不执行远程脚本。网站拒绝读取或发生无法读取的重定向时，候选可能不完整。

## 开发与验证

在 `qipage` 目录执行：

```bash
npm test
npm run build
python3 tests/browser/smoke.py
```

浏览器测试使用隔离的真实 MV3 扩展环境，需要 Python Playwright、Pillow 和已安装的 Chromium。可通过 `QIPAGE_CHROMIUM` 指定 Chromium 可执行文件。图标候选测试使用本地网站/CDN；浏览器原生授权弹窗不由该测试模拟点击。

调试使用 `npm run dev`（watch build，不提供 HTTP 服务），在 ego 或 Chrome 加载 `qipage/dist` 后重载扩展并新开页。品牌大小、重叠、渐隐和玻璃材质参数集中在 `style.css` 的品牌背景及连体液态玻璃段落。

按改动范围选择补充检查：搜索分发使用 `tests/browser/distribution_regression.py`，后台 AI 页的启动前活跃桥接与自动提交／回显使用 `tests/browser/background_activity_regression.py`（所有站点请求均由本地模拟页拦截），统一结果工作区使用 `tests/browser/result_workspace_regression.py`，搜索交互、翻转与快捷键录入使用 `tests/browser/interaction_regression.py`，品牌视觉和响应式使用 `tests/browser/visual_regression.py`；首屏、细节和图标专项脚本只在对应功能变化时运行，不作为每轮固定流程。

本地打包使用 `npm run package`，生成 `qipage/qipage.zip`；正式版本升级与发布条件以 [优化规格](docs/v1.1/优化规格.md) 为准。
