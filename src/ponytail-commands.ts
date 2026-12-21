import { randomUUID } from 'node:crypto'
import type { PonytailState } from './ponytail-state.js'
import { isMainSkillDisabled } from './ponytail-state.js'
import {
  normalizeMode,
  resolveSessionId,
  type RuntimeMode,
} from './ponytail-config.js'
import { resolvePriority } from './ponytail-priority.js'
import type { PonytailConfigSink } from './ponytail-settings.js'
import { renderModeUpdate } from './ponytail-instructions.js'

/**
 * 仅当整句为该命令时失活，避免 "add a normal mode toggle" 误触发
 * 中英文全句匹配：英文 stop ponytail / normal mode，中文 退出 ponytail / 正常模式
 * 清洗尾部中英文标点与空白符
 */
export function isDeactivationCommand(text: string): boolean {
  const t = String(text ?? '').trim().toLowerCase().replace(/[.!?\s。！？]+$/, '')
  return t === 'stop ponytail' || t === 'normal mode' || t === '退出 ponytail' || t === '正常模式'
}

/**
 * 指令解析结果（底层纯数据结构，供单元测试与内部调度使用）
 */
export interface CommandParseResult {
  handled: boolean
  switched: boolean
  mode?: RuntimeMode | 'review'
  deactivate?: boolean
  reportOnly?: boolean
  persistDefault?: { mode: string } | null
  /** 未知参数（既不是 off/lite/full/ultra，也不是 default）：调用方应告警而非静默兜底 */
  unknownArg?: string
}

/**
 * 从单条消息 content 结构中提取纯文本
 */
export function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .filter((b): b is { text: string } => typeof (b as { text?: unknown })?.text === 'string')
      .map((b) => b.text)
      .join('\n')
  }
  return ''
}

/**
 * 从消息数组中提取并拼接纯文本
 */
export function extractText(messages: unknown): string {
  if (!Array.isArray(messages)) return ''
  return messages
    .map((m) => extractTextFromContent((m as { content?: unknown })?.content))
    .filter(Boolean)
    .join('\n')
    .trim()
}

/**
 * 解析用户输入的文本是否为 ponytail 命令
 * 移植自 hooks/ponytail-mode-tracker.js 的核心解析逻辑
 */
export function parsePonytailCommand(
  rawText: string,
  currentMode: string | null,
  getDefault: () => RuntimeMode,
): CommandParseResult {
  const text = String(rawText ?? '').trim()
  const lower = text.toLowerCase()

  // 1. 全句失活指令
  if (isDeactivationCommand(lower)) {
    return { handled: true, switched: true, deactivate: true }
  }

  // 2. 指令前缀匹配：统一处理 /、@、$ 以及 :ponytail 前缀
  // 参数分隔只认同一行内的空格与制表符：\s+ 会把换行也算进去，多行消息
  // 「/ponytail 换行 正文」的第二行就被当成参数，未知参数兜底又会静默把
  // 会话档位重置为默认档。换行之后的内容不是命令参数，而是普通正文。
  const match = text.match(/^[/@$](?:ponytail:)?(ponytail(?:-[a-z]+)?)(?:[ \t]+(.*))?$/i)
  if (!match) return { handled: false, switched: false }

  const cmd = match[1].toLowerCase()
  const arg = (match[2] ?? '').trim().toLowerCase()

  if (cmd === 'ponytail-review') {
    return { handled: true, switched: true, mode: 'review' }
  }

  if (cmd === 'ponytail') {
    if (arg === 'off') {
      return { handled: true, switched: true, mode: 'off' }
    }
    if (arg === 'lite' || arg === 'full' || arg === 'ultra') {
      return { handled: true, switched: true, mode: arg }
    }
    const defaultMatch = /^default(?:\s+(.*))?$/.exec(arg)
    if (defaultMatch) {
      const targetMode = (defaultMatch[1] ?? '').trim()
      return {
        handled: true,
        switched: false,
        persistDefault: { mode: targetMode },
      }
    }
    if (arg.startsWith('default')) {
      // 缺少空白边界的紧贴拼写不是合法默认档命令：告警但不写盘、不切档。
      return { handled: true, switched: false, unknownArg: arg }
    }
    if (!arg) {
      // 裸 /ponytail 仅报告当前等级，不切换。
      // currentMode 为 null 表示已关闭（state 已把 off 归一为 null）：必须如实报 off，
      // 不能回退 getDefault()——那会让用户以为梯子仍在注入。
      return {
        handled: true,
        switched: false,
        reportOnly: true,
        mode: currentMode === null ? 'off' : (currentMode as RuntimeMode),
      }
    }
    // 未知参数：保留上游 mode-tracker 的 else 兜底（切默认等级），
    // 但必须把非法值带出去告警：静默切档会让用户以为「/ponytail ultraa」生效了（S3-1）。
    return { handled: true, switched: true, mode: getDefault(), unknownArg: arg }
  }

  return { handled: false, switched: false }
}

