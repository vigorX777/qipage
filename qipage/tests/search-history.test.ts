import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addSearchHistory, clearSearchHistory, getSearchHistory, SEARCH_HISTORY_LIMIT } from '../src/storage/search-history';

let store: Record<string, unknown>;

beforeEach(() => {
  store = {};
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: structuredClone(store[key]) }),
        set: async (next: Record<string, unknown>) => { Object.assign(store, structuredClone(next)); },
        remove: async (key: string) => { delete store[key]; }
      }
    }
  });
});

describe('search history storage', () => {
  it('keeps every executed search in newest-first order with its mode', async () => {
    await addSearchHistory('第一个问题', 'default', false, 100);
    await addSearchHistory('第一个问题', 'gemini', true, 200);

    expect(await getSearchHistory()).toMatchObject([
      { query: '第一个问题', engine: 'gemini', multiEngine: true, searchedAt: 200 },
      { query: '第一个问题', engine: 'default', multiEngine: false, searchedAt: 100 }
    ]);
  });

  it('maps legacy google history entries smoothly to default search', async () => {
    store.qipage_search_history = [
      { id: 'legacy-1', query: '旧历史', engine: 'google', multiEngine: false, searchedAt: 50 }
    ];
    expect(await getSearchHistory()).toMatchObject([
      { id: 'legacy-1', query: '旧历史', engine: 'default', multiEngine: false, searchedAt: 50 }
    ]);
  });

  it('bounds stored history and clears it explicitly', async () => {
    for (let index = 0; index < SEARCH_HISTORY_LIMIT + 3; index++) {
      await addSearchHistory(`问题 ${index}`, 'chatgpt', false, index);
    }
    const history = await getSearchHistory();
    expect(history).toHaveLength(SEARCH_HISTORY_LIMIT);
    expect(history[0].query).toBe(`问题 ${SEARCH_HISTORY_LIMIT + 2}`);

    await clearSearchHistory();
    expect(await getSearchHistory()).toEqual([]);
  });

  it('ignores malformed entries and trims unsafe oversized values', async () => {
    store.qipage_search_history = [
      null,
      { id: 'ok', query: `  ${'a'.repeat(5000)}  `, engine: 'grok', multiEngine: false, searchedAt: 2 },
      { id: 'bad', query: 'x', engine: 'unknown', searchedAt: 1 }
    ];
    const history = await getSearchHistory();
    expect(history).toHaveLength(1);
    expect(history[0].query).toHaveLength(4000);
  });
});
