import { describe, it, expect, vi } from 'vitest';
import { isAIServiceUrl } from '../src/utils/ai-origin';
import { injectAIAdapter } from '../src/adapters/runner';
describe('icon site permission does not widen AI execution scope', () => {
  it('accepts only the intended https host boundaries', () => {
    expect(isAIServiceUrl('https://chatgpt.com/', 'chatgpt')).toBe(true);
    expect(isAIServiceUrl('https://chat.chatgpt.com/', 'chatgpt')).toBe(true);
    expect(isAIServiceUrl('https://grok.com/', 'grok')).toBe(true);
    expect(isAIServiceUrl('https://x.com/', 'grok')).toBe(true);
    expect(isAIServiceUrl('https://gemini.google.com/', 'gemini')).toBe(true);
    expect(isAIServiceUrl('https://chat.deepseek.com/', 'deepseek')).toBe(true);
    expect(isAIServiceUrl('https://deepseek.com/', 'deepseek')).toBe(false);
    for (const url of ['https://chatgpt.com.evil.test/', 'https://evil.test/?chatgpt.com', 'http://chatgpt.com/', 'https://notchatgpt.com/', 'https://chat.deepseek.com.evil.test/']) {
      expect(isAIServiceUrl(url, 'chatgpt')).toBe(false);
      expect(isAIServiceUrl(url, 'deepseek')).toBe(false);
    }
  });
  it('rejects a navigation that changes origin between checking and injection', async () => {
    vi.stubGlobal('location', { origin: 'https://different.test' });
    expect(await injectAIAdapter('task', 'chatgpt', 'query', 'https://chatgpt.com')).toMatchObject({ success: false, status: 'error' });
    vi.unstubAllGlobals();
  });
});
