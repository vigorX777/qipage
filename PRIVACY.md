# 启 (Qi) 隐私权政策

**生效日期**：2026 年 12 月 31 日  
**适用范围**：启 (Qi) Chrome 浏览器扩展程序（v3.3.0）

启 (Qi) 是一款本地优先的新标签页自定义与多源 AI 搜索工具。本扩展**没有开发者自建后台服务器**，不收集、不上传、不出售用户的个人身份信息或浏览历史，也不包含任何广告或第三方统计 SDK。

## 一、本地存储的数据

以下数据仅保存在用户本机浏览器的 `chrome.storage`、`localStorage` 或 `IndexedDB` 中，不会发送给开发者：

- 外观与布局配置（主题模式、柔雾/丝绸/纯色背景、动态效果开关、网格行列数等）；
- 用户自定义快捷方式及其离线图标/本地壁纸；
- 最近最多 100 条本机搜索历史；
- 用户手动选择的城市坐标或天气缓存；
- 用户自行填写的和风天气 API Key / Host（仅本机存储，安装包不包含任何默认密钥）。

用户可随时在扩展设置中导出/导入 JSON 备份、删除单个条目，或卸载扩展以清除全部本地数据。

**本地备份说明**：扩展导出的 JSON 备份默认**不包含**和风天气 API Key、本地壁纸与搜索历史。

## 二、权限用途说明

- `storage` / `unlimitedStorage`：保存偏好、快捷方式、离线图标、壁纸、最近 100 条本机搜索历史与天气缓存。
- `favicon`：读取浏览器本地缓存站点图标。
- `search`：调用 Chrome Search API，使用用户当前设置的默认搜索引擎进行网页搜索。
- `geolocation`：仅在用户主动点击「定位」按钮时请求一次地理坐标用于天气查询；首次安装不自动请求，用户可随时拒绝或改为手动选城。
- `optional_host_permissions`（`http://*/*`、`https://*/*`）：默认不申请，仅在用户编辑快捷方式并点击「获取图标」时按需向目标站点请求。

本扩展不申请 `scripting` 权限，不向任何第三方站点注入脚本，也不读取或抓取第三方页面回复。

## 三、第三方网络请求（直接由用户浏览器发起）

本扩展仅在对应功能启用时由用户浏览器直接请求以下第三方服务：

1. **天气与城市搜索**
   - Open-Meteo（`api.open-meteo.com`、`geocoding-api.open-meteo.com`）：仅在用户选城或点击定位启用天气后，根据城市经纬度查询天气与城市搜索结果。
   - 和风天气（用户可选自配的 `*.qweatherapi.com`）：仅在用户主动切换并填写自有 API Key 与 Host 后使用。
2. **搜索与 AI 平台**
   - 默认网页搜索每次新开标签页默认通过 `chrome.search` 交给用户浏览器当前默认搜索引擎处理。
   - 若用户在搜索框内手动临时切换为 Google（`www.google.com`）、必应（`www.bing.com`）、百度（`www.baidu.com`）或 DuckDuckGo（`duckduckgo.com`），浏览器将直接打开对应搜索引擎的结果页，不修改浏览器默认搜索引擎设置。
   - AI 快捷入口（ChatGPT / Grok / Gemini / DeepSeek）支持在设置中自由开关与勾选，仅在新标签页打开对应官网（部分平台附带查询参数，或将查询词复制到剪贴板便于用户粘贴）；不注入脚本、不抓取回复，也不经开发者中转。
3. **站点图标抓取**
   - 仅在用户主动点击「获取图标」并授权后，直接向目标网站请求图标资源。

## 四、Google Chrome 应用商店有限使用声明（Limited Use）

启 (Qi) 对任何从浏览器 API 获取的数据的使用和传输，均严格遵守 [Chrome Web Store Developer Program Policies](https://developer.chrome.com/docs/webstore/program_policies/#limited_use)（包括 Limited Use 有限使用要求）：

- 仅用于提供或改进扩展的单一核心用途（自定义新标签页、多源搜索与天气展示）；
- 不会向第三方出售、出租或转让用户数据；
- 不会用于广告投放、用户画像或信用/贷款评估；
- 不允许人工阅读用户数据（除非获得用户明确同意、排查安全问题或法律要求）。

## 五、联系方式

如对本隐私政策有任何疑问，请通过 GitHub 仓库 Issue 联系：[https://github.com/vigorX777/qipage](https://github.com/vigorX777/qipage)

---

# Qi Privacy Policy

**Effective Date**: December 31, 2026  
**Scope**: Qi Chrome Extension (v3.3.0)

Qi is a local-first custom new tab and multi-AI search extension. It operates **without any developer-operated backend servers**, contains **no ads or analytics trackers**, and does not collect, sell, or share personal information or browsing history.

## Data Stored Locally

All preferences, shortcuts, offline icons, custom wallpapers, local search history (up to 100 entries), weather cache, and any user-provided QWeather API key/host are stored solely on your device via `chrome.storage`, `localStorage`, or `IndexedDB`. You may delete items individually, export/import backups, or uninstall the extension to erase all local data.

**Local backup note**: JSON backups exported by the extension do **not** include the QWeather API key, local wallpapers, or search history by default.

## Permissions

- `storage` / `unlimitedStorage`: Persist preferences, shortcuts, offline icons, wallpapers, local search history (up to 100 entries), and weather cache.
- `favicon`: Read locally cached site icons from the browser.
- `search`: Call the Chrome Search API to run web searches using the user's currently configured default search engine.
- `geolocation`: Requested once only when the user actively clicks the "Locate" button, to obtain coordinates for weather lookup; never requested automatically on first install, and the user may decline at any time or select a city manually.
- `optional_host_permissions` (`http://*/*`, `https://*/*`): Never requested by default; requested on demand only when the user edits a shortcut and clicks "Get Icon" to fetch from the target site.

Qi does not request the `scripting` permission, does not inject scripts into any third-party site, and does not read or scrape replies from third-party pages.

## Direct Third-Party Requests

When you use corresponding features, your browser connects directly to:
- Open-Meteo (`api.open-meteo.com`, `geocoding-api.open-meteo.com`) for weather and city search only after you select a city or click Locate to enable weather;
- QWeather (`*.qweatherapi.com`) only if you configure your own API key and host;
- Your browser's configured default search engine via `chrome.search` on each new tab by default for web searches;
- Google (`www.google.com`), Bing (`www.bing.com`), Baidu (`www.baidu.com`), or DuckDuckGo (`duckduckgo.com`) result pages directly if you manually and temporarily switch the engine in the search bar; this never changes your browser's default search engine settings;
- ChatGPT, Grok, Gemini, or DeepSeek official sites in a new tab when you click them (some platforms may include query parameters or copy the query to your clipboard for pasting); these AI shortcuts can be freely enabled and individually checked in settings; no scripts are injected, no replies are scraped, and nothing is forwarded to or relayed through the developer;
- Target websites directly only when you explicitly click "Get Icon" and grant permission.

## Limited Use Disclosure

Qi complies strictly with the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is never sold, used for advertising, or used for creditworthiness/lending determinations.

## Contact

Questions or privacy inquiries: [https://github.com/vigorX777/qipage](https://github.com/vigorX777/qipage)
