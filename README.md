# DSH 推理滑块 1.4.3

适配 [DeepSeek Harness Desktop 0.3.0-rc.3](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.3)，保留 0.3.0-rc.2、0.3.0-rc.1 和 0.2.2-rc.5 的兼容声明。本次只更新滑块图形，沿用 1.4.2 的持续功能、权限和操作。

**需要 ∞ 时，请在标准模式新建主会话。** rc.3 的[内置聊天模式](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.3/docs/upgrade-guide/v0.3.0-rc.2/chat-tools/guide.zh.md)只开放可用的网页搜索和抓取工具。插件会检查当前会话是否允许持续任务工具。受限会话保留模型原生推理档，隐藏 ∞，手动开启时会提示改用标准模式。插件不会改写宿主的工具权限。

普通档位右侧显示独立的白色 ∞ 圆钮。滑钮靠近时两个圆平滑相连，合拢后轻弹，紫色亮带由右向左掠过，星点展开。反向拖动时两个圆重新分开。按原来的方式点击、拖动或用键盘切换即可，无需长按。系统选择减少动态效果时会停用扫光、脉冲和星点动画。

## 开始和停止

1. 更新插件后，先保存工作，再完全退出并重新打开 DSH。已同步到本机的用户无需重复安装。
2. 在标准模式的主会话中点击输入框旁的模型名，滑到最右端 **∞** 或聚焦滑块后按 End。看到紫色「持续」再发任务。滑块选中模型已有的最高原生推理档，并开启本会话的持续模式。
3. 说明目标、验收条件和停止条件。例如「每 5 分钟检查一次已经启动的本地构建。完成或失败时告诉我结果，最多等 1 小时，不要重新启动构建。」需要严格的时限时，先按下表设置固定预算。
4. 执行中可补充要求，插件的等待会被新消息唤醒。要立即中止本轮，用 DSH 的停止按钮。要关闭持续模式，选普通档或用 `/persistent off`。关闭会撤销自动复核并唤醒插件等待，已发出的模型请求或外部操作仍由宿主管理。

## 时间和额度

默认单轮预算 **24 小时**。从本轮开始或上次续期起满 **12 小时**，在下一次模型请求时，从当时起重新给出 24 小时预算。无需新消息，跨过多个间隔也只续一次。比如上午 9 点开始，晚上 10 点才有下一次请求，新的截止时间就是次日晚上 10 点。补充消息和压缩不会重置实际起点。空闲时不会为续期单独发起请求。

**同一任务可以超过 24 小时，可能增加用量和费用。** 有结果即可提前结束。模型仍受 DSH 的授权、工具时限、上下文、可用性和提供商额度约束。自动续期只改变模型看到的时间预算。自然语言期限需要模型遵循，固定预算到期则由插件请求 DSH 取消本轮并保留排队消息。

| 命令 | 效果 |
| --- | --- |
| `/persistent status` | 查看开关、运行中的 UTC 起止时间、续期和复核次数、等待与检查点状态 |
| `/persistent on` | 在当前原生档位开启，从下次用户发起的回合起生效 |
| `/persistent off` 或 `/persistent toggle` | 关闭或切换，不主动更改原生推理档 |
| `/persistent budget 3600` | 从下一轮起固定 1 小时，省略续期间隔或填 0 均不续期 |
| `/persistent budget 86400 43200` | 指定 24 小时预算，每满 12 小时按需续期 |
| `/persistent budget default` | 恢复模型的默认预算 |

仅在已开启、没有持续任务运行时调整预算。单位为整数秒，预算须大于 0，续期间隔不得超过预算。设置在当前会话后续各轮沿用，关闭后清除。右上角回转箭头可关闭并切回原生模型菜单。

## 如何继续工作

