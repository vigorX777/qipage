import type { AIService, MultiAITabOpenResult, RuntimeMessage } from '../types';
import { buildAILaunchTarget, normalizeMultiEngineTargets } from '../utils/ai-launch';

export async function openMultiAITabs(
  query: string,
  requestedTargets: readonly (AIService | string)[],
  senderTabIndex?: number
): Promise<{
  success: boolean;
  targets: AIService[];
  results: Partial<Record<AIService, MultiAITabOpenResult>>;
}> {
  const targets = normalizeMultiEngineTargets(requestedTargets);
  const results: Partial<Record<AIService, MultiAITabOpenResult>> = {};
  let nextIndex = typeof senderTabIndex === 'number' ? senderTabIndex + 1 : undefined;

  for (const service of targets) {
    const { url, supportsQueryParam } = buildAILaunchTarget(service, query);
    try {
      const tab = await chrome.tabs.create({
        url,
        active: false,
        ...(nextIndex !== undefined ? { index: nextIndex } : {})
      });
      if (nextIndex !== undefined) nextIndex += 1;
      results[service] = {
        opened: Boolean(tab),
        tabId: tab?.id,
        url,
        supportsQueryParam
      };
    } catch (error) {
      results[service] = {
        opened: false,
        url,
        supportsQueryParam,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  return {
    success: true,
    targets,
    results
  };
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
    if (message?.type === 'OPEN_MULTI_AI_TABS') {
      const query = typeof message.query === 'string' ? message.query.trim() : '';
      if (!query) {
        sendResponse({ success: false, error: '请输入搜索内容' });
        return false;
      }
      void openMultiAITabs(query, message.targets, sender.tab?.index)
        .then(sendResponse)
        .catch(error => {
          sendResponse({
            success: false,
            error: error instanceof Error ? error.message : String(error)
          });
        });
      return true;
    }
    return false;
  });
}
