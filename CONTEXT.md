# CONTEXT.md — dsh-ponytail 领域模型与架构契约

> 本文件是 `@wenaixi/dsh-ponytail` 的领域模型统一语汇库（Ubiquitous Language）与架构设计契约，基于 `codebase-design` 与深模块设计原则编撰。

---

## 1. 统一领域术语 (Ubiquitous Language)

严格遵循领域统一语言规范，收敛核心业务与架构概念，杜绝模糊与混淆概念：

### 1.1 运行与状态 (Operational States)

- **Mode（运行模式）**:
  当前助手激活的行为姿态，控制提示词梯子的注入强度（`off`、`lite`、`full`、`ultra`、`review`）。
  *Avoid (严禁混用)*: Level, Profile, State, Preset

- **Intensity Ladder（强度梯子）**:
  Ponytail 的 7 阶认知决策框架（YAGNI → 代码复用 → 标准库 → 平台原生 → 已有依赖 → 一行实现 → 最小实现），引导工程师用最少的代码解决问题。
  *Avoid (严禁混用)*: Decision Tree, Lazy Rules, Priority List, Steps

- **State Duality（状态对偶性）**:
  内存态（`currentMode`）与物理 flag 文件（DSH 配置目录下 `.ponytail-active`）在常驻进程生命周期内的同步配对机制。通过 `syncFromFile()` 纠偏与 `syncToFile()` 镜像落盘；全局关闭期间新建会话先落盘 `activated: false` 占位，首次非关闭激活时按有效档锁定基线。
  *Avoid (严禁混用)*: State Cache, Dual Storage, File Sync, Shadow State

- **Deactivation Phrase（失活短句）**:
  用于将激活模式重置为 off 的自然语言短语（`stop ponytail`、`normal mode`、`退出 ponytail`、`正常模式`）。要求整句匹配并剥离末尾标点（`[.!?。！？\s]+`）。
  *Avoid (严禁混用)*: Exit Command, Kill Switch, Stop Keyword, Cancel Prompt

- **Review Pointer Phrase（审查指针短语）**:
  在 review 模式下直接返回的静态指令短语，用于直接指引至 `/ponytail-review` 原生技能，跳过磁盘 I/O。
  *Avoid (严禁混用)*: Review Stub, Short Prompt, Review Fallback

- **Session Transition Atomicity（会话跃迁原子事务）**:
  在会话模式发生切换时，状态机内部一次性原子完成模式对比、发射标记落盘与更新通知构造的深模块机制（`consumeSessionTransition`）。杜绝调用方时序泄漏与并发重试撕裂。
  *Avoid (严禁混用)*: Mode Change Detector, Manual Emit Flag, Two-step Switch

- **CardController（双面客户端领域控制器）**:
  客户端纯 JS 领域控制器深模块，封装所有档位计算、重置确认的基座档位（`getResetLevel`）、诊断灯映射与原子 `mutate` ops 拍平，无 DOM 依赖，支持纯 Node 环境脱机单测。
  *Avoid (严禁混用)*: UI Helper, Form Hook, View State, Client Logic

- **Config Resilience & Self-Healing Engine（配置韧性与自愈防御系统）**:
  当物理配置文件由于掉电截断、缺失闭合括号或乱码破坏导致标准 JSON 解析失败时，系统通过语法自动修补与模式正则多阶提取抢救配置，现场留样备份并原地自动重新生成合法标准 JSON 文件的深模块防御机制。
  *Avoid (严禁混用)*: Config Fallback, Silent Reset, Auto Parser, Backup Tool

- **Crash-Safe Atomic Write（崩溃安全原子写盘）**:
  采用“同目录进程唯一临时文件写入 -> `renameSync` 原子重命名替换目标文件”的物理写盘范式（`safeAtomicWriteFile`），从物理底层彻底消灭掉电截断与 0 字节坏文件风险。
  *Avoid (严禁混用)*: Temp Write, Overwrite File, Direct Dump

### 1.2 安全与容灾 (Security & Resilience)

- **Shell Safe Path（Shell 安全路径）**:
  严格符合安全字符白名单（`^[A-Za-z0-9 _.\-:/\\~]+$`）的文件系统路径。它只是诊断提示：仅白名单路径字符，不构成 shell 注入防护（白名单允许空格与连字符，且本插件不在 shell 里拼接路径）。名称沿用历史术语。
  *Avoid (严禁混用)*: Clean Path, Sanitized Path, Valid Path, Safe String

