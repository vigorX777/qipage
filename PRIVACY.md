# 启页 (QiPage) 隐私权政策

**生效日期**：2026 年 12 月 25 日  
**适用范围**：启页 (QiPage) Chrome 浏览器扩展程序

启页（QiPage）是一款本地优先的新标签页自定义与多源 AI 搜索工具。本扩展**没有开发者自建后台服务器**，不收集、不上传、不出售用户的个人身份信息或浏览历史，也不包含任何广告或第三方统计 SDK。

## 一、本地存储的数据

以下数据仅保存在用户本机浏览器的 `chrome.storage`、`localStorage` 或 `IndexedDB` 中，不会发送给开发者：

- 外观与布局配置（主题模式、柔雾/丝绸/纯色背景、动态效果开关、网格行列数等）；
- 用户自定义快捷方式及其离线图标/本地壁纸；
- 最近最多 100 条本机搜索历史；
- 用户手动选择的城市坐标或天气缓存；
- 用户自行填写的和风天气 API Key / Host（仅本机存储，安装包不包含任何默认密钥）。

用户可随时在扩展设置中导出/导入 JSON 备份、删除单个条目，或卸载扩展以清除全部本地数据。

## 二、权限用途说明

- `storage`：保存用户配置、快捷方式、搜索历史与天气缓存。
- `unlimitedStorage`：在本地 `IndexedDB` 存储自定义壁纸与离线图标素材。
- `favicon`：读取浏览器本地缓存的站点图标候选。
- `scripting`：仅在用户主动发起多源 AI 搜索后，向对应 AI 站点（ChatGPT、Grok、Gemini、DeepSeek）页面注入脚本以提交查询并读取回复回显。
- `geolocation`：仅在用户使用天气定位时请求一次地理坐标；用户可随时拒绝并改为手动搜索城市。
- `optional_host_permissions`（`http://*/*`、`https://*/*`）：默认安装不申请全站访问权限；仅在用户编辑快捷方式并点击“获取图标”或授权目标站点时按需请求，用于读取网页 Manifest / 图标链接。

## 三、第三方网络请求（直接由用户浏览器发起）

本扩展仅在对应功能启用时由用户浏览器直接请求以下第三方服务：

1. **天气与地理编码**
   - Open-Meteo（`api.open-meteo.com`、`geocoding-api.open-meteo.com`）：根据城市经纬度查询天气与城市搜索结果。
   - OpenStreetMap Nominatim（`nominatim.openstreetmap.org`）：将用户输入的城市名或经纬度解析为地名。
   - 和风天气（用户自配 `*.qweatherapi.com`）：仅在用户主动切换并填写自有 API Key 与 Host 后使用。
2. **搜索与多源 AI 平台**
   - 用户主动提交查询时，由浏览器在用户自己的登录态下访问 Google（`www.google.com`）、ChatGPT（`chatgpt.com`）、Grok（`grok.com`）、Gemini（`gemini.google.com`）或 DeepSeek（`chat.deepseek.com`）。启页不会将任何查询内容转发给开发者。
3. **站点图标抓取**
   - 仅在用户主动点击“获取图标”并授权后，直接向目标网站请求图标资源。

## 四、Google Chrome 应用商店有限使用声明（Limited Use）

启页对任何从浏览器 API 获取的数据的使用和传输，均严格遵守 [Chrome Web Store Developer Program Policies](https://developer.chrome.com/docs/webstore/program_policies/#limited_use)（包括 Limited Use 有限使用要求）：

- 仅用于提供或改进扩展的单一核心用途（自定义新标签页、多源搜索与天气展示）；
- 不会向第三方出售、出租或转让用户数据；
- 不会用于广告投放、用户画像或信用/贷款评估；
- 不允许人工阅读用户数据（除非获得用户明确同意、排查安全问题或法律要求）。

## 五、联系方式

如对本隐私政策有任何疑问，请通过 GitHub 仓库 Issue 联系：[https://github.com/vigorX777/qipage](https://github.com/vigorX777/qipage)

---

# QiPage Privacy Policy

**Effective Date**: December 25, 2026  
**Scope**: QiPage Chrome Extension

QiPage is a local-first custom new tab and multi-AI search extension. It operates **without any developer-operated backend servers**, contains **no ads or analytics trackers**, and does not collect, sell, or share personal information or browsing history.

## Data Stored Locally

All preferences, shortcuts, offline icons, custom wallpapers, local search history (up to 100 entries), weather cache, and any user-provided QWeather API key/host are stored solely on your device via `chrome.storage`, `localStorage`, or `IndexedDB`. You may delete items individually, export/import backups, or uninstall the extension to erase all local data.

## Permissions

- `storage` / `unlimitedStorage`: Persist user settings, local history, wallpapers, and offline icons.
- `favicon`: Retrieve local browser favicon candidates.
- `scripting`: Only after user-initiated multi-AI search, interact with the selected AI site (ChatGPT, Grok, Gemini, DeepSeek) to submit the query and echo replies back to the new tab workspace.
- `geolocation`: Used only for optional weather location lookup; users may decline and choose a city manually.
- `optional_host_permissions` (`http://*/*`, `https://*/*`): Requested only on demand when you fetch a website icon or authorize a target site; never granted broadly at install time.

## Direct Third-Party Requests

When you use corresponding features, your browser connects directly to:
- Open-Meteo (`api.open-meteo.com`, `geocoding-api.open-meteo.com`) and OpenStreetMap Nominatim (`nominatim.openstreetmap.org`) for weather and geocoding;
- QWeather (`*.qweatherapi.com`) only if you configure your own API key and host;
- Google, ChatGPT, Grok, Gemini, or DeepSeek directly in your own browser session when you submit searches;
- Target websites directly only when you explicitly request icon discovery.

## Limited Use Disclosure

QiPage complies strictly with the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is never sold, used for advertising, or used for creditworthiness/lending determinations.

## Contact

Questions or privacy inquiries: [https://github.com/vigorX777/qipage](https://github.com/vigorX777/qipage)
