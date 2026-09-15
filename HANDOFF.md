# 启页多引擎结果聚合交接

- 更新时间：2026-09-14
- 工作目录：`/Users/vigor/Vibecoding/chrome startpage`
- 源码目录：`qipage/`
- 分支：`codex/atmosphere-v1.1`
- 当前稳定候选：`1.1.20`

## 当前目标

用户从启页发起五引擎查询时，保持启页可见，Gemini 在原生 `hidden` 标签中完成一次提交并持续回显。不能抢焦点、自动切页、弹窗或重复发送；不新增权限、依赖、配置或私有接口。

本轮只建立可判定的诊断闭环，不能因为自动测试通过就宣称后台自动提交已修复。真实账号批次由用户发起。

## 已证实

1. ChatGPT、DeepSeek 等渠道可以在真实 Chrome 的原生 `hidden` 标签中提交和采集；后台状态本身不是所有渠道的统一阻断条件。
2. Gemini 编辑器已经填入文本、获得焦点和选区，发送控件存在且可用；30 秒内没有出现可靠的本轮用户消息或回答证据。
3. 1.1.20 真实 Chrome 报告已经证明 MAIN 桥接收到请求、找到可用的 `inner_button` 并派发点击；阻塞点不在请求传递、目标定位或点击执行。
4. 旧报告中的 `networkRequests` 来自资源计时条目，不能证明生成请求开始；普通 `BardChatUi/data` 请求也不能等同于 `StreamGenerate`。
5. Ego 的非活动标签不具备真实 Chrome 的原生 hidden/节流语义，只用于代码和机制回归，不用于最终验收。
6. 同一任务必须只发送一次。30 秒是展示“提交未确认”的阈值，不是重试条件；刷新、打开原页和恢复采集都不重发。
7. Gemini 在原生 `hidden` 状态下没有创建生成请求；真实切页触发 `visibilitychange` 与 `focus` 后约 0.24 秒启动 StreamGenerate。结果采集、持久化和启页回显链路正常。

## 已推翻或不能作为结论

- `/prompt?q=` 不是已证实的 Gemini Web 自动提交契约，已撤出默认路径。
- 合成 Enter、单个 `isTrusted` 监听器、rAF 停摆和有限动画停滞均不是已确认根因；1.1.20 成功启动生成时 `navigator.userActivation.isActive` 仍为 false，因此瞬时用户激活已被排除。
- ISOLATED world 的零错误不能表示站点 MAIN world 没有错误。
- 打开 DevTools、CDP 接管或人工切到 Gemini 后得到的成功结果属于受干预诊断，不是后台验收。
- 旧版“提交入口已经定位并修复”的表述缺少桥接执行回执和生成请求证据，现已撤回。

## 本轮诊断实现

### 桥接协议

- 当前 MAIN 桥接协议为 v9，构建标识 `gemini-activation-diagnostics-v1`；后台、runner、MAIN 三方同时校验固定构建标识、`gemini-submit-receipt`、`gemini-network-observer` 和 `gemini-lifecycle-observer`，仅有旧 DOM 标记不能冒充新桥接。
- 后台在调用 runner 前会先通过 MAIN bridge 的实际 `pulse` 回执确认 v9 和三项能力；同版本但能力缺失的旧桥接会先恢复再安装，确认失败不会持久化提交或派发动作。
- 每次请求携带任务 ID 和唯一尝试 ID。MAIN 记录已消费尝试，同一请求被重复观察或 pulse 不会再次点击。
- 点击回执状态：`received`、`target_missing`、`target_disabled`、`click_dispatched`、`dispatch_error`；只记录目标类别、MAIN 执行世界和相对时间。
- 保留 1.1.15 的点击目标和 pointer/mouse/click 序列。本轮不同时改变点击策略、动画补偿或增加 Enter fallback。
- 恢复会断开提交观察器、清除请求属性，并只在包装仍由本桥接持有时恢复 fetch/XHR。

### 网络观察