export interface CommandDispatcherLogger {
  info: (msg: string) => void
  warn?: (msg: string) => void
  debug?: (msg: string) => void
}

export interface CommandDispatcherEnv {
  state: PonytailState
  logger: CommandDispatcherLogger
  /** 官方配置持久化通道接缝（统一经此流转，遵守 profile 补丁与文件回退一致性） */
  sink?: PonytailConfigSink
  getDefaultMode?: () => RuntimeMode
  writeDefaultMode?: (mode: string) => RuntimeMode | null
  /** 写盘成功后同步外部默认档判定源（如 apply 的 patchMode），使命令层/UI 即时反映用户意图 */
  updateDefaultMode?: (mode: RuntimeMode) => void
  /**
   * 写入未生效时清除乐观值（S2-2）。
   * 两种触发：sink 回报非法值（返回 null），或宿主拒绝写入（sink 的拒绝回调）。
   * set 与 clear 必须是两条路径：只 set 不 clear 会让诊断链永久显示一个实盘不存在的档位。
   */
  clearDefaultMode?: () => void
}

export interface CommandDispatchResult {
  handled: boolean
  switched: boolean
}

export interface CommandDispatcher {
  dispatchText: (rawText: string, sessionId?: string) => CommandDispatchResult
  dispatchContent: (content: unknown, sessionId?: string) => CommandDispatchResult
  dispatchMessages: (messages: unknown, sessionId?: string) => CommandDispatchResult
}

/**
 * 创建高内聚的命令调度器深模块
 * 将文本提取、指令语法解析、状态机流转与副作用执行完整封装
 * 支持可选的 sessionId 会话作用域，实现多会话模式隔离与零缓存破坏调度
 */
