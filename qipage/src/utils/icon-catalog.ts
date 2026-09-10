import type { LibrarySelection } from '../types';
export type CatalogIcon = { name: string; body: string; width: number; height: number; style: string };
export const ICON_COLLECTIONS = [
  { id: 'lucide', name: 'Lucide · 简洁线条', url: 'https://lucide.dev', styles: [['line', '线性']] },
  { id: 'ph', name: 'Phosphor · 六种风格', url: 'https://phosphoricons.com', styles: [['regular', '常规'], ['thin', '纤细'], ['light', '轻量'], ['bold', '粗线'], ['fill', '实心'], ['duotone', '双色']] },
  { id: 'flat-color-icons', name: 'Icons8 · 彩色插画', url: 'https://github.com/icons8/flat-color-icons', styles: [['color', '彩色']] },
  { id: 'simple-icons', name: 'Simple Icons · 品牌', url: 'https://simpleicons.org', styles: [['brand', '品牌']] },
  { id: 'ant', name: 'Ant Design · iconfont', url: 'https://www.iconfont.cn/collections/detail?cid=9402', styles: [['line', '线性'], ['fill', '实心']] },
];
const keywords: Record<string, string> = {
  house: '主页 首页 房子', globe: '地球 网络 网站', envelope: '邮件 信箱', image: '图片 相册',
  chat: '聊天 消息', magnifying: '搜索 查找', brain: '大脑 人工智能 AI', terminal: '终端 开发', browser: '浏览器 网页',
  home: '主页 首页 房子', mail: '邮件 信箱', code: '代码 开发', github: '代码 开发',
  compass: '指南针 导航 探索', earth: '地球 网络 网站', global: '地球 网络 网站',
  search: '搜索 查找', folder: '文件夹 目录', file: '文件 文档', cloud: '云 网盘',
  book: '书 阅读 知识', read: '阅读 知识', calendar: '日历 日期', clock: '时钟 时间',
  video: '视频 电影', play: '播放 视频', music: '音乐', audio: '音频 声音',
  picture: '图片 相册', camera: '相机 拍照', setting: '设置 工具', tool: '工具',
  shopping: '购物 商店', shop: '商店 购物', wallet: '钱包 支付', bank: '银行 金融',
  dollar: '美元 钱 金融', message: '消息 聊天', comment: '评论 聊天',
  team: '团队 协作', user: '用户 个人', heart: '爱心 收藏', star: '星 收藏',
  save: '保存', download: '下载', upload: '上传', dashboard: '仪表盘 监控',
  chart: '图表 数据', bar: '图表 数据', pie: '图表 数据', laptop: '电脑',
  mobile: '手机', desktop: '电脑 桌面', app: '应用', robot: '机器人 人工智能 AI',
  bulb: '灯泡 灵感', rocket: '火箭 启动', thunder: '闪电', fire: '火焰 热门',
  lock: '锁 安全', safety: '安全', experiment: '实验 科学', coffee: '咖啡',
};

const cache = new Map<string, Promise<CatalogIcon[]>>();
export function loadCatalog(collection: string): Promise<CatalogIcon[]> {
  if (!ICON_COLLECTIONS.some(item => item.id === collection)) return Promise.reject(new Error('未知图标库'));
  if (!cache.has(collection)) {
    const task = fetch(chrome.runtime.getURL(`icons/${collection === 'ant' ? 'catalog' : collection}.json`))
      .then(async response => {
        if (!response.ok) throw new Error('图标库读取失败');
        const data = await response.json();
        if (collection === 'ant') return data.map((icon: { name: string; paths: string[] }) => ({
          name: icon.name, width: 1024, height: 1024, style: /fill|filled/.test(icon.name) ? 'fill' : 'line',
          body: icon.paths.map(d => `<path fill="currentColor" d="${d}"/>`).join(''),
        }));
        const icons: CatalogIcon[] = Object.entries(data.icons).map(([name, value]) => {
          const icon = value as { body: string; width?: number; height?: number };
          return { name, body: icon.body, width: icon.width || data.width || 24, height: icon.height || data.height || 24,
            style: collection === 'ph' ? name.match(/-(thin|light|bold|fill|duotone)$/)?.[1] || 'regular' : ICON_COLLECTIONS.find(item => item.id === collection)!.styles[0][0] };
        });
        const favorites = ['house', 'home', 'globe', 'folder', 'mail', 'envelope', 'notebook', 'book-open', 'code', 'terminal', 'message-circle', 'chat-circle', 'image', 'camera', 'video', 'music', 'calendar', 'search', 'magnifying-glass', 'star'];
        const rank = (icon: CatalogIcon) => { const index = favorites.indexOf(icon.name.replace(/-(thin|light|bold|fill|duotone)$/, '')); return index < 0 ? favorites.length : index; };
        return icons.sort((a, b) => rank(a) - rank(b));
      }).catch(error => { cache.delete(collection); throw error; });
    cache.set(collection, task);
  }
  return cache.get(collection)!;
}
export function catalogDataUrl(icon: CatalogIcon, color: string | null = null) {
  const ink = color && /^#[a-f0-9]{6}$/i.test(color) ? color : '#3b82f6';
  let body = icon.body.replaceAll('currentColor', ink);
  if (color) body = body.replace(/(fill|stroke|stop-color)="(?!none|url\()[^"]*"/g, `$1="${ink}"`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${icon.width} ${icon.height}">${body}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}
export function matchesIcon(icon: CatalogIcon, query: string) {
  const name = icon.name.toLowerCase();
  const terms = name.replaceAll('-', ' ') + ' ' + name + ' ' + Object.entries(keywords).filter(([key]) => name.includes(key)).map(([, words]) => words).join(' ');
  return query.trim().toLowerCase().split(/\s+/).every(word => terms.includes(word));
}
export async function brandSuggestions(url: string): Promise<{ icon: CatalogIcon; selection: LibrarySelection }[]> {
  const host = new URL(url).hostname.toLowerCase();
  const names = host.split('.').filter(part => !['www', 'com', 'org', 'net', 'cn', 'io', 'co', 'app', 'dev'].includes(part));
  if (host === 'chatgpt.com' || host.endsWith('.chatgpt.com')) names.push('openai');
  if (host === 'gemini.google.com') names.push('googlegemini');
  const icons = await loadCatalog('simple-icons');
  return icons.filter(icon => names.includes(icon.name)).slice(0, 8).map(icon => ({ icon, selection: { collection: 'simple-icons', name: icon.name, color: null } }));
}