- 仅对带启页任务标识的 Gemini 页面启用；观察页面已有 fetch/XHR，不主动请求，不读取请求或响应正文、凭证、Cookie、完整 URL。
- 分开统计 fetch 调用、响应头、拒绝、中止，以及 XHR 成功、错误、中止和超时；StreamGenerate 再按 fetch/XHR 分流记录状态类别、错误类别与 AbortSignal 状态。fetch 返回仍保持站点原 Promise。
- `BardFrontendService/StreamGenerate` 单独计数，其他 `BardChatUi/data` 只作为普通 RPC 计数；同 URL 多次调用按序号分别记录。
- 报告明确列出覆盖限制：站点预缓存的函数、Worker 和其他传输不在观察范围。零计数只能表示“本观察范围内未看到”。
- 网络事件最多 128 条，溢出标记 `truncated`。
- 资源计时只记录 `completedResourceEntries` / `completedRpcEntries`，它们是新增完成条目，不作为生成请求证据。
- MAIN world 只记录有界的错误数量和 `script_error` / `resource_error` / `unhandledrejection` 类别；ISOLATED 注入错误仍单独记录在 `pageErrors`，两者不能相互推断。

### 时间与版本

- 新事件以任务 `createdAt` 为统一原点输出 `atMs`；局部操作耗时使用 `durationMs`。
- `postTask` 延迟按每次调度到执行的差值计算；采集器阶段同时保留任务相对时间和采集器局部耗时。
- 网络覆盖开始、结束为任务相对时间，实际观察时长单列 `actualWindowMs`，不混用 Unix 时间戳。
- 报告分别输出批次创建版本、runner 构建、实际桥接协议/构建和报告生成版本；旧数据缺失时显示 unknown。
- 诊断只包含状态、相对时间、计数、原生可见性和长度，不包含问题、回答、账号、完整 URL 或调用栈。

### 结果链路

报告可以区分本轮用户消息、回答 DOM、采集快照、后台 ACK 和启页渲染。启页渲染 ACK 只记录展示证据，不改变提交状态。

## 下一份真实 Chrome 报告的判定规则

| 证据 | 下一步 |
| --- | --- |
| 桥接版本不符或没有 `received` | 修复安装、升级或跨世界请求传递 |
| `received` 后为 `target_missing` / `target_disabled` | 修复目标定位或就绪判断 |
| `click_dispatched`，覆盖范围内无 `StreamGenerate` | 调查页面点击处理和提交前业务状态；不能直接归因于激活 |
| `StreamGenerate` 开始后拒绝或中止 | 调查请求阶段和 MAIN 页面错误 |
| 请求继续但无回答 DOM | 调查响应消费与渲染 |
| 回答 DOM 已存在但启页无正文 | 修复采集、后台 ACK 或展示 |
| 网络覆盖不足 | 补齐证据，不叠加猜测性补丁 |

候选修复只有完成“原实现失败—候选成功—撤除候选后复现”的对照，才能标记为因果确认。

## 验收标准

后台自动提交只有同时满足以下条件才能宣告完成：

1. 同一构建连续三个全新批次成功。
2. Gemini 全程没有人工切换、DevTools 或 CDP 接管。
3. 报告确认原生 `visibilityState=hidden`。
4. 每个任务只有一条对应用户消息。
5. 状态经过提交确认、增量回显和完成，最终正文完整。
6. 其他四个渠道提交与采集行为不变。

如果最终只有“提交未确认，打开 Gemini 继续”的路径通过，交付结论必须写：**重复提交风险和故障提示已修复，纯后台提交尚未解决。**

## 执行命令

在 `qipage/` 运行：

```bash
npm test
npm run build
python3 tests/browser/background_activity_regression.py
```

验证通过后再同步 `package.json`、`package-lock.json` 与 `public/manifest.json` 的版本。不要提交、推送、打标签或发布商店。

## 1.1.16 验证结果

- `npm test`：25 个测试文件、198 项通过。
- `npm run build`：通过，`dist/` 已重新生成。
- `background_activity_regression.py`：通过，覆盖跨世界请求、点击、采集器丢失恢复与无重复提交。
- `distribution_regression.py`：通过，覆盖刷新不重发、未确认状态保留、迟到回答恢复和任务到期清理。
- `result_workspace_regression.py`：通过，诊断复制与结果展示链正常。
- 本轮补丁后已再次运行上述三项回归；结果仍全部通过，单测保持 25 个文件、198 项通过，构建通过。
- 版本已同步为 `1.1.16`：`package.json`、`package-lock.json`、`public/manifest.json`。
- 尚未执行真实 Chrome 后台批次，因此当前交付结论是：**可靠取证能力、重复提交防护和可控降级已完成；Gemini 纯后台提交是否修复尚未确定。**

