import type { LibrarySelection, ShortcutItem } from '../../types';
import { getBrandCandidates, getBuiltinShortcutIcon, getOnlineFaviconChannels } from '../../utils/brand-icons';
import { getFallbackLetter, getFaviconUrl, getLetterColor } from '../../utils/favicon';
import { catalogDataUrl, loadCatalog } from '../../utils/icon-catalog';
import { discoverIcons, type IconCandidate } from '../../utils/icon-discovery';
import { processIconFile } from '../../utils/icons';
import { isValidUrl, normalizeUrl } from '../../utils/url';

// ============================================================================
// 图标缩放校准与展示决策（完整保留原 index.ts 与 style.css 的全部视觉规则）
// ============================================================================

export type BrandScaleVariant = 'compact' | 'expanded' | 'default';

export interface BrandScaleRule {
  variant: BrandScaleVariant;
  /** 静态视觉校准缩放倍数：compact = 0.90，expanded = 1.04，default = 1 */
  scale: number;
  /** 悬停放大倍数（在基础缩放上叠加 1.04） */
  hoverScale: number;
  /** 对应的语义类名（便于样式迁移对照） */
  className: '' | 'shortcut-icon-scale-compact' | 'shortcut-icon-scale-expanded';
}

/**
 * 品牌图标视觉缩放校准：
 * - 自定义图标不做缩放干扰（1.00）；
 * - 视觉偏满/块面较重的品牌（GitHub / X / Twitter / Grok）缩小至 0.90；
 * - 细线或彩色留白偏多的品牌（Google / Bilibili / V2EX / 知乎 / 微博）放大至 1.04。
 */
export function getBrandScaleRule(
  url: string,
  name: string,
  hasCustomIcon: boolean
): BrandScaleRule {
  if (hasCustomIcon) {
    return { variant: 'default', scale: 1, hoverScale: 1.04, className: '' };
  }

  const u = (url || '').toLowerCase();
  const n = (name || '').toLowerCase();

  const isCompact =
    u.includes('github.com') ||
    u.includes('x.com') ||
    u.includes('twitter.com') ||
    u.includes('grok.com') ||
    n === 'github' ||
    n === 'x' ||
    n === 'grok';
  if (isCompact) {
    return {
      variant: 'compact',
      scale: 0.9,
      hoverScale: 0.936,
      className: 'shortcut-icon-scale-compact'
    };
  }

  const isExpanded =
    u.includes('google.') ||
    u.includes('bilibili.com') ||
    u.includes('v2ex.com') ||
    u.includes('zhihu.com') ||
    u.includes('weibo.com') ||
    n === 'google' ||
    n.includes('哔哩') ||
    n === 'v2ex';
  if (isExpanded) {
    return {
      variant: 'expanded',
      scale: 1.04,
      hoverScale: 1.0816,
      className: 'shortcut-icon-scale-expanded'
    };
  }

  return { variant: 'default', scale: 1, hoverScale: 1.04, className: '' };
}

export type ShortcutIconCandidateKind = 'custom' | 'library' | 'builtin' | 'favicon';

export interface ResolvedShortcutIconCandidate {
  kind: ShortcutIconCandidateKind;
  src: string;
  /**
   * 仅当使用内置纯黑单色矢量且未设置自定义纯色底时为 true；
   * 在深色主题下应用 `filter: invert(1) brightness(1.08)`，回退到 `_favicon` 时自动关闭。
   */
  invertOnDark: boolean;
  /**
   * 跨源或 `_favicon` 图像应标记 `data-glass-skip` 避免 `dom-snapshot` Canvas Taint；
   * 本地 `data:image/...` 与 `blob:` 矢量/位图天然同源安全。
   */
  glassSkip: boolean;
}

export type ShortcutBgMode = 'auto' | 'transparent' | 'custom';

