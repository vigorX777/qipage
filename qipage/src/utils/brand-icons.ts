import type { IconCandidate } from './icon-discovery';
import { loadCatalog, catalogDataUrl } from './icon-catalog';
import { getFaviconUrl } from './favicon';

export interface BrandConfig {
  displayName: string;
  iconKey?: string;
  color?: string;
  customSvg?: string;
  matchPatterns: (string | RegExp)[];
}

// 国内外知名品牌配置表（涵盖主流国内平台与国际大牌）
export const BRAND_CONFIGS: BrandConfig[] = [
  // --- 国内主流平台 ---
  {
    displayName: '哔哩哔哩 · Bilibili',
    iconKey: 'bilibili',
    color: '#00A1D6',
    matchPatterns: ['bilibili.com', 'b23.tv', /bilibili/i, /哔哩哔哩/i, /b站/i]
  },
  {
    displayName: '知乎 · Zhihu',
    iconKey: 'zhihu',
    color: '#0084FF',
    matchPatterns: ['zhihu.com', 'zhimg.com', /zhihu/i, /知乎/i]
  },
  {
    displayName: '新浪微博 · Weibo',
    iconKey: 'sinaweibo',
    color: '#E6162D',
    matchPatterns: ['weibo.com', 'weibo.cn', 't.cn', /weibo/i, /微博/i]
  },
  {
    displayName: '微信 · WeChat',
    iconKey: 'wechat',
    color: '#07C160',
    matchPatterns: ['weixin.qq.com', 'wechat.com', 'wx.qq.com', /wechat/i, /微信/i]
  },
  {
    displayName: '腾讯 QQ',
    iconKey: 'qq',
    color: '#12B7F5',
    matchPatterns: ['qq.com', 'im.qq.com', /tencent.*qq/i, /\bqq\b/i]
  },
  {
    displayName: '淘宝 · Taobao',
    iconKey: 'taobao',
    color: '#FF5000',
    matchPatterns: ['taobao.com', /taobao/i, /淘宝/i]
  },
  {
    displayName: '天猫 · Tmall',
    iconKey: 'taobao',
    color: '#FF0036',
    matchPatterns: ['tmall.com', /tmall/i, /天猫/i]
  },
  {
    displayName: '支付宝 · Alipay',
    iconKey: 'alipay',
    color: '#1677FF',
    matchPatterns: ['alipay.com', /alipay/i, /支付宝/i]
  },
  {
    displayName: '百度 · Baidu',
    iconKey: 'baidu',
    color: '#2932E1',
    matchPatterns: ['baidu.com', /baidu/i, /百度/i]
  },
  {
    displayName: '京东 · JD',
    color: '#E1251B',
    customSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="220" fill="#e1251b"/><path fill="#ffffff" d="M360 380c-44 0-80 36-80 80s36 80 80 80 80-36 80-80-36-80-80-80zm304 0c-44 0-80 36-80 80s36 80 80 80 80-36 80-80-36-80-80-80zM512 680c-90 0-165-55-190-130h380c-25 75-100 130-190 130z"/></svg>`,
    matchPatterns: ['jd.com', 'jd.hk', 'joybuy.com', /jd\.com/i, /京东/i]
  },
  {
    displayName: '抖音 · Douyin',
    iconKey: 'tiktok',
    color: '#000000',
    matchPatterns: ['douyin.com', 'iesdouyin.com', /douyin/i, /抖音/i]
  },
  {
    displayName: '小红书 · RED',
    iconKey: 'xiaohongshu',
    color: '#FE2C55',
    matchPatterns: ['xiaohongshu.com', 'xhslink.com', /xiaohongshu/i, /小红书/i]
  },
  {
    displayName: '稀土掘金 · Juejin',
    iconKey: 'juejin',
    color: '#1E80FF',
    matchPatterns: ['juejin.cn', /juejin/i, /掘金/i]
  },
  {
    displayName: '豆瓣 · Douban',
    iconKey: 'douban',
    color: '#007722',
    matchPatterns: ['douban.com', /douban/i, /豆瓣/i]
  },
  {
    displayName: '网易云音乐 · 163 Music',
    iconKey: 'neteasecloudmusic',
    color: '#C20C0C',
    matchPatterns: ['music.163.com', '163.com', /netease.*music/i, /网易云/i]
  },
  {
    displayName: '少数派 · SSPAI',
    color: '#D71A1B',
    customSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="220" fill="#d71a1b"/><path fill="#ffffff" d="M350 260h190c115 0 190 75 190 175s-75 175-190 175H445v154h-95V260zm95 260h95c65 0 100-38 100-95s-35-95-100-95h-95v190z"/></svg>`,
    matchPatterns: ['sspai.com', /sspai/i, /少数派/i]
  },
  {
    displayName: 'V2EX',
    iconKey: 'v2ex',
    color: '#333344',
    matchPatterns: ['v2ex.com', /v2ex/i]
  },
  {
    displayName: '飞书 · Feishu / Lark',
    color: '#00D6B9',
    customSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="220" fill="#00d6b9"/><path fill="#ffffff" d="M260 720l220-420c15-28 55-28 70 0l220 420c15 28-5 60-35 60H295c-30 0-50-32-35-60z"/></svg>`,
    matchPatterns: ['feishu.cn', 'larksuite.com', /feishu/i, /飞书/i, /lark/i]
  },
  {
    displayName: '钉钉 · DingTalk',
    color: '#007FFF',
    customSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="220" fill="#007fff"/><path fill="#ffffff" d="M720 310L420 540l160 40-260 170 80-190-140-35z"/></svg>`,
    matchPatterns: ['dingtalk.com', /dingtalk/i, /钉钉/i]
  },
  {
    displayName: '语雀 · Yuque',
    color: '#25B864',
    customSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="220" fill="#25b864"/><path fill="#ffffff" d="M512 280c-130 0-235 90-235 200 0 65 37 122 95 160l-30 110 115-60c18 3 36 5 55 5 130 0 235-90 235-200S642 280 512 280z"/></svg>`,
    matchPatterns: ['yuque.com', /yuque/i, /语雀/i]
  },
  {
    displayName: 'CSDN',
    iconKey: 'csdn',
    color: '#FC5531',
    matchPatterns: ['csdn.net', /csdn/i]
  },
  {
    displayName: 'Gitee · 码云',
    iconKey: 'gitee',
    color: '#C71D23',
    matchPatterns: ['gitee.com', /gitee/i, /码云/i]
  },
  {
    displayName: '阿里云 · Alibaba Cloud',
    iconKey: 'alibabacloud',
    color: '#FF6A00',
    matchPatterns: ['aliyun.com', 'alibabacloud.com', /aliyun/i, /阿里云/i]
  },
  {
    displayName: '酷安 · Coolapk',
    color: '#11B063',
    customSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="220" fill="#11b063"/><circle cx="420" cy="512" r="80" fill="#ffffff"/><circle cx="604" cy="512" r="80" fill="#ffffff"/><path fill="#ffffff" d="M512 670c-80 0-140-40-140-40s40 80 140 80 140-80 140-80-60 40-140 40z"/></svg>`,
    matchPatterns: ['coolapk.com', /coolapk/i, /酷安/i]
  },
  {
    displayName: '爱奇艺 · iQiyi',
    color: '#00C234',
    customSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="220" fill="#00c234"/><circle cx="512" cy="512" r="220" fill="none" stroke="#ffffff" stroke-width="64"/><polygon points="460,412 620,512 460,612" fill="#ffffff"/></svg>`,
    matchPatterns: ['iqiyi.com', /iqiyi/i, /爱奇艺/i]
  },
  {
    displayName: '优酷 · Youku',
    color: '#1482F0',
    customSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="220" fill="#1482f0"/><circle cx="412" cy="512" r="140" fill="#ffffff"/><circle cx="612" cy="512" r="140" fill="#ff2d55"/></svg>`,
    matchPatterns: ['youku.com', /youku/i, /优酷/i]
  },

  // --- 国际知名品牌 ---
  {
    displayName: 'OpenAI · ChatGPT',
    iconKey: 'openai',
    color: '#10A37F',
    matchPatterns: ['chatgpt.com', 'openai.com', /chatgpt/i, /openai/i]
  },
  {
    displayName: 'xAI · Grok',
    color: '#000000',
    customSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none"><rect width="512" height="512" rx="115" fill="#000000"/><path d="M210.484 312.759L343.465 210.383C349.984 205.364 359.302 207.322 362.408 215.117C378.758 256.231 371.454 305.64 338.925 339.563C306.397 373.487 261.137 380.927 219.768 363.983L174.577 385.803C239.394 432.008 318.104 420.581 367.289 369.251C406.303 328.564 418.386 273.104 407.088 223.091L407.19 223.198C390.807 149.726 411.218 120.359 453.03 60.3072C454.02 58.8833 455.01 57.4595 456 56L400.978 113.382V113.204L210.45 312.794" fill="#ffffff"/><path d="M183.042 337.641C136.519 291.294 144.54 219.567 184.236 178.203C213.59 147.59 261.683 135.096 303.666 153.464L348.755 131.75C340.632 125.627 330.221 119.042 318.275 114.414C264.277 91.2407 199.63 102.774 155.735 148.516C113.513 192.549 100.236 260.254 123.036 318.027C140.069 361.206 112.148 391.748 84.0229 422.575C74.0561 433.503 64.0553 444.431 56 456L183.007 337.677" fill="#ffffff"/></svg>`,
    matchPatterns: ['grok.com', 'x.ai', /grok/i]
  },
  {
    displayName: 'Anthropic · Claude',
    iconKey: 'claude',
    color: '#D97706',
    matchPatterns: ['claude.ai', 'anthropic.com', /claude/i, /anthropic/i]
  },
  {
    displayName: 'Google Gemini',
    iconKey: 'googlegemini',
    color: '#1A73E8',
    matchPatterns: ['gemini.google.com', /gemini/i]
  },
  {
    displayName: 'DeepSeek · 深度求索',
    iconKey: 'deepseek',
    color: '#1E56A0',
    matchPatterns: ['deepseek.com', /deepseek/i, /深度求索/i]
  },
  {
    displayName: 'GitHub',
    iconKey: 'github',
    color: '#24292E',
    matchPatterns: ['github.com', /github/i]
  },
  {
    displayName: 'GitLab',
    iconKey: 'gitlab',
    color: '#FC6D26',
    matchPatterns: ['gitlab.com', /gitlab/i]
  },
  {
    displayName: 'X / Twitter',
    iconKey: 'x',
    color: '#000000',
    matchPatterns: ['x.com', 'twitter.com', /\bx\.com\b/i, /twitter/i]
  },
  {
    displayName: 'Google',
    iconKey: 'google',
    color: '#4285F4',
    matchPatterns: ['google.com', 'google.cn', /google/i, /谷歌/i]
  },
  {
    displayName: 'YouTube',
    iconKey: 'youtube',
    color: '#FF0000',
    matchPatterns: ['youtube.com', 'youtu.be', /youtube/i, /油管/i]
  },
  {
    displayName: 'Notion',
    iconKey: 'notion',
    color: '#000000',
    matchPatterns: ['notion.so', 'notion.site', /notion/i]
  },
  {
    displayName: 'Figma',
    iconKey: 'figma',
    color: '#F24E1E',
    matchPatterns: ['figma.com', /figma/i]
  },
  {
    displayName: 'Apple',
    iconKey: 'apple',
    color: '#000000',
    matchPatterns: ['apple.com', 'apple.com.cn', /apple/i, /苹果/i]
  },
  {
    displayName: 'Microsoft',
    iconKey: 'microsoft',
    color: '#00A4EF',
    matchPatterns: ['microsoft.com', /microsoft/i, /微软/i]
  },
  {
    displayName: 'Microsoft Bing',
    iconKey: 'microsoftbing',
    color: '#008373',
    matchPatterns: ['bing.com', /bing/i, /必应/i]
  },
  {
    displayName: 'Spotify',
    iconKey: 'spotify',
    color: '#1ED760',
    matchPatterns: ['spotify.com', /spotify/i]
  },
  {
    displayName: 'Netflix',
    iconKey: 'netflix',
    color: '#E50914',
    matchPatterns: ['netflix.com', /netflix/i, /奈飞/i, /网飞/i]
  },
  {
    displayName: 'Reddit',
    iconKey: 'reddit',
    color: '#FF4500',
    matchPatterns: ['reddit.com', /reddit/i]
  },
  {
    displayName: 'Discord',
    iconKey: 'discord',
    color: '#5865F2',
    matchPatterns: ['discord.com', 'discord.gg', /discord/i]
  },
  {
    displayName: 'Telegram',
    iconKey: 'telegram',
    color: '#26A5E4',
    matchPatterns: ['t.me', 'telegram.org', /telegram/i, /电报/i]
  },
  {
    displayName: 'Steam',
    iconKey: 'steam',
    color: '#171A21',
    matchPatterns: ['steampowered.com', 'steamcommunity.com', /steam/i]
  },
  {
    displayName: 'Docker',
    iconKey: 'docker',
    color: '#2496ED',
    matchPatterns: ['docker.com', 'hub.docker.com', /docker/i]
  },
  {
    displayName: 'Vercel',
    iconKey: 'vercel',
    color: '#000000',
    matchPatterns: ['vercel.com', 'vercel.app', /vercel/i]
  },
  {
    displayName: 'Hugging Face',
    iconKey: 'huggingface',
    color: '#FFD21E',
    matchPatterns: ['huggingface.co', /huggingface/i]
  },
  {
    displayName: 'Stack Overflow',
    iconKey: 'stackoverflow',
    color: '#F58025',
    matchPatterns: ['stackoverflow.com', /stackoverflow/i]
  },
  {
    displayName: 'Wikipedia · 维基百科',
    iconKey: 'wikipedia',
    color: '#000000',
    matchPatterns: ['wikipedia.org', /wikipedia/i, /维基/i]
  },
  {
    displayName: 'Medium',
    iconKey: 'medium',
    color: '#000000',
    matchPatterns: ['medium.com', /medium/i]
  },
  {
    displayName: 'LinkedIn · 领英',
    iconKey: 'linkedin',
    color: '#0A66C2',
    matchPatterns: ['linkedin.com', /linkedin/i, /领英/i]
  },
  {
    displayName: 'Instagram',
    iconKey: 'instagram',
    color: '#E4405F',
    matchPatterns: ['instagram.com', /instagram/i]
  },
  {
    displayName: 'Twitch',
    iconKey: 'twitch',
    color: '#9146FF',
    matchPatterns: ['twitch.tv', /twitch/i]
  }
];

