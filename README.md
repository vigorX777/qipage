# 启页 (qipage) - Chrome 自定义主页扩展

个人专属的 Chrome 扩展，基于 Manifest V3 + TypeScript + Vite + 原生 HTML/CSS 构建，集中提供搜索、网站快捷方式与主题背景设置。

## 当前协作入口

- [优化规格](docs/v1.1/优化规格.md)：已确认的 v1.1 规则。
- [迭代台账](docs/v1.1/迭代台账.md)：当前状态与验收入口。
- [Gemini 首轮任务](docs/v1.1/records/R01-Gemini任务.md)：补齐基线并实现 Google 浅色样板。

## 项目特点

1. **新标签页与搜索**：接管新标签页，提供 Google、ChatGPT、Grok、Gemini 搜索；保留中文输入法处理与 AI 自动发送。
2. **官方图标选择**：编辑快捷方式时点击“获取图标”，按网站授权，读取网页及 Manifest 声明、结构化品牌 Logo、磁贴图标、页面 Logo 及常见高清路径，补充离线品牌匹配；支持 CDN 候选、高清预览、多图选择与本地上传；“图标库”提供 15,705 个可选图标／样式，包含 Lucide、Phosphor（常规、纤细、轻量、粗线、实心、双色）、Icons8 彩色、Simple Icons 品牌、Ant Design；支持中文／英文搜索、颜色自定义与离线使用。选定图标保存到本机，重开无需重新获取。
3. **布局与排序**：图标大小、圆角、每页行列数可调整；每行按实际图标数量居中，超出后分页，窄窗口自动减列。直接拖拽图标排序，拖至翻页按钮停留 600ms 可跨页移动；键盘使用空格选中、方向键移动、空格确认、Esc 取消。
4. **主题与背景**：深浅主题及跟随系统；纯色、渐变分别记住深浅配置，图片主题切换保留原图。HTML 头部使用浏览器 Canvas 默认画板，再同步读取外观缓存；“浏览器默认”背景保持 Canvas 并跟随浏览器提供的明暗偏好，图片先显示本地缩略预览，再替换为解码完成的原图。
5. **简洁设置**：添加快捷方式位于右上角“＋”；只显示设置控件和必要状态，浏览器启动页／主页按钮的配置路径保留在本文档中。

## 项目结构

```text
.
├── 启页-开发计划.md          # 详细开发计划与技术设计
├── 验收记录.md               # 核心链路与各阶段实测验收记录
├── README.md                 # 项目说明文档
└── qipage/                   # 扩展源码目录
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

Chrome 自带页脚可在“自定义 Chrome → 页脚”关闭（当前用户浏览器已关闭）；这是浏览器设置，扩展无法跨用户强制隐藏。扩展接管前的原生画面不受页面 CSS 控制，尤其在 Chrome 浅色外观与启页深色模式并存时，不承诺完全消除原生开页瞬间的白闪。需要减少底色差异时，选择“设置 → 背景风格 → 浏览器默认”；该模式会跟随明暗，保留自定义颜色供切回使用。Canvas 是网页默认画板，不是读取 Chrome 工具栏主题色。

扩展图标使用 iconfont Ant Design 官方集合的 `compass-fill`（ID 4936503）。来源与 MIT 授权保存在 `qipage/public/icons/`，随构建分发。

启动页：Chrome 设置 → 启动时 → 打开新标签页。主页按钮：Chrome 设置 → 外观 → 显示主页按钮 → 新标签页。

## 图标访问权限

扩展声明 HTTP/HTTPS 网站的**可选**权限，安装时不申请全部网站访问。点击“获取图标”只申请对应网站；网页声明的其他图标域名另行点击授权。拒绝后仍可使用 Chrome favicon 或本地上传。图标请求不携带网站登录凭据，不接入 Google 图标代理，不执行远程脚本。网站拒绝读取或发生无法读取的重定向时，候选可能不完整。

## 开发与验证

在 `qipage` 目录执行：

```bash
npm test
npm run build
python3 tests/browser/smoke.py
python3 tests/browser/first_paint.py
python3 tests/browser/refinements.py
python3 tests/browser/icon_styles.py
```

浏览器测试使用隔离的真实 MV3 扩展环境，需要 Python Playwright、Pillow 和已安装的 Chromium。可通过 `QIPAGE_CHROMIUM` 指定 Chromium 可执行文件。图标候选测试使用本地网站/CDN；浏览器原生授权弹窗不由该测试模拟点击。结果与截图输出到 `qipage/artifacts/browser/`，验收边界见 `验收记录.md`。