export interface ShortcutIconDisplayPlan {
  /** 按优先级排列的图标候选链：customIcon/libraryIcon -> builtin 透明矢量 -> Chrome _favicon */
  candidates: ResolvedShortcutIconCandidate[];
  /** 首选候选在深色主题下是否应自动反白提亮 */
  shouldInvertDark: boolean;
  /** 是否包含需要按需补水的离线图标库引用（有 libraryIcon 但无 customIcon 时为 true） */
  needsLibraryHydration: boolean;
  libraryIcon?: LibrarySelection;
  scaleRule: BrandScaleRule;
  /** 全部候选失败或无 URL 时的首字母占位徽标 */
  fallbackLetter: string;
  fallbackColor: string;
  /** 底座底色决策 */
  bgMode: ShortcutBgMode;
  bgColorValue: string | undefined;
  isTransparentBg: boolean;
  hasCustomSolidBg: boolean;
}

export interface ShortcutIconInput {
  url: string;
  name: string;
  customIcon?: string | null;
  libraryIcon?: LibrarySelection;
  bgColor?: string;
}

function isSameOriginSafeSrc(src: string): boolean {
  return src.startsWith('data:') || src.startsWith('blob:');
}

/**
 * 统一快捷方式图标展示决策函数：
 * 1. 若存在 `customIcon`（含从离线图标库选中后固化的 DataURL），直接作为最高优先级，不加载内置矢量覆盖，不自动反白；
 * 2. 否则同步匹配 `brand-icons` 内置高清透明矢量（精确子域名优先，如 `gemini.google.com` 先于 `google.com`）；
 * 3. 追加 Chrome MV3 `_favicon` (128px) 作为兜底候选（标记 `glassSkip: true` 防 Canvas Taint）；
 * 4. 全部加载失败时回落到首字母彩色占位徽标；
 * 5. 纯黑单色透明矢量在深色模式且未指定自定义纯色底时标记 `invertOnDark: true`。
 */
export function resolveShortcutIconDisplay(
  input: ShortcutIconInput,
  options?: { faviconSize?: number }
): ShortcutIconDisplayPlan {
  const faviconSize = options?.faviconSize ?? 128;
  const trimmedBg = input.bgColor?.trim() || undefined;
  const isTransparentBg = trimmedBg === 'transparent';
  const hasCustomSolidBg = Boolean(trimmedBg && !isTransparentBg);
  const bgMode: ShortcutBgMode = isTransparentBg ? 'transparent' : hasCustomSolidBg ? 'custom' : 'auto';

  const customSrc = input.customIcon?.trim() || '';
  const hasCustomIcon = Boolean(customSrc);
  const builtin = hasCustomIcon || !input.url ? null : getBuiltinShortcutIcon(input.url);
  const shouldInvertDark = Boolean(builtin?.monochromeDark && !hasCustomIcon && !hasCustomSolidBg);

  const candidates: ResolvedShortcutIconCandidate[] = [];

  if (hasCustomIcon) {
    candidates.push({
      kind: input.libraryIcon ? 'library' : 'custom',
      src: customSrc,
      invertOnDark: false,
      glassSkip: !isSameOriginSafeSrc(customSrc)
    });
  } else if (builtin?.dataUrl) {
    candidates.push({
      kind: 'builtin',
      src: builtin.dataUrl,
      invertOnDark: shouldInvertDark,
      glassSkip: false
    });
  }

  if (input.url) {
    const favicon = getFaviconUrl(input.url, faviconSize);
    if (favicon && !candidates.some(item => item.src === favicon)) {
      candidates.push({
        kind: 'favicon',
        src: favicon,
        invertOnDark: false,
        glassSkip: true
      });
    }
  }

  return {
    candidates,
    shouldInvertDark,
    needsLibraryHydration: Boolean(input.libraryIcon && !hasCustomIcon),
    libraryIcon: input.libraryIcon,
    scaleRule: getBrandScaleRule(input.url, input.name, hasCustomIcon),
    fallbackLetter: getFallbackLetter(input.name, input.url),
    fallbackColor: getLetterColor(input.name || input.url),
    bgMode,
    bgColorValue: isTransparentBg ? 'transparent' : trimmedBg,
    isTransparentBg,
    hasCustomSolidBg
  };
}