- 仅用户发起的主会话回合启动计时。每轮分别提供任务指引、预算和截止时间。0.3 使用宿主的系统提示分段，正常续期只更新截止时间。任务中会提供 UTC 时间提醒。
- 模型通过 `persistent_check` 查时、保存检查点、等待、登记完成或说明阻碍。检查点包含目标、当前进度、下一步和停止条件，每项最多 320 字符。单次等待 1 至 43200 秒，实际时长还受当前截止时间与宿主超时限制。
- 同一回合中上下文成功压缩后，恢复当前预算及已记录的检查点。旧回合记录不授予新权限。补充要求后清除旧计划，由模型根据最新要求更新。
- 模型未登记结果就收尾时，插件在同一轮请求复核。无新进展时只追加一次。新的有效工具结果、用户补充或一次预定等待结束后可再次复核。单纯查时、改写检查点或重复近期相同的操作和结果不会反复触发复核。遇到权限拒绝、取消、排队工作和明确阻碍时停止自动追问。
- 开关和活动任务仅存在于当前宿主内存。释放会话、重启或关闭插件会丢失活动状态。关机和休眠期间不能工作。插件不另建后台服务或系统计划任务。常规会话历史可能保留旧提示、命令结果和工具记录，相关上下文会随请求发给所选模型。检查点中请勿写入敏感信息。

## 模型配置与安装

默认切换模型、提供商或原生档位会关闭持续模式。可选的插件配置 `persistent_models` 为数组，每项指定 `provider`、`model`、`budget_seconds`，可选 `refresh_interval_seconds`、`reasoning_effort`、`reminder_interval_seconds`、`after_user_or_tool_output`、`instructions` 和包含 `{{ deadline }}` 的 `deadline_template`。独立模型配置未指定续期间隔时为固定预算。只有同一提供商下两个模型均明确配置且原生档位匹配时才保留持续模式。切入固定预算时从本轮原始起点计算。随包不修改任何正式配置。

新安装可在 DSH 插件管理中选择包含此版本 `package.json` 的目录。从 1.4.2 升级时，备份后仅更新 `client.js` 和 `package.json`。`index.js` 和 `cordis.patch.yml` 保持不变。需要回退到 1.4.2 时，一并恢复备份的前端文件和清单，再完全退出并重新打开 DSH。安装包不含第三方运行依赖或安装脚本。

## 实现依据与许可

本插件按 DSH 接口独立实现。参考 OpenAI Codex 的[持续任务指引](https://github.com/openai/codex/blob/main/codex-rs/prompts/templates/persistent_mode.md)、[上下文状态](https://github.com/openai/codex/blob/main/codex-rs/core/src/context/world_state/persistent_mode.rs)、[时钟和续期](https://github.com/openai/codex/blob/main/codex-rs/core/src/session/time_reminder.rs)、[主循环](https://github.com/openai/codex/blob/main/codex-rs/core/src/session/turn.rs)、[模式切换](https://github.com/openai/codex/blob/main/codex-rs/tui/src/chatwidget/model_command.rs)、[场景测试](https://github.com/openai/codex/blob/main/codex-rs/core/tests/suite/scenarios.rs#L929-L1067)和[续期变更](https://github.com/openai/codex/pull/66740)。24 和 12 小时采用公开测试中的示例值。上述项目采用 [Apache-2.0](https://github.com/openai/codex/blob/main/LICENSE)，此处仅参考设计，没有复制源码或原提示词。插件不包含 GPT 模型或 ChatGPT 服务端功能，实际效果取决于所用模型和宿主。

宿主接口参见 DSH 的[回合生命周期](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.3/packages/core/agent/src/runtime-types.ts)、[系统提示](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.3/packages/core/system-prompt/README.md)、[工具注册表](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.3/packages/core/tools/README.md)和[上下文压缩](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.3/docs/subsystems/compaction.md)。

沿用原项目 [MIT 许可证](LICENSE)。既有界面和清单参考 [DSH-Codex-reasoning-effort-slider](https://github.com/bakabaicai/DSH-Codex-reasoning-effort-slider/tree/f5315b56834db430dd5d879938f95b2792035594)，原展开箭头来自 [DeepSeek Harness 原生图标](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-primitives/src/icons/artwork.ts#L34-L38)。
