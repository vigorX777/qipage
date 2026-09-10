/**
 * 注入到目标 AI 标签页中执行的适配器入口函数
 * 注意：此函数由 chrome.scripting.executeScript 序列化注入，必须保持自包含
 */
export async function injectAIAdapter(
  taskId: string,
  service: 'chatgpt' | 'grok' | 'gemini',
  query: string,
  expectedOrigin: string
): Promise<{ success: boolean; status: string; message?: string }> {
  if (location.origin !== expectedOrigin) return { success: false, status: 'error', message: '目标页面已变更' };

  // 1. 防重复提交守卫（幂等性）
  const win = window as unknown as { __qipage_submitted_task?: string };
  if (win.__qipage_submitted_task === taskId || document.body.dataset.qipageSubmittedTask === taskId) {
    return { success: true, status: 'already_submitted' };
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  // 2. 服务专属选择器配置
  const configs = {
    chatgpt: {
      inputSelectors: [
        '#prompt-textarea[contenteditable="true"]',
        '#prompt-textarea',
        'div[contenteditable="true"]',
        'textarea'
      ],
      buttonSelectors: [
        'button[data-testid="send-button"]',
        '#composer-submit-button',
        'button[aria-label*="发送提示词"]',
        'button[aria-label*="发送"]',
        'button[aria-label*="Send"]'
      ],
      loginSelectors: ['button[data-testid="login-button"]', 'a[href*="/login"]']
    },
    grok: {
      inputSelectors: [
        '.query-bar-editor[contenteditable="true"]',
        '.ProseMirror[contenteditable="true"]',
        'div[role="textbox"][contenteditable="true"]',
        'textarea'
      ],
      buttonSelectors: [
        'button[data-testid="chat-submit"]',
        'button[aria-label="提交"]',
        'button[type="submit"]'
      ],
      loginSelectors: ['a[href*="/login"]', 'button[data-testid="login"]']
    },
    gemini: {
      inputSelectors: [
        'rich-textarea .ql-editor[contenteditable="true"]',
        '.ql-editor[contenteditable="true"]',
        'div[contenteditable="true"]',
        'textarea'
      ],
      buttonSelectors: [
        'button[aria-label="发送"]',
        'button[aria-label*="Send"]',
        'button[aria-label*="发送提示"]',
        '.send-button'
      ],
      loginSelectors: ['a[href*="accounts.google.com"]']
    }
  };

  const currentConfig = configs[service];
  if (!currentConfig) {
    return { success: false, status: 'error', message: `未知的 AI 服务: ${service}` };
  }

  const startTime = Date.now();
  const TIMEOUT_MS = 15000;

  // 3. 轮询等待输入框就绪
  let inputEl: HTMLElement | null = null;
  while (Date.now() - startTime < TIMEOUT_MS) {
    // 检查登录状态
    for (const selector of currentConfig.loginSelectors) {
      const loginBtn = document.querySelector(selector);
      // 只有在没有输入框的情况下，才判定为需要登录
      if (loginBtn && !document.querySelector(currentConfig.inputSelectors[0])) {
        return { success: false, status: 'need_login', message: '检测到未登录，请登录后重试' };
      }
    }

    // 查找输入元素
    for (const selector of currentConfig.inputSelectors) {
      const el = document.querySelector<HTMLElement>(selector);
      if (el && el.offsetParent !== null) { // 确保元素可见
        inputEl = el;
        break;
      }
    }

    if (inputEl) break;
    await sleep(300);
  }

  if (!inputEl) {
    return {
      success: false,
      status: 'input_not_found',
      message: '在指定时间内未能定位到输入框'
    };
  }

  // 4. 输入文本
  try {
    inputEl.focus();

    let insertSuccess = false;
    // 尝试富文本/选区命令插入（保留 undo 栈和框架受控状态）
    if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
      insertSuccess = document.execCommand('insertText', false, query);
    }

    // 降级处理
    if (!insertSuccess) {
      if (inputEl.isContentEditable) {
        inputEl.textContent = query;
        inputEl.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: query
        }));
      } else if (inputEl instanceof HTMLTextAreaElement || inputEl instanceof HTMLInputElement) {
        inputEl.value = query;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  } catch (err) {
    return { success: false, status: 'error', message: `填充内容异常: ${String(err)}` };
  }

  // 等待发送按钮状态变化（例如从 disabled 变为 enabled）
  await sleep(350);

  // 5. 寻找并点击发送按钮
  let sendBtn: HTMLElement | null = null;
  const sendSearchStart = Date.now();
  while (Date.now() - sendSearchStart < 4000) {
    for (const selector of currentConfig.buttonSelectors) {
      const btn = document.querySelector<HTMLElement>(selector);
      if (btn) {
        const isDisabled = btn.hasAttribute('disabled') || 
          btn.getAttribute('aria-disabled') === 'true' || 
          (btn as HTMLButtonElement).disabled;
        if (!isDisabled) {
          sendBtn = btn;
          break;
        }
      }
    }
    if (sendBtn) break;
    await sleep(200);
  }

  if (sendBtn) {
    sendBtn.click();
  } else {
    // 若未定位到激活的按钮，尝试模拟 Enter 回车
    const enterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true
    });
    inputEl.dispatchEvent(enterEvent);
  }

  // 6. 标记已提交
  win.__qipage_submitted_task = taskId;
  document.body.dataset.qipageSubmittedTask = taskId;

  return { success: true, status: 'submitted' };
}