/**
 * 根据 `LibrarySelection` 从本地离线图标库按需生成 SVG DataURL（用于着色预览或补水）。
 */
export async function resolveLibraryIconDataUrl(
  selection: LibrarySelection
): Promise<string | null> {
  try {
    const icons = await loadCatalog(selection.collection);
    const matched = icons.find(icon => icon.name === selection.name);
    if (!matched) return null;
    return catalogDataUrl(matched, selection.color);
  } catch {
    return null;
  }
}

// ============================================================================
// 快捷方式背景色预设（完整保留原编辑弹窗 10 项色板 + 上下文菜单快捷子集）
// ============================================================================

export interface ShortcutBgSwatch {
  /** 空字符串代表默认自适应底色，`'transparent'` 代表全透明，其余为 HEX 色值 */
  value: string;
  label: string;
  mode: ShortcutBgMode;
}

export const SHORTCUT_BG_SWATCHES: readonly ShortcutBgSwatch[] = [
  { value: '', label: '默认（自适应底色）', mode: 'auto' },
  { value: 'transparent', label: '全透明（无底盘与边框）', mode: 'transparent' },
  { value: '#ffffff', label: '纯白', mode: 'custom' },
  { value: '#f1f5f9', label: '浅灰', mode: 'custom' },
  { value: '#1e293b', label: '深石板灰', mode: 'custom' },
  { value: '#fee2e2', label: '柔粉', mode: 'custom' },
  { value: '#fef3c7', label: '暖杏', mode: 'custom' },
  { value: '#dcfce7', label: '薄荷', mode: 'custom' },
  { value: '#e0e7ff', label: '冰蓝', mode: 'custom' },
  { value: '#f3e8ff', label: '浅紫', mode: 'custom' }
] as const;

export const SHORTCUT_QUICK_BG_SWATCHES: readonly ShortcutBgSwatch[] = [
  SHORTCUT_BG_SWATCHES[0],
  SHORTCUT_BG_SWATCHES[1],
  SHORTCUT_BG_SWATCHES[2],
  SHORTCUT_BG_SWATCHES[4]
] as const;

// ============================================================================
// 智能抓图与权限申请封装（复用 brand-icons.ts + icon-discovery.ts）
// ============================================================================

export interface IconPermissionPrompt {
  origin: string;
  hostname: string;
  label: string;
}

export interface ShortcutIconDiscoveryOutcome {
  ok: boolean;
  aborted: boolean;
  normalizedUrl: string;
  granted: boolean;
  candidates: IconCandidate[];
  permissionPrompts: IconPermissionPrompt[];
  statusMessage: string;
  error?: string;
}

/**
 * 快捷方式智能抓图与站点权限申请封装：
 * 1. 校验并规范化网址；
 * 2. 并行检索国内外品牌矢量库 + 免授权在线 Favicon 渠道；
 * 3. 在用户点击手势内按需申请目标站点可选权限；获准后运行 `discoverIcons` 深度解析 HTML / Manifest / Apple-Touch-Icon；
 * 4. 聚合去重：品牌矢量与原站深度声明优先，二者皆空时降级展示在线高清 Favicon 渠道；
 * 5. 返回需要二次授权的跨子域来源（如 CDN 图标域名）供 UI 渲染授权按钮。
 */
