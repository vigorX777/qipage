/**
 * 顶部书签栏控制器 (BookmarksBarController)
 * - 支持 Chrome 原生 chrome.bookmarks 树解析与实时变更监听
 * - 支持网页 Favicon 提取与 Fallback
 * - 支持文件夹二级下拉菜单与层级导航
 * - 支持宽度自适应与超长溢出更多 (») 菜单
 * - 兼任非扩展环境（Dev / Test）的 Mock 优雅降级
 */

export interface BookmarkItem {
  id: string;
  title: string;
  url?: string;
  isFolder: boolean;
  children?: BookmarkItem[];
}

export const MOCK_BOOKMARKS: BookmarkItem[] = [
  { id: 'mb_google', title: 'Google', url: 'https://www.google.com', isFolder: false },
  { id: 'mb_github', title: 'GitHub', url: 'https://github.com', isFolder: false },
  { id: 'mb_bilibili', title: '哔哩哔哩', url: 'https://www.bilibili.com', isFolder: false },
  {
    id: 'mb_ai',
    title: 'AI 助手',
    isFolder: true,
    children: [
      { id: 'mb_chatgpt', title: 'ChatGPT', url: 'https://chatgpt.com', isFolder: false },
      { id: 'mb_gemini', title: 'Gemini', url: 'https://gemini.google.com', isFolder: false },
      { id: 'mb_grok', title: 'Grok', url: 'https://x.ai', isFolder: false },
      { id: 'mb_deepseek', title: 'DeepSeek', url: 'https://chat.deepseek.com', isFolder: false }
    ]
  },
  {
    id: 'mb_tools',
    title: '开发常用',
    isFolder: true,
    children: [
      { id: 'mb_mdn', title: 'MDN Web Docs', url: 'https://developer.mozilla.org', isFolder: false },
      { id: 'mb_v2ex', title: 'V2EX', url: 'https://www.v2ex.com', isFolder: false },
      { id: 'mb_stackoverflow', title: 'Stack Overflow', url: 'https://stackoverflow.com', isFolder: false }
    ]
  }
];

const FOLDER_ICON_SVG = `
<svg class="bookmark-icon folder-icon" viewBox="0 0 20 20" fill="currentColor" width="14" height="14" aria-hidden="true">
  <path d="M2 6a2 2 0 012-2h3.586a1 1 0 01.707.293l1.414 1.414A1 1 0 0010.414 6H16a2 2 0 012 2v7a2 2 0 01-2 2H4a2 2 0 01-2-2V6z"/>
</svg>`;

const GLOBE_ICON_SVG = `
<svg class="bookmark-icon fallback-icon" viewBox="0 0 20 20" fill="currentColor" width="14" height="14" aria-hidden="true">
  <path fill-rule="evenodd" d="M4.083 9h11.834a8 8 0 01-.77 4.04 7.95 7.95 0 01-2.054 2.766A7.956 7.956 0 0110 17a7.956 7.956 0 01-3.093-1.194 7.95 7.95 0 01-2.054-2.766A7.994 7.994 0 014.083 9zM10 2a8 8 0 00-7.92 6.942A7.995 7.995 0 004.083 9h11.834c.06-.307.083-.65.083-1a8 8 0 00-8-8z" clip-rule="evenodd"/>
</svg>`;

const CHEVRON_DOWN_SVG = `
<svg class="bookmark-arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="10" height="10" aria-hidden="true">
  <polyline points="4 6 8 10 12 6"></polyline>
</svg>`;

const OVERFLOW_ICON_SVG = `
<svg viewBox="0 0 16 16" fill="currentColor" width="12" height="12" aria-hidden="true">
  <path d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708z"/>
  <path d="M8.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L14.293 8 8.646 2.354a.5.5 0 0 1 0-.708z"/>
</svg>`;

export function getFaviconUrl(pageUrl: string): string {
  if (!pageUrl) return '';
  try {
    if (typeof chrome !== 'undefined' && chrome?.runtime?.id) {
      const url = new URL(chrome.runtime.getURL('/_favicon/'));
      url.searchParams.set('pageUrl', pageUrl);
      url.searchParams.set('size', '16');
      return url.toString();
    }
  } catch {
    // 降级处理
  }
  try {
    const origin = new URL(pageUrl).origin;
    return `${origin}/favicon.ico`;
  } catch {
    return '';
  }
}

