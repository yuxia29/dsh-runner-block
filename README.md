# DSH 推理滑块 1.7.3

适配 [DeepSeek Harness Desktop 0.4.0-rc.2](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.2)。在标准模式的主会话中，把推理滑块拖到 **∞**，按住约 1 秒，等变色完成后松手，即可开启持续模式。

## 1.7.3 兼容性更新

新增对 DSH 0.4.0-rc.2 的支持。与 1.7.2 相比，运行文件只更新了 `package.json` 中的插件版本和 `engines.dsh` 兼容列表。持续模式、审批、团队开关、滑块操作和动画均保持原样。

## 1.7.2 的智能体团队图标

- **关闭时**，滑块浮层左上角显示灰色镂空的双机器人。底部模型名前不留图标或空位。
- **开启时**，左上角的实心图标跟随档位文字配色。拖到 ∞ 并按住时，它和「持续」二字同步变色。底部模型名前的实心图标固定为黑色，点击它会打开或收起滑块。
- 团队开关仍在浮层左上角。两处图标都以 DSH 报告的团队状态为准，切换推理档位或持续模式不会更改团队设置。在用过模型的会话中关闭团队时，仍由 DSH 处理确认。
- 本次只改团队图标的显示。滑块操作、光带动画、审批和持续模式保持原样。默认预算仍为 24 小时，满 12 小时后按需续期。

## 1.7.1 的安全与隐私更新

- **减少敏感信息重复出现。** 检查点、待办、阶段记录和等待原因会检查常见凭证、混合转义的邮箱和用户目录。识别时最多解三层编码，仍有歧义时省略该字段。公开描述和其他字段保留。
- **限制监看参数。** 工具名最长 128 个字符，目标使用最长 255 个字符的公开任务编号或单个文件名，例如 `job-42.log`。不要填完整路径、链接、查询串或个人信息。格式不合适时会拒绝本次设置。
- **分清限制和许可。** 长消息或多段文本首尾的「暂停执行」「等我审核后再改」也能触发保护。恢复和批准请用一条独立、明确的文字消息。带附件、引号的例句和工具结果都不能批准操作。明确要求换掉整个任务后，插件会停止沿用原任务的监看、摘要和待办。只问进度或换监看对象会保留原任务。
- **收紧展示范围。** 状态提示和命令错误只显示可识别的插件文案，疑似含凭证、邮箱或个人路径的目录名称改用通用名称。常规档位、动画和原生审批保持原样。
- **减少命令记录里的标识。** 从自定义档位切到 ∞ 时，命令用每次随机加盐的 SHA-256 摘要匹配原档位，避免复制自定义标识原文。摘要仍可用于比对已知候选值，不能当作加密或匿名化。原生模型选择仍由 DSH 管理。浏览器缺少 [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest) 时，此类切换会在更改原生档位前中止，可先选内置档再进入 ∞。

## 沿用 1.7.0 的八项改进

1. **主动查漏。** 对有实际改动的任务，提示模型核对验收条件和边界情况，在授权范围内修正有实质影响的问题。
2. **分阶段管理。** 分开记录总目标、当前阶段、用户限制、完成依据和待办。切换阶段时保留未完成的工作。
3. **先交付再跟进。** 已有可用成果、只剩等待或监看时，要求模型先发出可见答复。工具参数、内部输出和对插话的答复不算交付。
4. **根据结果复核。** 区分新证据和重复观察，减少由时间戳等无关变化引发的反复检查，保留约定的监看间隔。
5. **压缩后接续。** 同一回合压缩上下文后，恢复任务摘要、限制、阶段证据和待办，继续遵守暂停与待审核要求。
6. **检查视觉结果。** 识别到视觉任务时，要求模型查看实际渲染或关键帧。再次改动后需重新检查，无法查看时须说明局限。
7. **减少重复答复。** 已交付结果或问过必要问题，且没有新消息和新证据时，可以在复核后直接结束。
8. **退出时恢复档位。** 从滑块进入 ∞ 后，用命令关闭可恢复进入前的原生推理档。手动改选普通档时，以新选择为准。

## 原有的任务控制