function svgToDataUrl(svgString: string): string {
  if (typeof btoa === 'function') {
    try {
      return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgString)))}`;
    } catch {
      return `data:image/svg+xml;utf8,${encodeURIComponent(svgString)}`;
    }
  }
  return `data:image/svg+xml;utf8,${encodeURIComponent(svgString)}`;
}

export interface BuiltinShortcutIcon {
  dataUrl: string;
  /** 纯深色单色透明矢量图标：在深色主题且未指定自定义底色时自动反白提亮。 */
  monochromeDark?: boolean;
}

interface BuiltinShortcutSpec {
  hosts: string[];
  svg: string;
  monochromeDark?: boolean;
}

const BUILTIN_SHORTCUT_SPECS: BuiltinShortcutSpec[] = [
  {
    hosts: ['google.com', 'google.cn', 'google.com.hk'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg>`
  },
  {
    hosts: ['github.com'],
    monochromeDark: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#181717" d="M12 .297c-6.63 0-12 5.373-12 12c0 5.303 3.438 9.8 8.205 11.385c.6.113.82-.258.82-.577c0-.285-.01-1.04-.015-2.04c-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729c1.205.084 1.838 1.236 1.838 1.236c1.07 1.835 2.809 1.305 3.495.998c.108-.776.417-1.305.76-1.605c-2.665-.3-5.466-1.332-5.466-5.93c0-1.31.465-2.38 1.235-3.22c-.135-.303-.54-1.523.105-3.176c0 0 1.005-.322 3.3 1.23c.96-.267 1.98-.399 3-.405c1.02.006 2.04.138 3 .405c2.28-1.552 3.285-1.23 3.285-1.23c.645 1.653.24 2.873.12 3.176c.765.84 1.23 1.91 1.23 3.22c0 4.61-2.805 5.625-5.475 5.92c.42.36.81 1.096.81 2.22c0 1.606-.015 2.896-.015 3.286c0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>`
  },
  {
    hosts: ['bilibili.com', 'b23.tv'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#00A1D6" d="M17.813 4.653h.854q2.266.08 3.773 1.574Q23.946 7.72 24 9.987v7.36q-.054 2.266-1.56 3.773c-1.506 1.507-2.262 1.524-3.773 1.56H5.333q-2.266-.054-3.773-1.56C.053 19.614.036 18.858 0 17.347v-7.36q.054-2.267 1.56-3.76t3.773-1.574h.774l-1.174-1.12a1.23 1.23 0 0 1-.373-.906q0-.534.373-.907l.027-.027q.4-.373.92-.373t.92.373L9.653 4.44q.107.106.187.213h4.267a.8.8 0 0 1 .16-.213l2.853-2.747q.4-.373.92-.373c.347 0 .662.151.929.4s.391.551.391.907q0 .532-.373.906zM5.333 7.24q-1.12.027-1.88.773q-.76.748-.786 1.894v7.52q.026 1.146.786 1.893t1.88.773h13.334q1.12-.026 1.88-.773t.786-1.893v-7.52q-.026-1.147-.786-1.894t-1.88-.773zM8 11.107q.56 0 .933.373q.375.374.4.96v1.173q-.025.586-.4.96q-.373.375-.933.374c-.56-.001-.684-.125-.933-.374q-.375-.373-.4-.96V12.44q0-.56.386-.947q.387-.386.947-.386m8 0q.56 0 .933.373q.375.374.4.96v1.173q-.025.586-.4.96q-.373.375-.933.374c-.56-.001-.684-.125-.933-.374q-.375-.373-.4-.96V12.44q.025-.586.4-.96q.373-.373.933-.373"/></svg>`
  },
  {
    hosts: ['v2ex.com'],
    monochromeDark: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#1e2430" d="M.671 1.933h13.821a1.34 1.34 0 0 1 .98.425l8.166 8.725a1.34 1.34 0 0 1 0 1.834l-8.166 8.724a1.34 1.34 0 0 1-.98.426H.673A.67.67 0 0 1 0 21.395v-6.878h13.19l2.276-2.28a.336.336 0 0 0 0-.474l-2.276-2.28H0V2.604a.67.67 0 0 1 .671-.671"/></svg>`
  },
  {
    hosts: ['chatgpt.com', 'openai.com'],
    monochromeDark: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#181c22" d="M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6.06 6.06 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5Z"/></svg>`
  },
  {
    hosts: ['grok.com', 'x.ai'],
    monochromeDark: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#181c22" d="M210.484 312.759L343.465 210.383C349.984 205.364 359.302 207.322 362.408 215.117C378.758 256.231 371.454 305.64 338.925 339.563C306.397 373.487 261.137 380.927 219.768 363.983L174.577 385.803C239.394 432.008 318.104 420.581 367.289 369.251C406.303 328.564 418.386 273.104 407.088 223.091L407.19 223.198C390.807 149.726 411.218 120.359 453.03 60.3072C454.02 58.8833 455.01 57.4595 456 56L400.978 113.382V113.204L210.45 312.794"/><path fill="#181c22" d="M183.042 337.641C136.519 291.294 144.54 219.567 184.236 178.203C213.59 147.59 261.683 135.096 303.666 153.464L348.755 131.75C340.632 125.627 330.221 119.042 318.275 114.414C264.277 91.2407 199.63 102.774 155.735 148.516C113.513 192.549 100.236 260.254 123.036 318.027C140.069 361.206 112.148 391.748 84.0229 422.575C74.0561 433.503 64.0553 444.431 56 456L183.007 337.677"/></svg>`
  },
  {
    hosts: ['gemini.google.com'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#8b5cf6"/><stop offset="100%" stop-color="#60a5fa"/></linearGradient></defs><path fill="url(#g)" d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68q.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58a12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68q-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96q2.19.93 3.81 2.55t2.55 3.81"/></svg>`
  },
  {
    hosts: ['deepseek.com'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><linearGradient id="d" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#4d6bfe"/><stop offset="100%" stop-color="#2563eb"/></linearGradient></defs><path fill="url(#d)" d="M23.748 4.651c-.254-.124-.364.113-.512.233c-.051.04-.094.09-.137.137c-.372.397-.806.657-1.373.626c-.829-.046-1.537.214-2.163.848c-.133-.782-.575-1.248-1.247-1.548c-.352-.155-.708-.311-.955-.65c-.172-.24-.219-.509-.305-.774c-.055-.16-.11-.323-.293-.35c-.2-.031-.278.136-.356.276c-.313.572-.434 1.202-.422 1.84c.027 1.436.633 2.58 1.838 3.393c.137.094.172.187.129.323c-.082.28-.18.553-.266.833c-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836c.27-.098.094-.433-.778-.428c-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136a9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653c1.857 1.533 3.997 2.284 6.438 2.14c1.482-.085 3.132-.284 4.994-1.86c.47.234.962.328 1.78.398c.629.058 1.235-.031 1.705-.129c.735-.155.684-.836.418-.961c-2.155-1.004-1.682-.595-2.112-.926c1.095-1.295 2.768-3.598 3.284-6.733c.05-.346.115-.834.108-1.114c-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517c.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16c-.39.024-.32.472-.234.763c.09.288.207.487.371.74c.114.167.192.416-.113.603c-.673.416-1.842-.14-1.897-.168c-1.361-.801-2.5-1.86-3.301-3.306c-.775-1.393-1.225-2.888-1.299-4.482c-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774c.868.86 1.525 1.887 2.202 2.89c.72 1.066 1.494 2.082 2.48 2.915c.348.291.626.513.892.677c-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287a.3.3 0 0 1 .113.074a.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727c-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078a.253.253 0 0 1-.114-.358a1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016c.352.144.618.408 1.001.782c.392.451.462.576.685.915c.176.264.336.536.446.848c.066.194-.02.353-.25.45"/></svg>`
  },
  {
    hosts: ['x.com', 'twitter.com'],
    monochromeDark: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#181c22" d="M14.234 10.162L22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299l-.929-1.329L3.076 1.56h3.182l5.965 8.532l.929 1.329l7.754 11.09h-3.182z"/></svg>`
  },
  {
    hosts: ['notion.so', 'notion.site'],
    monochromeDark: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#181c22" d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514c-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233l4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632"/></svg>`
  },
  {
    hosts: ['apple.com', 'apple.com.cn'],
    monochromeDark: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#181c22" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04c-2.04.027-3.91 1.183-4.961 3.014c-2.117 3.675-.546 9.103 1.519 12.09c1.013 1.454 2.208 3.09 3.792 3.039c1.52-.065 2.09-.987 3.935-.987c1.831 0 2.35.987 3.96.948c1.637-.026 2.676-1.48 3.676-2.948c1.156-1.688 1.636-3.325 1.662-3.415c-.039-.013-3.182-1.221-3.22-4.857c-.026-3.04 2.48-4.494 2.597-4.559c-1.429-2.09-3.623-2.324-4.39-2.376c-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83c-1.207.052-2.662.805-3.532 1.818c-.78.896-1.454 2.338-1.273 3.714c1.338.104 2.715-.688 3.559-1.701"/></svg>`
  },
  {
    hosts: ['vercel.com', 'vercel.app'],
    monochromeDark: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#181c22" d="m12 1.608l12 20.784H0Z"/></svg>`
  }
];

const builtinIconCache = new Map<BuiltinShortcutSpec, BuiltinShortcutIcon>();

/**
 * 为默认无自定义图标的主流站点提供同步高清透明矢量图标，避免低分白底 favicon 套盒与深色隐身。
 * 按精确域名匹配（优先匹配更具体的子域名，如 gemini.google.com 先于 google.com）。
 */
export function getBuiltinShortcutIcon(url: string): BuiltinShortcutIcon | null {
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!hostname) return null;

  let matched: BuiltinShortcutSpec | null = null;
  let bestLength = -1;
  for (const spec of BUILTIN_SHORTCUT_SPECS) {
    for (const host of spec.hosts) {
      if ((hostname === host || hostname.endsWith(`.${host}`)) && host.length > bestLength) {
        matched = spec;
        bestLength = host.length;
      }
    }
  }
  if (!matched) return null;

  let cached = builtinIconCache.get(matched);
  if (!cached) {
    cached = {
      dataUrl: svgToDataUrl(matched.svg),
      monochromeDark: matched.monochromeDark
    };
    builtinIconCache.set(matched, cached);
  }
  return cached;
}

/**
 * 根据网址或名称智能匹配国内外品牌高清矢量图标
 */
export async function getBrandCandidates(url: string, name = ''): Promise<IconCandidate[]> {
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    hostname = '';
  }

  const query = `${hostname} ${name}`.trim().toLowerCase();
  const matchedConfigs: BrandConfig[] = [];

  for (const cfg of BRAND_CONFIGS) {
    const isMatch = cfg.matchPatterns.some(pattern => {
      if (typeof pattern === 'string') {
        return hostname === pattern || hostname.endsWith(`.${pattern}`) || query.includes(pattern.toLowerCase());
      }
      return pattern.test(query);
    });

    if (isMatch) {
      matchedConfigs.push(cfg);
    }
  }

  const candidates: IconCandidate[] = [];

  // 1. 如果有 customSvg，直接生成高清矢量候选
  for (const cfg of matchedConfigs) {
    if (cfg.customSvg) {
      candidates.push({
        url: `builtin://${cfg.displayName}`,
        source: `品牌矢量 · ${cfg.displayName}`,
        vector: true,
        width: 128,
        height: 128,
        dataUrl: svgToDataUrl(cfg.customSvg)
      });
    }
  }

  // 2. 从 simple-icons 官方矢量库检索并以品牌官方色彩渲染
  try {
    const catalog = await loadCatalog('simple-icons');
    const matchedKeys = new Set(matchedConfigs.map(c => c.iconKey).filter(Boolean) as string[]);
    
    // 如果没有精准命中内置表，尝试从域名分词做模糊匹配
    if (matchedKeys.size === 0 && hostname) {
      const parts = hostname.split('.').filter(p => !['www', 'com', 'org', 'net', 'cn', 'io', 'co', 'app', 'dev'].includes(p));
      for (const p of parts) {
        matchedKeys.add(p);
      }
    }

    for (const key of matchedKeys) {
      const icon = catalog.find(i => i.name === key);
      if (icon) {
        const cfg = matchedConfigs.find(c => c.iconKey === key);
        const color = cfg?.color || '#3b82f6';
        const brandName = cfg?.displayName || icon.name;
        candidates.push({
          url: `simpleicons://${icon.name}`,
          source: `品牌矢量 · ${brandName}`,
          vector: true,
          width: icon.width || 128,
          height: icon.height || 128,
          dataUrl: catalogDataUrl(icon, color)
        });
      }
    }
  } catch {
    // simple-icons 读取异常时忽略
  }

  return candidates;
}

