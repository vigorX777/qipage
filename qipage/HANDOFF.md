# 启页开发入口

当前版本：v1.1.0。先读[当前状态](../docs/v1.1/当前状态.md)和[优化规格](../docs/v1.1/优化规格.md)。

技术栈为Chrome MV3、原生TypeScript/CSS、Vite。页面入口src/newtab/index.ts，品牌配置brand-hero-config.ts，翻转flip-transition.ts，快捷布局shortcut-grid.ts。后台、存储、AI适配器分别位于src/background、src/storage、src/adapters。

在本目录执行npm test、npm run build；dist为扩展构建目录。用户Chrome须重载扩展并打开新页，构建不更新旧标签。

53085e0已移除顶部书签栏。旧交接中的书签栏、零阻塞、Git干净、0ms等声明不作为当前事实。历史交接原文可从Git历史查看。

注意保留字形安全区、防止标题裁切；翻转不叠静态假白线；固定品牌舞台避免布局位移。新版本具体尺寸与动画范围以优化规格为准。
