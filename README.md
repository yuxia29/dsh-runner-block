# DSH 推理滑块 1.5.0

适配 [DeepSeek Harness Desktop 0.3.0-rc.4](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.4)。在标准模式的主会话中，把推理滑块拖到 **∞**，按住约 1 秒，等变色完成后松手，即可开启持续模式。

1.5.0 改进了中途变更要求、等待后核对进度和结束前复核。已答复且复核没有新发现时，可直接收尾。原有切档动画、审批规则、24 小时预算及 12 小时按需续期保持不变。

[下载安装包](https://github.com/yuxia29/dsh-runner-block/releases/download/v1.5.0/dsh-huakuai-1.5.0.tgz) · [版本说明和校验值](https://github.com/yuxia29/dsh-runner-block/releases/tag/v1.5.0)

## 运行提示

- 选择 ∞ 后，模型按钮保留紫色「持续」。工作时输入框上方显示「∞ 处理中 13秒」一类的计时浮窗。检测到当前回合的插件等待时显示「等待中」，唤醒后恢复「处理中」。等待、复核和切换会话均沿用本轮起点，显示的是总用时。浮窗不接收鼠标点击。减弱动态效果时，∞ 保持静止。
- 空闲、普通档、等待用户确认、结束或停止时不显示浮窗。不同会话独立显示。计时来自当前会话已加载的回合时间，与预算倒计时和续期无关。
- 在 rc.4 对话视图中，隐藏插件自己的开关、预算与查询成功回执、内部检查和时间提醒。已加载的旧记录同样处理。保留失败提醒、用户和助手消息以及其他插件的进度。只改变界面展示，宿主记录仍保留。
- 手动输入 `/persistent status` 或预算命令后，趁它还是最新一条结果，将鼠标悬停在滑块的模型按钮上即可查看结果。

**需要 ∞ 时，请在标准模式新建主会话。** rc.4 的[内置聊天模式](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/docs/upgrade-guide/v0.3.0-rc.2/chat-tools/guide.zh.md)只开放可用的网页搜索和抓取工具。插件会检查当前会话是否允许持续任务工具。受限会话保留模型原生推理档，隐藏 ∞，手动开启时会提示改用标准模式。插件不会改写宿主的工具权限。

持续档的 34 颗粒子在紫色光带里沿不同大小的扁椭圆顺时针循环，上方向右、下方向左，两端转弯。High 与 Max 沿用原来的流动效果。常规面板中最高原生档与 ∞ 的圆心相距 42 个 CSS 像素，窄窗口自动适配。拖动到 ∞ 后继续按住约 1 秒，直到「持续」和 ∞ 全部变紫、两个圆合拢，再松手确认。中途移开会重置计时，变色完成前在 ∞ 松手会回到原档位。单击 ∞ 和键盘 End 保留直接切换。系统选择减少动态效果时会停用扫光、脉冲和星点动画，保留变色进度。

## 开始和停止

1. 更新插件后，先保存工作，再完全退出并重新打开 DSH。已同步到本机的用户无需重复安装。
2. 在标准模式的主会话中点击输入框旁的模型名，拖到最右端 **∞**，按住至变色完成后松手。也可以单击 ∞，或聚焦滑块后按 End。等输入框旁的模型按钮显示紫色「持续」再发任务。滑块选中模型已有的最高原生推理档，并开启本会话的持续模式。
3. 说明目标、验收条件和停止条件。例如「每 5 分钟检查一次已经启动的本地构建。完成或失败时告诉我结果，最多等 1 小时，不要重新启动构建。」需要严格的时限时，先按下表设置固定预算。
4. 执行中可补充要求，插件的等待会被新消息唤醒。要立即中止本轮，用 DSH 的停止按钮。要关闭持续模式，选普通档或用 `/persistent off`。关闭会撤销自动复核并唤醒插件等待，已发出的模型请求或外部操作仍由宿主管理。

## 时间和额度

默认单轮预算 **24 小时**。从本轮开始或上次续期起满 **12 小时**，在下一次模型请求时，从当时起重新给出 24 小时预算。无需新消息，跨过多个间隔也只续一次。比如上午 9 点开始，晚上 10 点才有下一次请求，新的截止时间就是次日晚上 10 点。补充消息和压缩不会重置实际起点。空闲时不会为续期单独发起请求。

**同一任务可以超过 24 小时，可能增加用量和费用。** 有结果即可提前结束。模型仍受 DSH 的授权、工具时限、上下文、可用性和提供商额度约束。自动续期只改变模型看到的时间预算。自然语言期限需要模型遵循，固定预算到期则由插件请求 DSH 取消本轮并保留排队消息。

| 命令 | 效果 |
| --- | --- |
| `/persistent` | **切换开关**。从 1.5.0 起，单独输入此命令会改变状态 |
| `/persistent status` | 查看开关、运行中的 UTC 起止时间、续期和复核次数、等待与检查点状态 |
| `/persistent on` | 在当前原生档位开启，从下次用户发起的回合起生效 |
| `/persistent off` 或 `/persistent toggle` | 关闭或切换，不主动更改原生推理档 |
| `/persistent budget 3600` | 从下一轮起固定 1 小时，省略续期间隔或填 0 均不续期 |
| `/persistent budget 86400 43200` | 指定 24 小时预算，每满 12 小时按需续期 |
| `/persistent budget default` | 恢复模型的默认预算 |

仅在已开启、没有持续任务运行时调整预算。单位为整数秒，预算须大于 0，续期间隔不得超过预算。设置在当前会话后续各轮沿用，关闭后清除。右上角回转箭头可关闭并切回原生模型菜单。

## 如何继续工作

- 仅用户发起的主会话回合启动计时。每轮分别提供任务指引、预算和截止时间。0.3 使用宿主的系统提示分段，正常续期只更新截止时间。任务中会提供 UTC 时间提醒。续期和时间提醒共用一次读钟。间隔内的用户补充不会重置提醒计时。压缩后的新上下文会单独获得当前时间或时钟不可用的提醒。
- 模型通过 `persistent_check` 查时、保存检查点、等待、登记完成或说明阻碍。检查点包含目标、当前进度、下一步和停止条件，每项最多 320 字符。用户补充要求后，插件保留原目标、进展和停止条件供核对，撤下原定下一步，提示模型按最新要求继续。压缩恢复也沿用这条规则。历史记录不授予新权限。
- `wait` 可同时保存检查点。单次等待 1 至 43200 秒，实际时长还受当前截止时间与宿主超时限制。新消息可提前唤醒。单纯计时无需调用其他工具，等待结束时会报告实际用时。
- 监看外部任务时，提示模型使用 `wait` 和 `verify=true`。正常到时后，必须在后续步骤取得一次成功的非插件工具结果，才能再次登记等待或完成。并行发出的完成请求、只查时、失败的检查或空跑的 `run_code` 都不算。若结果未变，模型可以按约定频率继续核对。检查受阻时可说明阻碍。这个检查只能确认工具调用成功，结果是否相关、产物是否合格仍需核实。
- 模型未登记结果就收尾时，插件在同一轮请求复核。无新进展时只追加一次。新的有效工具结果、用户补充或一次预定等待结束后可再次复核。单纯查时、改写检查点或重复近期相同的操作和结果不会反复触发复核。遇到权限拒绝、取消、排队工作和明确阻碍时停止自动追问。
- 若上一阶段已给出可见答复或提出必要问题，随后仅收到插件的复核，模型可单独调用 `complete` 或 `blocked` 并设置 `answered=true`。支持 [concludeTurn](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/core/tools/src/contracts.ts#L358-L366) 的宿主可直接结束该轮。没有先前答复、存在新增消息或同时调用其他工具时，保留正常答复流程。
- 开关和活动任务仅存在于当前宿主内存。释放会话、重启或关闭插件会丢失活动状态。关机和休眠期间不能工作。插件不另建后台服务或系统计划任务。常规会话历史可能保留旧提示、命令结果和工具记录，相关上下文会随请求发给所选模型。检查点中请勿写入敏感信息。

## 模型配置与安装

默认切换模型、提供商或原生档位会关闭持续模式。可选的插件配置 `persistent_models` 为数组，每项指定 `provider`、`model`、`budget_seconds`，可选 `refresh_interval_seconds`、`reasoning_effort`、`reminder_interval_seconds`、`after_user_or_tool_output`、`instructions` 和包含 `{{ deadline }}` 的 `deadline_template`。独立模型配置未指定续期间隔时为固定预算。只有同一提供商下两个模型均明确配置且原生档位匹配时才保留持续模式。切入固定预算时从本轮原始起点计算。随包不修改任何正式配置。

新安装可在 DSH 插件管理中选择本版 `.tgz` 文件或包含 `package.json` 的插件目录。若原先用本地目录安装 1.4.7，请先备份该目录，再一并更新 `client.js`、`index.js` 和 `package.json`。`cordis.patch.yml` 保持不变。回退到 [1.4.7](https://github.com/yuxia29/dsh-runner-block/releases/tag/v1.4.7) 时，一并恢复这三个文件。安装包不含第三方运行依赖或安装脚本。

本版使用 rc.4 的隔离 Web 宿主和离线模拟模型测试。保留 0.3.0-rc.3、0.3.0-rc.2、0.3.0-rc.1 和 0.2.2-rc.5 的兼容声明，未逐版重测。插件保留 DSH 原生 [`/goal`](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/goal/command-goal/README.zh.md) 命令的独立行为。

## 实现依据与许可

长任务的交付、中途反馈和等待后复查参考 [ChatGPT 长任务指南](https://learn.chatgpt.com/docs/long-running-work?surface=app)、[更新日志](https://learn.chatgpt.com/docs/changelog)和 Codex 的[等待与唤醒](https://github.com/openai/codex/blob/8aedba0c4f5e0f52abb8e49388d9cc8b1f84ec1e/codex-rs/core/src/tools/handlers/sleep.rs)。插件的检查点和核验参数是对 DSH 接口的适配。

本插件按 DSH 接口独立实现。参考 OpenAI Codex 的[持续任务指引](https://github.com/openai/codex/blob/main/codex-rs/prompts/templates/persistent_mode.md)、[上下文状态](https://github.com/openai/codex/blob/main/codex-rs/core/src/context/world_state/persistent_mode.rs)、[时钟和续期](https://github.com/openai/codex/blob/main/codex-rs/core/src/session/time_reminder.rs)、[主循环](https://github.com/openai/codex/blob/main/codex-rs/core/src/session/turn.rs)、[模式切换](https://github.com/openai/codex/blob/main/codex-rs/tui/src/chatwidget/model_command.rs)、[场景测试](https://github.com/openai/codex/blob/6b9b9fd8dde5d4432704643fe18f72e7d931f053/codex-rs/core/tests/suite/scenarios.rs#L929-L1067)和[续期变更](https://github.com/openai/codex/pull/66740)。24 和 12 小时采用上述公开测试中的示例值。插件通过 DSH 的命令、回合钩子和 `persistent_check` 提供等待、检查点、固定到期取消和结束前复核。Codex 原生模型档位和成本预算由各自宿主管理，插件没有模拟服务端计费。上述项目采用 [Apache-2.0](https://github.com/openai/codex/blob/main/LICENSE)，此处仅参考设计，没有复制源码或原提示词。插件不包含 GPT 模型或 ChatGPT 服务端功能，实际效果取决于所用模型和宿主。

对话显示使用 DSH 的[命令机制](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/interaction/commands/README.zh.md)、[会话视图和输入区](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/client/ui-conversation/README.zh.md)、[聊天记录显示](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/client/ui-chat/README.zh.md)及[插槽接口](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/client/ui-slots/README.zh.md)。

宿主接口参见 DSH 的[回合生命周期](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/core/agent/src/runtime-types.ts)、[系统提示](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/core/system-prompt/README.md)、[工具注册表](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/core/tools/README.md)和[上下文压缩](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/docs/subsystems/compaction.md)。

沿用原项目 [MIT 许可证](LICENSE)。既有界面和清单参考 [DSH-Codex-reasoning-effort-slider](https://github.com/bakabaicai/DSH-Codex-reasoning-effort-slider/tree/f5315b56834db430dd5d879938f95b2792035594)，原展开箭头来自 [DeepSeek Harness 原生图标](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-primitives/src/icons/artwork.ts#L34-L38)。