1. **核实外部结果。** 查询成功后还要看任务状态。目标仍在运行时继续监看，失败时如实报告。无法识别的返回格式需要补充实际验收依据。
2. **逐项保留待办。** 更新进度、插话或压缩上下文时保留未完成事项。需要取消其中一项时，可说「取消待办 2」。
3. **保留监看目标。** 问进度或调整报告格式会保留原监看。确需换目标时，请明确说「停止监控，改为只核对本地报告」等指令。
4. **区分插话和排队。** 本轮补充会打断等待。排到下一轮的消息会等当前任务结束，也不会替当前任务授权。
5. **暂停后可追问。** 发送「暂停执行」后可以询问进展，明确发送「继续执行」才恢复。暂停状态在当前宿主的同一会话中保留。
6. **沿用原定时间。** 如果计时 10 分钟后提醒，第 3 分钟插话，答复后只等到原定的第 10 分钟。答复期间已经到点时，直接处理到期事项。
7. **先审核再实施。** 发送「先列方案，等我审核后落地」时，准备方案期间仅允许必要的只读工具。交付方案后停止自动复核，明确发送「审核通过，开始实施」或「先优化1-7」等指令后才放行。此时单发「继续」或「好的」不会批准实施。

这些短句由插件按规则识别，复杂表达仍需模型判断。宿主支持工具拦截时，插件可拦住暂停或待审核期间的新调用。已经发出的操作及外部任务可能仍会运行。需要立即中止当前回合时，请用 DSH 的停止按钮。原生审批和权限规则始终有效。

## 持续任务中的隐私保护

- 1.5.1 会把模型写入检查点和等待原因的内容带入后续提示。从 1.5.2 起，插件在保存前逐字段检查。匹配到常见凭证、带认证信息的链接、邮箱、部分手机号或身份号码、用户主目录等特征时，用 `[已省略敏感内容]` 替代整个字段。其他字段仍可用于自动复核、补充要求和压缩恢复。
- 监看工具名和目标标识用于精确匹配。若含疑似敏感信息或内部控制字符，插件会拒绝本次设置，保留原计划。请使用查询参数中已有的公开编号或不含个人信息的文件名。
- **请勿把真实凭证或个人信息写入任务记录。** 规则可能漏检或误判。过滤只覆盖插件新增的摘要。DSH 0.4.0-rc.1 的[压缩记录](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/compaction/compaction-basic/src/recent-messages.ts)可能引用最近的原始工具参数。用户消息、工具输出和其他历史内容由宿主管理，相关上下文可能发给所选模型。升级不会清理历史或撤回已发送的内容。

## 运行提示

- 选择 ∞ 后，模型按钮保留紫色「持续」。工作时输入框上方显示「∞ 处理中 13秒」一类的计时浮窗。检测到当前回合的插件等待时显示「等待中」，唤醒后恢复「处理中」。等待、复核和切换会话均沿用本轮起点，显示的是总用时。浮窗不接收鼠标点击。减弱动态效果时，∞ 保持静止。
- 空闲、普通档、等待用户确认、结束或停止时不显示浮窗。不同会话独立显示。计时来自当前会话已加载的回合时间，与预算倒计时和续期无关。
- 在对话视图中，隐藏插件自己的开关、预算与查询成功回执、内部检查和时间提醒。已加载的旧记录同样处理。保留失败提醒、用户和助手消息以及其他插件的进度。只改变界面展示，宿主记录仍保留。
- 手动输入 `/persistent status` 或预算命令后，趁它还是最新一条结果，将鼠标悬停在滑块的模型按钮上即可查看结果。
- DSH 0.4.0-rc.1 的[原生团队开关](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/docs/upgrade-guide/v0.4.0-alpha.2/team-menu-default/guide.zh.md)还会更新新会话的默认值。操作前请确认是否需要启用团队。切换持续模式本身不会开启团队。

**需要 ∞ 时，请在标准模式新建主会话。** DSH 的[内置聊天模式](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/docs/upgrade-guide/v0.3.0-rc.2/chat-tools/guide.zh.md)只开放可用的网页搜索和抓取工具。插件会检查当前会话是否允许持续任务工具。受限会话保留模型原生推理档，隐藏 ∞，手动开启时会提示改用标准模式。插件不会改写宿主的工具权限。

## 光带和拖动

普通档的光点向左流动，经过的档位上各有一颗光点逆时针绕行。拖到 Max 时，光带渐变为蓝紫色。继续拖向 ∞，光点会加速收拢。进入持续档后，35 颗大小和亮度不同的光点散开，沿扁椭圆顺时针循环，上方向右、下方向左。

