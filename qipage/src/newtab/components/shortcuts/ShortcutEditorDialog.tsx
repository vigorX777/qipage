import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowReloadHorizontalIcon,
  Delete02Icon,
  Search01Icon,
  SparklesIcon,
  Tick02Icon,
  Upload02Icon,
} from '@hugeicons/core-free-icons';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { GlassInput, GlassInputError } from '@/components/liquid-glass/glass-input';
import { GlassTabs, type GlassTabOption } from '@/components/liquid-glass/glass-tabs';
import { GlassSelect, type GlassSelectOption } from '@/components/liquid-glass/glass-select';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import type { LibrarySelection } from '@/types';
import {
  brandSuggestions,
  catalogDataUrl,
  ICON_COLLECTIONS,
  loadCatalog,
  matchesIcon,
  type CatalogIcon,
} from '@/utils/icon-catalog';
import { isValidUrl, normalizeUrl } from '@/utils/url';
import type { ShortcutEditorDialogProps } from '../../types-ui';
import {
  ALLOWED_ICON_MIME_TYPES,
  discoverShortcutIcons,
  SHORTCUT_BG_SWATCHES,
  uploadShortcutIconFile,
  validateShortcutForm,
  type IconCandidate,
  type IconPermissionPrompt,
} from '../../lib/shortcut-helpers';
import { ShortcutIconView } from './ShortcutIconView';

type IconSourceTab = 'discover' | 'library' | 'upload';

const LIBRARY_PAGE_SIZE = 72;

const LIBRARY_INK_PRESETS: readonly { value: string | null; label: string }[] = [
  { value: null, label: '默认 / 原色' },
  { value: '#334155', label: '深石板' },
  { value: '#f8fafc', label: '柔白' },
  { value: '#3b82f6', label: '晴空蓝' },
  { value: '#6366f1', label: '柔和靛' },
  { value: '#10b981', label: '青松绿' },
  { value: '#d97706', label: '暖琥珀' },
  { value: '#e15b64', label: '柔珊瑚' },
] as const;

const SOURCE_TAB_OPTIONS: readonly GlassTabOption<IconSourceTab>[] = [
  { value: 'discover', label: '智能获取' },
  { value: 'library', label: '离线图标' },
  { value: 'upload', label: '本地上传' },
];

const COLLECTION_OPTIONS: GlassSelectOption[] = ICON_COLLECTIONS.map((item) => ({
  value: item.id,
  label: item.name,
}));

function isSameOriginSrc(src: string): boolean {
  return src.startsWith('data:') || src.startsWith('blob:');
}

