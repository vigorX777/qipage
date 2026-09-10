/**
 * 标准化网址：自动去除首尾空格，缺少协议时自动补全 https://
 */
export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

/**
 * 校验是否为合法的 HTTP/HTTPS 网址
 */
export function isValidUrl(input: string): boolean {
  try {
    const normalized = normalizeUrl(input);
    const parsed = new URL(normalized);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * 提取主机名
 */
export function getHostname(url: string): string {
  try {
    const parsed = new URL(normalizeUrl(url));
    return parsed.hostname;
  } catch {
    return url;
  }
}
