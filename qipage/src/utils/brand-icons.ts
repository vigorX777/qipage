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