- **Fallback Instructions（容灾提示词）**:
  当动态读取、解析或裁剪技能提示词发生不可恢复的磁盘 I/O 异常时，由 `getFallbackInstructions` 输出的高质量内置英文兜底提示词。
  *Avoid (严禁混用)*: Default Prompt, Backup Instructions, Hardcoded Prompt, Error Prompt

### 1.3 架构流转管道 (Architectural Pipelines)

- **Skill Assembly Pipeline（技能组装流水线）**:
  私有内聚纯函数 `assembleSkillBase`，统一校验、提取并构建符合 Frontmatter 契约的标准化技能定义。
  *Avoid (严禁混用)*: Skill Builder, Skill Loader, Skill Factory, Skill Parser

- **Subagent Section Sharing（子代理切片共享）**:
  DSH 会话中所有衍生出来的子代理（teammate/subagent）自动共享宿主 `systemPrompt.section('ponytail')` 提示词切片的设计。
  *Avoid (严禁混用)*: Subagent Injection, Section Forwarding, Context Inheritance, Multi-Agent Sync

- **Dual-Face Plugin（双面插件）**:
  一个包同时提供 Host 半侧（生命周期、事件、服务）与 Browser 半侧（`exports["./client"]` → `lib/client.js` 的 CJS factory），通过 `dsh.client.platform: web` 与 `dsh.client.inject` 声明接入。本包的客户端产物由 `scripts/build-client.mjs` 单点生成，不允许 `tsc` 再编一份同名文件（同名双来源必然漂移）。
  *Avoid (严禁混用)*: Frontend Plugin, UI Package, Browser Side, 前端包

- **Display Metadata Contract（展示元信息契约）**:
  插件在 DSH 卡片中的标题、描述、图标经 `readPluginMeta` 读取，它把 `${specifier}/package.json` 与 `${specifier}/locale/en.json` 交给 Node exports 解析。**只要包声明了 `exports`，就必须同时放行这两个子路径**，否则卡片只剩包名且零报错。图标须为包内相对路径的 svg/png/jpg/webp 且 <= 256 KiB。
  *Avoid (严禁混用)*: Card Meta, 卡片元信息, Manifest Display, Badge Config

- **Skill Meta Single Source（技能元数据单一真源）**:
  `skills/*/SKILL.md` 的 frontmatter 只做存在性校验与最后兜底；短描述的真源是 `skills/descriptions.{zh,en}.json`（`src/ponytail-skills.ts` 统一加载；单项缺失或整份不可读时逐项回退当前语言 `FALLBACK_DESCRIPTION`，再由 frontmatter 兜底）。客户端在运行时经 `ctx.remote.ponytail.snapshot()` 取描述，构建期只提取技能 id 列表（`scripts/build-client.mjs` 的 `extractSkillIds` / `SKILL_IDS_BUILD`，其值经模板里的 `SKILL_IDS` 注入客户端）。任何模块不得再硬编码技能描述（verify 反向断言锁死）。
  *Avoid (严禁混用)*: Skill Catalog, Meta Copy, 技能清单、描述摘要

- **Official Config Channels（官方配置通道）**:
  可持久化字段（`defaultMode`、`disabledSkills`、`skillDescriptionLang`）声明为 `Config` 的 `.volatile()` 字段，宿主
  `settings` 服务把它们投影成官方表单（`volatileForm`），写入经 `ctx.settings.mutate(ns, ops, revision)`
  落到 Profile 补丁；只读推导值（当前生效等级、三级优先级诊断链）经 `TypertRemoteService` 命名空间
  `ponytail` 下发。宿主没有装配 settings 的组合（无 Profile 上下文）回退 profile 内 `config.json` 文件通道，此时它在 patch 级作为回退来源参与优先级链（有 settings 通道时它不参与）。
  配置读写随 `settings` 服务实例生命周期重新绑定，旧实例迟到的拒绝回执不告警、不改写状态；`PONYTAIL_DEFAULT_MODE` 仅在 `apply` 捕获一次，运行期修改或删除需重载或重启。
  插件不再注册任何 HTTP 端点，也不再注入 `webServer`。
  *Avoid (严禁混用)*: Web Route Handler, Config API, 路由回调, 自制 HTTP 端点