## 1.1.16 真实 Chrome 失败报告复核

- 报告版本、批次版本、runner 和桥接均为 1.1.16 对应构建，目标页原生状态为 `hidden`。
- MAIN 在任务相对时间 15.271 秒收到提交请求，15.376 秒对 `inner_button` 派发点击；编辑器仍聚焦、有选区、发送控件可用。
- 52.716 秒观察期内出现 1 次 StreamGenerate 分类调用、4 次其他 Bard RPC；共有 2 次 fetch、11 次 XHR、5 次拒绝、0 次标准中止，且没有 fetch 响应头、用户消息或回答 DOM。
- 这份聚合数据无法判定 StreamGenerate 走 fetch 还是 XHR，也无法判定 5 次拒绝中是否包含该生成调用；`mainErrors: 1` 也无法区分脚本错误与资源加载错误。
- 当前最窄结论：**点击已经执行，Gemini 的提交业务链开始过，但在形成可靠用户消息和回答 DOM 之前停止。具体失败仍位于生成请求或其紧邻的客户端处理阶段。**

## 1.1.17 请求级诊断

- 协议升级为 v6，构建标识为 `gemini-request-diagnostics-v2`，防止 1.1.16 桥接冒充新取证能力。
- StreamGenerate 单独报告 fetch/XHR 传输、fetch 响应头、拒绝/中止类别、AbortSignal 起止状态、响应状态分组，以及 XHR 成功/错误/中止/超时和状态分组。
- 记录观察开始时 `navigator.onLine`；MAIN `error` 拆分为脚本错误和资源错误。仍不记录 URL、正文、凭证、错误消息或调用栈。
- `npm test`：25 个测试文件、199 项通过；新增 fetch 拒绝/AbortSignal 与 XHR 成功/超时回归。
- `npm run build` 与 `background_activity_regression.py`：通过；`dist/` 已重新生成。
- Chrome 扩展详情页已重新加载并确认显示版本 1.1.17。尚未发起新的真实账号批次，因此此版本只完成进一步取证，**不能宣称纯后台提交已经修复**。

## 1.1.17 真实 Chrome 结论

- v6 桥接在原生 `hidden` 状态收到请求并对可用的 `inner_button` 派发点击；输入随后仍保留，发送按钮仍可用，没有用户消息或回答 DOM。
- 30.084 秒 MAIN 观察期内 StreamGenerate 为 0，其他 Bard RPC 也为 0；2 次 fetch 没有响应头，3 次 XHR 均结束，5 次拒绝都不属于已识别的 StreamGenerate。页面在线，MAIN 和 ISOLATED 均无错误。
- 调度取样中 MAIN 补偿 rAF 执行 71 次，postTask 和 MessageChannel 均持续执行，因此不能用普遍的后台线程停摆解释这次失败。
- Chrome 首次只读读取时，Gemini 仍停在 `/app`，测试文本完整保留在编辑器，发送按钮可用；Chrome 随后实际激活该标签时，同一份文本立即创建会话并返回答案。该轮从激活起属于受干预诊断，不能计入后台验收。
- 因果范围已经收敛为：**合成点击已经进入页面，但 Gemini 将提交意图挂起；真实页面可见性生命周期切换会释放该意图并启动生成。** 结果采集、网络响应和回答渲染不属于本轮首要阻塞点。

## 1.1.18 定向生命周期候选

- MAIN 桥接协议升级为 v7，构建标识 `gemini-lifecycle-wake-v1`，并增加 `gemini-lifecycle-wake` 能力校验。
- 仅在带启页任务标记的 Gemini 页面、仅对 `document/window` 的 `visibilitychange` 监听进行代理；只有桥接自己在点击后派发的单个生命周期事件会向监听器呈现可信状态。click、keydown、focus 和其他合成事件均不改写。
- 代理保留函数及 `handleEvent` 监听器、capture、once、signal、重复注册、removeEventListener 和恢复语义；恢复时只撤除本桥接仍持有的原型包装并还原仍有效的原监听器。
- 每个任务仍只点击一次。生命周期唤醒紧随这一次点击执行，不增加 Enter、按钮二次点击、标签激活或重试。
- 点击回执新增 `lifecycleWakeStatus` 与有界监听器数量，便于真实 Chrome 报告确认候选是否实际覆盖到 Gemini 监听链。
- `npm test`：25 个测试文件、200 项通过；`npm run build`、后台活动、分发恢复和结果工作区回归全部通过。
- 该候选尚未完成真实 Chrome 后台批次验收，**当前仍不能宣称 Gemini 纯后台提交已经修复**。

