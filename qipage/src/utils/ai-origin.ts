import type { SearchEngine } from '../types';
export function isAIServiceUrl(value: string, service: Exclude<SearchEngine, 'google'>): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname;
    if (service === 'chatgpt') return host === 'chatgpt.com' || host.endsWith('.chatgpt.com');
    if (service === 'grok') return host === 'grok.com' || host.endsWith('.grok.com') || host === 'x.com';
    if (service === 'gemini') return host === 'gemini.google.com';
    if (service === 'deepseek') return host === 'chat.deepseek.com';
    return false;
  } catch { return false; }
}
