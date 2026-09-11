# R01 Gemini 执行任务

请在当前仓库执行，不另建产品、不重置工作区。先读根AGENTS.md、[迭代台账](../迭代台账.md)、[优化规格](../优化规格.md)、[基线](B00-基线.md)。规格SPEC-1.0已确认。完整规则只引用规格，以下为执行顺序。

## 本轮交付范围

补齐阶段A证据，完成阶段B Google浅色样板：UI-01、UI-02的Google部分、UI-03至UI-08相关公共能力。保留其他品牌和深色现有路径；本轮不扩展全部品牌视觉，不发布，不更新产品版本。

1. 读取git状态和当前文件，记录开始SHA与既有差异；确认当前分支。不恢复根目录已删除文档，不把.zcode纳入提交。
2. 在修改前用隔离扩展环境采集1440×900标准Google浅色基线、各5次首屏样本，记录浏览器版本、DPR、缓存条件、数据夹具。不能伪造旧截图。核实用户Chrome扩展加载目录和构建对应；若无法访问，记录阻塞但继续独立实现。
3. 先做仅品牌翻转：实际搜索目标立即更新，动画独立且可取消；保留输入节点；清理克隆、定时器及旧回调；补行为测试。
4. 做Google浅色连体构图、标题、环境光、工具栏和快捷入口。修改原样式，避免末尾叠加补丁。保留自定义配置。
5. 验证规格中阶段B适用矩阵，复查其他品牌/深色无功能退化；测试和build通过后检查真实MV3扩展。不得向真实AI账号发送测试消息。
6. 生成前后同条件截图和性能结果，记录所有警告、失败、未测项。
7. 以指定文件提交实现。复制[交付模板](交付模板.md)为R01-Gemini交付.md并填写，将候选代码提交SHA写入交付记录；交付文档可另作提交，避免自引用SHA。
8. 更新台账为待验收，停止改动，等Codex评分。未达到阶段门槛不得自行进入C。

## 重点代码定位

- qipage/src/newtab/index.html：现有舞台、tabs、输入框和工具栏。
- 同目录index.ts：createBrandBackdropItem、prepareFlipStage、beginFlip、activateTab和renderIconIntoContainer；当前搜索框克隆及延迟提交在这里。
- 同目录flip-transition.ts：生命周期、取消、reduced-motion；style.css：同名舞台、品牌、tabs、搜索框、快捷入口和flip样式。
- 同目录brand-hero-config.ts：现有素材；shortcut-grid.ts：保留布局排序行为。
- tests/flip-transition.test.ts、brand-hero.test.ts及tests/browser/：复用测试入口。

## 提交验收时给Codex的消息

“R01已交付，SPEC-1.0，候选SHA为……，交付记录为docs/v1.1/records/R01-Gemini交付.md。代码已停止修改，请按阶段B规则查验评分，并更新台账及下一轮要求。”