## 1.1.18 真实 Chrome 淘汰结论

- v7 桥接、runner 与报告版本一致，目标页保持原生 `hidden`。
- 点击在任务相对时间 17.284 秒完成；生命周期事件成功派发，并实际覆盖 7 个 `visibilitychange` 监听器。
- 随后的 23.869 秒网络观察中 StreamGenerate 仍为 0，Bard RPC 为 0；输入继续保留，发送按钮仍可用，没有用户消息和回答 DOM。
- 因此定向 `visibilitychange/isTrusted` 代理没有释放 Gemini 的挂起提交，候选已被真实 Chrome 淘汰。不能继续将“某个 JS 生命周期监听器拒绝合成事件”写作根因。
- 当前能确认的是：真实标签激活会释放提交，但页面级可见性伪装、调度补偿和定向生命周期监听器代理都无法等价替代该激活。剩余门槛位于 Chrome/Gemini 更底层的原生页面生命周期或未暴露状态。

## 1.1.19 可控降级稳定候选

- 完整撤除 1.1.18 的 EventTarget/visibilitychange 代理及生命周期事件派发，避免保留已证实无效的全局原型修改。
- 桥接协议升级为 v8，构建标识 `gemini-controlled-fallback-v1`，确保存量 v7 页面恢复后不会继续运行失败候选。
- 保留单次预填和点击、防重复提交、请求级诊断、迟到结果采集，以及“提交未确认，打开 Gemini 继续”的用户操作。
- 用户点击“打开 Gemini 继续”后只激活原页，不再次按 Enter 或点击发送；真实 Chrome 已确认激活能够让此前挂起的同一提交继续，且不会生成第二条问题。
- 在不新增 debugger 权限、不自动切页、不弹独立窗口、不调用私有接口的约束下，纯后台自动提交目前没有可验证的实现路径。交付结论固定为：**重复提交风险、故障状态和人工恢复已修复；Gemini 纯后台提交尚未解决。**
- `npm test`：25 个测试文件、199 项通过；`npm run build`、后台活动、分发恢复和结果工作区回归全部通过。

## 1.1.19 真实 Chrome 复核

- 报告版本、批次版本、runner、桥接协议与构建标识均为 1.1.19 对应实现；Gemini 目标页保持原生 `hidden`。
- MAIN 在任务相对时间 15.744 秒收到提交请求，15.809 秒对可用的 `inner_button` 完成点击；任务与尝试标识均匹配。编辑器仍有焦点和选区，发送控件存在且可用，输入在观察结束时仍保留。
- 网络观察覆盖 30.763 秒：2 次 fetch、4 次 XHR，但已核实的 StreamGenerate 和其他 Bard RPC 均为 0；4 次 XHR 均结束，6 次拒绝不属于已识别的生成调用。页面在线，MAIN 与 ISOLATED 均无错误。
- 调度仍在运行：MAIN 补偿 rAF 72 次、postTask 和 MessageChannel 各 200 次。因此本批次不能归因于普遍的后台线程、帧或任务队列停摆。
- 本轮没有用户消息、回答 DOM 或非空采集快照。故障发生在 Gemini 接受合成点击之后、创建用户消息或生成请求之前；采集、后台 ACK 和启页渲染不是当前阻塞点。
- 该报告再次验证 1.1.19 的降级状态符合设计：30 秒后进入 `submitted_unconfirmed`，不二次提交并继续保留原页入口。它没有改变纯后台提交结论，当前仍应交付为：**重复提交风险、故障状态和人工恢复已修复；Gemini 纯后台提交尚未解决。**

### 激活后恢复对照