- **Client Locale Dict（客户端双语字典）**:
  面板文案经官方 `ctx.locale.register('ponytail', {zh, en})` + `bind` 提供，字典真源在 `locale/*.json`；
  技能描述为中英双语，按 `skillDescriptionLang`（显式 zh/en）或宿主 locale（auto）选择，技能正文为上游英文原文。
  诊断链 label/problem 在客户端按 level 查字典覆盖。
  *Avoid (严禁混用)*: i18n System, 国际化框架、前端文案表

- **Waterfall Middleware Boundary（流水线中间件边界）**:
  不可逾越的链式调用契约，要求 Cordis 事件处理函数无论执行成败必须最终调用并返回 `await next()`。
  *Avoid (严禁混用)*: Hook Guard, Event Wrapper, Filter Chain, Pass-through

---

## 2. 系统接缝与模块边界 (Seams & Boundaries)

| 模块文件 | 架构职责 | 接口深度 (Interface Depth) | 信息隐藏 (Information Hiding) |
|---|---|---|---|
| `ponytail-commands.ts` | 轮次生命周期协作者与指令分发 | `createTurnCoordinator`, `createCommandDispatcher`（重导出 `resolveSessionId`） | 轮次拦截 waterfall 穿透、增量通知构造与原地替换、全句失活、未确认提醒回执与有界待确认状态 |
| `ponytail-instructions.ts` | 提示词裁剪与渲染单一出口 | `renderPromptSection`, `render`, `renderModeUpdate` | 会话基线锁定直读、增量系统提醒通知构造、Markdown 裁剪、review 短路 |
| `ponytail-state.ts` | 状态机管理与多会话隔离 | `createPonytailState`, `createDiskStorage`, `createMemoryStorage` | Flag 文件同步、双向纠偏、多会话基线锁定与增量追踪、off 占位首次激活与跨实例恢复、状态跃迁原子事务消费、存储虚拟化 |
| `ponytail-skills.ts` | 技能发现与元数据单一真源 | `PonytailProvider`, `readSkillMeta`, `readSkillDescriptions` | 技能发现、Frontmatter 校验、多语言短描述单一真源、逐项回退与物理隐藏过滤 |
| `ponytail-config.ts` | 配置类型、路径解析与模式归一 | `PonytailConfig`, `readVolatile`, `resolveDshHome`, `normalizeMode`, `resolveSessionId` | 纯无状态路径解析、枚举类型归一化、volatile 引用解包、统一会话提取、向后兼容接缝薄委托 |
| `ponytail-settings.ts` | 可持久化配置的读写深模块与自愈引擎 | `PonytailConfigSink`, `createSettingsSink`, `createFileSink`, `salvageConfig`, `safeAtomicWriteFile` | settings 通道与文件回退通道选择、config.json 物理读写、字段级 merge、崩溃安全原子写盘、破损现场留样备份与自愈重写 |
| `ponytail-priority.ts` | 优先级诊断纯函数 | `resolvePriority` | 三级诊断链组装、状态语义（hit/shadowed/problem） |
| `ponytail-remote.ts` | 只读推导值的跨端下发 | `PonytailRemote` (TypertRemoteService), `readSkillMeta` | 命名空间与端点声明、技能元数据读取（委托技能深模块） |
| `ponytail.ts` | Cordis 插件生命周期编排 | `apply`, `Config` | Waterfall 中间件流转、agent/created 钩子、section 注入、`loader/volatile-update` 收敛 |

---

## 3. 核心设计不变性 (Invariants)