export function createCommandDispatcher(env: CommandDispatcherEnv): CommandDispatcher {
  // 读归优先级链（宿主注入的综合判定源优先，实时感知环境变量与易失引用），写归持久通道接缝（sink 优先）
  // 末位兜底改走优先级链（S3-2）。旧兜底 getDefaultMode 自己读 env + config.json，
  // 既缺 patch 层也不经 sink，与生产判定源分叉；且 apply 总会注入 env.getDefaultMode，
  // 使这条兜底在生产路径永不命中。真正被用到的只有「既无注入源又无 sink」的极简宿主。
  const getDef = env.getDefaultMode ?? (env.sink ? (() => env.sink!.readDefaultMode()) : () => resolvePriority({}).effective)
  // 写入结果必须如实回报：null / false 表示没落地，调用方据此回退乐观值（S2-2）。
  const writeDef: (mode: string) => RuntimeMode | null = env.sink
    ? ((mode: string) => env.sink!.writeDefaultMode(mode))
    : (env.writeDefaultMode ?? ((mode: string) => { env.state.set(mode); return normalizeMode(mode) }))

  function dispatchText(rawText: string, sessionId?: string): CommandDispatchResult {
    const text = String(rawText ?? '').trim()
    // 全局关闭优先：裸报告直接按关闭态解析，不为取值调用 getSession 新建/落盘占位。
    const globalMode = env.state.get()
    const currentMode = (globalMode === null || globalMode === 'off')
      ? null
      : (sessionId && typeof env.state.getSession === 'function')
        ? env.state.getSession(sessionId).effectiveMode
        : globalMode
    const result = parsePonytailCommand(text, currentMode, getDef)
    if (!result.handled) return { handled: false, switched: false }
    if (result.unknownArg !== undefined) {
      env.logger.warn?.(`[ponytail] 未知参数 "${result.unknownArg}" 已忽略，回退到默认等级 ${getDef()}；可用值：lite / full / ultra / off`)
    }

    const applySessionMode = (m: string | null) => {
      if (typeof env.state.setSessionMode === 'function') {
        env.state.setSessionMode(sessionId, m)
      } else {
        env.state.set(m)
      }
    }

    // 严格内聚时序：reportOnly 必须先于 off/mode 分支判断。
    // 裸 /ponytail 在关闭态现在如实报 off，若先判 mode==='off' 会被当成一次切档
    // （applySessionMode + switched:true），报告命令就有了副作用。
    if (result.reportOnly) {
      // off 显示为「已关闭」：与其它入口的关闭语义一致，也不把原始枚举值漏给用户。
      const label = result.mode === 'off' ? '已关闭' : result.mode
      env.logger.info(`[ponytail] 当前等级：${label}`)
      return { handled: true, switched: false }
    }

    if (result.deactivate || result.mode === 'off') {
      applySessionMode(null)
      env.logger.info(result.deactivate ? `[ponytail] 已通过指令退出：${text}` : '[ponytail] 已关闭')
      return { handled: true, switched: true }
    }

    if (result.persistDefault) {
      const targetMode = result.persistDefault.mode
      if (targetMode !== 'off' && targetMode !== 'lite' && targetMode !== 'full' && targetMode !== 'ultra') {
        // 与未知参数同一句式：静默无操作却回报 switched: true，会让用户以为默认档已改。
        env.logger.warn?.(`[ponytail] 未知参数 "${targetMode || '(空)'}" 已忽略，回退到默认等级 ${getDef()}；可用值：lite / full / ultra / off`)
        return { handled: true, switched: false }
      }
      const written = writeDef(targetMode)
      // writeDef 返回 null / false 表示没落地（非法值或通道拒绝）。
      // 此时既不能暂存乐观值，还要把可能残留的旧乐观值清掉（S2-2）。
      if (!written) {
        env.clearDefaultMode?.()
        env.logger.warn?.(`[ponytail] 默认等级写入未生效：${targetMode}（已回退到真实值）`)
        return { handled: true, switched: false }
      }
      // 只承诺「已提交」：mutate 是异步的，此刻还不知道宿主是否接受；
      // 被拒时由 sink 的拒绝回调回收乐观值并告警，不能在这条消息里预支成功。
      env.logger.info(`[ponytail] 默认等级已提交：${written}`)
      // 用户最新意图即时生效：同步外部判定源（apply 的 patchMode）
      env.updateDefaultMode?.(targetMode)
      // 写入目标与最终生效档是两个事实：回读实时有效源，env 等高优先级覆盖时
      // 运行态/flags/会话必须跟随有效档，不能拿持久目标直接覆盖。
      const effectiveMode = getDef()
      // 关键：全局修改配置时，同步更新所有已有会话的 effectiveMode，
      // 但严禁修改已有会话的 baselineMode，确保已有会话在下轮自动通过尾部追加通知生效！
      if (typeof env.state.syncGlobalModeToSessions === 'function') {
        env.state.syncGlobalModeToSessions(effectiveMode)
      } else {
        env.state.set(effectiveMode)
      }
      return { handled: true, switched: true }
    }

    // ponytail: 严格内聚时序：reportOnly 必须先于 mode 分支判断，防止裸 /ponytail 误判切档
    if (result.mode) {
      applySessionMode(result.mode)
      env.logger.info(`[ponytail] 已切换 — 等级：${result.mode}`)
      return { handled: true, switched: true }
    }

    return { handled: true, switched: false }
  }

  function dispatchContent(content: unknown, sessionId?: string): CommandDispatchResult {
    const text = extractTextFromContent(content)
    return text ? dispatchText(text, sessionId) : { handled: false, switched: false }
  }

  // 逐条消息分发，绝不先拼成一个字符串再解析：拼接后的多行文本会让锚定正则
  // ^...$ 失配，成批领取的 pre-step 路径上命令就静默丢了（session/event 路径逐条处理，不受影响）。
  // 只解析人类输入：user 角色消息同时承载 agent.inject / 技能正文等合成上下文，
  // source.kind 是唯一区分（宿主 MessageBase.source 必填，人类输入为 'user'）。
  // 不加这层过滤时，任何被注入的单行命令形文本都会被当成用户命令执行。
  function dispatchMessages(messages: unknown, sessionId?: string): CommandDispatchResult {
    if (!Array.isArray(messages)) return { handled: false, switched: false }
    let handled = false
    let switched = false
    for (const message of messages) {
      const m = message as { content?: unknown; source?: { kind?: string } } | undefined
      if (m?.source?.kind !== 'user') continue
      const res = dispatchContent(m.content, sessionId)
      handled = handled || res.handled
      switched = switched || res.switched
    }
    return { handled, switched }
  }

  return {
    dispatchText,
    dispatchContent,
    dispatchMessages,
  }
}

