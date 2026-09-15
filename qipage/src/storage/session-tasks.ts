import type { AISearchTask, AIService } from '../types';

const TASK_STORAGE_PREFIX = 'qipage_ai_task_';
const MAX_TASK_AGE_MS = 10 * 60 * 1000; // 10 分钟超时
export const RUNNER_BUILD = 'gemini-activation-diagnostics-v1';

/**
 * 创建并保存一个短期 AI 查询任务
 */
export async function createSessionTask(
  service: AIService,
  query: string,
  targetTabId: number,
  context: { batchId?: string; sourceTabId?: number } = {}
): Promise<AISearchTask> {
  const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const task: AISearchTask = {
    taskId,
    service,
    query,
    targetTabId,
    createdAt: Date.now(),
    status: 'pending',
    submissionAttemptId: `attempt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    runnerBuild: RUNNER_BUILD,
    ...context
  };

  if (typeof chrome !== 'undefined' && chrome?.storage?.session) {
    await chrome.storage.session.set({
      [`${TASK_STORAGE_PREFIX}${targetTabId}`]: task
    });
  }

  return task;
}

/**
 * 根据目标标签页 ID 获取挂起的查询任务
 */
export async function getSessionTaskByTab(targetTabId: number): Promise<AISearchTask | null> {
  if (typeof chrome === 'undefined' || !chrome?.storage?.session) {
    return null;
  }
  const key = `${TASK_STORAGE_PREFIX}${targetTabId}`;
  const data = await chrome.storage.session.get(key);
  const task = data[key] as AISearchTask | undefined;
  if (!task) return null;

  // 检查是否已超时
  if (Date.now() - task.createdAt > MAX_TASK_AGE_MS) {
    await chrome.storage.session.remove(key);
    return null;
  }
  return task;
}

/**
 * 更新任务的持久化状态，供防重复与失败重试判断使用。
 */
export async function updateSessionTaskStatus(
  targetTabId: number,
  status: AISearchTask['status'],
  error?: string
): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome?.storage?.session) return;
  const key = `${TASK_STORAGE_PREFIX}${targetTabId}`;
  const data = await chrome.storage.session.get(key);
  const task = data[key] as AISearchTask | undefined;
  if (!task) return;
  task.status = status;
  if (error !== undefined) task.error = error;
  await chrome.storage.session.set({ [key]: task });
}

/**
 * Claims the single automatic recovery allowed after input discovery times out.
 * Persisting the counter prevents a service-worker restart or a second
 * navigation event from creating an endless reload loop.
 */
export async function claimInputRecovery(targetTabId: number): Promise<AISearchTask | null> {
  if (typeof chrome === 'undefined' || !chrome?.storage?.session) return null;
  const key = `${TASK_STORAGE_PREFIX}${targetTabId}`;
  const data = await chrome.storage.session.get(key);
  const task = data[key] as AISearchTask | undefined;
  if (!task || (task.inputRetryCount ?? 0) >= 1) return null;
  task.inputRetryCount = (task.inputRetryCount ?? 0) + 1;
  task.status = 'pending';
  delete task.error;
  await chrome.storage.session.set({ [key]: task });
  return task;
}

/**
 * 移除已完成或过期的查询任务
 */
export async function removeSessionTask(targetTabId: number): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome?.storage?.session) {
    await chrome.storage.session.remove(`${TASK_STORAGE_PREFIX}${targetTabId}`);
  }
}

/**
 * 清理全部过期的任务
 */
export async function cleanupExpiredTasks(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome?.storage?.session) {
    return;
  }
  const all = await chrome.storage.session.get(null);
  const toRemove: string[] = [];
  const now = Date.now();
  for (const [key, value] of Object.entries(all)) {
    if (key.startsWith(TASK_STORAGE_PREFIX)) {
      const task = value as AISearchTask;
      if (!task.createdAt || now - task.createdAt > MAX_TASK_AGE_MS) {
        toRemove.push(key);
      }
    }
  }
  if (toRemove.length > 0) {
    await chrome.storage.session.remove(toRemove);
  }
}