export async function discoverShortcutIcons(options: {
  rawUrl: string;
  name?: string;
  origins?: string[];
  signal?: AbortSignal;
}): Promise<ShortcutIconDiscoveryOutcome> {
  const trimmedUrl = options.rawUrl.trim();
  const normalizedUrl = normalizeUrl(trimmedUrl);
  const trimmedName = (options.name ?? '').trim();

  if (!trimmedUrl || !isValidUrl(normalizedUrl)) {
    const message = '请输入有效的 HTTP 或 HTTPS 网址';
    return {
      ok: false,
      aborted: false,
      normalizedUrl: '',
      granted: false,
      candidates: [],
      permissionPrompts: [],
      statusMessage: message,
      error: message
    };
  }

  const controller = options.signal ? null : new AbortController();
  const signal = options.signal ?? controller!.signal;

  try {
    const brandTask = getBrandCandidates(normalizedUrl, trimmedName).catch(() => [] as IconCandidate[]);
    const onlineChannels = getOnlineFaviconChannels(normalizedUrl);

    let inPageResult: { candidates: IconCandidate[]; permissionOrigins: string[] } = {
      candidates: [],
      permissionOrigins: []
    };
    let granted = false;

    try {
      const requestedOrigins = options.origins?.length
        ? options.origins
        : [`${new URL(normalizedUrl).origin}/*`];
      if (typeof chrome !== 'undefined' && chrome.permissions?.request) {
        granted = await chrome.permissions.request({ origins: requestedOrigins });
      }
      if (granted && !signal.aborted) {
        inPageResult = await discoverIcons(normalizedUrl, signal);
      }
    } catch {
      // 权限未授予或用户取消时，依然保留品牌库与在线渠道。
    }

    if (signal.aborted) {
      return {
        ok: false,
        aborted: true,
        normalizedUrl,
        granted,
        candidates: [],
        permissionPrompts: [],
        statusMessage: ''
      };
    }

    const brandCandidates = await brandTask;
    if (signal.aborted) {
      return {
        ok: false,
        aborted: true,
        normalizedUrl,
        granted,
        candidates: [],
        permissionPrompts: [],
        statusMessage: ''
      };
    }

    const combined: IconCandidate[] =
      brandCandidates.length > 0 || inPageResult.candidates.length > 0
        ? [...brandCandidates, ...inPageResult.candidates]
        : onlineChannels;

    const seen = new Set<string>();
    const candidates: IconCandidate[] = [];
    for (const candidate of combined) {
      const key = candidate.dataUrl || candidate.url;
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push(candidate);
      }
    }

    const statusMessage = `${granted ? '' : '未授权网站访问；'}${
      candidates.length
        ? `已通过多渠道找到 ${candidates.length} 个图标方案，点击即可选用`
        : '未获取到匹配图标，可直接上传本地图片'
    }`;

    const permissionPrompts: IconPermissionPrompt[] = inPageResult.permissionOrigins.map(origin => {
      let hostname = origin;
      try {
        hostname = new URL(origin.replace(/\/\*$/, '')).hostname;
      } catch {
        hostname = origin;
      }
      return {
        origin,
        hostname,
        label: `授权获取 ${hostname} 深度图标`
      };
    });

    return {
      ok: true,
      aborted: false,
      normalizedUrl,
      granted,
      candidates,
      permissionPrompts,
      statusMessage
    };
  } catch (err) {
    if (signal.aborted) {
      return {
        ok: false,
        aborted: true,
        normalizedUrl,
        granted: false,
        candidates: [],
        permissionPrompts: [],
        statusMessage: ''
      };
    }
    const reason = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      aborted: false,
      normalizedUrl,
      granted: false,
      candidates: [],
      permissionPrompts: [],
      statusMessage: `获取失败：${reason}`,
      error: reason
    };
  }
}

// ============================================================================
// 本地图片上传转压缩 DataURL 封装
// ============================================================================

export const MAX_ICON_FILE_BYTES = 2 * 1024 * 1024;
export const ALLOWED_ICON_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/svg+xml',
  'image/webp'
] as const;

export type UploadIconOutcome =
  | { ok: true; dataUrl: string }
  | { ok: false; error: string };

