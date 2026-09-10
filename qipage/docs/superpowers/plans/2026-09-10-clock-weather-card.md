# Clock-Weather-Card 方案迁移落地实施计划

全面参考开源项目 [pkissling/clock-weather-card](https://github.com/pkissling/clock-weather-card)，将现有天气功能重构为兼具紧凑常驻时钟天气与高还原度 iOS 风格预报卡片的完整气象体验。

## 用户审查点 (User Review Required)

> [!IMPORTANT]
> 1. **左上角组件视觉升级**：左上角组件将升级为“动态气象图标 + 实时数字时间/日期 + 气温/天气/城市”的紧凑排布，保持无缝融入背景风格，每秒自动刷新时间。
> 2. **详情弹窗重构为 Clock-Weather-Card 经典卡片**：点击左上角弹出的模态框将 1:1 还原 `clock-weather-card` 的设计：顶部超大数字时钟与动态天气图标，下方 7 天预报每一行均带有**全周自适应彩色温度渐变胶囊条与今日当前温度指示圆点**。
> 3. **Basmilius 矢量图标集成**：直接集成 `clock-weather-card` 所采用的高清矢量动画图标，零外部网络请求，秒开加载。

---

## 拟修改与新增文件清单

### 1. 气象图标资源与数学引擎 (Icons & Weather Engine)
- [NEW] `src/utils/weather-icons.ts`: 集成 Basmilius 动态与静态矢量 SVG 图标集（晴、多云、阴、雨、雷、雪、雾，包含日夜切换）。
- [MODIFY] `src/utils/weather.ts`:
  - 增加 `calculateBarRangePercents(minTemp, maxTemp, minTempDay, maxTempDay)` 计算各日胶囊条在全周区间的起止百分比。
  - 增加 `createGradientString(minTempDay, maxTempDay)` 实现冷暖温标颜色线性插值算法。
  - 增加 `calculateCurrentTempIndicator(minTempDay, maxTempDay, currentTemp)` 精确计算今日指示圆点百分比。
  - 接入 `weather-icons.ts`，导出多日预报计算数据结构。
- [NEW] `tests/weather-icons.test.ts`: 图标映射与 SVG 渲染完整单元测试。
- [MODIFY] `tests/weather.test.ts`: 增加胶囊条起止点、色阶插值、指示圆点算法的单元测试。

### 2. 界面与交互重构 (UI & Interactions)
- [MODIFY] `src/newtab/index.html`:
  - 重构 `#weather-widget`：承载 Basmilius 动态图标、实时时钟 `HH:mm`、公历日期、当前气温与城市名。
  - 重构 `#weather-dialog`：按照 `clock-weather-card` 结构重塑（上部大动态图标 + 大号数字时钟 + 日期指标，下部多日 iOS 温度胶囊条预报列表）。
- [MODIFY] `src/newtab/style.css`:
  - 左上角紧凑时钟天气组件样式（悬浮高光、无缝融合、清晰层级）。
  - iOS 风格卡片样式（毛玻璃背景、大号数字时钟字形、7日预报 Grid 列表、温度底轨槽、动态渐变条、今日小白圈指示点）。
  - 浅色与深色模式自适应。
- [MODIFY] `src/newtab/index.ts`:
  - 增加对本地时间的每秒定时跳变（`setInterval` 驱动时间更新）。
  - 结合 `clock-weather-card` 逻辑渲染多日预报行，动态注入 `--start-percent`、`--end-percent`、`--gradient` 与指示圆点。
  - 保持城市搜索、切换与气象数据刷新能力。

---

## 执行任务规划 (Tasks)

### Task 1: Basmilius 矢量动态与静态图标引擎
- 从 `/tmp/clock-weather-card/src/icons` 中精选核心气象 SVG（晴、多云、阴天、小雨、暴雨、雷暴、雪、雾，按日/夜区分）。
- 编写 `src/utils/weather-icons.ts`，提供 `getBasmiliusWeatherIcon(condition, isDay, animated)` 函数。
- 编写 `tests/weather-icons.test.ts`，验证所有天气代码均能正确匹配到对应矢量图标。

### Task 2: 温度渐变胶囊条与指示圆点核心算法
- 在 `src/utils/weather.ts` 中实现温标颜色映射表与 `linearizeColor` 算法（-20°C 至 40°C 多级梯度）。
- 实现 `calculateBarRangePercents`、`createGradientString`、`calculateCurrentTempIndicator`。
- 在 `tests/weather.test.ts` 中添加全套算法单元测试，确保边界条件（如温差为 0、极值相等、超出范围等）均稳健运行。

### Task 3: 左上角紧凑时钟天气组件落地
- 更新 `src/newtab/index.html` 中的 `#weather-widget` 结构。
- 在 `src/newtab/index.ts` 中加入每秒秒级时钟调度器，同步更新时钟与日期。
- 在 `src/newtab/style.css` 中优化紧凑组件排版与微交互，确保彻底融入背景，无阴影无色块。

### Task 4: 完整 Clock-Weather-Card 详情弹窗落地
- 重构 `src/newtab/index.html` 中的 `#weather-dialog` 模态弹窗结构。
- 在 `src/newtab/index.ts` 中编写 `renderClockWeatherCard(data)`，生成 7 天预报行与胶囊条，并计算插入当前温度指示圆点。
- 在 `src/newtab/style.css` 中引入 `clock-weather-card` 经典的预报行 Grid 排布、底轨槽、渐变条与圆点样式。
- 保证城市切换和手动刷新功能无缝工作。

### Task 5: 全流程测试、构建打包与视觉验收
- 运行 `npm test` 确保 100% 单元测试通过。
- 运行 `npm run package` 成功生成产物。
- 截取无头浏览器真机截图，验证常驻组件与弹窗卡片的视觉质感。
- 提交所有代码到 Git 版本库。

---

## 验证方案 (Verification Plan)

### 自动化测试
```bash
npm test
```
验证所有已有 52 项测试以及新增的温度条算法和图标测试全部通过。

### 构建验证
```bash
npm run package
```
确认无任何 TypeScript 类型错误和 Vite 编译告警，`dist/` 正常输出。

### 视觉与交互验证
- 使用 Playwright/Puppeteer 捕获新标签页主页效果，验证左上角紧凑组件的时钟、日期、动态天气与城市排版。
- 触发弹窗打开，捕获模态卡片效果，验证大动态图标、大字时钟、以及 7 天预报中温度渐变条和今日指示圆点的显示。