export function ShortcutEditorDialog({
  open,
  mode,
  shortcut,
  effectiveTheme,
  onOpenChange,
  onSave,
  onDelete,
  onNotify,
}: ShortcutEditorDialogProps) {
  // 表单核心状态
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [customIcon, setCustomIcon] = useState<string | undefined>(undefined);
  const [libraryIcon, setLibraryIcon] = useState<LibrarySelection | undefined>(undefined);
  const [bgColor, setBgColor] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // 校验与震颤反馈状态
  const [nameError, setNameError] = useState('');
  const [urlError, setUrlError] = useState('');
  const [errorAttempt, setErrorAttempt] = useState(0);
  const nameFieldRef = useRef<HTMLDivElement>(null);
  const urlFieldRef = useRef<HTMLDivElement>(null);

  // 三源图标切换
  const [iconTab, setIconTab] = useState<IconSourceTab>('discover');
  const [lensSyncKey, setLensSyncKey] = useState(0);
  const tabsWrapRef = useRef<HTMLDivElement>(null);

  // 1) 智能获取状态
  const [candidates, setCandidates] = useState<IconCandidate[]>([]);
  const [permissionPrompts, setPermissionPrompts] = useState<IconPermissionPrompt[]>([]);
  const [discoverStatus, setDiscoverStatus] = useState('');
  const discoverAbortRef = useRef<AbortController | null>(null);

  // 2) 15,705 离线图标库状态
  const [collection, setCollection] = useState<string>('lucide');
  const [styleFilter, setStyleFilter] = useState<string>('line');
  const [libraryQuery, setLibraryQuery] = useState('');
  const [inkColor, setInkColor] = useState<string | null>(null);
  const [catalogIcons, setCatalogIcons] = useState<CatalogIcon[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [visibleCount, setVisibleCount] = useState(LIBRARY_PAGE_SIZE);
  const [brandPicks, setBrandPicks] = useState<{ icon: CatalogIcon; selection: LibrarySelection }[]>([]);

  // 3) 本地上传状态
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 删除二次确认 AlertDialog
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // 打开弹窗时初始化表单
  useEffect(() => {
    if (!open) {
      discoverAbortRef.current?.abort();
      discoverAbortRef.current = null;
      setDeleteConfirmOpen(false);
      return;
    }

    const initialName = mode === 'edit' && shortcut ? shortcut.name : '';
    const initialUrl = mode === 'edit' && shortcut ? shortcut.url : '';
    const initialCustom = mode === 'edit' && shortcut ? shortcut.customIcon : undefined;
    const initialLib = mode === 'edit' && shortcut ? shortcut.libraryIcon : undefined;
    const initialBg = mode === 'edit' && shortcut ? shortcut.bgColor ?? '' : '';

    setName(initialName);
    setUrl(initialUrl);
    setCustomIcon(initialCustom);
    setLibraryIcon(initialLib);
    setBgColor(initialBg);
    setNameError('');
    setUrlError('');
    setErrorAttempt(0);
    setSaving(false);

    setCandidates([]);
    setPermissionPrompts([]);
    setDiscoverStatus('');
    setUploadError('');
    setDragActive(false);

    if (initialLib) {
      setIconTab('library');
      setCollection(initialLib.collection);
      if (initialLib.collection === 'ph') {
        setStyleFilter(initialLib.name.match(/-(thin|light|bold|fill|duotone)$/)?.[1] || 'regular');
      } else if (initialLib.collection === 'ant') {
        setStyleFilter(/fill|filled/.test(initialLib.name) ? 'fill' : 'line');
      } else {
        const colMeta = ICON_COLLECTIONS.find((c) => c.id === initialLib.collection);
        setStyleFilter(colMeta?.styles[0]?.[0] ?? 'line');
      }
      setInkColor(initialLib.color);
    } else {
      setIconTab('discover');
      setCollection('lucide');
      setStyleFilter('line');
      setInkColor(null);
    }
    setLibraryQuery('');
    setVisibleCount(LIBRARY_PAGE_SIZE);
  }, [open, mode, shortcut]);

  // 弹窗进场 RAF / 350ms / 680ms 与外层 ResizeObserver 同步 GlassLens 几何尺寸，彻底杜绝缩放态锁死窄透镜切字
  useEffect(() => {
    if (!open) return;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const syncLens = () => {
      setLensSyncKey((n) => n + 1);
      window.dispatchEvent(new Event('resize'));
    };

    let rafId = 0;
    let rafInnerId = 0;
    const timers: number[] = [];

    rafId = window.requestAnimationFrame(() => {
      rafInnerId = window.requestAnimationFrame(syncLens);
    });

    if (!reduced) {
      timers.push(window.setTimeout(syncLens, 350));
      timers.push(window.setTimeout(syncLens, 680));
    }

    const wrap = tabsWrapRef.current;
    let ro: ResizeObserver | null = null;
    let roTimer = 0;
    let lastWidth = wrap?.clientWidth ?? 0;
    if (wrap && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        const nextWidth = wrap.clientWidth;
        if (nextWidth > 0 && Math.abs(nextWidth - lastWidth) >= 2) {
          lastWidth = nextWidth;
          window.clearTimeout(roTimer);
          roTimer = window.setTimeout(syncLens, 80);
        }
      });
      ro.observe(wrap);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.cancelAnimationFrame(rafInnerId);
      timers.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(roTimer);
      ro?.disconnect();
    };
  }, [open]);

  // 组件卸载时中止进行中的抓取
  useEffect(() => {
    return () => {
      discoverAbortRef.current?.abort();
    };
  }, []);

  // 按需加载选中的离线图标集合
  useEffect(() => {
    if (!open || iconTab !== 'library') return;
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError('');
    void loadCatalog(collection)
      .then((icons) => {
        if (cancelled) return;
        setCatalogIcons(icons);
        setCatalogLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setCatalogIcons([]);
        setCatalogError(err instanceof Error ? err.message : '图标库加载失败');
        setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, iconTab, collection]);

  // 根据当前网址自动匹配离线品牌图标建议
  useEffect(() => {
    if (!open || iconTab !== 'library') return;
    const normalized = normalizeUrl(url);
    if (!normalized || !isValidUrl(normalized)) {
      setBrandPicks([]);
      return;
    }
    let cancelled = false;
    void brandSuggestions(normalized)
      .then((list) => {
        if (!cancelled) setBrandPicks(list);
      })
      .catch(() => {
        if (!cancelled) setBrandPicks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, iconTab, url]);

  const currentCollectionMeta = useMemo(
    () => ICON_COLLECTIONS.find((c) => c.id === collection) ?? ICON_COLLECTIONS[0],
    [collection],
  );

  const styleTabOptions = useMemo<GlassTabOption<string>[]>(() => {
    if (currentCollectionMeta.styles.length <= 1) return [];
    return currentCollectionMeta.styles.map(([value, label]) => ({ value, label }));
  }, [currentCollectionMeta]);

  // 过滤后的离线图标列表
  const filteredCatalogIcons = useMemo(() => {
    const hasStyles = currentCollectionMeta.styles.length > 1;
    const query = libraryQuery.trim();
    return catalogIcons.filter((icon) => {
      if (hasStyles && icon.style !== styleFilter) return false;
      if (query && !matchesIcon(icon, query)) return false;
      return true;
    });
  }, [catalogIcons, currentCollectionMeta.styles.length, styleFilter, libraryQuery]);

  // 仅渲染前 visibleCount 枚图标（默认 72，点击加载更多递增 72，防 15,705 DOM 卡顿）
  const visibleCatalogEntries = useMemo(() => {
    const slice = filteredCatalogIcons.slice(0, visibleCount);
    return slice.map((icon) => ({
      icon,
      previewUrl: catalogDataUrl(icon, inkColor),
    }));
  }, [filteredCatalogIcons, visibleCount, inkColor]);

  // 筛选条件变化时重置分页
  useEffect(() => {
    setVisibleCount(LIBRARY_PAGE_SIZE);
  }, [collection, styleFilter, libraryQuery]);

  const handleCollectionChange = (next: string | null) => {
    if (!next) return;
    setCollection(next);
    const meta = ICON_COLLECTIONS.find((c) => c.id === next);
    setStyleFilter(meta?.styles[0]?.[0] ?? 'line');
  };

  const handleSelectLibraryIcon = (icon: CatalogIcon, targetCollection = collection, overrideColor = inkColor) => {
    const nextSelection: LibrarySelection = {
      collection: targetCollection,
      name: icon.name,
      color: overrideColor,
    };
    setLibraryIcon(nextSelection);
    setCustomIcon(catalogDataUrl(icon, overrideColor));
  };

  const handleInkColorChange = (nextColor: string | null) => {
    setInkColor(nextColor);
    if (!libraryIcon) return;
    // 若当前已选中该集合中的图标，实时重新着色并刷新顶部预览
    const matched =
      catalogIcons.find((item) => item.name === libraryIcon.name) ??
      brandPicks.find((pick) => pick.selection.name === libraryIcon.name)?.icon;
    if (matched) {
      setLibraryIcon({ ...libraryIcon, color: nextColor });
      setCustomIcon(catalogDataUrl(matched, nextColor));
    } else if (libraryIcon.collection !== collection) {
      void loadCatalog(libraryIcon.collection)
        .then((icons) => {
          const found = icons.find((item) => item.name === libraryIcon.name);
          if (!found) return;
          setLibraryIcon({ ...libraryIcon, color: nextColor });
          setCustomIcon(catalogDataUrl(found, nextColor));
        })
        .catch(() => {
          // 忽略偶发加载异常
        });
    }
  };

  // 智能抓图（返回 Promise 供 GlassButton 原生 pending 态消费）
  const runDiscoverIcons = useCallback(
    async (origins?: string[]) => {
      discoverAbortRef.current?.abort();
      const controller = new AbortController();
      discoverAbortRef.current = controller;

      const outcome = await discoverShortcutIcons({
        rawUrl: url,
        name,
        origins,
        signal: controller.signal,
      });

      if (outcome.aborted) return;

      if (!outcome.ok) {
        setDiscoverStatus(outcome.statusMessage);
        if (outcome.error && !isValidUrl(normalizeUrl(url))) {
          setUrlError(outcome.error);
          setErrorAttempt((n) => n + 1);
          const urlInput = urlFieldRef.current?.querySelector('input');
          urlInput?.dispatchEvent(new Event('invalid'));
          urlInput?.focus();
        }
        return;
      }

      setCandidates(outcome.candidates);
      setPermissionPrompts(outcome.permissionPrompts);
      setDiscoverStatus(outcome.statusMessage);
    },
    [url, name],
  );

  // 本地上传处理
  const processUploadedFile = async (file: File | null | undefined) => {
    if (!file) return;
    setUploading(true);
    setUploadError('');
    try {
      const outcome = await uploadShortcutIconFile(file);
      if (!outcome.ok) {
        setUploadError(outcome.error);
        onNotify(outcome.error, { variant: 'error', gather: false });
        return;
      }
      setCustomIcon(outcome.dataUrl);
      setLibraryIcon(undefined);
      onNotify('本地图标已应用', { gather: false });
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    void processUploadedFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    void processUploadedFile(file);
  };

  const handleResetIcon = () => {
    setCustomIcon(undefined);
    setLibraryIcon(undefined);
    setUploadError('');
    onNotify('已恢复默认智能图标', { gather: false });
  };

  // 触发表单提交校验（触发 GlassInput 200ms 物理震颤 + GlassInputError 悬浮胶囊）
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const validation = validateShortcutForm(name, url);
    if (!validation.ok) {
      const nextAttempt = errorAttempt + 1;
      setErrorAttempt(nextAttempt);
      if (validation.field === 'name') {
        setNameError(validation.error);
        setUrlError('');
        const input = nameFieldRef.current?.querySelector('input');
        input?.dispatchEvent(new Event('invalid'));
        input?.focus();
      } else {
        setUrlError(validation.error);
        setNameError('');
        const input = urlFieldRef.current?.querySelector('input');
        input?.dispatchEvent(new Event('invalid'));
        input?.focus();
      }
      return;
    }

    setNameError('');
    setUrlError('');
    setSaving(true);
    try {
      await onSave({
        id: mode === 'edit' ? shortcut?.id : undefined,
        name: validation.name,
        url: validation.url,
        customIcon: customIcon?.trim() || undefined,
        libraryIcon,
        bgColor: bgColor.trim() || undefined,
      });
      onOpenChange(false);
    } catch (err) {
      onNotify(`保存失败：${err instanceof Error ? err.message : String(err)}`, {
        variant: 'error',
        gather: false,
      });
    } finally {
      setSaving(false);
    }
  };

  // 删除确认回调
  const handleConfirmDelete = async () => {
    if (!shortcut || !onDelete) return;
    try {
      await onDelete(shortcut.id);
      setDeleteConfirmOpen(false);
      onOpenChange(false);
      onNotify(`已删除「${shortcut.name}」`, { gather: false });
    } catch (err) {
      onNotify(`删除失败：${err instanceof Error ? err.message : String(err)}`, {
        variant: 'error',
        gather: false,
      });
      throw err;
    }
  };

  const normalizedPreviewUrl = useMemo(() => normalizeUrl(url), [url]);

  const activeCustomHex = useMemo(() => {
    if (/^#[0-9a-f]{6}$/i.test(bgColor)) return bgColor;
    return '#ffffff';
  }, [bgColor]);

  const isPresetBg = useMemo(
    () => SHORTCUT_BG_SWATCHES.some((s) => s.value === bgColor),
    [bgColor],
  );

  const remainingLibraryCount = Math.max(0, filteredCatalogIcons.length - visibleCount);

  return (
    <>
      <GlassDialog open={open} onOpenChange={onOpenChange}>
        <GlassDialogContent className="!w-[min(33rem,calc(100%-2rem))] max-w-[33rem]">
          <GlassDialogTitle>
            {mode === 'edit' ? '编辑快捷方式' : '新建快捷方式'}
          </GlassDialogTitle>

          <form
            noValidate
            onSubmit={(e) => void handleSubmit(e)}
            className="flex min-h-0 flex-1 flex-col"
          >
            {/* 独立滚动内容区（内层 overflow-x-clip 隔绝 GlassInput WebGL 画布外扩，杜绝横向滚动裁切左侧表单） */}
            <div className="qipage-scrollbar -mx-2 flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-2 py-0.5">
              <div className="flex min-w-0 flex-col gap-4 overflow-x-clip">
              {/* 顶部紧凑双栏：左 64×64 实时预览 + 右名称/网址两行输入 */}
              <div className="flex items-start gap-4">
                <div className="flex shrink-0 flex-col items-center gap-1.5 pt-1">
                  <ShortcutIconView
                    url={normalizedPreviewUrl}
                    name={name || '启'}
                    customIcon={customIcon}
                    libraryIcon={libraryIcon}
                    bgColor={bgColor || undefined}
                    effectiveTheme={effectiveTheme}
                    size={64}
                    radiusPercent={33}
                  />
                  {(customIcon || libraryIcon) && (
                    <button
                      type="button"
                      onClick={handleResetIcon}
                      className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium text-neutral-500 transition-colors hover:bg-black/[0.06] hover:text-neutral-800 outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-neutral-100"
                    >
                      恢复默认
                    </button>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                  <div ref={nameFieldRef}>
                    <Field name="shortcut-name" invalid={Boolean(nameError)} className="flex flex-col gap-1">
                      <FieldLabel className="sr-only">网站名称</FieldLabel>
                      <GlassInput
                        size="md"
                        material="tinted"
                        className="w-full bg-[#eceff4] text-neutral-900 dark:bg-[#282e3b] dark:text-white"
                        placeholder="网站名称（如 GitHub、知乎）"
                        clearLabel="清空网站名称"
                        value={name}
                        onValueChange={(next) => {
                          setName(next);
                          if (nameError) setNameError('');
                        }}
                      />
                      {nameError && (
                        <GlassInputError key={`name-err-${errorAttempt}`} match={true}>
                          {nameError}
                        </GlassInputError>
                      )}
                    </Field>
                  </div>

                  <div ref={urlFieldRef}>
                    <Field name="shortcut-url" invalid={Boolean(urlError)} className="flex flex-col gap-1">
                      <FieldLabel className="sr-only">网站地址</FieldLabel>
                      <GlassInput
                        size="md"
                        material="tinted"
                        type="url"
                        className="w-full bg-[#eceff4] text-neutral-900 dark:bg-[#282e3b] dark:text-white"
                        placeholder="网站地址（https://example.com）"
                        clearLabel="清空网站地址"
                        value={url}
                        onValueChange={(next) => {
                          setUrl(next);
                          if (urlError) setUrlError('');
                        }}
                      />
                      {urlError && (
                        <GlassInputError key={`url-err-${errorAttempt}`} match={true}>
                          {urlError}
                        </GlassInputError>
                      )}
                    </Field>
                  </div>
                </div>
              </div>

              {/* 三源图标切换（均衡四字等宽 GlassTabs，确保透镜 100% 包裹不切字） */}
              <div className="flex flex-col gap-3">
                <div ref={tabsWrapRef} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold tracking-wide text-neutral-600 dark:text-neutral-300">
                    图标来源
                  </span>
                  <GlassTabs
                    key={`source-tabs-${lensSyncKey}`}
                    aria-label="图标来源切换"
                    size="md"
                    className="[&_[role=radio]]:min-w-[88px] [&_[role=radio]]:px-4"
                    value={iconTab}
                    onValueChange={setIconTab}
                    options={SOURCE_TAB_OPTIONS}
                  />
                </div>

                {/* Tab 1: 智能获取 */}
                {iconTab === 'discover' && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-black/[0.07] bg-[#f4f6f9] p-3.5 dark:border-white/[0.09] dark:bg-[#1f2430]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                        自动检索品牌矢量库与目标站点高清图标声明（按需请求临时站点权限）。
                      </p>
                      <GlassButton
                        size="md"
                        material="tinted"
                        icon={<HugeiconsIcon icon={SparklesIcon} />}
                        iconPosition="start"
                        className="bg-[#0088ff] text-white dark:bg-[#0091ff]"
                        onClick={() => runDiscoverIcons()}
                      >
                        获取图标
                      </GlassButton>
                    </div>

                    {discoverStatus && (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {discoverStatus}
                      </p>
                    )}

                    {candidates.length > 0 && (
                      <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                        {candidates.map((candidate) => {
                          const src = candidate.dataUrl || candidate.url;
                          const selected = customIcon === src && !libraryIcon;
                          return (
                            <button
                              key={src}
                              type="button"
                              title={`${candidate.source}${candidate.vector ? ' · 矢量' : candidate.width ? ` · ${candidate.width}×${candidate.height}` : ''}`}
                              onClick={() => {
                                setCustomIcon(src);
                                setLibraryIcon(undefined);
                              }}
                              className={`group flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition-all outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                                selected
                                  ? 'border-[#0088ff] bg-[#0088ff]/10 ring-1 ring-[#0088ff]/40'
                                  : 'border-black/[0.07] bg-white/80 hover:border-black/20 hover:bg-white dark:border-white/[0.1] dark:bg-[#282e3b] dark:hover:bg-[#313847]'
                              }`}
                            >
                              <div className="flex size-10 items-center justify-center overflow-hidden rounded-lg bg-[#eef1f5] dark:bg-[#1c212c]">
                                <img
                                  src={src}
                                  alt={candidate.source}
                                  data-glass-skip={!isSameOriginSrc(src) ? '' : undefined}
                                  className="size-7 object-contain"
                                />
                              </div>
                              <span className="w-full truncate text-[10.5px] font-medium text-neutral-600 dark:text-neutral-300">
                                {candidate.source}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {permissionPrompts.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {permissionPrompts.map((prompt) => (
                          <GlassButton
                            key={prompt.origin}
                            size="sm"
                            material="tinted"
                            className="bg-[#e5e8ef] text-neutral-900 dark:bg-[#2f3646] dark:text-white"
                            onClick={() => runDiscoverIcons([prompt.origin])}
                          >
                            {prompt.label}
                          </GlassButton>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: 15,705 离线图标库 */}
                {iconTab === 'library' && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-black/[0.07] bg-[#f4f6f9] p-3.5 dark:border-white/[0.09] dark:bg-[#1f2430]">
                    <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="font-medium text-neutral-700 dark:text-neutral-200">
                        内置 15,705 枚本地离线图标
                      </span>
                      <span>零外网请求 · 支持自定义着色</span>
                    </div>

                    {/* 集合选择（GlassSelect 48px） + 中英文检索（GlassInput 48px） */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <GlassSelect
                        label="图标集合"
                        className="!w-full"
                        value={collection}
                        onValueChange={handleCollectionChange}
                        options={COLLECTION_OPTIONS}
                      />
                      <div className="flex flex-col gap-2">
                        <span className="text-sm font-medium text-neutral-900 dark:text-white">
                          搜索图标
                        </span>
                        <GlassInput
                          size="lg"
                          material="tinted"
                          className="w-full bg-[#e6eaf0] text-neutral-900 dark:bg-[#2b3140] dark:text-white"
                          start={<HugeiconsIcon icon={Search01Icon} />}
                          placeholder="搜索中英文关键词…"
                          clearLabel="清空搜索词"
                          value={libraryQuery}
                          onValueChange={setLibraryQuery}
                        />
                      </div>
                    </div>

                    {/* Phosphor 6 种笔触 / Ant Design 2 种风格切换（紧凑 GlassTabs size="sm"） */}
                    {styleTabOptions.length > 0 && (
                      <div className="flex items-center justify-between gap-2 overflow-x-auto py-0.5">
                        <span className="shrink-0 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                          笔触风格
                        </span>
                        <GlassTabs
                          aria-label="图标笔触风格"
                          size="sm"
                          value={styleFilter}
                          onValueChange={setStyleFilter}
                          options={styleTabOptions}
                        />
                      </div>
                    )}

                    {/* 图标前景色选择器 + 预设色点 */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                        图标前景色
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {LIBRARY_INK_PRESETS.map((preset) => {
                          const active = inkColor === preset.value;
                          return (
                            <button
                              key={preset.value ?? 'default'}
                              type="button"
                              title={preset.label}
                              aria-label={preset.label}
                              aria-pressed={active}
                              onClick={() => handleInkColorChange(preset.value)}
                              className={`relative flex size-6 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-110 outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                                active
                                  ? 'border-[#0088ff] ring-2 ring-[#0088ff]/40'
                                  : 'border-black/15 dark:border-white/25'
                              }`}
                              style={
                                preset.value
                                  ? { backgroundColor: preset.value }
                                  : {
                                      backgroundImage:
                                        'linear-gradient(135deg, #94a3b8 0%, #60a5fa 50%, #cbd5e1 100%)',
                                    }
                              }
                            >
                              {active && (
                                <span
                                  className={`size-1.5 rounded-full ${
                                    preset.value === '#f8fafc'
                                      ? 'bg-neutral-700'
                                      : 'bg-white shadow-[0_0_2px_rgba(0,0,0,0.45)]'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                        <label
                          title="自定义前景色"
                          className="relative flex size-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-neutral-400 text-[10px] font-bold text-neutral-600 transition-transform hover:scale-110 dark:border-neutral-500 dark:text-neutral-300"
                        >
                          <input
                            type="color"
                            aria-label="自定义图标前景色"
                            value={inkColor ?? '#3b82f6'}
                            onChange={(e) => handleInkColorChange(e.target.value)}
                            className="absolute inset-0 size-full cursor-pointer opacity-0"
                          />
                          <span>+</span>
                        </label>
                      </div>
                    </div>

                    {/* 品牌智能推荐条 */}
                    {brandPicks.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#e9edf3] px-2.5 py-2 dark:bg-[#262c39]">
                        <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                          品牌推荐
                        </span>
                        {brandPicks.map(({ icon, selection }) => {
                          const preview = catalogDataUrl(icon, inkColor);
                          const selected =
                            libraryIcon?.collection === selection.collection &&
                            libraryIcon?.name === selection.name;
                          return (
                            <button
                              key={icon.name}
                              type="button"
                              onClick={() => handleSelectLibraryIcon(icon, selection.collection, inkColor)}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                                selected
                                  ? 'border-[#0088ff] bg-[#0088ff]/12 text-[#0070d6] dark:text-[#66b8ff]'
                                  : 'border-black/10 bg-white/85 text-neutral-700 hover:bg-white dark:border-white/15 dark:bg-[#303746] dark:text-neutral-200'
                              }`}
                            >
                              <img src={preview} alt="" className="size-3.5 object-contain" />
                              <span>{icon.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* 离线图标分页网格（每页 72 个） */}
                    {catalogLoading ? (
                      <div className="flex h-36 items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
                        正在载入离线图标库…
                      </div>
                    ) : catalogError ? (
                      <div className="flex h-28 items-center justify-center text-xs text-red-500">
                        {catalogError}
                      </div>
                    ) : visibleCatalogEntries.length === 0 ? (
                      <div className="flex h-28 items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
                        未找到匹配「{libraryQuery}」的图标
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                          <span>
                            共 {filteredCatalogIcons.length.toLocaleString()} 个图标，当前显示{' '}
                            {visibleCatalogEntries.length} 个
                          </span>
                          <span>点击即可选用</span>
                        </div>
                        <div className="qipage-scrollbar grid max-h-56 grid-cols-6 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-8">
                          {visibleCatalogEntries.map(({ icon, previewUrl }) => {
                            const selected =
                              libraryIcon?.collection === collection &&
                              libraryIcon?.name === icon.name;
                            return (
                              <button
                                key={icon.name}
                                type="button"
                                title={icon.name}
                                aria-label={`选择图标 ${icon.name}`}
                                aria-pressed={selected}
                                onClick={() => handleSelectLibraryIcon(icon)}
                                className={`flex aspect-square cursor-pointer items-center justify-center rounded-xl border transition-all outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                                  selected
                                    ? 'border-[#0088ff] bg-[#0088ff]/12 ring-1 ring-[#0088ff]/40'
                                    : 'border-transparent bg-white/80 hover:border-black/12 hover:bg-white dark:bg-[#282e3b] dark:hover:border-white/20 dark:hover:bg-[#323949]'
                                }`}
                              >
                                <img
                                  src={previewUrl}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  className="size-6 object-contain"
                                />
                              </button>
                            );
                          })}
                        </div>
                        {remainingLibraryCount > 0 && (
                          <div className="flex justify-center pt-1">
                            <GlassButton
                              size="sm"
                              material="tinted"
                              className="bg-[#e5e8ef] text-neutral-900 dark:bg-[#2f3646] dark:text-white"
                              onClick={() => setVisibleCount((prev) => prev + LIBRARY_PAGE_SIZE)}
                            >
                              加载更多（剩余 {remainingLibraryCount.toLocaleString()} 个）
                            </GlassButton>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Tab 3: 本地上传 */}
                {iconTab === 'upload' && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-black/[0.07] bg-[#f4f6f9] p-3.5 dark:border-white/[0.09] dark:bg-[#1f2430]">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => fileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={handleDrop}
                      className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                        dragActive
                          ? 'border-[#0088ff] bg-[#0088ff]/10'
                          : 'border-black/15 bg-white/70 hover:border-black/25 hover:bg-white dark:border-white/18 dark:bg-[#282e3b] dark:hover:border-white/30'
                      }`}
                    >
                      <HugeiconsIcon
                        icon={Upload02Icon}
                        className="size-6 text-neutral-600 dark:text-neutral-300"
                      />
                      <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                        {uploading ? '正在压缩并应用图标…' : '点击选择或拖拽图片到此处'}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        支持 PNG / JPG / SVG / WebP，最大 2MB，自动优化至 256×256
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={ALLOWED_ICON_MIME_TYPES.join(',')}
                        onChange={handleFileChange}
                        className="sr-only"
                      />
                    </div>

                    {uploadError && (
                      <p className="text-xs font-medium text-red-500">{uploadError}</p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <GlassButton
                        size="md"
                        material="tinted"
                        icon={<HugeiconsIcon icon={ArrowReloadHorizontalIcon} />}
                        iconPosition="start"
                        disabled={!customIcon && !libraryIcon}
                        className="bg-[#e5e8ef] text-neutral-900 dark:bg-[#2f3646] dark:text-white"
                        onClick={handleResetIcon}
                      >
                        恢复默认
                      </GlassButton>
                    </div>
                  </div>
                )}
              </div>

              {/* 图标底色配置（10 项预设 + 自定义取色器 + 重置） */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold tracking-wide text-neutral-600 dark:text-neutral-300">
                    图标底色
                  </span>
                  {bgColor !== '' && (
                    <button
                      type="button"
                      onClick={() => setBgColor('')}
                      className="cursor-pointer rounded-full px-2 py-0.5 text-xs font-medium text-[#0088ff] transition-colors hover:bg-[#0088ff]/10 outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF]"
                    >
                      重置自适应
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {SHORTCUT_BG_SWATCHES.map((swatch) => {
                    const selected = bgColor === swatch.value;
                    const isDarkSwatch = swatch.value === '#1e293b';
                    return (
                      <button
                        key={swatch.value || 'auto'}
                        type="button"
                        title={swatch.label}
                        aria-label={swatch.label}
                        aria-pressed={selected}
                        onClick={() => setBgColor(swatch.value)}
                        style={
                          swatch.mode === 'custom'
                            ? { backgroundColor: swatch.value }
                            : swatch.mode === 'transparent'
                              ? {
                                  backgroundImage:
                                    'linear-gradient(45deg, rgba(148,163,184,0.28) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.28) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.28) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.28) 75%)',
                                  backgroundSize: '8px 8px',
                                  backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
                                }
                              : undefined
                        }
                        className={`relative flex size-8 cursor-pointer items-center justify-center rounded-xl border transition-transform hover:scale-105 outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                          swatch.mode === 'auto'
                            ? 'bg-gradient-to-br from-white via-slate-100 to-slate-300 dark:from-slate-600 dark:to-slate-800'
                            : ''
                        } ${
                          selected
                            ? 'border-[#0088ff] ring-2 ring-[#0088ff]/40'
                            : 'border-black/12 dark:border-white/20'
                        }`}
                      >
                        {selected && (
                          <HugeiconsIcon
                            icon={Tick02Icon}
                            className={`size-4 ${isDarkSwatch ? 'text-white' : 'text-[#0088ff]'}`}
                          />
                        )}
                      </button>
                    );
                  })}

                  {/* 自定义底色选色器 */}
                  <label
                    title="自定义底色"
                    className={`relative flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                      !isPresetBg && bgColor
                        ? 'border-[#0088ff] bg-[#0088ff]/10 text-[#0070d6] dark:text-[#66b8ff]'
                        : 'border-dashed border-neutral-400/70 text-neutral-600 hover:border-neutral-500 dark:border-neutral-500 dark:text-neutral-300'
                    }`}
                  >
                    <input
                      type="color"
                      aria-label="自定义图标底色"
                      value={activeCustomHex}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="size-4 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span>自定</span>
                  </label>
                </div>
              </div>
              </div>
            </div>

            {/* 右对齐克制标准底栏按钮（40px 高，编辑态左侧轻放删除入口） */}
            <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-black/[0.07] pt-3.5 dark:border-white/[0.09]">
              {mode === 'edit' && shortcut && onDelete ? (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-[#e5484d] transition-colors hover:bg-[#e5484d]/10 outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] dark:text-[#ff6369]"
                >
                  <HugeiconsIcon icon={Delete02Icon} className="size-3.5" />
                  <span>删除</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2.5">
                <GlassDialogClose
                  disabled={saving}
                  className="!h-10 !px-5 !text-sm !font-medium"
                >
                  取消
                </GlassDialogClose>
                <GlassDialogClose
                  variant="solid"
                  type="submit"
                  disabled={saving}
                  className="!h-10 !px-5 !text-sm !font-semibold"
                >
                  {saving ? '保存中…' : mode === 'edit' ? '保存修改' : '添加快捷方式'}
                </GlassDialogClose>
              </div>
            </div>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* 删除强确认 Apple HIG GlassDialog alert（外部点击不关闭，默认焦点落在「取消」） */}
      <GlassDialog
        alert
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
      >
        <GlassDialogContent>
          <GlassDialogTitle>
            {shortcut ? `删除「${shortcut.name}」？` : '删除快捷方式？'}
          </GlassDialogTitle>
          <GlassDialogDescription>
            删除后将从主页快捷方式中移除，该操作无法撤销。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>取消</GlassDialogClose>
            <GlassDialogClose variant="destructive" action={handleConfirmDelete}>
              删除
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </>
  );
}

export default ShortcutEditorDialog;
