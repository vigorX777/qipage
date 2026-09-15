import type { ShortcutItem } from '../types';
import { gridMinHeight, insertShortcut, pageMetrics, type ShortcutLayout } from '../utils/layout';

export function createShortcutGrid(options: {
  grid: HTMLElement; pages: HTMLElement; status: HTMLElement;
  /** 稳定的宽度来源（保持满宽的外层容器），避免视觉 Dock 收窄后影响列数计算 */
  widthSource?: HTMLElement;
  renderIcon: (box: HTMLElement, item: ShortcutItem) => void;
  edit: (item: ShortcutItem) => void;
  save: (items: ShortcutItem[]) => Promise<void>;
  error: (message: string) => void;
}) {
  const { grid, pages, status } = options;
  const widthSource = options.widthSource ?? grid.parentElement!;
  let items: ShortcutItem[] = [], layout: ShortcutLayout, page = 0;
  let metric = { columns: 6, capacity: 18, pages: 1, cell: 90 };
  let gesture: { id: string; x: number; y: number; pointer: number; active: boolean; insertion: number } | null = null;
  let ghost: HTMLElement | null = null;
  let keyboard: { id: string; original: ShortcutItem[] } | null = null;
  let suppressClick = false, saving = false;
  let hoverPage: number | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  function clearTimer() { clearTimeout(timer); timer = undefined; hoverPage = null; }
  function clearGesture() {
    if (gesture?.active) suppressClick = true;
    clearTimer(); ghost?.remove(); ghost = null;
    if (gesture && grid.hasPointerCapture(gesture.pointer)) grid.releasePointerCapture(gesture.pointer);
    gesture = null;
    grid.querySelectorAll('.insert-before,.insert-after,.dragging').forEach(el => el.classList.remove('insert-before', 'insert-after', 'dragging'));
  }
  function measure() {
    metric = pageMetrics(layout, widthSource.clientWidth, items.length);
    page = Math.min(page, metric.pages - 1);
  }
  type CardRecord = {
    card: HTMLElement;
    link: HTMLAnchorElement;
    box: HTMLElement;
    title: HTMLElement;
    prev: { url: string; name: string; customIcon?: string | null; bgColor?: string };
  };
  const cardCache = new Map<string, CardRecord>();

  function render(focusId?: string) {
    if (!layout) return;
    measure();
    const onPage = items.slice(page * metric.capacity, (page + 1) * metric.capacity);
    const usedRows = Math.ceil(onPage.length / metric.columns);
    grid.style.gridTemplateColumns = `repeat(${metric.columns}, ${metric.cell}px)`;
    grid.style.minHeight = `${gridMinHeight(layout, usedRows)}px`;
    grid.style.setProperty('--icon-size', `${layout.iconSize}px`);
    grid.style.setProperty('--icon-radius', `${layout.iconRadius}%`);

    const currentIds = new Set(items.map(i => i.id));
    for (const [id, rec] of cardCache) {
      if (!currentIds.has(id)) {
        rec.card.remove();
        cardCache.delete(id);
      }
    }

    const rows: HTMLElement[] = [];
    let row: HTMLElement | undefined;
    onPage.forEach((item, index) => {
      if (index % metric.columns === 0) {
        row = document.createElement('div');
        row.className = 'shortcut-row';
        rows.push(row);
      }
      let record = cardCache.get(item.id);
      if (!record) {
        const card = document.createElement('div');
        card.className = 'shortcut-card';
        card.dataset.id = item.id;
        const link = document.createElement('a');
        link.href = item.url;
        link.className = 'shortcut-link';
        link.draggable = false;
        link.setAttribute('aria-label', item.name);
        const box = document.createElement('div');
        box.className = 'shortcut-icon-box';
        options.renderIcon(box, item);
        const title = document.createElement('span');
        title.className = 'shortcut-title';
        title.textContent = item.name;
        link.append(box, title);
        link.addEventListener('keydown', event => keyMove(event, item.id));
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'shortcut-edit-trigger';
        edit.textContent = '⋮';
        edit.setAttribute('aria-label', `编辑 ${item.name}`);
        edit.addEventListener('click', () => {
          const cur = items.find(i => i.id === item.id) ?? item;
          options.edit(cur);
        });
        card.append(link, edit);
        record = {
          card,
          link,
          box,
          title,
          prev: { url: item.url, name: item.name, customIcon: item.customIcon, bgColor: item.bgColor }
        };
        cardCache.set(item.id, record);
      } else {
        const { prev, link, title, box } = record;
        const changed = prev.url !== item.url || prev.name !== item.name || prev.customIcon !== item.customIcon || prev.bgColor !== item.bgColor;
        if (changed) {
          link.href = item.url;
          link.setAttribute('aria-label', item.name);
          title.textContent = item.name;
          options.renderIcon(box, item);
          record.prev = { url: item.url, name: item.name, customIcon: item.customIcon, bgColor: item.bgColor };
        }
      }
      record.card.style.width = `${metric.cell}px`;
      record.card.classList.toggle('dragging', gesture?.active === true && gesture.id === item.id);
      record.card.classList.toggle('keyboard-moving', keyboard?.id === item.id);
      row!.append(record.card);
    });
    const end = document.createElement('div');
    end.className = 'shortcut-end';
    end.dataset.insertion = String(Math.min(items.length, (page + 1) * metric.capacity));
    end.setAttribute('aria-hidden', 'true');
    grid.replaceChildren(...rows, end);
    pages.replaceChildren();
    if (metric.pages > 1) {
      const makePage = (label: string, target: number, disabled: boolean) => {
        const button = document.createElement('button'); button.className = 'btn btn-secondary btn-sm';
        button.textContent = label; button.disabled = disabled; button.dataset.page = String(target);
        button.addEventListener('click', () => { if (!gesture) { page = target; render(); } });
        return button;
      };
      const label = document.createElement('span'); label.textContent = `${page + 1} / ${metric.pages}`;
      pages.append(makePage('上一页', page - 1, page === 0), label, makePage('下一页', page + 1, page === metric.pages - 1));
    }
    if (focusId) [...grid.querySelectorAll<HTMLElement>('[data-id]')].find(el => el.dataset.id === focusId)?.querySelector('a')?.focus();
  }
  async function commit(next: ShortcutItem[]) {
    if (saving) return;
    saving = true; grid.setAttribute('aria-busy', 'true');
    const previous = items; items = next; render();
    try { await options.save(next); status.textContent = '快捷方式顺序已保存'; }
    catch (err) { items = previous; render(); options.error(`排序保存失败：${String(err)}`); }
    finally { saving = false; grid.setAttribute('aria-busy', 'false'); }
  }
  function cancelKeyboard() {
    if (!keyboard) return;
    const id = keyboard.id; items = keyboard.original; keyboard = null;
    page = Math.floor(Math.max(0, items.findIndex(item => item.id === id)) / metric.capacity);
    render(id); status.textContent = '排序已取消';
  }
  function keyMove(event: KeyboardEvent, id: string) {
    if (saving) return;
    if (event.key === ' ') {
      event.preventDefault();
      if (!keyboard) { keyboard = { id, original: [...items] }; status.textContent = '已选中，使用方向键移动，空格确认，Esc 取消'; render(id); }
      else { const next = items; items = keyboard.original; keyboard = null; void commit(next).then(() => render(id)); }
    } else if (keyboard?.id === id && event.key === 'Escape') {
      event.preventDefault(); cancelKeyboard();
    } else if (keyboard?.id === id && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const from = items.findIndex(item => item.id === id);
      const delta = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -metric.columns, ArrowDown: metric.columns })[event.key]!;
      const to = Math.max(0, Math.min(items.length - 1, from + delta));
      items = insertShortcut(items, id, to + (to > from ? 1 : 0));
      page = Math.floor(to / metric.capacity); render(id); status.textContent = `第 ${to + 1} 位`;
    }
  }
  grid.addEventListener('dragstart', event => event.preventDefault());
  grid.addEventListener('click', event => {
    if (suppressClick || gesture?.active || keyboard) { event.preventDefault(); event.stopPropagation(); suppressClick = false; }
  }, true);
  grid.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (event.button !== 0 || saving || keyboard || (event.target as HTMLElement).closest('button')) return;
    const card = (event.target as HTMLElement).closest<HTMLElement>('[data-id]');
    if (card) gesture = { id: card.dataset.id!, x: event.clientX, y: event.clientY, pointer: event.pointerId, active: false, insertion: items.findIndex(i => i.id === card.dataset.id) };
  });
  grid.addEventListener('pointermove', event => {
    if (!gesture || event.pointerId !== gesture.pointer) return;
    if (!gesture.active) {
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 6) return;
      gesture.active = true; grid.setPointerCapture(event.pointerId);
      const card = [...grid.querySelectorAll<HTMLElement>('[data-id]')].find(el => el.dataset.id === gesture!.id)!;
      ghost = card.cloneNode(true) as HTMLElement; ghost.classList.add('drag-ghost'); ghost.style.width = `${metric.cell}px`;
      ghost.style.setProperty('--icon-size', `${layout.iconSize}px`); ghost.style.setProperty('--icon-radius', `${layout.iconRadius}%`);
      document.body.append(ghost); card.classList.add('dragging');
    }
    event.preventDefault();
    ghost!.style.left = `${event.clientX + 12}px`; ghost!.style.top = `${event.clientY + 12}px`;
    const under = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
    const pageButton = under?.closest<HTMLButtonElement>('button[data-page]');
    if (pageButton && !pageButton.disabled) {
      const target = Number(pageButton.dataset.page);
      if (hoverPage !== target) {
        clearTimer(); hoverPage = target;
        timer = setTimeout(() => { page = target; clearTimer(); render(); }, 600);
      }
    } else clearTimer();
    grid.querySelectorAll('.insert-before,.insert-after').forEach(el => el.classList.remove('insert-before', 'insert-after'));
    const card = under?.closest<HTMLElement>('#shortcuts-grid [data-id]');
    if (card) {
      const after = event.clientX > card.getBoundingClientRect().left + card.clientWidth / 2;
      gesture.insertion = items.findIndex(item => item.id === card.dataset.id) + Number(after);
      card.classList.add(after ? 'insert-after' : 'insert-before');
    } else if (under && grid.contains(under)) {
      gesture.insertion = Math.min(items.length, (page + 1) * metric.capacity);
      grid.querySelector('.shortcut-end')?.classList.add('insert-before');
    }
  });
  grid.addEventListener('pointerup', event => {
    if (!gesture) return;
    const { active, id, insertion } = gesture;
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const valid = under && grid.contains(under);
    clearGesture();
    if (active) {
      suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
      if (valid) void commit(insertShortcut(items, id, insertion));
    }
  });
  grid.addEventListener('pointercancel', clearGesture);
  document.addEventListener('pointerup', () => { setTimeout(() => { suppressClick = false; }, 0); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { clearGesture(); cancelKeyboard(); } });
  window.addEventListener('blur', clearGesture);
  new ResizeObserver(() => { if (layout) { const old = metric.columns; measure(); if (old !== metric.columns) { clearGesture(); render(); } } }).observe(widthSource);
  return {
    update(next: ShortcutItem[], nextLayout: ShortcutLayout, lastPage = false) {
      clearGesture(); keyboard = null; items = next; layout = nextLayout; measure();
      if (lastPage) page = metric.pages - 1;
      render();
    }
  };
}