- 另一份 1.1.19 报告记录了同一任务的完整恢复过程：14.580 秒在原生 `hidden` 状态完成 MAIN 点击，随后 30 秒内没有 StreamGenerate、Bard RPC、用户消息或回答；输入仍保留。
- 任务约 60.823 秒在 `visible` 状态进入生成，61.666 秒检测到回答；返回启页后，64.176 秒在 `hidden` 状态采集到完整结果并完成。这说明结果采集和返回启页后的持久化链路正常，也再次证明恢复与真实标签变为可见在时间上紧密相关。
- 本轮网络观察在 44.472 秒结束，早于约 60.8 秒的激活和生成，因此没有记录激活后的首个生成请求。现有证据仍不能区分 Gemini 依赖的是 visibility、focus、user activation、resume，还是多个原生状态共同变化；只能确认普通页面脚本点击无法在原生 `hidden` 状态等价完成该流程。

## 1.1.20 激活后取证候选

- Chrome 扩展已重新加载并显示 1.1.20；真实 Chrome 1.1.20 对照批次已完成。

- 不改变 Gemini 提交动作、点击目标、页面状态伪装或降级行为；协议升级为 v9，构建标识 `gemini-activation-diagnostics-v1`。
- MAIN 观察器继续沿用原有 fetch/XHR 统计，并增加有界的原生生命周期事件摘要：`visibilitychange`、`focus`、`blur`、`freeze`、`resume`、`pageshow`、`pagehide`。每项只保存任务相对时间、原生可见性、原生文档焦点和用户激活布尔值。
- `submitted_unconfirmed` 后的采集更新会再次读取桥接摘要，使人工打开 Gemini 后发生的激活事件和生成请求不会被 30 秒诊断窗口截断。网络覆盖仍明确标注 cached function、Worker 和其他传输的限制。
- 该候选只提升因果取证能力，不能因为自动测试通过就宣称纯后台提交已修复。
- 自动验证：`npm test` 25 个文件、199 项；`npm run build` 通过。当前交付结论仍是：**重复提交风险、故障状态和人工恢复已修复；Gemini 纯后台提交尚未解决。**

## 1.1.20 真实 Chrome 最终诊断

- Gemini 在任务相对时间 15.862 秒收到提交请求，16.130 秒在 MAIN world 对可用的 `inner_button` 派发一次点击；任务、尝试、桥接版本和执行世界全部匹配。编辑器保持文本、焦点和选区，发送控件存在且可用。
- 从点击完成到真实切页前约 338 秒，页面始终处于原生 `hidden`，没有本轮用户消息、回答 DOM、StreamGenerate 或其他 Bard RPC。MAIN 补偿 rAF、postTask、MessageChannel 和普通 XHR 仍在执行，因此不是整个渲染器或事件循环停止。
- 用户切到 Gemini 后，354.415 秒记录到 `visibilitychange`，原生状态变为 `visible`、文档尚未聚焦；354.421 秒记录到 `focus`，文档获得焦点。两次采样的 `navigator.userActivation.isActive` 都是 false，且全过程没有 `freeze`、`resume`、`pageshow` 或 `pagehide`。
- Chrome 已完成资源时间线显示：第一条激活后 Bard RPC 在约 354.522 秒开始，`StreamGenerate` XHR 在约 354.653 秒开始，即分别晚于 `visibilitychange` 约 107 毫秒和 238 毫秒。生成请求返回 2xx 并正常结束，随后出现一条用户消息、一条回答，采集和后台 ACK 成功。
- 因此故障不是“回答已生成但启页不回显”，而是 **Gemini Web 在原生 hidden 页面中把已经触发的提交意图停在生成请求之前；页面从 hidden 进入浏览器真实的 passive/active 生命周期后才继续创建会话和 StreamGenerate 请求**。
- 当前证据仍不能把内部条件缩成单一的 `visibilitychange` 或 `focus` 监听器。两者只相隔 6 毫秒；1.1.18 已证明伪造可信 `visibilitychange` 仍无效，而页面激活还会同时改变浏览器内部调度、布局和焦点状态。应把根因记录为“Gemini 客户端依赖原生页面激活生命周期”，不能写成某个已识别的 JS `isTrusted` 判断。
- 用户从标签栏切页不会给网页授予瞬时用户激活，本轮在生成前后的采样也始终为 false；“必须真实页面点击或 `navigator.userActivation`”已被排除。没有 freeze/resume，也排除本轮由 Chrome 冻结或恢复页面导致。
- ChatGPT、Grok 和已登录状态下的 DeepSeek 在相同原生 `hidden` 条件下，接到按钮点击后直接进入各自的提交请求，因此能后台工作。它们与 Gemini 的差异位于站点自己的提交状态机，不在启页的结果采集器。
- 在“不激活标签、不弹独立窗口、不使用 debugger、不调用私有接口”的现有约束下，普通扩展脚本没有公开能力把后台标签转换为浏览器原生 passive/active 状态。除非后续 Gemini 修改网页行为，当前可稳定交付的仍是单次预填、提交未确认提示和用户点击原页后自动继续；纯后台自动提交不能标记为已解决。
- 本批次另有两个独立问题：DeepSeek 跳转到登录页导致 `input_not_found`；Grok 已采到答案但五分钟后被覆盖为 `timeout`。它们不属于 Gemini 的提交根因，应分别修复登录态识别和采集终态保持。

