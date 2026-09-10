/**
 * 使用 Chrome MV3 Favicon API 获取站点图标
 */
export function getFaviconUrl(url: string, size = 64): string {
  try {
    const extensionId = typeof chrome !== 'undefined' && chrome?.runtime?.id ? chrome.runtime.id : '';
    if (!extensionId) {
      return '';
    }
    return `chrome-extension://${extensionId}/_favicon/?pageUrl=${encodeURIComponent(url)}&size=${size}`;
  } catch {
    return '';
  }
}

/**
 * 提取名称或主机的首个字符作为占位徽标
 */
export function getFallbackLetter(name: string, url?: string): string {
  if (name && name.trim()) {
    const char = name.trim().charAt(0);
    return char.toUpperCase();
  }
  if (url) {
    try {
      const hostname = new URL(url).hostname.replace(/^www\./, '');
      return (hostname.charAt(0) || '★').toUpperCase();
    } catch {
      return '★';
    }
  }
  return '★';
}

/**
 * 为首字母占位生成一致的优雅背景色
 */
export function getLetterColor(text: string): string {
  const colors = [
    '#3B82F6', '#10B981', '#F59E0B', '#EF4444', 
    '#8B5CF6', '#EC4899', '#06B6D4', '#6366F1'
  ];
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = text.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % colors.length;
  return colors[index];
}
