# dsh-ponytail

[English](./README.md) | [简体中文](./README.zh-CN.md)

[![npm](https://img.shields.io/npm/v/@wenaixi%2Fdsh-ponytail?label=npm&color=CB3837)](https://www.npmjs.com/package/@wenaixi/dsh-ponytail)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.4.x-7c3aed)](https://github.com/deepseek-ai/deepseek-harness)
[![Node](https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-5FA04E)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-%3E%3D10-F69220)](https://pnpm.io)

<p align="center">
  <img src="./assets/logo.png" alt="@wenaixi/dsh-ponytail" width="128" height="128"><br/>
  <em>最好的代码就是你从未写过的代码。</em>
</p>

这是 [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) 的 DeepSeek Harness（DSH）移植版，由我们独立维护（ADR-0010）。它把「最小完整改动」提示词直接写进系统提示词，附带 7 个专项技能，不注册任何 tool。

## 它是什么

为了对抗 LLM 的样板代码和过度设计，我们提倡删减而非添加，追求无聊而非巧妙，文件越少越好。写代码之前先问一句这需求是否真的需要存在（YAGNI），优先复用已有的函数和标准库，能一行解决就别写五十行。

它还带一套**零缓存破坏架构**（ADR-0012）：会话首次激活后，系统提示词基线保持不变；会话内切档通过在当轮用户消息末尾追加提醒生效，长对话中历史 Prompt Cache / KV 缓存的前缀保持逐字节一致。插件以纯净的 `dsh.bundle` 形式交付，不注册任何 HTTP 端点；状态只保存在当前 profile 目录（`profiles/<name>/ponytail/`），没有 profile 目录时才退回 `$DSH_HOME/ponytail`；卸载时相关 Cordis 副作用会随 fiber 注销。重建后的产物在下一次 profile 重组（改补丁或执行 `dsh plugin` 操作）时加载，要立即生效需开启 HMR 的源码监听或重启宿主。

## 安装

需要先装 DSH 运行时（`>=0.4.0-alpha.1 <=0.4.99`，安装命令 `npm i -g @deepseek-ai/dsh`），旧 0.3.x 线已不再支持；Node 和 pnpm 的最低版本见上方徽章。下面的示例用 `web` 这个 profile，换成你自己的 profile 名即可。

```bash
# 安装
dsh plugin --profile <profile> add @wenaixi/dsh-ponytail

# 卸载
dsh plugin --profile <profile> remove @wenaixi/dsh-ponytail

# 检查合成后的配置树
dsh --profile <profile> --dump-config | grep -A2 ponytail
```

## 用法

```
/ponytail            只报告当前等级（不切档）
/ponytail full       切到 full（默认完整规则）
/ponytail lite       只做最低限度
/ponytail ultra      先挑战需求本身
/ponytail off        关闭注入
/ponytail default lite   跨会话持久化
stop ponytail        同 off，整句匹配
```

可持久化的默认档只接受 `off`、`lite`、`full`、`ultra`。`review` 是由 `/ponytail-review` 触发的临时指针模式，不会写入默认档或会话基线。裸 `/ponytail` 只报告当前等级；`stop ponytail` 与 `/ponytail off` 关闭当前会话的注入。

每次新会话启动时，强度会按 `env > Profile 补丁 > 内置兜底 full` 这条链重新确定，所以 `/ponytail <档>` 只在当前会话里有效。想让设置在重启和新会话之后依然保留，请用 `/ponytail default <档>`。`PONYTAIL_DEFAULT_MODE` 在插件 `apply` 时捕获一次，运行期修改或删除要等 profile 重载或宿主重启后才生效；profile 补丁值在 settings 服务报告变化时实时读取。

### 输入区常驻工作条

插件在输入框上方增加一条工作条（`conversation.input.dock`，id 为 `ponytail-qstrip`）。默认是单行紧凑视图，可按需展开：

- **紧凑**是默认视图：单行显示当前会话档位、费用总额与上次（或平均）费用、Agent 用时、轮次数，以及 **审查 / 审计 / 看板 / 详情**。点 **详情** 展开工作条。
- 展开视图提供 **off / lite / full / ultra** 四档。点击档位会像普通用户一样在当前会话提交 `/ponytail <mode>`，与 Ponytail 的 Claude Code band 一致：切换过程留在对话里，并且仍由 Ponytail 自己的命令处理器作为唯一逻辑来源。`ctx.remote.ponytail.sessionMode` 只用于读取当前档位；全局默认档仍由配置面板管理。**复制**复制最后一条助手回复。**审查 / 审计 / 看板** 在输入框为空且空闲时分别运行 `/ponytail-review`、`/ponytail-audit`、`/ponytail-gain`。有草稿、附件或正在运行时档位与快捷操作按钮都会禁用，点击不会覆盖输入；禁用原因保留在各按钮的 tooltip 里，不再额外显示提示行，也不会挤动布局。**压缩**只收起为紧凑视图，不会发送 `/compact`，也不会改动输入框。
- **Token** 与 **Agent 用时** 来自 `tokenUsage`、`sessionStats` 会话投影；Agent 用时是模型与工具实际耗时之和，并按已完成轮次取平均。**费用**、迷你趋势图及紧凑视图里的费用读数以内置公开美元费率为所有 provider 的首选计价路径（直连 DeepSeek API、OpenCode、CommandCode 及其他已收录模型），按提供方上报的 token 桶计价；仅当模型不在费率表内时，才回退使用提供方原生的 `commandCodeTurnCost` 投影。趋势图使用各轮 assistant 用量绘制最近 24 个已计价轮次。既无已知费率、也无原生投影时费用区自动隐藏，无需额外安装费用插件。
- **测试** 读取当前对话里最近一次已完成的 Shell 测试运行摘要（支持 Node test runner、Vitest、Jest、pytest、Cargo、Go、dotnet、Mocha）。通过数显示为绿色，失败或非零退出显示为红色；测试后若又有文件编辑工具执行，则提示需要重新运行。没有测试结果时该栏隐藏；存在测试结果时，紧凑视图用它替代轮次数。

### 零缓存破坏架构

对已激活且主技能 `ponytail` 处于启用状态的会话，在会话进行中切换强度或者修改全局默认配置时，顶层系统提示词基线保持**逐字节完全相同，不带任何变化**。

档位切换通过在当轮用户消息的末尾追加一条增量系统提醒（`<system-reminder>`）来动态生效，这套做法与官方 `dsh-tool-skill` 的目录更新范式一致（ADR-0012）。因此历史的 KV Cache / Prompt Cache 前缀在多轮对话中得到保护，不会再为重新计算前缀付出高昂代价，也不会出现延迟尖峰。

模式提醒只有在宿主把它写入会话历史（`session/event` 且 `source.kind: 'ponytail-mode-update'`、id 匹配）后才算提交。请求被中止、取消或提醒未落盘时，会在同 id 重试或下一轮重新生成。

例外与边界：在面板里显式「恢复默认」（`unset`）不是会话内切档，而是撤回已持久化的补丁值；跟随型会话会回落到优先级链的下一级并重定提示词基线。禁用主技能 `ponytail` 会同时停掉整个梯子注入与档位提醒，直到重新启用。全局关闭期间新建的会话只保存未激活占位、不注入提示词；首次激活时（包括在新进程里从磁盘恢复）基线会锁定到当时生效的档位，不会沿用陈旧的 full 基线。

## 包含技能

| 技能 | 作用 |
|---|---|
| `/ponytail` | 核心模式：最小完整改动，资深懒人工程师的思维习惯 |
| `/ponytail-review` | 面向变更的质量评审：正确性、安全、负载、测试、性能与可删代码 |
| `/ponytail-audit` | 全仓质量审计，按重要性排序并给出具体修复 |
| `/ponytail-debt` | 收集 `shortcut:`（及旧 `ponytail:`）注释，整理成债务台账 |
| `/ponytail-gain` | agentic benchmark 实测收益记分板 |
| `/ponytail-task-to-pr` | 把任务变成经过多轮评审的 GitHub PR，最多 10 轮；仅在显式调用时运行 |
| `/ponytail-help` | 模式、命令与技能的速查卡 |

## 技能正文与描述语言

技能正文以上游 DietrichGebert/ponytail 的英文原文为基准，并带有逐技能登记的本地改写（DSH 宿主适配与实测修正）。改写清单维护在 [`docs/upstream-rewrites.md`](https://github.com/Wenaixi/dsh-ponytail/blob/main/docs/upstream-rewrites.md)，由 `scripts/verify.mjs` 断言，上游同步不会悄悄覆盖本地修复。

模型目录和配置表单里看到的描述文字是同一个字符串，具体显示哪种语言由 `skillDescriptionLang` 决定，它有三种状态：显式中文 `zh`、显式英文 `en`、以及未配置的 `auto`。未配置时优先跟随宿主显式设置的 `locale.preference`；若未设置，则读取桌面进程的 OS/ICU locale：仅当主语言子标签为 `zh` 时选中文，其余语言一律回落英文，与 DSH 自身的英文兜底保持一致。一旦显式选定，语言就锁定不变。两套描述的真源分别是 `skills/descriptions.zh.json` 和 `skills/descriptions.en.json`，通过 `ctx.remote.ponytail.snapshot()` 实时下发。如果描述文件缺少某一项或整份不可读，该项依次回退到当前语言的内置短描述、技能 `SKILL.md` 的 frontmatter，最后退到技能 id；配置面板与模型目录共用这条回退路径。

## 配置面板

已安装插件的卡片详情里内嵌了一块配置面板，包含强度等级控制、7 个技能各自的开关（关闭主技能 ponytail 会同时停掉整个提示词注入与档位提醒）、一键重置按钮，以及一条三级优先级诊断链，逐项显示环境变量、profile 补丁和内置兜底当前的值与是否生效。重置确认框会写明重置后生效的部署默认档位；等级被环境变量锁定时，则如实说明运行等级不会改变。

等级分段控件只反映真正持久化下来的配置。如果补丁里没有写 `defaultMode`，控件就会高亮末尾追加的那一段 `unset`。当前实际运行的等级则单独显示在诊断区的标题文字里，两者不会混淆。

配置的读取和写入走 DSH 的两条官方通道：

| 通道 | 范围 | 落点 |
|---|---|---|
| `ctx.configForms.get('ponytail')` | 等级、技能开关与描述语言，写入时自带 revision 冲突检测 | `profiles/<name>/cordis.patch.yml` |
| `ctx.remote.ponytail.snapshot()` | 当前运行的等级与三级诊断链（只读） | In-memory RPC |

如果某个 profile 没有完整的 UI 服务组合（比如 headless、CLI 这类环境），配置会自动平稳回退到 `profiles/<name>/ponytail/config.json`，与最新的 DSH 纯净 profile 架构完全一致。如果宿主的 settings 服务在插件之后才启动，或在 profile 重载时被替换，配置读写会跟随新的服务实例；旧实例迟到的拒绝回执不会告警或改写状态。没有 settings 服务时，无法归一的字符串 `defaultMode` 会保留在诊断链里，不会被悄悄归一成合法档位。

## 上游映射

上游 `hooks/` 里的六个 hook 被合并进一个 DSH Cordis 插件：

| 上游 | DSH 中的实现 |
|---|---|
| `ponytail-config.js` | `src/ponytail-config.ts` |
| `ponytail-instructions.js` | `src/ponytail-instructions.ts`（单一出口 `renderPromptSection`） |
| `ponytail-state.js` | `src/ponytail-state.ts`（flag 文件读写、会话基线管理、重载） |
| `ponytail-activate.js` | `src/ponytail.ts`（`agent/created` 钩子） |
| `ponytail-mode-tracker.js` | `src/ponytail-commands.ts`（`createCommandDispatcher`） |
| `ponytail-subagent.js` | `src/ponytail.ts`（`agent/created`、`PONYTAIL_SUBAGENT_MATCHER`：逗号分隔的字面量，不区分大小写） |

提示词通过 `systemPrompt.section('ponytail')` 注入，位置在 `order: 50`，正好夹在 `persona` 前缀（0）与第一个工具段 `TOOL_BASH`（1000）之间。切到 `off` 之后不再生成任何提示词文本（零 token），但每一轮仍会做一次轻量的状态同步（读取设置与 flag 文件）。标志文件和配置都按 profile 目录各自保存，多实例之间完全隔离。

## 开发与门禁

```bash
pnpm typecheck              # tsc --noEmit
pnpm build                  # tsc 出 lib/，再由 scripts/build-client.mjs 生成 lib/client.js
node scripts/verify.mjs     # 静态契约门禁：产物、技能、零 tool、落点、locale
node scripts/docs-verify.mjs # 文档与版本一致性门禁
pnpm test                   # 行为套件加 package.json 的 test 中列出的其余 Node 套件
node scripts/behavior.test.mjs  # 快速回路：只跑行为套件
node scripts/update-badges.mjs --check     # README 徽章与 engines.dsh 一致
node scripts/pack-variant.mjs dsh-ponytail  # 在临时目录做变体打包自检（不发布）

dsh --profile <profile> --patch ./cordis.patch.yml --dump-config  # 验证补丁解析
dsh web --patch ./cordis.patch.yml   # 热重载联调
```

依赖平台的用例会通过 `node:test` 声明前提并跳过而不是失败（例如 Windows 上无法创建符号链接的权限用例、POSIX 权限位用例）。跳过表示当前环境没有执行该用例，不等于它已经通过。

## 协议

MIT，全文见 [LICENSE](./LICENSE)。

## 致谢

- 上游项目 [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail)
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 提供的插件架构与运行底座
- [dsh-plugin-dev](https://github.com/Wenaixi/dsh-plugin-dev) 提供的 DSH 插件开发范式与架构规范
