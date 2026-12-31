import type { SearchEngine } from '../types';
import { isAIService, normalizeSearchEngine } from '../utils/ai-launch';

export interface SearchHistoryEntry {
  id: string;
  query: string;
  engine: SearchEngine;
  multiEngine: boolean;
  searchedAt: number;
}

const SEARCH_HISTORY_KEY = 'qipage_search_history';
export const SEARCH_HISTORY_LIMIT = 100;
let historyWriteQueue: Promise<unknown> = Promise.resolve();

function normalizeEntry(value: unknown): SearchHistoryEntry | null {
  if (!value || typeof value !== 'object') return null;
  const entry = value as Partial<SearchHistoryEntry>;
  const rawEngine = entry.engine as unknown;
  const validEngine = rawEngine === 'default' || rawEngine === 'google' || isAIService(rawEngine);
  if (typeof entry.id !== 'string' || typeof entry.query !== 'string' || !entry.query.trim() ||
    !validEngine || typeof entry.searchedAt !== 'number') return null;
  return {
    id: entry.id.slice(0, 80),
    query: entry.query.trim().slice(0, 4000),
    engine: normalizeSearchEngine(rawEngine),
    multiEngine: entry.multiEngine === true,
    searchedAt: entry.searchedAt
  };
}

export async function getSearchHistory(): Promise<SearchHistoryEntry[]> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return [];
  const data = await chrome.storage.local.get(SEARCH_HISTORY_KEY);
  const entries = Array.isArray(data[SEARCH_HISTORY_KEY]) ? data[SEARCH_HISTORY_KEY] as unknown[] : [];
  return entries
    .map(normalizeEntry)
    .filter((entry): entry is SearchHistoryEntry => entry !== null)
    .sort((a, b) => b.searchedAt - a.searchedAt)
    .slice(0, SEARCH_HISTORY_LIMIT);
}

export function addSearchHistory(
  query: string,
  engine: SearchEngine,
  multiEngine: boolean,
  searchedAt = Date.now()
): Promise<SearchHistoryEntry[]> {
  const normalizedQuery = query.trim().slice(0, 4000);
  if (!normalizedQuery) return Promise.resolve([]);
  const operation = historyWriteQueue.catch(() => undefined).then(async () => {
    const current = await getSearchHistory();
    const entry: SearchHistoryEntry = {
      id: `search_${searchedAt}_${Math.random().toString(36).slice(2, 8)}`,
      query: normalizedQuery,
      engine: normalizeSearchEngine(engine),
      multiEngine,
      searchedAt
    };
    const next = [entry, ...current].slice(0, SEARCH_HISTORY_LIMIT);
    await chrome.storage.local.set({ [SEARCH_HISTORY_KEY]: next });
    return next;
  });
  historyWriteQueue = operation;
  return operation;
}

export function clearSearchHistory(): Promise<void> {
  const operation = historyWriteQueue.catch(() => undefined).then(async () => {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.remove(SEARCH_HISTORY_KEY);
    }
  });
  historyWriteQueue = operation;
  return operation;
}