## 1.1.21 搜索历史、结果页隔离与搜索框接缝

- 搜索框新增本机搜索历史入口，保存最近 100 次搜索的内容、引擎、单／多引擎模式和时间；点击记录只回填，不自动提交。设置侧栏可关闭“保存并显示”，关闭后停止新增并隐藏入口，已有记录保留；历史面板支持清空。
- 多引擎结果批次严格绑定发起它的启页标签。来源标签刷新仍可恢复；新标签页和新窗口不再回退显示其他启页的最近批次。
- 结果区收起后同时显示“展开多引擎结果”和“关闭”。关闭会删除当前批次、停止采集并忽略迟到广播，不关闭已打开的结果原页。
- 搜索切换器与输入框连接处移除两侧凹圆弧，输入框顶部只保留切换器外侧的 1px 连续边线；收紧输入框外侧阴影，减少左右边缘发虚。
- 验证：`npm test` 26 个文件、204 项通过；`npm run build` 通过；`history_result_scope_regression.py` 通过，且未访问任何外部 AI 页面。视觉检查覆盖 1440×900 与 390×844，未发现横向溢出。
- Gemini 后台提交结论保持 1.1.20 记录，本轮没有修改或重新宣称该链路已解决。

## 2.0.0 连体液态流线、全轮廓高亮与 Google 搜索摘要回显

- 搜索输入框与引擎切换器采用 S-Curve 液态反向圆角流线（上凸 R24 -> 垂直过渡 6px -> 下凹 R18），实现 600px 切换器与 720px 输入框的平滑无缝连续曲面，彻底消除垂直折角与断开缝隙。
- 统合 Hover 与 Focus 交互状态：悬浮时全轮廓激活低透明度外框，聚焦时根据所选引擎（Google、ChatGPT、Grok、Gemini、DeepSeek）同步点亮品牌主色及外围扩散漫反射光晕。
- 修复 Google 搜索结果摘要缺失问题：重构 `collectGoogle` 提取链路，移除非容器类选择器限制，引入多层级正文摘要匹配与语义回退机制，确保 Google 搜索卡片正常完整回显标题与摘要内容。
- 优化结果工作区复制与排版：增加 `.result-snippet` 样式类，复制时完整拼接标题、摘要与链接。
## 2.0.1 渐变色方向反转与天气毛玻璃微胶囊设计

- 渐变色方向反转：将预设浅色渐变对角线色标反向（0% 饱和底色置于左上角，100% 极浅白底置于右下角），深色渐变保持相同光照方向，彻底解决左上角天气时钟区域背景过白刺眼的问题。
- 天气时钟“轻透镜毛玻璃微胶囊”（Glass Pill Badge）：
  - `.weather-compact-card` 默认常态由全透明升级为半透明晶莹毛玻璃胶囊（`backdrop-filter: blur(16px)`，微高光边框与内嵌漫反射）。
  - 在纯白底色、渐变背景或浅色图片下均具备独立景深与对比度，与右上角快捷操作栏的胶囊风格完美对称呼应。
  - 天气 SVG 图标叠加微环境弥散投影（`drop-shadow`），白云、微雨与太阳轮廓边缘更加立体清晰。
- 验证：`npm test` 26 个文件、205 项全量通过；`npm run build` 成功；`visual_regression.py` 全部 7 项通过；实测不同背景与 Hover 状态截图验证。

