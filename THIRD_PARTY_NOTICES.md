# Qi (启) Third-Party Notices

Qi (启) source code is released under the MIT License (see [LICENSE](LICENSE)).
This file lists third-party runtime dependencies, bundled offline icon and weather
icon assets, and the service terms that apply to third-party public APIs.

## 1. Bundled Runtime Dependencies

Versions match `qipage/package-lock.json`. Full license texts are shipped in
`qipage/public/licenses/` and copied into the extension package at `licenses/`.

| Package | Version | License | Repository / Source | Bundled license file |
| --- | --- | --- | --- | --- |
| `react` | 19.3.1 | MIT | https://github.com/facebook/react | `licenses/react-MIT.txt` |
| `react-dom` | 19.3.1 | MIT | https://github.com/facebook/react | `licenses/react-MIT.txt` |
| `scheduler` | 0.28.0 | MIT | https://github.com/facebook/react | `licenses/react-MIT.txt` |
| `@hugeicons/core-free-icons` | 4.4.0 | MIT | https://github.com/hugeicons/hugeicons-react | `licenses/hugeicons-MIT.txt` |
| `@hugeicons/react` | 1.1.10 | MIT | https://github.com/hugeicons/hugeicons-react | `licenses/hugeicons-MIT.txt` |
| `@ui-sdk/core` | 0.1.0-beta.13 | Apache-2.0 | https://www.npmjs.com/package/@ui-sdk/core | `licenses/ui-sdk-APACHE-2.0.txt` |
| `@ui-sdk/react` | 0.1.0-beta.13 | Apache-2.0 | https://www.npmjs.com/package/@ui-sdk/react | `licenses/ui-sdk-APACHE-2.0.txt` |

## 2. Bundled Offline Icon and Weather Icon Assets

These assets are bundled inside the extension package for offline use.

| Asset | Source | License | Bundled license file |
| --- | --- | --- | --- |
| Lucide icons | https://lucide.dev / https://github.com/lucide-icons/lucide | ISC | `icons/lucide-UPSTREAM-LICENSE.txt` |
| Phosphor icons (`ph`) | https://phosphoricons.com / https://github.com/phosphor-icons/core | MIT | `icons/ph-UPSTREAM-LICENSE.txt` |
| Simple Icons | https://simpleicons.org / https://github.com/simple-icons/simple-icons | CC0 1.0 Universal | `icons/simple-icons-UPSTREAM-LICENSE.txt` |
| Flat Color Icons | https://icons8.com/icons/color / https://github.com/icons8/flat-color-icons | MIT or Good Boy License | `icons/flat-color-icons-UPSTREAM-LICENSE.txt` |
| Ant Design icons | https://github.com/ant-design/ant-design-icons | MIT | `icons/LICENSE-Ant-Design.txt` |
| Basmilius Meteocons Weather Icons (472 SVG files in `weather-icons/`) | https://github.com/basmilius/meteocons | MIT (Copyright (c) 2020-2026 Bas Milius) | `licenses/meteocons-MIT.txt` |

The Qi extension icon (`icons/icon.svg` and its PNG sizes) is an original
Qi design with no third-party copyright dependency; see `icons/SOURCE.md`.

## 3. Third-Party Public Weather Service Terms Boundary

Qi (启) source code is licensed under the MIT License, but the built-in default
free weather source **Open-Meteo** is subject to **CC BY 4.0** and its
**non-commercial use** terms. Any commercial deployment or secondary commercial
redistribution must switch to a commercial weather API, or configure a user's own
QWeather (和风天气) API key.

> 启 (Qi) 源代码按 MIT 许可证开源，但内置默认免费气象源 Open-Meteo 受 CC BY 4.0 及非商业使用条款限制；任何商业化部署或二次商用分发，需更换商业气象接口或由用户自行配置和风天气 API Key。

Open-Meteo: https://open-meteo.com/ (terms: https://open-meteo.com/en/terms)

QWeather (optional, user-supplied credentials): https://www.qweather.com/

## 4. Search and AI Platforms

When a user submits a search, the query is handled directly by the user's
browser (default search engine) or by opening the selected third-party site
(ChatGPT, Grok, Gemini, DeepSeek). Those services are governed by their own
terms and privacy policies; Qi (启) does not inject scripts into or scrape replies
from them, and does not forward user queries to the developer.

## 5. Third-Party Trademarks / 第三方商标声明

Google, Microsoft Bing, Baidu (百度), DuckDuckGo, ChatGPT (OpenAI), Grok (xAI),
Gemini (Google), and DeepSeek—along with their respective names, logos, and
trademarks—are the property of their respective owners.

Qi (启) references these names and marks solely to identify the search or AI
entry points explicitly selected by the user. Official search-engine logos are
displayed unmodified without distortion or recoloring, and Qi (启) has no
official affiliation with, sponsorship from, or endorsement by any of these
trademark holders.

By default, every new tab and page refresh displays Qi's own brand mark (`启`).
A third-party official search-engine logo is shown only when the user manually
and temporarily switches the web search engine in the search bar.

> Google、Microsoft Bing、百度（Baidu）、DuckDuckGo 以及 ChatGPT（OpenAI）、Grok（xAI）、Gemini（Google）、DeepSeek 等名称、徽标与商标均归各自权利人所有。启 (Qi) 仅在用户主动选择对应搜索或 AI 入口时用于指代识别，不篡改、不变形、不重新配色官方搜索引擎 Logo，且与上述任何商标权利人之间不存在官方合作、赞助或背书关系。默认新标签页与刷新后始终展示「启」自有标识，仅当用户手动临时切换常规搜索引擎时展示对应官方标识。
