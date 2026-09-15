import { describe, expect, it, vi } from 'vitest';
import { ALL_RESULT_ORIGINS, hasResultPermission, RESULT_ORIGINS } from '../src/utils/result-permissions';

describe('multi-engine result permissions', () => {
  it('checks only the actual target origin for each engine', () => {
    expect(RESULT_ORIGINS).toEqual({
      google: ['https://www.google.com/*'],
      chatgpt: ['https://chatgpt.com/*'],
      grok: ['https://grok.com/*'],
      gemini: ['https://gemini.google.com/*'],
      deepseek: ['https://chat.deepseek.com/*']
    });
    expect(ALL_RESULT_ORIGINS).toHaveLength(5);
  });

  it('does not require optional subdomains before creating an AI task', async () => {
    const contains = vi.fn(async ({ origins }: { origins?: string[] }) => origins?.[0] === 'https://chatgpt.com/*');
    vi.stubGlobal('chrome', { permissions: { contains } });

    await expect(hasResultPermission('chatgpt')).resolves.toBe(true);
    expect(contains).toHaveBeenCalledWith({ origins: ['https://chatgpt.com/*'] });

    vi.unstubAllGlobals();
  });
});