/**
 * 跨域/免授权主流高清 Favicon 服务渠道
 */
export function getOnlineFaviconChannels(url: string): IconCandidate[] {
  let hostname = '';
  let origin = '';
  try {
    const u = new URL(url);
    hostname = u.hostname;
    origin = u.origin;
  } catch {
    return [];
  }

  const results: IconCandidate[] = [];

  // 渠道 1: Chrome 原生 Favicon 引擎（最快、基于本地历史与浏览器内核）
  const chromeFavicon = getFaviconUrl(url, 128);
  if (chromeFavicon) {
    results.push({
      url: chromeFavicon,
      source: 'Chrome 本地缓存',
      vector: false,
      width: 128,
      height: 128,
      dataUrl: chromeFavicon
    });
  }

  // 渠道 2: Google S2 高清 Favicon 服务 (128px)
  results.push({
    url: `https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(origin)}&size=128`,
    source: 'Google S2 高清源',
    vector: false,
    width: 128,
    height: 128,
    dataUrl: `https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(origin)}&size=128`
  });

  // 渠道 3: DuckDuckGo Favicon 服务
  results.push({
    url: `https://icons.duckduckgo.com/ip3/${hostname}.ico`,
    source: 'DuckDuckGo 图标源',
    vector: false,
    width: 64,
    height: 64,
    dataUrl: `https://icons.duckduckgo.com/ip3/${hostname}.ico`
  });

  // 渠道 4: Unavatar 聚合服务
  results.push({
    url: `https://unavatar.io/${hostname}?fallback=false`,
    source: 'Unavatar 聚合源',
    vector: false,
    width: 128,
    height: 128,
    dataUrl: `https://unavatar.io/${hostname}?fallback=false`
  });

  return results;
}
