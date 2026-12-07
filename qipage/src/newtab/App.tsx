import { useCallback, useEffect, useRef, useState } from 'react';
import { setGlassTempo } from '@/components/liquid-glass';
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast';
import { useQipageStore } from './hooks/useQipageStore';
import { OpticalBackdropStage } from './components/stage/OpticalBackdropStage';
import { TopHeaderBar } from './components/stage/TopHeaderBar';
import { WeatherDialog } from './components/weather/WeatherDialog';
import { OmniSearchHub } from './components/search/OmniSearchHub';
import { CrystalShortcutDock } from './components/shortcuts/CrystalShortcutDock';
import { ShortcutEditorDialog } from './components/shortcuts/ShortcutEditorDialog';
import { MultiEngineStudio } from './components/studio/MultiEngineStudio';
import { SettingsInspector } from './components/settings/SettingsInspector';
import { summarizeBatchProgress } from './lib/markdown-parser';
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

  const { readingLayoutActive } = store;

  return (
    <div className="relative isolate flex min-h-dvh w-full flex-col overflow-x-hidden">
      {/* 场景 0：纯净光学舞台与朦胧品牌景深层（默认关闭方格纸网格） */}
      <OpticalBackdropStage
        config={store.config}
        effectiveTheme={store.effectiveTheme}
        opticalGrid={false}
        wallpaperUrl={store.wallpaper.objectUrl}
        currentEngine={store.currentEngine}
        multiEngineEnabled={store.multiEngineEnabled}
        readingLayoutActive={readingLayoutActive}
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

      {/* 核心垂直中轴主舞台：OmniSearchHub → CrystalShortcutDock → MultiEngineStudio */}
      <main
        className={`relative z-10 mx-auto flex w-full flex-1 flex-col items-center px-4 pb-10 transition-[padding,gap] duration-300 sm:px-6 ${
          readingLayoutActive
            ? 'gap-5 pt-2 sm:pt-3'
            : 'gap-11 pt-[clamp(64px,11vh,104px)] sm:pt-[clamp(108px,14.5vh,152px)]'
        }`}
      >
        {/* 场景 2：绝对居中双层极简搜索舱 */}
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

        {/* 场景 3：居中悬浮晶体快捷阵列（稳居搜索框与结果工作台之间） */}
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