export function parseBookmarkTree(nodes: any[]): BookmarkItem[] {
  if (!nodes || nodes.length === 0) return [];
  const root = nodes[0];
  // Chrome 书签树结构：root.children[0] 为 "Bookmarks bar" (id "1")
  let barNode = root;
  if (root && root.children && root.children.length > 0) {
    const foundBar = root.children.find((c: any) => c.id === '1' || c.title === 'Bookmarks bar' || c.title === '书签栏');
    barNode = foundBar || root.children[0];
  }

  function transformNode(n: any): BookmarkItem {
    const isFolder = !n.url && Array.isArray(n.children);
    return {
      id: String(n.id || Math.random()),
      title: n.title || (isFolder ? '未命名文件夹' : '未命名书签'),
      url: n.url,
      isFolder,
      children: isFolder ? (n.children || []).map(transformNode) : undefined
    };
  }

  if (barNode && Array.isArray(barNode.children)) {
    return barNode.children.map(transformNode);
  }
  return [];
}

export class BookmarksBarController {
  private container: HTMLElement;
  private trackEl: HTMLElement | null = null;
  private overflowBtn: HTMLButtonElement | null = null;
  private activeDropdown: HTMLElement | null = null;
  private bookmarks: BookmarkItem[] = [];
  private isVisible = true;
  private resizeObserver: ResizeObserver | null = null;
  private boundOnDocClick: (e: MouseEvent) => void;
  private boundOnKeyDown: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.boundOnDocClick = this.handleDocClick.bind(this);
    this.boundOnKeyDown = this.handleKeyDown.bind(this);
  }

  async init(): Promise<void> {
    this.container.classList.add('bookmarks-bar');
    this.container.innerHTML = `
      <div class="bookmarks-track" id="bookmarks-track"></div>
      <div class="bookmarks-overflow-wrap hidden" id="bookmarks-overflow-wrap">
        <button class="bookmark-chip bookmark-overflow-btn" id="bookmark-overflow-btn" title="更多书签" aria-label="更多书签">
          ${OVERFLOW_ICON_SVG}
        </button>
      </div>
    `;

    this.trackEl = this.container.querySelector('#bookmarks-track');
    this.overflowBtn = this.container.querySelector('#bookmark-overflow-btn');

    this.overflowBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleOverflowMenu();
    });

    document.addEventListener('click', this.boundOnDocClick);
    document.addEventListener('keydown', this.boundOnKeyDown);

    await this.loadBookmarks();
    this.render();

    this.setupListeners();
    this.setupResizeObserver();
  }

  setVisible(visible: boolean): void {
    this.isVisible = visible;
    if (visible) {
      this.container.classList.remove('hidden');
      this.recalculateOverflow();
    } else {
      this.container.classList.add('hidden');
      this.closeDropdown();
    }
  }

  getVisible(): boolean {
    return this.isVisible;
  }

  async loadBookmarks(): Promise<void> {
    if (typeof chrome !== 'undefined' && chrome?.bookmarks?.getTree) {
      try {
        const tree = await new Promise<any[]>((resolve) => {
          chrome.bookmarks.getTree((res) => resolve(res || []));
        });
        const parsed = parseBookmarkTree(tree);
        this.bookmarks = parsed.length > 0 ? parsed : MOCK_BOOKMARKS;
      } catch (e) {
        console.warn('[qipage] 获取 Chrome 书签异常，使用 Mock 降级:', e);
        this.bookmarks = MOCK_BOOKMARKS;
      }
    } else {
      this.bookmarks = MOCK_BOOKMARKS;
    }
  }

  private setupListeners(): void {
    if (typeof chrome !== 'undefined' && chrome?.bookmarks) {
      const reload = () => {
        void this.loadBookmarks().then(() => this.render());
      };
      chrome.bookmarks.onCreated?.addListener(reload);
      chrome.bookmarks.onRemoved?.addListener(reload);
      chrome.bookmarks.onChanged?.addListener(reload);
      chrome.bookmarks.onMoved?.addListener(reload);
      chrome.bookmarks.onChildrenReordered?.addListener(reload);
    }
  }

  private setupResizeObserver(): void {
    if (typeof window !== 'undefined' && typeof window.ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.isVisible) {
          this.recalculateOverflow();
        }
      });
      this.resizeObserver.observe(this.container);
    }
  }

  render(): void {
    if (!this.trackEl) return;
    this.closeDropdown();
    this.trackEl.innerHTML = '';

    if (this.bookmarks.length === 0) {
      const emptyTip = document.createElement('span');
      emptyTip.className = 'bookmarks-empty-tip';
      emptyTip.textContent = '书签栏为空';
      this.trackEl.appendChild(emptyTip);
      return;
    }

    this.bookmarks.forEach((item, index) => {
      const el = this.createBookmarkElement(item, index);
      this.trackEl?.appendChild(el);
    });

    // 稍后计算溢出
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => {
        this.recalculateOverflow();
      });
    } else {
      this.recalculateOverflow();
    }
  }

  private createBookmarkElement(item: BookmarkItem, index: number): HTMLElement {
    if (item.isFolder) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bookmark-chip bookmark-folder';
      btn.dataset.id = item.id;
      btn.dataset.index = String(index);
      btn.title = item.title;
      btn.innerHTML = `
        ${FOLDER_ICON_SVG}
        <span class="bookmark-title">${this.escapeHtml(item.title)}</span>
        ${CHEVRON_DOWN_SVG}
      `;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleFolderDropdown(btn, item);
      });
      return btn;
    }

    const a = document.createElement('a');
    a.className = 'bookmark-chip bookmark-link';
    a.href = item.url || '#';
    a.title = `${item.title}${item.url ? `\n${item.url}` : ''}`;
    a.dataset.id = item.id;
    a.dataset.index = String(index);

    const iconWrap = document.createElement('span');
    iconWrap.className = 'bookmark-icon-wrap';

    const favUrl = getFaviconUrl(item.url || '');
    if (favUrl) {
      const img = document.createElement('img');
      img.className = 'bookmark-favicon';
      img.src = favUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = () => {
        img.remove();
        iconWrap.innerHTML = GLOBE_ICON_SVG;
      };
      iconWrap.appendChild(img);
    } else {
      iconWrap.innerHTML = GLOBE_ICON_SVG;
    }

    const titleSpan = document.createElement('span');
    titleSpan.className = 'bookmark-title';
    titleSpan.textContent = item.title;

    a.appendChild(iconWrap);
    a.appendChild(titleSpan);

    return a;
  }

  private toggleFolderDropdown(anchor: HTMLElement, folder: BookmarkItem): void {
    if (this.activeDropdown && this.activeDropdown.dataset.anchorId === folder.id) {
      this.closeDropdown();
      return;
    }
    this.closeDropdown();
    this.openFolderDropdown(anchor, folder);
  }

  private openFolderDropdown(anchor: HTMLElement, folder: BookmarkItem): void {
    const dropdown = document.createElement('div');
    dropdown.className = 'bookmark-dropdown';
    dropdown.dataset.anchorId = folder.id;

    if (!folder.children || folder.children.length === 0) {
      dropdown.innerHTML = `<div class="dropdown-empty">文件夹为空</div>`;
    } else {
      folder.children.forEach((child) => {
        const itemEl = this.createDropdownItem(child);
        dropdown.appendChild(itemEl);
      });
    }

    document.body.appendChild(dropdown);
    this.positionDropdown(anchor, dropdown);
    this.activeDropdown = dropdown;
    anchor.classList.add('is-open');
  }

  private createDropdownItem(item: BookmarkItem): HTMLElement {
    if (item.isFolder) {
      const div = document.createElement('div');
      div.className = 'dropdown-item dropdown-folder-row';
      div.title = item.title;
      div.innerHTML = `
        ${FOLDER_ICON_SVG}
        <span class="dropdown-item-title">${this.escapeHtml(item.title)}</span>
        <span class="dropdown-item-count">${item.children?.length || 0}</span>
      `;
      div.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleFolderDropdown(div, item);
      });
      return div;
    }

    const a = document.createElement('a');
    a.className = 'dropdown-item';
    a.href = item.url || '#';
    a.title = `${item.title}${item.url ? `\n${item.url}` : ''}`;

    const iconWrap = document.createElement('span');
    iconWrap.className = 'bookmark-icon-wrap';
    const favUrl = getFaviconUrl(item.url || '');
    if (favUrl) {
      const img = document.createElement('img');
      img.className = 'bookmark-favicon';
      img.src = favUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = () => {
        img.remove();
        iconWrap.innerHTML = GLOBE_ICON_SVG;
      };
      iconWrap.appendChild(img);
    } else {
      iconWrap.innerHTML = GLOBE_ICON_SVG;
    }

    const titleSpan = document.createElement('span');
    titleSpan.className = 'dropdown-item-title';
    titleSpan.textContent = item.title;

    a.appendChild(iconWrap);
    a.appendChild(titleSpan);
    return a;
  }

  private toggleOverflowMenu(): void {
    if (this.activeDropdown && this.activeDropdown.dataset.anchorId === 'overflow') {
      this.closeDropdown();
      return;
    }
    if (!this.overflowBtn) return;
    this.closeDropdown();

    // 收集所有被隐藏的溢出书签
    const hiddenItems: BookmarkItem[] = [];
    const chips = this.trackEl?.querySelectorAll<HTMLElement>('.bookmark-chip') || [];
    chips.forEach((chip) => {
      if (chip.classList.contains('is-overflowed')) {
        const idx = Number(chip.dataset.index);
        if (!isNaN(idx) && this.bookmarks[idx]) {
          hiddenItems.push(this.bookmarks[idx]);
        }
      }
    });

    if (hiddenItems.length === 0) return;

    const dropdown = document.createElement('div');
    dropdown.className = 'bookmark-dropdown bookmark-overflow-dropdown';
    dropdown.dataset.anchorId = 'overflow';

    hiddenItems.forEach((item) => {
      dropdown.appendChild(this.createDropdownItem(item));
    });

    document.body.appendChild(dropdown);
    this.positionDropdown(this.overflowBtn, dropdown, true);
    this.activeDropdown = dropdown;
    this.overflowBtn.classList.add('is-open');
  }

  private positionDropdown(anchor: HTMLElement, dropdown: HTMLElement, alignRight = false): void {
    if (typeof window === 'undefined') return;
    const rect = anchor.getBoundingClientRect();
    const dropdownHeight = dropdown.offsetHeight || 200;
    const dropdownWidth = dropdown.offsetWidth || 220;

    let top = rect.bottom + 6;
    if (top + dropdownHeight > window.innerHeight && rect.top > dropdownHeight) {
      top = rect.top - dropdownHeight - 6;
    }

    let left = alignRight ? rect.right - dropdownWidth : rect.left;
    if (left + dropdownWidth > window.innerWidth - 8) {
      left = window.innerWidth - dropdownWidth - 8;
    }
    if (left < 8) left = 8;

    dropdown.style.top = `${Math.max(6, top)}px`;
    dropdown.style.left = `${left}px`;
  }

  public recalculateOverflow(): void {
    if (!this.trackEl || !this.container) return;
    const containerWidth = this.container.clientWidth;
    const overflowWrap = this.container.querySelector('#bookmarks-overflow-wrap') as HTMLElement | null;
    const chips = Array.from(this.trackEl.querySelectorAll<HTMLElement>('.bookmark-chip'));

    if (chips.length === 0) {
      overflowWrap?.classList.add('hidden');
      return;
    }

    // 先全部显示以便测量真实宽度
    chips.forEach((c) => c.classList.remove('is-overflowed'));
    overflowWrap?.classList.add('hidden');

    const OVERFLOW_BTN_WIDTH = 36;
    const PADDING_RESERVE = 24;
    const maxAvailableWidth = containerWidth - PADDING_RESERVE;

    let currentWidth = 0;
    let hasOverflow = false;
    const overflowIndices: number[] = [];

    for (let i = 0; i < chips.length; i++) {
      const chip = chips[i];
      const chipWidth = chip.offsetWidth + 4; // 包含间距
      // 若已有溢出，后续全部溢出；若当前加上溢出按钮超出限制，触发溢出
      if (hasOverflow || currentWidth + chipWidth + OVERFLOW_BTN_WIDTH > maxAvailableWidth) {
        hasOverflow = true;
        overflowIndices.push(i);
      } else {
        currentWidth += chipWidth;
      }
    }

    if (hasOverflow) {
      overflowIndices.forEach((idx) => chips[idx]?.classList.add('is-overflowed'));
      overflowWrap?.classList.remove('hidden');
    } else {
      overflowWrap?.classList.add('hidden');
    }
  }

  public closeDropdown(): void {
    if (this.activeDropdown) {
      this.activeDropdown.remove();
      this.activeDropdown = null;
    }
    this.container.querySelectorAll('.bookmark-chip.is-open').forEach((el) => {
      el.classList.remove('is-open');
    });
  }

  private handleDocClick(e: MouseEvent): void {
    if (!this.activeDropdown) return;
    const target = e.target as HTMLElement | null;
    if (target && (this.activeDropdown.contains(target) || this.container.contains(target))) {
      return;
    }
    this.closeDropdown();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      this.closeDropdown();
    }
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  destroy(): void {
    this.closeDropdown();
    if (typeof document !== 'undefined') {
      document.removeEventListener('click', this.boundOnDocClick);
      document.removeEventListener('keydown', this.boundOnKeyDown);
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }
}