常规面板中最高原生档与 ∞ 的圆心相距 42 个 CSS 像素，窄窗口自动适配。拖动到 ∞ 后继续按住约 1 秒，直到「持续」和 ∞ 全部变紫、两个圆合拢，再松手确认。中途移开会重置计时，变色完成前在 ∞ 松手会回到原档位。单击 ∞ 和键盘 End 保留直接切换。系统选择减少动态效果时会停用扫光、脉冲和星点动画，保留变色进度。

## 开始和停止

1. 更新插件后，先保存工作，再完全退出并重新打开 DSH。已同步到本机的用户无需重复安装。
2. 在标准模式的主会话中点击输入框旁的模型名，拖到最右端 **∞**，按住至变色完成后松手。也可以单击 ∞，或聚焦滑块后按 End。等输入框旁的模型按钮显示紫色「持续」再发任务。滑块选中模型已有的最高原生推理档，并开启本会话的持续模式。
3. 说明目标、验收条件和停止条件。例如「每 5 分钟检查一次已经启动的本地构建。完成或失败时告诉我结果，最多等 1 小时，不要重新启动构建。」需要严格的时限时，先按下表设置固定预算。
4. 执行中可补充本轮要求，或将新任务排到下一轮。选择普通档会按所选档位退出持续模式。用 `/persistent off` 退出时，若从滑块进入 ∞，插件会尝试恢复原档位。原先使用模型默认值时恢复默认，内置档已不可用时选用受支持的默认档或可用档。自定义档位无法匹配或无法确认支持情况时保留现档。关闭后释放本会话的插件计时器、待办和暂停状态。

## 时间和额度

默认单轮预算 **24 小时**。从本轮开始或上次续期起满 **12 小时**，在下一次模型请求时，从当时起重新给出 24 小时预算。无需新消息，跨过多个间隔也只续一次。比如上午 9 点开始，晚上 10 点才有下一次请求，新的截止时间就是次日晚上 10 点。补充消息和压缩不会重置实际起点。空闲时不会为续期单独发起请求。

**同一任务可以超过 24 小时，可能增加用量和费用。** 有结果即可提前结束。模型仍受 DSH 的授权、工具时限、上下文、可用性和提供商额度约束。自动续期只改变模型看到的时间预算。自然语言期限需要模型遵循，固定预算到期则由插件请求 DSH 取消本轮并保留排队消息。

| 命令 | 效果 |
| --- | --- |
| `/persistent` | **切换开关**。从 1.5.0 起，单独输入此命令会改变状态 |
| `/persistent status` | 查看开关、运行中的 UTC 起止时间、续期和复核次数、等待与检查点状态 |
| `/persistent on` | 在当前原生档位开启，从下次用户发起的回合起生效 |
| `/persistent off` 或 `/persistent toggle` | 关闭或切换。通过滑块开启后用命令关闭时尝试恢复原档位 |
| `/persistent budget 3600` | 从下一轮起固定 1 小时，省略续期间隔或填 0 均不续期 |
| `/persistent budget 86400 43200` | 指定 24 小时预算，每满 12 小时按需续期 |
| `/persistent budget default` | 恢复模型的默认预算 |

仅在已开启、没有持续任务运行时调整预算。单位为整数秒，预算须大于 0，续期间隔不得超过预算。设置在当前会话后续各轮沿用，关闭后清除。右上角回转箭头可关闭并切回原生模型菜单。

## 如何继续工作

