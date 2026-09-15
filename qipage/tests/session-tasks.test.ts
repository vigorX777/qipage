import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  createSessionTask,
  claimInputRecovery,
  getSessionTaskByTab,
  removeSessionTask,
  cleanupExpiredTasks
} from '../src/storage/session-tasks';

// Mock chrome.storage.session
const mockStore: Record<string, any> = {};

globalThis.chrome = {
  storage: {
    session: {
      get: vi.fn(async (key: string | null) => {
        if (key === null) return { ...mockStore };
        return { [key]: mockStore[key] };
      }),
      set: vi.fn(async (items: Record<string, any>) => {
        Object.assign(mockStore, items);
      }),
      remove: vi.fn(async (keys: string | string[]) => {
        const arr = Array.isArray(keys) ? keys : [keys];
        arr.forEach((k) => delete mockStore[k]);
      })
    }
  }
} as any;

describe('Session Tasks Storage', () => {
  beforeEach(() => {
    for (const key in mockStore) {
      delete mockStore[key];
    }
    vi.clearAllMocks();
  });

  it('should create and retrieve a task for a target tab', async () => {
    const task = await createSessionTask('chatgpt', 'test query', 101);
    expect(task.taskId).toBeDefined();
    expect(task.service).toBe('chatgpt');
    expect(task.query).toBe('test query');
    expect(task.targetTabId).toBe(101);

    const retrieved = await getSessionTaskByTab(101);
    expect(retrieved).not.toBeNull();
    expect(retrieved?.taskId).toBe(task.taskId);
  });

  it('should remove completed task', async () => {
    await createSessionTask('grok', 'grok query', 202);
    await removeSessionTask(202);

    const retrieved = await getSessionTaskByTab(202);
    expect(retrieved).toBeNull();
  });

  it('allows one persisted input recovery and prevents a reload loop', async () => {
    await createSessionTask('grok', 'grok query', 204);

    const first = await claimInputRecovery(204);
    expect(first).toMatchObject({ status: 'pending', inputRetryCount: 1 });
    expect((await getSessionTaskByTab(204))?.inputRetryCount).toBe(1);
    expect(await claimInputRecovery(204)).toBeNull();
  });

  it('should treat task older than 10 minutes as expired', async () => {
    const task = await createSessionTask('gemini', 'gemini query', 303);
    
    // Simulate 11 minutes later
    vi.spyOn(Date, 'now').mockReturnValue(task.createdAt + 11 * 60 * 1000);

    const retrieved = await getSessionTaskByTab(303);
    expect(retrieved).toBeNull();
  });

  it('cleanupExpiredTasks should clean up expired tasks in bulk', async () => {
    const now = Date.now();
    mockStore['qipage_ai_task_1'] = {
      taskId: 't1',
      service: 'chatgpt',
      query: 'q1',
      targetTabId: 1,
      createdAt: now - 12 * 60 * 1000,
      status: 'pending'
    };
    mockStore['qipage_ai_task_2'] = {
      taskId: 't2',
      service: 'grok',
      query: 'q2',
      targetTabId: 2,
      createdAt: now - 1 * 60 * 1000,
      status: 'pending'
    };

    await cleanupExpiredTasks();

    expect(mockStore['qipage_ai_task_1']).toBeUndefined();
    expect(mockStore['qipage_ai_task_2']).toBeDefined();
  });
});