/** 统一从多层级宿主上下文对象中安全提取会话 ID（向前兼容重导出，单一真源归 ponytail-config） */
export { resolveSessionId }

export interface TurnCoordinatorEnv extends CommandDispatcherEnv {
  skillDir: string
  /**
   * 本实例是否仍挂载在宿主 fiber 上（可选，缺省视为始终活跃）。
   *
   * 热重载 / HMR 卸载只注销监听器，无法取消已经进入 handlePreStep 的调用：
   * 它在 await next() 期间被卸载后，若继续 consumeSessionTransition 并全量
   * 重写 session-states.json，就会用旧闭包的内存表覆盖新实例刚写入的数据。
   */
  isActive?: () => boolean
}

export interface TurnCoordinator {
  handlePreStep(payload: unknown, next: () => Promise<unknown>): Promise<unknown>
  handleSessionEvent(session: unknown, event: unknown): void
}

/**
 * 轮次生命周期协作者深模块 (TurnCoordinator)
 *
 * 核心架构杠杆：
 * 将用户指令解析、会话状态机流转、宿主 waterfall 穿透、变动对比、
 * <system-reminder> 瞬态提醒构造、单轮原地替换与已发射标记回写完整内聚于此。
 *
 * 严守 6 大不变量：
 * 1. Waterfall 不断链（异常捕获并穿透）；
 * 2. KV Cache 保护（顶层基线不可变，所有动态变动收敛在当前轮次尾部）；
 * 3. 单通知幂等（同轮重试时原地替换，绝不重复 push）；
 * 4. 发射标记收敛时机（仅在宿主确认提醒入历史后提交已发射，未确认则重试/下轮补发）；
 * 5. 多会话隔离（基于 sessionId 独立闭环）；
 * 6. 纯命令只读安全（裸 /ponytail 无副作用）。
 */