1. **零 Tool 注册**：纯靠 SystemPrompt 梯子引导与 6 个原生 Skill 运作（技能描述双语、正文为上游英文原文），严禁在 `ctx.tools` 注册任何 Tool（见 `docs/adr/0002`）；
2. **模型可见可重建**：提示词必须且只能通过 `ctx.systemPrompt.section('ponytail')` 注入；
3. **无状态直读**：系统提示词坚持按需同步读盘（耗时仅 0.22ms），杜绝过早内存缓存导致的热重载失效（见 `docs/adr/0003`）；
4. **DSH 单一宿主运行时**：不识别任何外部宿主（Copilot / Codex / Qoder / Claude Code / Cursor）。配置与 flag 持久化于 **profile 目录** `profiles/<name>/ponytail/`，取不到 profile 目录时退回 DSH 用户数据根 `$DSH_HOME/ponytail`（见 `docs/adr/0001`、`0004`、`0005`、`0009`）；
5. **会话启动对齐**：每次会话启动按默认档（env > patch > full）重写 flag（对齐上游 `ponytail-activate.js` SessionStart 语义），`/ponytail <档>` 只在本会话生效，跨会话持久化必须用 `/ponytail default <档>`；
6. **Waterfall 连贯性**：所有 Cordis Waterfall 中间件必须返回 `await next()`，防御性隔离所有异常；
7. **Schema 不给默认值**：`Config.defaultMode` 刻意不带 `.default()`，否则 Cordis 校验会把缺省 fill 成显式配置，补丁里的「配过」与「没配过」将不可区分，诊断面板随之说谎；
8. **无自制端点**：插件不注册任何 HTTP 路由、不注入 `webServer`。可持久化字段只经官方 settings 通道读写，只读推导值只经 Typert 通道下发（verify 反向断言锁死）；
9. **只读推导值不入配置**：优先级诊断链与当前生效等级由三层运行时合并得出，落盘会让过期值遮蔽新值（如 `env` 只有进程重启才变）。改配置层的推理必须回到本条重估。
10. **首次激活与提醒确认**：全局关闭期间新建会话只落未激活占位，首次非关闭激活（包括跨状态实例从磁盘恢复）按有效档锁定基线；模式提醒只在宿主确认写入会话历史后提交已发射标记，取消或未落盘时在同 id 重试或下一轮补发；待确认状态按会话有界维护，不随会话数无限增长。

### 3.1 优先级诊断链（Priority Chain）

用户在界面上点了等级却"没反应"，根因永远是某一级更高优先级的配置把界面写入的值盖掉了。`ponytail-priority.ts` 的 `resolvePriority({ envRaw, patchMode })` 是纯函数、零 I/O，产出**恒 3 项**的诊断链，顺序与 `apply()` 的 initialMode 判定逐行一致：

| 级别 | 来源 | 语义 |
| --- | --- | --- |
| `env` | `PONYTAIL_DEFAULT_MODE` 环境变量 | 最高 |
| `patch` | `cordis.patch.yml` 的 `defaultMode` | 其次 |
| `fallback` | 内置 `full` | 兜底 |

每一项带 `label` / `location` / `value` / `hit` / `shadowed` / `problem`，UI 渲染为四种状态：生效中（success）、被覆盖（warning）、未设置（quiet）、值非法或文件损坏（danger）。

> **唯一真源（ADR-0006，链形由 ADR-0009 降为三级）**：`resolvePriority().effective` 同时是 apply 的 initialMode 与远程快照 `snapshot().priority.effective` 的取值来源；`envRaw` 在 `apply` 捕获一次，运行期修改或删除 `PONYTAIL_DEFAULT_MODE` 需重载或重启；`patchMode` 每次求值实时读取 volatile 引用（官方表单改动后立刻反映，不缓存启动快照）；客户端面板的 label/problem 展示按 level 查双语字典覆盖。

> `config.json` 的角色：可持久化配置的主通道是 profile 补丁；它只在无 settings 服务的组合里作为 patch 级回退来源参与优先级链（`readPatchMode` 经 `configSink.peekDefaultMode()` 读它），有 settings 通道时补丁引用就是真值，它不参与。

*Avoid（严禁混用）*: priority order, precedence list, 优先级数组、权重排序

### 3.2 存储切面与提示词出口（历史演进记录）
- **PonytailStorage**：状态机持久化存储契约，定义 `read()`、`write(mode)`、`clear()` 最小正交三方法。生产使用内联于 `ponytail-state.ts` 的物理磁盘适配器（C6 已并入 flag 存取）；单元测试使用纯内存存储适配器（双适配器证明 Seam 价值）。
- **renderPromptSection**：系统提示词生成的唯一高阶深出口，内部原子化自闭环状态同步纠偏（`syncFromFile`）、关闭态空串守卫、按需读取 SKILL.md 与多模式规则裁剪，主入口注册收敛为单行。
