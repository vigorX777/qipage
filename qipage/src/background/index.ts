import { isAIServiceUrl } from '../utils/ai-origin';
import { createSessionTask, getSessionTaskByTab, removeSessionTask, cleanupExpiredTasks } from '../storage/session-tasks';
import { injectAIAdapter } from '../adapters/runner';

const SERVICE_URLS = {
  chatgpt: 'https://chatgpt.com/',
  grok: 'https://grok.com/',
  gemini: 'https://gemini.google.com/app'
};

// 启动时清理过期任务
chrome.runtime.onInstalled?.addListener(() => {
  cleanupExpiredTasks();
});

chrome.runtime.onStartup?.addListener(() => {
  cleanupExpiredTasks();
});

// 监听前台消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'START_AI_QUERY') {
    handleStartAIQuery(message.service, message.query, sender.tab?.id)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ success: false, error: String(err) }));
    return true; // 异步响应
  }
});

async function handleStartAIQuery(
  service: 'chatgpt' | 'grok' | 'gemini',
  query: string,
  tabId?: number
): Promise<{ success: boolean; taskId?: string }> {
  let targetTabId = tabId;
  if (!targetTabId) {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    targetTabId = tabs[0]?.id;
  }

  if (!targetTabId) {
    throw new Error('未找到当前活动标签页');
  }

  // 1. 创建并记录任务到 session storage
  const task = await createSessionTask(service, query, targetTabId);

  // 2. 默认在当前标签页导航到目标服务首页
  const targetUrl = SERVICE_URLS[service];
  await chrome.tabs.update(targetTabId, { url: targetUrl });

  return { success: true, taskId: task.taskId };
}

// 监听标签页加载完成，触发适配器执行
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab.url) {
    return;
  }

  const task = await getSessionTaskByTab(tabId);
  if (!task || task.status === 'done' || task.status === 'submitting') {
    return;
  }

  // 校验当前 URL 是否匹配对应服务域名
  if (!isAIServiceUrl(tab.url, task.service)) return;
  const expectedOrigin = new URL(tab.url).origin;

  task.status = 'submitting';

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: injectAIAdapter,
      args: [task.taskId, task.service, task.query, expectedOrigin]
    });

    const executionResult = results?.[0]?.result;
    if (executionResult?.success) {
      // 成功提交或已提交，清除任务
      await removeSessionTask(tabId);
    } else {
      console.warn('[qipage] 适配器返回状态:', executionResult);
      if (executionResult?.status === 'need_login') {
        // 未登录保留任务提示或让用户处理
      }
    }
  } catch (err) {
    console.error('[qipage] 执行脚本注入失败:', err);
    await removeSessionTask(tabId);
  }
});

// 标签页关闭时清理任务
chrome.tabs.onRemoved.addListener((tabId) => {
  removeSessionTask(tabId);
});