export function createTurnCoordinator(env: TurnCoordinatorEnv): TurnCoordinator {
  const dispatcher = createCommandDispatcher(env)

  // 跨通道去重：同一条用户消息会先出现在 agent/pre-step 的 messages 里，
  // 进入 step 后又被 append 成 user/message 触发 session/event。
  // 两条通道各自解析一次命令，同一句话就会执行两遍（settings 写入与日志翻倍，
  // 极端时序下还会多一次冲突回滚）。按消息 id 认领，先到者执行、后到者跳过。
  // 有界：只保留最近 128 个 id，按插入序淘汰，长会话不会无限增长。
  const CLAIMED_ID_LIMIT = 128
  const claimedIds = new Set<string>()
  function claim(id: unknown): boolean {
    // 拿不到 id 的消息无法去重，保持旧行为（每条都处理）。
    if (typeof id !== 'string' || id.length === 0) return true
    if (claimedIds.has(id)) return false
    claimedIds.add(id)
    if (claimedIds.size > CLAIMED_ID_LIMIT) {
      const oldest = claimedIds.values().next().value
      if (oldest !== undefined) claimedIds.delete(oldest)
    }
    return true
  }

  // 两阶段提醒闭环：pending 按会话记录当前等待宿主 append 的通知 id 与目标档位。
  // 通知返回给宿主时只登记、不推进 lastEmittedMode；宿主写入会话历史并广播
  // user/message 后，按同 id 确认提交。内存态即可：实例重启后 lastEmitted 仍是
  // 上次确认值，未确认的提醒自然会在下一轮重新生成。
  // 有界：只保留最近 128 条，按插入序淘汰，长驻宿主不会随会话数单调增长
  // （与 claimedIds 同款上限）。
  const PENDING_NOTICE_LIMIT = 128
  const pendingNotices = new Map<string, { id: string; mode: string | null }>()
  function sessionKey(id?: string): string {
    const trimmed = String(id ?? '').trim()
    return trimmed.length > 0 ? trimmed : '__default__'
  }

  async function handlePreStep(payload: unknown, next: () => Promise<unknown>): Promise<unknown> {
    const raw = payload as { messages?: unknown; signal?: AbortSignal } | undefined
    const sessionId = resolveSessionId(payload)

    // 1. 尝试解析并分发指令（同一消息 id 只认领一次，见 claim）
    try {
      if (Array.isArray(raw?.messages)) {
        const fresh = raw.messages.filter((m) => claim((m as { id?: unknown } | undefined)?.id))
        if (fresh.length > 0) dispatcher.dispatchMessages(fresh, sessionId)
      } else if (raw?.messages) {
        dispatcher.dispatchMessages(raw.messages, sessionId)
      }
    } catch (err: unknown) {
      env.logger.warn?.(`[ponytail] agent/pre-step 处理失败（仍会调用 next()，不拦截请求）：${String(err)}`)
    }

    // 2. 必须且只能穿透下游 waterfall（断链守卫）
    const downstream = (await next()) as { kind: string; messages: unknown[] } | unknown
    if (!downstream || typeof downstream !== 'object' || (downstream as { kind?: string }).kind !== 'enter') {
      return downstream
    }

    const decision = downstream as { kind: string; messages: unknown[] }

    // 2.5 实例存活守卫：await next() 期间本实例可能已被热重载卸载。
    // 旧实例继续往下走会消费跃迁标记并全量重写会话状态文件，覆盖新实例的数据，
    // 还会把过期提醒注入这一轮；卸载后的调用只允许原样穿透。
    if (env.isActive?.() === false) return downstream

    // 3. 主技能禁用 = 关闭整个梯子注入，这条规则必须覆盖所有出口，且必须先于跃迁消费。
    // renderPromptSection 早就做了这个短路，但切档命令走的是
    // renderModeUpdate 这条路——它直接 render 完整梯子，完全绕过禁用判定。
    // 于是用户禁用主技能后，输入一次 /ponytail ultra 就会看到完整梯子被
    // 追加到对话尾部（实测 5450 字符）。这里在唯一调用点统一判一次。
    // 判定若晚于 consumeSessionTransition，禁用期间切档会把 lastEmittedMode 悄悄推进，
    // 重新启用后 effective === lastEmitted，这次变动就永远没有提醒了。
    let mainSkillDisabled = false
    try {
      env.state.reloadDisabledSkills?.()
      mainSkillDisabled = isMainSkillDisabled(env.state.getDisabledSkills())
    } catch {
      // 读 disabled 失败不阻断，保持原有行为
    }
    // 禁用主技能时连这条通知都不该有：插一条空文本消息既浪费上下文，
    // 又会让「已有通知就替换」的幂等逻辑留下一具空壳。
    if (mainSkillDisabled) return decision

    // 已中止的请求会被宿主放回 inbox 重发：在消费跃迁/登记 pending 之前直接放行，
    // 不推进任何状态，也不留下待确认通知，重发时能自然补出提醒。
    if (raw?.signal?.aborted === true) return decision

    // 4. 变动检测（只读比对已确认的 lastEmittedMode；未确认通知等待宿主确认）
    const transition = env.state.consumeSessionTransition(sessionId)
    const key = sessionKey(sessionId)
    if (transition.changed) {
      const noticeText = renderModeUpdate(
        transition.effectiveMode,
        transition.previousMode,
        env.skillDir,
      )
      const updateMsg = {
        id: randomUUID(),
        role: 'user',
        content: [{ type: 'text', text: noticeText }],
        source: {
          kind: 'ponytail-mode-update',
          mode: transition.effectiveMode,
          previousMode: transition.previousMode,
        },
      }

      // 5. 原地替换或追加（严守单通知幂等不变量，对齐 dsh-tool-skill）
      const msgs = Array.isArray(decision.messages) ? [...decision.messages] : []
      const existingIdx = msgs.findIndex(
        (m: unknown) =>
          Boolean(m && typeof m === 'object' && (m as { source?: { kind?: string } }).source?.kind === 'ponytail-mode-update'),
      )
      if (existingIdx !== -1) {
        msgs[existingIdx] = updateMsg
      } else {
        msgs.push(updateMsg)
      }

      // 只登记待确认，不提前提交：pre-step 返回后宿主在 step/start 前中止或
      // prepareRequest 取消时，通知未入历史，下一轮会按同一已确认基线重新生成。
      pendingNotices.set(key, { id: updateMsg.id, mode: transition.effectiveMode })
      // 有界淘汰：被淘汰的待确认通知最多让下一轮重复生成一次提醒（安全方向），
      // 但长驻宿主不能随会话数无限增长。
      if (pendingNotices.size > PENDING_NOTICE_LIMIT) {
        const oldest = pendingNotices.keys().next().value
        if (oldest !== undefined) pendingNotices.delete(oldest)
      }

      return {
        ...decision,
        messages: msgs,
      }
    }

    // 目标回到已确认档（例如未确认 ultra 后又切回 full）：撤销待确认提醒。
    pendingNotices.delete(key)
    return decision
  }

  function handleSessionEvent(session: unknown, event: unknown): void {
    try {
      const ev = event as { type: string; data?: { id?: unknown; content?: unknown; source?: { kind?: string } } } | undefined
      if (ev?.type !== 'user/message') return
      const sessionId = (session as { id?: string })?.id
      const key = sessionKey(sessionId)
      // 宿主把模式提醒 append 进会话历史后广播 user/message（source.kind 为
      // ponytail-mode-update）：匹配当前待确认通知 id 才提交已发射标记，幂等忽略迟到/旧通知。
      if (ev.data?.source?.kind === 'ponytail-mode-update') {
        const pending = pendingNotices.get(key)
        if (pending && ev.data?.id === pending.id) {
          env.state.markSessionEmitted(sessionId, pending.mode)
          pendingNotices.delete(key)
        }
        return
      }
      // user/message 同时承载人类输入与 agent.inject 合成上下文（技能正文实测注入为
      // 'skill-invocation'）。只解析 source.kind === 'user' 的真实人类输入，
      // 否则被注入的单行命令形文本会被当成用户命令执行。
      if (ev.data?.source?.kind !== 'user') return
      // pre-step 已经执行过同一条消息时这里跳过（source 判定之后再认领，
      // 避免注入上下文白白占用有界表）。
      if (!claim(ev.data?.id)) return
      dispatcher.dispatchContent(ev.data?.content, sessionId)
    } catch (err: unknown) {
      env.logger.warn?.(`[ponytail] session/event 处理失败：${String(err)}`)
    }
  }

  return {
    handlePreStep,
    handleSessionEvent,
  }
}