- 仅用户发起的主会话回合启动计时。每轮分别提供任务指引、预算和截止时间。0.3 和 0.4 使用宿主的系统提示分段，正常续期只更新截止时间。任务中会提供 UTC 时间提醒。续期和时间提醒共用一次读钟。间隔内的用户补充不会重置提醒计时。压缩后的新上下文会单独获得当前时间或时钟不可用的提醒。
- 模型通过 `persistent_check` 查时、保存检查点、等待、登记完成或说明阻碍。`target` 首次记录总目标，`stage` 标明当前阶段。`constraint` 每次可追加一项用户限制，最多 12 项，满后拒绝新增。一般的中途反馈会撤下原定下一步，保留其他事实供核对。明确替换整个任务后，插件不再附带旧任务数据。压缩后沿用这条规则，历史记录不授予新权限。
- `pending` 每次可追加一条待办，重复内容会合并，省略时保留。每条最多 320 字符，同时保留最多 12 条。达到上限后拒绝新增，不覆盖旧项。模型在 `checkpoint` 中用 `resolved` 和 `reason` 逐项登记已验证的编号和依据。`cancelled` 只接受用户明确取消的待办编号。仍有待办时拒绝登记完成。
- 无待办编号时，在 `checkpoint` 中用 `done` 和 `reason` 记录阶段成果和验收依据。已完成的阶段记录保留最近 12 项，单独计算，不挤占待办。
- `wait` 可同时保存检查点。单次等待 1 至 43200 秒，实际时长还受截止时间和宿主超时限制。插件计时期间不会主动请求模型，醒来后检查会使用额度。单纯计时无须其他工具。
- 成果已经可用时，模型应在同一条消息的正文中交付，并在 `checkpoint` 或 `wait` 中设 `ready=true`。缺少所需正文时会先提示交付，暂不启动等待。仅有内部阶段结果时用 `ready=false`。插件能检查是否有正文，无法判定交付内容是否满足需求。
- 监看外部任务时，模型首次使用 `wait` 和 `verify=true` 须提供 `via`（实际检查工具名）和 `watch`（查询参数中的非敏感任务编号或文件名）。再次监看同一目标可省略这两项。唤醒后，工具名和参数中的完整目标标识都要匹配，且在后续步骤成功返回。通过 `run_code` 调用时，填写子工具名，子调用和外层调用都要成功。
- 插件识别常见的中英文状态短句以及 JSON 中的 `status`、`state`、`phase` 等字段。插件在内存中记录状态分类和归一化结果的摘要值，用于识别重复观察。`running`、`pending`、明确的失败状态都不能登记为完成。单独返回 `success` 或其他非标准结果时，需要模型在 `complete` 的 `evidence` 中写明实际验收依据。插件无法独立验证任意业务条件，重要结果应核对产物和原始回执。检查受阻时用 `blocked` 说明原因。
- 只有用户明确变更目标后，模型才可用 `checkpoint` 和 `replace=true` 提交新计划。只替换监看目标时保留其他待办，明确替换整个任务时，插件在接受用户消息后立即撤下旧记录，无须等到模型提交下一份检查点。
- 模型未登记结果就收尾时，插件在同一轮请求复核。普通任务无新进展时只追加一次。新的有效工具结果、用户补充或预定等待结束后可再次复核。监看仍缺少约定的检查结果时，反复文字收尾会转为按间隔等待并提醒检查，可能持续消耗额度。权限拒绝、暂停、等待审核、等待取消或明确阻碍会停止自动追问。
- 等其他工具返回后再单独登记 `complete`。分阶段工作、识别到的文件改动和视觉任务要通过 `review` 写明检查结果和局限。并行提交、失败的回执和只查时都不能确认为完成。
- 模型可用 `visual=true` 标记视觉任务。使用 [read_image](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/fs/tool-fs/README.zh.md) 等工具时，应把图片实际交给模型。在 [run_code](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/core/tool-registry-ptc/README.zh.md) 内取图时要通过 `inspect` 展示。仅有路径、占位符或失败的回执无法确认画面。缺少看图能力时，用 `visualLimit` 说明限制和替代检查，受阻时用 `blocked`。插件不能判断画面质量，也无法识别所有经脚本或外部程序产生的修改。
- 若上一阶段已给出可见答复或提出必要问题，随后仅收到插件的复核，模型可单独调用 `complete` 或 `blocked` 并设置 `answered=true`。支持 [concludeTurn](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/core/tools/src/contracts.ts#L358-L366) 的宿主可直接结束该轮。没有先前答复、存在新增消息或有效证据或同时调用其他工具时，保留正常答复流程。
- 开关和活动任务仅存在于当前宿主内存。释放会话、重启或关闭插件会丢失活动状态。关机和休眠期间不能工作。插件不另建后台服务或系统计划任务。常规会话历史可能保留旧提示、命令结果和工具记录，相关上下文会随请求发给所选模型。检查点中请勿写入敏感信息。

## 模型配置与安装

默认切换模型、提供商或原生档位会关闭持续模式。可选的插件配置 `persistent_models` 为数组，每项指定 `provider`、`model`、`budget_seconds`，可选 `refresh_interval_seconds`、`reasoning_effort`、`reminder_interval_seconds`、`after_user_or_tool_output`、`instructions` 和包含 `{{ deadline }}` 的 `deadline_template`。独立模型配置未指定续期间隔时为固定预算。只有同一提供商下两个模型均明确配置且原生档位匹配时才保留持续模式。切入固定预算时从本轮原始起点计算。随包不修改任何正式配置。

在 DSH 插件管理中选择 `dsh-huakuai-1.7.3.tgz` 或包含 `package.json` 的插件目录。手动升级前请备份原目录。从 1.7.2 手动升级只需更新 `package.json`。更早版本请使用完整安装包。保存工作后完全退出并重新打开 DSH。回退时请使用与宿主版本兼容的备份。安装包不含第三方运行依赖或安装脚本。

本版使用 0.4.0-rc.2 的隔离 Web 宿主和离线模拟模型测试。保留 0.4.0-rc.1、0.3.0-rc.5、0.3.0-rc.4、0.3.0-rc.3、0.3.0-rc.2、0.3.0-rc.1 和 0.2.2-rc.5 的兼容声明，未逐版重测。插件保留 DSH 原生 [`/goal`](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/goal/command-goal/README.zh.md) 命令的独立行为。

## 实现依据与许可

隐私处理参考 [OWASP 的日志数据排除建议](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html#data-to-exclude)。插件只处理自身记录和显示内容，不接管 DSH 的历史、模型请求或凭证管理。

长任务的交付、中途反馈和等待后复查参考 [ChatGPT 长任务指南](https://learn.chatgpt.com/docs/long-running-work?surface=app)、[插话与排队](https://learn.chatgpt.com/docs/prompting?surface=app#steering-and-queuing)、Codex 的[持续模式指引](https://github.com/openai/codex/blob/9867be857f304159ecbc8360084f518e31e87372/codex-rs/prompts/templates/persistent_mode.md)和[退出时的档位处理](https://github.com/openai/codex/blob/9867be857f304159ecbc8360084f518e31e87372/codex-rs/tui/src/chatwidget/model_command.rs#L192-L224)。检查点、状态分类、图像回执和审核规则由本插件按 DSH 接口独立实现。

另参考 OpenAI Codex 的[上下文状态](https://github.com/openai/codex/blob/main/codex-rs/core/src/context/world_state/persistent_mode.rs)、[时钟和续期](https://github.com/openai/codex/blob/main/codex-rs/core/src/session/time_reminder.rs)、[主循环](https://github.com/openai/codex/blob/main/codex-rs/core/src/session/turn.rs)、[模式切换](https://github.com/openai/codex/blob/main/codex-rs/tui/src/chatwidget/model_command.rs)、[场景测试](https://github.com/openai/codex/blob/6b9b9fd8dde5d4432704643fe18f72e7d931f053/codex-rs/core/tests/suite/scenarios.rs#L929-L1067)和[续期变更](https://github.com/openai/codex/pull/66740)。24 和 12 小时采用上述公开测试中的示例值。插件通过 DSH 的命令、回合钩子和 `persistent_check` 提供等待、检查点、固定到期取消和结束前复核。Codex 原生模型档位和成本预算由各自宿主管理，插件没有模拟服务端计费。上述项目采用 [Apache-2.0](https://github.com/openai/codex/blob/main/LICENSE)，此处仅参考设计，没有复制源码或原提示词。插件不包含 GPT 模型或 ChatGPT 服务端功能，实际效果取决于所用模型和宿主。

对话显示使用 DSH 的[聊天节点](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/client/ui-chat/src/client/contract/snapshot.ts)、[会话视图和输入区](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/client/ui-conversation/README.zh.md)及[插槽接口](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/client/ui-slots/README.zh.md)。

宿主接口参见 DSH 的[回合生命周期](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/core/agent/src/runtime-types.ts)、[系统提示](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/core/system-prompt/README.md)和[工具注册表](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/core/tools/README.md)。

双机器人图标参考 DSH 0.4.0-rc.1 的[原生团队按钮图标](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/client/ui-agent-team/src/client/TeamModelIcon.tsx#L11-L13)和 [agents-outline 轮廓](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/client/ui-primitives/src/client/icons/artwork.ts#L152)。仅在 `client.js` 中适配镂空轮廓并绘制实心版本，未引入新的运行依赖。原图标采用 [DeepSeek MIT 许可证](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/LICENSE)，版权声明已随包保留。

沿用原项目 [MIT 许可证](LICENSE)。既有界面和清单参考 [DSH-Codex-reasoning-effort-slider](https://github.com/bakabaicai/DSH-Codex-reasoning-effort-slider/tree/f5315b56834db430dd5d879938f95b2792035594)，原展开箭头来自 [DeepSeek Harness 原生图标](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-primitives/src/icons/artwork.ts#L34-L38)。
