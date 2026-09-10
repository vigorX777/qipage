import type { LibrarySelection } from '../types';
import { ICON_COLLECTIONS, loadCatalog, catalogDataUrl, matchesIcon, type CatalogIcon } from '../utils/icon-catalog';

export function createIconLibrary(select: (dataUrl: string, selection: LibrarySelection) => void, cancelRequest: () => void, getSelection: () => LibrarySelection | undefined) {
  const toggle = document.getElementById('btn-library-icon')!;
  const panel = document.getElementById('icon-library')!;
  const grid = document.getElementById('library-grid')!;
  const search = document.getElementById('library-search') as HTMLInputElement;
  const collection = document.getElementById('library-collection') as HTMLSelectElement;
  const style = document.getElementById('library-style') as HTMLSelectElement;
  const color = document.getElementById('library-color') as HTMLInputElement;
  const count = document.getElementById('library-count')!;
  const more = document.getElementById('library-more')!;
  const source = document.getElementById('library-source') as HTMLAnchorElement;
  const original = document.getElementById('library-original')!;
  let catalog: CatalogIcon[] = [], selected: CatalogIcon | undefined;
  let ink: string | null = null, visible = 96, generation = 0;
  for (const item of ICON_COLLECTIONS) collection.add(new Option(item.name, item.id));
  function emit() {
    if (selected) select(catalogDataUrl(selected, ink), { collection: collection.value, name: selected.name, color: ink });
  }
  function render() {
    const results = catalog.filter(icon => (style.value === 'all' || icon.style === style.value) && matchesIcon(icon, search.value));
    grid.replaceChildren();
    count.textContent = results.length ? `${results.length} 个图标 · 已显示 ${Math.min(visible, results.length)} 个 · 离线可用` : '没有匹配图标，试试其他关键词或图标库';
    more.classList.toggle('hidden', results.length <= visible);
    original.setAttribute('aria-pressed', String(ink === null));
    for (const icon of results.slice(0, visible)) {
      const button = document.createElement('button'); button.type = 'button';
      button.className = 'icon-candidate library-icon'; button.title = icon.name;
      button.setAttribute('aria-label', icon.name); button.setAttribute('aria-pressed', String(selected?.name === icon.name));
      const img = document.createElement('img'); img.src = catalogDataUrl(icon, ink); img.alt = ''; img.loading = 'lazy';
      const label = document.createElement('span'); label.textContent = icon.name;
      button.append(img, label);
      button.addEventListener('click', () => {
        selected = icon; emit();
        grid.querySelectorAll('button').forEach(el => el.setAttribute('aria-pressed', String(el === button)));
      });
      grid.append(button);
    }
  }
  async function load(restored?: LibrarySelection) {
    const revision = ++generation;
    const info = ICON_COLLECTIONS.find(item => item.id === collection.value)!;
    style.replaceChildren(new Option('全部风格', 'all'), ...info.styles.map(([value, label]) => new Option(label, value)));
    if (collection.value === 'ph' && !restored) style.value = 'regular';
    source.href = info.url; source.textContent = info.name + ' ↗';
    selected = undefined; catalog = []; grid.replaceChildren(); more.classList.add('hidden');
    count.textContent = '正在加载图标库…';
    try {
      const data = await loadCatalog(collection.value);
      if (revision !== generation) return;
      catalog = data;
      if (restored) { selected = catalog.find(icon => icon.name === restored.name); if (selected) style.value = selected.style; }
      render();
    } catch { if (revision === generation) count.textContent = '图标库加载失败，请重新打开'; }
  }
  function setColor(value: string | null) { ink = value; if (value) color.value = value; render(); emit(); }
  for (const value of ['#3b82f6', '#14b8a6', '#22c55e', '#f59e0b', '#ef4444', '#ec4899', '#64748b', '#f8fafc']) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'library-swatch';
    button.style.background = value; button.setAttribute('aria-label', `图标颜色 ${value}`); button.title = value;
    button.addEventListener('click', () => setColor(value)); document.getElementById('library-swatches')!.append(button);
  }
  color.addEventListener('input', () => setColor(color.value));
  original.addEventListener('click', () => setColor(null));
  toggle.addEventListener('click', async () => {
    const open = panel.classList.contains('hidden'); cancelRequest();
    panel.classList.toggle('hidden', !open); toggle.setAttribute('aria-expanded', String(open));
    if (!open) { generation++; return; }
    const restored = getSelection();
    collection.value = restored?.collection || 'lucide'; ink = restored?.color || null;
    color.value = ink || '#3b82f6'; search.value = ''; visible = 96;
    await load(restored);
    if (!panel.classList.contains('hidden')) search.focus();
  });
  collection.addEventListener('change', () => { visible = 96; void load(); });
  search.addEventListener('input', () => { visible = 96; render(); });
  style.addEventListener('change', () => { visible = 96; render(); });
  more.addEventListener('click', () => { visible += 96; render(); });
  return { close() { generation++; panel.classList.add('hidden'); toggle.setAttribute('aria-expanded', 'false'); selected = undefined; } };
}
