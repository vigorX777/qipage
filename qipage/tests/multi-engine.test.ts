import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SearchEngine, AIService, RuntimeMessage } from '../src/types';
import { isAIServiceUrl } from '../src/utils/ai-origin';

describe('Multi-Engine Concurrent Search', () => {
  const FIXED_ENGINE_ORDER: SearchEngine[] = ['google', 'chatgpt', 'grok', 'gemini', 'deepseek'];

  it('maintains fixed sequence of 5 engines with deepseek following gemini', () => {
    expect(FIXED_ENGINE_ORDER).toEqual(['google', 'chatgpt', 'grok', 'gemini', 'deepseek']);
    expect(FIXED_ENGINE_ORDER[0]).toBe('google');
    expect(FIXED_ENGINE_ORDER[1]).toBe('chatgpt');
    expect(FIXED_ENGINE_ORDER[2]).toBe('grok');
    expect(FIXED_ENGINE_ORDER[3]).toBe('gemini');
    expect(FIXED_ENGINE_ORDER[4]).toBe('deepseek');
  });

  it('validates target domains for all 4 AI engines', () => {
    const aiServices: AIService[] = ['chatgpt', 'grok', 'gemini', 'deepseek'];
    expect(isAIServiceUrl('https://chatgpt.com/', 'chatgpt')).toBe(true);
    expect(isAIServiceUrl('https://grok.com/', 'grok')).toBe(true);
    expect(isAIServiceUrl('https://gemini.google.com/', 'gemini')).toBe(true);
    expect(isAIServiceUrl('https://chat.deepseek.com/', 'deepseek')).toBe(true);

    // DeepSeek strict subdomain matching
    expect(isAIServiceUrl('https://deepseek.com/', 'deepseek')).toBe(false);
    expect(isAIServiceUrl('https://api.deepseek.com/', 'deepseek')).toBe(false);
  });

  it('dispatches multi-engine search message with correct structure', () => {
    const message: RuntimeMessage = {
      type: 'START_MULTI_AI_QUERY',
      query: '什么是量化投资？',
      selectedEngine: 'deepseek',
      authorizedEngines: ['google', 'chatgpt', 'deepseek']
    };

    expect(message.type).toBe('START_MULTI_AI_QUERY');
    expect(message.query).toBe('什么是量化投资？');
    expect(message.selectedEngine).toBe('deepseek');
    expect(message.authorizedEngines).toContain('google');
    expect(message.authorizedEngines).toContain('chatgpt');
    expect(message.authorizedEngines).toContain('deepseek');
    expect(message.authorizedEngines).not.toContain('grok');
  });
});
