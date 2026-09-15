import type { SearchEngine } from '../types';

/**
 * 每个引擎实际打开的目标页权限。权限判断只检查这里的必要主机，不能把
 * 备用域名一起作为 contains 条件，否则任一备用域名未授权都会误判整家未授权。
 */
export const RESULT_ORIGINS: Record<SearchEngine, string[]> = {
  google: ['https://www.google.com/*'],
  chatgpt: ['https://chatgpt.com/*'],
  grok: ['https://grok.com/*'],
  gemini: ['https://gemini.google.com/*'],
  deepseek: ['https://chat.deepseek.com/*']
};

export const ALL_RESULT_ORIGINS = [...new Set(Object.values(RESULT_ORIGINS).flat())];

export async function hasResultPermission(engine: SearchEngine): Promise<boolean> {
  try {
    return await chrome.permissions.contains({ origins: RESULT_ORIGINS[engine] });
  } catch {
    return false;
  }
}
