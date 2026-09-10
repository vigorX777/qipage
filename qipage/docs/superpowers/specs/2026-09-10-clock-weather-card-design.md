# 启页 (qipage) 引入 Clock-Weather-Card 气象与时钟卡片设计规范

## 1. 概述与背景

用户希望参考开源项目 [pkissling/clock-weather-card](https://github.com/pkissling/clock-weather-card) 的成熟方案，全面升级当前启页的天气展示系统。

在经过需求对齐后，确定的最终形态为：
1. **左上角紧凑时钟天气组件**：保持融入页面背景的无边框通透质感，将实时数字时钟、日期与当前天气、温度、城市及 Basmilius 矢量动态气象图标紧凑融合；
2. **点击展开完整 Clock-Weather-Card 模态卡片**：1:1 还原 `clock-weather-card` 的经典设计与 iOS 气象卡片美学，包含大尺寸动态气象图标、显眼数字时钟、日期及详细气象指标，下方核心为**带有彩色动态温度渐变条和今日当前温指示圆点的多日天气预报列表**。

---

## 2. 界面与交互设计规范

### 2.1 左上角常驻组件 (Top-Left Compact Clock & Weather)
- **布局结构**：
  - **左侧**：48×48px Basmilius 纯矢量动态气象图标；
  - **右侧**：
    - 上行：实时数字时间（`HH:mm`，每秒无缝更新）+ 星期与日期；
    - 下行：当前气温（如 `28°`）· 天气状况（如 `多云`）· 城市名（`广州天河`）。
- **微交互**：
  - 悬停时整体轻柔上浮（`translateY(-2px)`），带有圆润的背景微高光；
  - 点击弹出完整的 Clock Weather 详情模态弹窗。

### 2.2 完整 Clock Weather 详情弹窗 (Modal Card)
- **容器与背景**：
  - 采用现代 iOS 风格的毛玻璃半透明容器（`backdrop-filter: blur(24px)`），自适应浅色与深色模式；
  - 顶部右上角提供城市切换与数据刷新功能，以及关闭按钮。
- **上半区：Today Overview & Digital Clock**：
  - **左侧**：大尺寸（88×88px）Basmilius 矢量动态气象图标（包含晴空光晕旋转、积云浮动、细腻雨丝降落等）；
  - **右侧**：
    - 顶部：天气描述与当前气温（如 `晴, 28°C`）及位置；
    - 中间：经典的加粗大号数字时钟（`font-size: 3.5rem; font-weight: 300;`，如 `10:57`）；
    - 底部：星期与完整公历日期（如 `周四, 9月10日`），以及微型指标标签（体感温度、湿度、风速）。
- **下半区：多日天气预报与 iOS 经典温度条 (Forecast Section)**：
  - 采用 5~7 天预报列表，每一行采用 CSS Grid 排布：
    1. **星期几**（`今天`、`周五`、`周六`...，宽度固定，左对齐）；
    2. **气象小图标**（24×24px 矢量气象图标）；
    3. **最低温度**（如 `12°`，右对齐）；
    4. **动态温度渐变胶囊条**（核心视觉）：
       - 底轨为浅色圆角胶囊槽（高约 12px~14px，圆角 6px~7px）；
       - 渐变色条根据当日最低温到最高温在全周整体温差中的占比定位（`--start-percent` 至 `--end-percent`）；
       - 渐变色由当天的最低/最高温通过插值算法动态计算色彩（冷色蓝/青 -> 温和黄/绿 -> 暖色橙/红）；
       - **在“今天”这一行中，包含一个当前气温指示圆点**，精确位于今日气温所对应的百分比位置；
    5. **最高温度**（如 `21°`，左对齐）。

---

## 3. 算法与数据逻辑

### 3.1 预报温度区间与胶囊条计算算法
严格遵循 `clock-weather-card` 的逻辑：
1. **全局温差极值**：
   $$minTemp = \min(min(templow_{days}), currentTemp)$$
   $$maxTemp = \max(max(temperature_{days}), currentTemp)$$
2. **各日胶囊条起止百分比**：
   $$startPercent = \frac{minTempDay - minTemp}{maxTemp - minTemp} \times 100\%$$
   $$endPercent = \frac{maxTempDay - minTemp}{maxTemp - minTemp} \times 100\%$$
3. **今日当前温度指示圆点位置**：
   $$indicatorPosition = \frac{currentTemp - minTempDay}{maxTempDay - minTempDay} \times 100\%$$

### 3.2 温度色彩渐变算法 (Gradient Calculation)
定义温标颜色对照表（摄氏度）：
- `-20°C`: `rgb(0, 60, 98)` (深海蓝)
- `-10°C`: `rgb(120, 162, 204)` (冷蓝)
- `0°C`: `rgb(164, 195, 210)` (冰蓝)
- `10°C`: `rgb(121, 210, 179)` (薄荷绿)
- `20°C`: `rgb(252, 245, 112)` (明黄)
- `30°C`: `rgb(255, 150, 79)` (暖橙)
- `40°C`: `rgb(255, 192, 159)` (珊瑚红)

通过线性插值 `linearizeColor`，根据 `minTempDay` 和 `maxTempDay` 生成平滑的 `linear-gradient(to right, color1, color2)`。

---

## 4. 图标资源方案

引入并精炼 `clock-weather-card` / `basmilius/weather-icons` 的经典矢量 SVG 图标：
- 晴天白天 (`clear-day`)
- 晴天夜间 (`clear-night`)
- 多云白天 (`partly-cloudy-day`)
- 多云夜间 (`partly-cloudy-night`)
- 阴天 (`cloudy`)
- 雨天 (`rain`)
- 雷雨 (`thunderstorms-day` / `thunderstorms-night`)
- 雪天 (`snow`)
- 雾天 (`fog-day` / `fog-night`)

将 SVG 资源以静态嵌入与独立模块结合的方式集成至项目，确保零外部依赖、秒开、无网络加载延迟。

---

## 5. 模块调整与代码文件清单

1. `src/utils/weather.ts`:
   - 补充 `calculateBarRangePercents`、`createGradientString`、`calculateCurrentTempIndicator` 工具函数；
   - 增加 Basmilius 矢量动态/静态气象图标渲染函数；
   - 扩展多日预报数据模型，满足温度条计算所需字段。
2. `src/newtab/index.html`:
   - 重构 `#weather-widget` 的 DOM 结构，使其承载时钟与天气紧凑排布；
   - 重构 `#weather-dialog` 模态弹窗的内部结构，承载 `clock-weather-card` 的完整布局。
3. `src/newtab/style.css`:
   - 新增紧凑时钟天气组件样式；
   - 新增 iOS 风格温度胶囊条、指示圆点及毛玻璃预报卡片全套样式；
   - 适配浅色与深色模式。
4. `src/newtab/index.ts`:
   - 增加每秒更新的数字时钟时基逻辑；
   - 更新天气渲染与弹窗事件逻辑。
5. `tests/weather.test.ts`:
   - 增加温标渐变计算、百分比映射及指示圆点逻辑的全面单元测试。

---

## 6. 验证与验收标准

1. **功能验证**：
   - 左上角显示正确的本地时间（秒级跳变）及天气信息；
   - 点击可流畅弹出完整的 Clock Weather Card；
   - 7 天预报每一行的温度条长度与渐变色真实反映温差变化；
   - 当前天的温度条上能够准确显示当前气温的小圆点；
   - 城市切换、手动刷新功能正常工作。
2. **测试用例**：
   - 运行 `npm test`，所有单元测试通过。
3. **构建打包**：
   - 运行 `npm run package` 无报错，产物正常更新。
