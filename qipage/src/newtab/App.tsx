import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { setGlassTempo } from '@/components/liquid-glass';
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast';
import { useQipageStore } from './hooks/useQipageStore';
import {
  BrandHeroTitle,
  OpticalBackdropStage
} from './components/stage/OpticalBackdropStage';
import { TopHeaderBar } from './components/stage/TopHeaderBar';
import { WeatherDialog } from './components/weather/WeatherDialog';
import { OmniSearchHub } from './components/search/OmniSearchHub';
import { CrystalShortcutDock } from './components/shortcuts/CrystalShortcutDock';
import { ShortcutEditorDialog } from './components/shortcuts/ShortcutEditorDialog';
import { MultiEngineStudio } from './components/studio/MultiEngineStudio';
import { SettingsInspector } from './components/settings/SettingsInspector';
import { summarizeBatchProgress } from './lib/markdown-parser';
import { computeStageVerticalLayout, type StageVerticalLayout } from '../utils/layout';
import type { QipageToastOptions, ShortcutEditorState, ShowToastFn } from './types-ui';
import type { ShortcutItem } from '../types';

function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const store = useQipageStore();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [weatherDialogOpen, setWeatherDialogOpen] = useState(false);
  const [shortcutEditor, setShortcutEditor] = useState<ShortcutEditorState>({
    open: false,
    mode: 'create',
    shortcut: null
  });

  const notifiedBatchIdsRef = useRef<Set<string>>(new Set());
  const mainRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const shortcutsContentRef = useRef<HTMLDivElement>(null);
  const [stageLayout, setStageLayout] = useState<StageVerticalLayout | null>(null);
  const [heroMotionReady, setHeroMotionReady] = useState(false);

  // 首屏完成同步测量后再开启丝滑过渡，避免在已隐藏快捷方式时新开标签页出现下滑抖动
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setHeroMotionReady(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // 首次挂载与偏好变更时同步 Liquid Glass 节拍
  useEffect(() => {
    setGlassTempo(store.opticalPrefs.tempo);
  }, [store.opticalPrefs.tempo]);

  // 全站统一静默轻通知（gather={false}，绝不让页面歪斜倾伏）
  const showToast: ShowToastFn = useCallback((message: string, options?: QipageToastOptions) => {
    const title = options?.title ?? message;
    const description = options?.title ? (options.description ?? message) : options?.description;

    const payload = {
      ...(description ? { description } : {}),
      ...(typeof options?.duration === 'number' ? { duration: options.duration } : {}),
      ...(options?.action
        ? {
            action: {
              label: options.action.label,
              onAction: options.action.onClick
            }
          }
        : {})
    };

    switch (options?.variant) {
      case 'success':
        toast.success(title, payload);
        break;
      case 'warning':
        toast.warning(title, payload);
        break;
      case 'error':
        toast.error(title, payload);
        break;
      default:
        toast(title, payload);
        break;
    }
  }, []);

  // 五引擎并发批次全部完成时发送一次轻量静默提示
  useEffect(() => {
    const batch = store.resultState.batch;
    if (!batch) return;
    if (notifiedBatchIdsRef.current.has(batch.batchId)) return;

    const progress = summarizeBatchProgress(batch);
    if (!progress.isLive && progress.completed > 0) {
      notifiedBatchIdsRef.current.add(batch.batchId);
      showToast('多引擎回答已就绪', {
        description: `已完成 ${progress.completed}/${progress.total} 个引擎的结果采集`,
        variant: 'success',
        gather: false
      });
    }
  }, [store.resultState.batch, showToast]);

  // 弹窗与检查器互斥开启，保持界面层叠干净
  const openSettings = useCallback(() => {
    setWeatherDialogOpen(false);
    setShortcutEditor(prev => (prev.open ? { ...prev, open: false } : prev));
    setSettingsOpen(true);
  }, []);

  const openWeatherDialog = useCallback(() => {
    setSettingsOpen(false);
    setShortcutEditor(prev => (prev.open ? { ...prev, open: false } : prev));
    setWeatherDialogOpen(true);
  }, []);

  const openCreateShortcut = useCallback(() => {
    setSettingsOpen(false);
    setWeatherDialogOpen(false);
    setShortcutEditor({ open: true, mode: 'create', shortcut: null });
  }, []);

  const openEditShortcut = useCallback((shortcut: ShortcutItem) => {
    setSettingsOpen(false);
    setWeatherDialogOpen(false);
    setShortcutEditor({ open: true, mode: 'edit', shortcut });
  }, []);

  const handleSaveShortcut = useCallback(
    async (payload: {
      id?: string;
      name: string;
      url: string;
      customIcon?: string;
      libraryIcon?: ShortcutItem['libraryIcon'];
      bgColor?: string;
    }) => {
      if (payload.id) {
        await store.updateShortcut(payload.id, {
          name: payload.name,
          url: payload.url,
          customIcon: payload.customIcon,
          libraryIcon: payload.libraryIcon,
          bgColor: payload.bgColor
        });
        showToast('快捷方式已更新', { variant: 'success', gather: false });
      } else {
        await store.addShortcut({
          name: payload.name,
          url: payload.url,
          customIcon: payload.customIcon,
          libraryIcon: payload.libraryIcon,
          bgColor: payload.bgColor
        });
        showToast('已添加快捷方式', { variant: 'success', gather: false });
      }
    },
    [store, showToast]
  );

  const handleDeleteShortcutById = useCallback(
    async (id: string) => {
      await store.deleteShortcut(id);
      showToast('已删除快捷方式', { gather: false });
    },
    [store, showToast]
  );

  const handleDeleteShortcutItem = useCallback(
    async (shortcut: ShortcutItem) => {
      await store.deleteShortcut(shortcut.id);
      showToast(`已删除「${shortcut.name}」`, { gather: false });
    },
    [store, showToast]
  );

  const handleUpdateShortcutBg = useCallback(
    async (id: string, bgColor?: string) => {
      await store.updateShortcut(id, { bgColor });
      showToast('已更新图标底色', { gather: false });
    },
    [store, showToast]
  );

  // 搜索框历史面板内一键清空搜索历史
  const handleClearHistoryInline = useCallback(() => {
    void store.clearAllSearchHistory().then(() => {
      showToast('已清空搜索历史', { variant: 'success', gather: false });
    });
  }, [store, showToast]);

  const handleExecuteCommand = useCallback(
    (
      commandId:
        | 'toggle-theme'
        | 'open-weather'
        | 'open-settings'
        | 'create-shortcut'
        | 'export-config'
    ) => {
      switch (commandId) {
        case 'toggle-theme':
          void store.toggleThemeQuickly();
          break;
        case 'open-weather':
          openWeatherDialog();
          break;
        case 'open-settings':
          openSettings();
          break;
        case 'create-shortcut':
          openCreateShortcut();
          break;
        case 'export-config': {
          try {
            const { filename, content } = store.exportConfigBackup();
            triggerJsonDownload(filename, content);
            showToast(`配置已导出为 ${filename}`, { variant: 'success', gather: false });
          } catch (err) {
            showToast(err instanceof Error ? err.message : '导出配置失败', {
              variant: 'error',
              gather: false
            });
          }
          break;
        }
      }
    },
    [openWeatherDialog, openSettings, openCreateShortcut, store, showToast]
  );

  const { readingLayoutActive, shortcutsHidden } = store;
  const zenCentered = !readingLayoutActive && shortcutsHidden;
  const hasShortcuts = store.config.shortcuts.length > 0;

  // 自适应主舞台垂直定位：常规态按视口与快捷方式实际高度做光学居中，居中态/无快捷方式时对齐搜索舱中线
  useLayoutEffect(() => {
    if (readingLayoutActive) return;
    const computeLayout = () => {
      const mainEl = mainRef.current;
      const heroEl = heroRef.current;
      if (!mainEl || !heroEl) return;
      const mainTop = mainEl.getBoundingClientRect().top + window.scrollY;
      const heroRect = heroEl.getBoundingClientRect();
      if (heroRect.height <= 0) return;
      const cabinEl = heroEl.querySelector<HTMLElement>('[data-qipage-search-cabin]');
      const brandEl = heroEl.querySelector<HTMLElement>('[data-qipage-brand-toggle]');
      const baselineCabinHeight = 58;
      const cabinTopOffset = cabinEl
        ? cabinEl.getBoundingClientRect().top - heroRect.top
        : Math.max(0, heroRect.height - baselineCabinHeight);
      const baselineHeroHeight = cabinEl
        ? cabinTopOffset + baselineCabinHeight
        : heroRect.height;
      const cabinCenterOffset = cabinEl
        ? cabinTopOffset + baselineCabinHeight / 2
        : baselineHeroHeight / 2;
      const brandCenterOffset = brandEl
        ? brandEl.getBoundingClientRect().top - heroRect.top + brandEl.offsetHeight / 2
        : 48;
      const shortcutsHeight = hasShortcuts ? (shortcutsContentRef.current?.offsetHeight ?? 0) : 0;
      const minPaddingTop = window.innerWidth < 640 ? 16 : 24;
      const next = computeStageVerticalLayout({
        viewportHeight: window.innerHeight,
        mainTop,
        heroHeight: baselineHeroHeight,
        cabinCenterOffset,
        brandCenterOffset,
        shortcutsHeight,
        gap: 44,
        zenCentered,
        bottomReserve: 40,
        minPaddingTop
      });
      setStageLayout(prev =>
        prev &&
        prev.paddingTop === next.paddingTop &&
        prev.brandHaloOffsetY === next.brandHaloOffsetY
          ? prev
          : next
      );
    };

    computeLayout();
    window.addEventListener('resize', computeLayout);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(computeLayout) : null;
    const brandEl = heroRef.current?.querySelector<HTMLElement>('[data-qipage-brand-toggle]');
    if (ro && brandEl) ro.observe(brandEl);
    if (ro && shortcutsContentRef.current) ro.observe(shortcutsContentRef.current);
    return () => {
      window.removeEventListener('resize', computeLayout);
      ro?.disconnect();
    };
  }, [
    readingLayoutActive,
    zenCentered,
    hasShortcuts,
    store.currentEngine,
    store.config.shortcuts.length,
    store.config.layout.rows,
    store.config.layout.columns,
    store.config.layout.iconSize,
    store.config.weatherEnabled
  ]);

  return (
    <div className="relative isolate flex min-h-dvh w-full flex-col overflow-x-hidden">
      {/* 场景 0：纯净光学舞台与丝绸环境光（默认关闭方格纸网格） */}
      <OpticalBackdropStage
        config={store.config}
        effectiveTheme={store.effectiveTheme}
        opticalGrid={false}
        mistBreathing={store.opticalPrefs.mistBreathing}
        mistCursorFollow={store.opticalPrefs.mistCursorFollow}
        wallpaperUrl={store.wallpaper.objectUrl}
        currentEngine={store.currentEngine}
        multiEngineEnabled={store.multiEngineEnabled}
        readingLayoutActive={readingLayoutActive}
        zenCentered={zenCentered}
        brandHaloOffsetY={stageLayout?.brandHaloOffsetY ?? null}
      />

      {/* 场景 1：无框开放式气象时钟 + 右上角唯一对称三图标单胶囊 */}
      <TopHeaderBar
        config={store.config}
        effectiveTheme={store.effectiveTheme}
        opticalPrefs={store.opticalPrefs}
        weather={store.weather}
        readingLayoutActive={readingLayoutActive}
        onOpenCreateShortcut={openCreateShortcut}
        onToggleTheme={store.toggleThemeQuickly}
        onOpenSettings={openSettings}
        onSelectBackgroundChoice={store.selectBackgroundChoice}
        onUpdateLayout={store.updateLayout}
        onUpdateConfig={store.updateConfig}
        onUpdateOpticalPrefs={store.updateOpticalPrefs}
        onRefreshWeather={() => store.loadWeather(true)}
        onSelectWeatherCity={store.selectWeatherCity}
        onOpenWeatherDialog={openWeatherDialog}
      />

      {/* 核心垂直中轴主舞台：BrandHeroTitle + OmniSearchHub → CrystalShortcutDock → MultiEngineStudio */}
      <main
        ref={mainRef}
        data-zen-centered={zenCentered ? 'true' : undefined}
        style={
          !readingLayoutActive && stageLayout !== null
            ? { paddingTop: `${stageLayout.paddingTop}px` }
            : undefined
        }
        className={`relative z-10 mx-auto flex w-full flex-1 flex-col items-center px-4 pb-10 sm:px-6 ${
          heroMotionReady
            ? 'transition-[padding-top,gap] duration-[560ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
            : ''
        } ${
          readingLayoutActive
            ? 'gap-5 pt-2 sm:pt-3'
            : zenCentered
              ? 'gap-0 pt-[clamp(140px,24vh,260px)]'
              : 'gap-11 pt-[clamp(24px,12vh,220px)] sm:pt-[clamp(28px,16vh,360px)]'
        }`}
      >
        {/* 场景 2：品牌商标大字（点击切换隐藏/显示快捷方式）+ 绝对居中双层极简搜索舱 */}
        <div
          ref={heroRef}
          data-qipage-hero=""
          className="flex w-full max-w-[720px] flex-col items-center"
        >
          {!readingLayoutActive && (
            <BrandHeroTitle
              currentEngine={store.currentEngine}
              effectiveTheme={store.effectiveTheme}
              shortcutsHidden={shortcutsHidden}
              onToggleShortcuts={store.toggleShortcutsHidden}
            />
          )}

          <OmniSearchHub
            config={store.config}
            effectiveTheme={store.effectiveTheme}
            currentEngine={store.currentEngine}
            multiEngineEnabled={store.multiEngineEnabled}
            multiEngineTargets={store.multiEngineTargets}
            shortcuts={store.config.shortcuts}
            searchHistory={store.searchHistory}
            readingLayoutActive={readingLayoutActive}
            onSelectEngine={store.setCurrentEngine}
            onSetMultiEngineEnabled={store.setMultiEngineEnabled}
            onSetMultiEngineTargets={store.setMultiEngineTargets}
            onRecordHistory={store.recordSearchHistory}
            onBatchStarted={store.acceptResultBatch}
            onExecuteCommand={handleExecuteCommand}
            onClearHistoryRequest={handleClearHistoryInline}
            onNotify={showToast}
          />
        </div>

        {/* 场景 3：居中悬浮晶体快捷阵列（离场轻快消融、入场略微滞后绽放，与 Hero 整体居中同频弹簧联动） */}
        <div
          data-qipage-shortcuts-collapse=""
          data-hidden={shortcutsHidden ? 'true' : 'false'}
          aria-hidden={shortcutsHidden || undefined}
          inert={shortcutsHidden || undefined}
          style={
            heroMotionReady
              ? {
                  transition: shortcutsHidden
                    ? 'grid-template-rows 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out, transform 360ms cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'grid-template-rows 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 360ms ease-out 80ms, transform 500ms cubic-bezier(0.22, 1, 0.36, 1) 40ms'
                }
              : undefined
          }
          className={`grid w-full motion-reduce:!transition-none ${
            shortcutsHidden
              ? 'pointer-events-none grid-rows-[0fr] translate-y-3.5 scale-[0.965] opacity-0'
              : 'grid-rows-[1fr] translate-y-0 scale-100 opacity-100'
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div ref={shortcutsContentRef} className="pt-2 pb-4">
              <CrystalShortcutDock
                shortcuts={store.config.shortcuts}
                layout={store.config.layout}
                effectiveTheme={store.effectiveTheme}
                readingLayoutActive={readingLayoutActive}
                onReorderShortcuts={store.reorderShortcuts}
                onEditShortcut={openEditShortcut}
                onUpdateShortcutBg={handleUpdateShortcutBg}
                onDeleteShortcut={handleDeleteShortcutItem}
                onNotify={showToast}
              />
            </div>
          </div>
        </div>

        {/* 场景 4：多引擎并发结果工作区 */}
        {store.resultState.batch && (
          <MultiEngineStudio
            resultState={store.resultState}
            effectiveTheme={store.effectiveTheme}
            appVersion={store.appVersion}
            onSetCollapsed={store.setResultCollapsed}
            onSetViewMode={store.setResultViewMode}
            onSetFocusedEngine={store.setFocusedResultEngine}
            onUpdatePreferences={store.updateResultPreferences}
            onOpenOriginalTab={store.openResultTab}
            onRefreshAll={store.refreshAllResults}
            onReCollectEngine={store.reCollectSingleResult}
            onClearBatch={store.clearResultBatch}
            onGetDiagnosticsReport={store.getDiagnosticsReport}
            onNotify={showToast}
          />
        )}
      </main>

      {/* 场景 5：唯一精修 Apple Weather 440px 单卡气象台 */}
      <WeatherDialog
        open={weatherDialogOpen}
        onOpenChange={setWeatherDialogOpen}
        weather={store.weather}
        onRefresh={() => store.loadWeather(true)}
        onSelectCity={store.selectWeatherCity}
        onRelocate={store.relocateWeather}
        onNotify={showToast}
      />

      {/* 场景 6：快捷方式编辑器与离线图标库 */}
      <ShortcutEditorDialog
        open={shortcutEditor.open}
        mode={shortcutEditor.mode}
        shortcut={shortcutEditor.shortcut}
        effectiveTheme={store.effectiveTheme}
        onOpenChange={open => setShortcutEditor(prev => ({ ...prev, open }))}
        onSave={handleSaveShortcut}
        onDelete={handleDeleteShortcutById}
        onNotify={showToast}
      />

      {/* 场景 7：右侧 420px 启页设置检查器 */}
      <SettingsInspector
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        config={store.config}
        effectiveTheme={store.effectiveTheme}
        opticalPrefs={store.opticalPrefs}
        wallpaper={store.wallpaper}
        weather={store.weather}
        searchHistoryCount={store.searchHistory.length}
        pendingBackupImport={store.pendingBackupImport}
        onUpdateConfig={store.updateConfig}
        onSetTheme={store.setTheme}
        onSelectBackgroundChoice={store.selectBackgroundChoice}
        onUpdateLayout={store.updateLayout}
        onUpdateOpticalPrefs={store.updateOpticalPrefs}
        onUploadWallpaper={store.uploadWallpaper}
        onRemoveWallpaper={store.removeWallpaper}
        onOpenWeatherDialog={openWeatherDialog}
        onTestWeatherProvider={store.testWeatherConnection}
        onExportBackup={store.exportConfigBackup}
        onSelectImportFile={store.parseImportBackupFile}
        onCancelPendingImport={store.cancelPendingBackupImport}
        onConfirmPendingImport={store.confirmPendingBackupImport}
        onClearSearchHistory={store.clearAllSearchHistory}
        onNotify={showToast}
      />

      {/* 全站唯一静默轻通知中心（gather=false，零页面倾伏干扰） */}
      <GlassToaster
        side="top"
        align="end"
        gather={false}
        title="通知"
        labels={{ less: '收起', clear: '清空' }}
      />
    </div>
  );
}

export default App;