/**
 * 将本地上传的图片文件校验并栅格化压缩为最大 256×256 的 PNG DataURL（隔离 SVG 防止脚本注入）。
 */
export async function uploadShortcutIconFile(file: File): Promise<UploadIconOutcome> {
  try {
    const dataUrl = await processIconFile(file);
    return { ok: true, dataUrl };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err) || '图标上传失败'
    };
  }
}

// ============================================================================
// 快捷方式表单校验、CRUD 与检索辅助
// ============================================================================

export type ShortcutFormValidation =
  | { ok: true; name: string; url: string }
  | { ok: false; field: 'name' | 'url'; error: string };

export function validateShortcutForm(rawName: string, rawUrl: string): ShortcutFormValidation {
  const name = rawName.trim();
  const trimmedUrl = rawUrl.trim();
  if (!name) {
    return { ok: false, field: 'name', error: '网站名称不能为空' };
  }
  if (!trimmedUrl) {
    return { ok: false, field: 'url', error: '网站地址不能为空' };
  }
  const normalized = normalizeUrl(trimmedUrl);
  if (!isValidUrl(normalized)) {
    return { ok: false, field: 'url', error: '请输入有效的 HTTP 或 HTTPS 网址' };
  }
  return { ok: true, name, url: normalized };
}

export function createShortcutItem(params: {
  name: string;
  url: string;
  customIcon?: string | null;
  libraryIcon?: LibrarySelection;
  bgColor?: string;
  now?: number;
}): ShortcutItem {
  const now = params.now ?? Date.now();
  return {
    id: `sc_${now}_${Math.random().toString(36).slice(2, 6)}`,
    name: params.name.trim(),
    url: normalizeUrl(params.url),
    libraryIcon: params.libraryIcon,
    customIcon: params.customIcon?.trim() || undefined,
    bgColor: params.bgColor?.trim() || undefined,
    createdAt: now
  };
}

export function upsertShortcutInList(
  list: readonly ShortcutItem[],
  draft: {
    id?: string | null;
    name: string;
    url: string;
    customIcon?: string | null;
    libraryIcon?: LibrarySelection;
    bgColor?: string;
  }
): { items: ShortcutItem[]; isNew: boolean; savedItem: ShortcutItem } {
  const next = [...list];
  const normalizedUrl = normalizeUrl(draft.url);
  const trimmedName = draft.name.trim();
  const customIcon = draft.customIcon?.trim() || undefined;
  const bgColor = draft.bgColor?.trim() || undefined;

  if (draft.id) {
    const idx = next.findIndex(item => item.id === draft.id);
    if (idx !== -1) {
      const updated: ShortcutItem = {
        ...next[idx],
        name: trimmedName,
        url: normalizedUrl,
        libraryIcon: draft.libraryIcon,
        customIcon,
        bgColor
      };
      next[idx] = updated;
      return { items: next, isNew: false, savedItem: updated };
    }
  }

  const created = createShortcutItem({
    name: trimmedName,
    url: normalizedUrl,
    customIcon,
    libraryIcon: draft.libraryIcon,
    bgColor
  });
  next.push(created);
  return { items: next, isNew: true, savedItem: created };
}

export function removeShortcutFromList(
  list: readonly ShortcutItem[],
  id: string
): ShortcutItem[] {
  return list.filter(item => item.id !== id);
}

/**
 * 模糊检索快捷方式（供 `GlassSearch` 快捷方式图层实时过滤）。
 */
export function filterShortcuts(
  shortcuts: readonly ShortcutItem[],
  query: string
): ShortcutItem[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...shortcuts];
  return shortcuts.filter(item => {
    let hostname = '';
    try {
      hostname = new URL(item.url).hostname.toLowerCase();
    } catch {
      hostname = '';
    }
    const haystack = `${item.name.toLowerCase()} ${hostname} ${item.url.toLowerCase()}`;
    return terms.every(term => haystack.includes(term));
  });
}

export type { IconCandidate };
