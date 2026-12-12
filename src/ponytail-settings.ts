/**
 * ponytail-settings — 可持久化配置的读写通道（方案 B 深模块）
 *
 * 迁移到 DSH 官方插件配置组合后，本插件的可持久化字段（defaultMode、disabledSkills）
 * 声明为 Cordis Config 的 `.volatile()` 字段，由宿主的 settings 服务投影成官方表单，
 * 写入落到 profile 补丁（`profiles/<name>/cordis.patch.yml`）。
 * 通道本身有两个实现：
 *
 * - `createSettingsSink`：官方路径，经 `ctx.settings.mutate(ns, ops, revision)` 写入。
 *   宿主负责 schema 校验、revision 冲突检测与 loader 的 volatile 热提交。
 * - `createFileSink`：回退路径，直读直写 profile 内的 `ponytail/config.json`（无 profileContext 时退回 DSH 数据根）。
 *   存在于无 profileContext 的组合（headless、CLI）——dsh-base 的 settings 行
 *   `disabled: !!js "!ctx.get('profileContext')"`，那些组合装配不上 settings 服务，
 *   此时必须仍能改配置，不能因迁移而静默失效。
 *
 * 优先级链不在本模块：resolvePriority 仍是 env > profile 补丁 > full 的唯一真源。
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join } from 'node:path'
import {
  DEFAULT_MODE,
  getConfigPath,
  normalizeMode,
  type FullConfigData,
  type RuntimeMode,
} from './ponytail-config.js'

/** 写入操作：与官方 settings.mutate 的 ops 形状一致（dsh-api-settings-controller:432）。 */
export interface ConfigWriteOp {
  op: 'set' | 'unset'
  path: string[]
  value?: unknown
}

/** settings 服务的最小表面；只声明本模块真正用到的三个方法。 */
export interface SettingsLike {
  mutate(ns: string, ops: ConfigWriteOp[], expectedRevision?: number): Promise<unknown>
  describe(options?: { redactSecrets?: boolean }): { namespaces?: { ns: string; value?: unknown }[] } | unknown[]
  update?(ns: string, patch: Record<string, unknown>, expectedRevision?: number): Promise<unknown>
}

export interface PonytailConfigSink {
  /** 当前默认档；未配置时回落到内置兜底 */
  readDefaultMode(): RuntimeMode
  /**
   * 持久通道里「用户显式配置过」的默认档；未配置返回 undefined。
   *
   * 与 readDefaultMode 的区别只在「未配置」这一态：后者必须给调用方一个可用值，
   * 因此回落 full；而诊断链的 patch 级要能表达「这一级没说话」，
   * 一旦用它回填就会被伪装成命中并压掉兜底级。
   */
  peekDefaultMode?(): string | undefined
  /** 写入默认档；非法档返回 null 且不写入 */
  writeDefaultMode(mode: string): RuntimeMode | null
  /** 当前禁用的技能名列表 */
  readDisabled(): string[]
  /** 覆盖式写入禁用列表 */
  writeDisabled(skills: string[]): void
  /** 清空两项配置（unset 而非写默认值，避免在补丁里留下冗余值） */
  reset(): Promise<void> | void
}

function namespaceOf(
  describeResult: unknown,
  namespace: string,
): { found: boolean; revision: number; value: Record<string, unknown> } {
  const namespaces = (
    Array.isArray(describeResult)
      ? describeResult
      : (describeResult as { namespaces?: { ns: string; revision?: number; value?: unknown }[] } | undefined)?.namespaces ?? []
  ) as { ns: string; revision?: number; value?: unknown }[]
  const row = namespaces.find((item) => item?.ns === namespace)
  const value = row?.value !== null && typeof row?.value === 'object'
    ? (row.value as Record<string, unknown>)
    : {}
  // found 与 value 是否为空是两个事实：「命名空间不在投影里」和「命名空间存在
  // 但用户刚把字段全清空了」必须分开——后者是合法的空配置，不能回退到旧镜像。
  return { found: row !== undefined, revision: row?.revision ?? 0, value }
}

export interface SettingsSinkOptions {
  logger?: { warn(msg: string): void }
  /**
   * 写入被宿主拒绝（schema 校验 / revision 冲突 / 上层补丁覆盖）后的回调。
   * 存在它才可能回收命令层的乐观值：sink 自己只知道「这次写没落地」，
   * 不知道该把谁改回真实值。
   */
  onWriteRejected?: () => void
}

export function createSettingsSink(
  ctx: { settings?: SettingsLike | null },
  namespace = 'ponytail',
  options: SettingsSinkOptions = {},
): PonytailConfigSink {
  const provided = ctx.settings
  if (provided === undefined || provided === null || typeof provided.mutate !== 'function') {
    throw new Error('settings service is not available')
  }
  const service: SettingsLike = provided
  const logger = options.logger
  const onWriteRejected = options.onWriteRejected

  // 本地镜像只用于 write() 的乐观更新与 revision 跟踪，不再作为读取真源。
  //
  // 曾经 readDefaultMode / readDisabled 直接读 mirror，于是「启动时 describe
  // 一次、之后只跟随自己的写入」——而官方设置面板的写入走的是
  // ctx.configForms.get('ponytail').mutate(...)，根本不经过本 sink，
  // 结果 mirror 永不刷新：用户改了技能开关，插件侧读到的还是启动那一刻的值。
  // describe() 本来就是实时投影（每次调用都重新读取当前配置），所以读路径
  // 改为每次现读，删掉那层陈旧的缓存。
  let mirror: Record<string, unknown> = {}
  let revision = 0
  // 飞行中的 mutate 数量。>0 时 currentValue() 优先信乐观镜像：mutate 是异步的，
  // 发出后到落地前 describe() 仍是旧值，若在这个窗口现读会把刚写的值冲掉。
  let pendingWrites = 0
  try {
    const row = namespaceOf(service.describe(), namespace)
    mirror = row.value
    revision = row.revision
  } catch {
    mirror = {}
  }

  /**
   * 现读一份最新配置值。describe 不可用、抛错、或投影里根本没有本命名空间时
   * 回退到本地镜像，保证在没有 settings 投影的组合里仍能工作。
   *
   * 注意两个易错点：
   * 1. 「找不到该 ns」与「找到但值为空」必须分开。用户点「恢复默认」把字段
   *    全部 unset 后，value 就是合法空对象；若把它当成「没读到」而沿用旧镜像，
   *    插件侧会一直认为配置还是旧的——正好是这次修复要消灭的那类静默失效。
   * 2. mutate 是异步的，发出后到落地前 describe 仍是旧值。这个窗口内必须优先
   *    信乐观镜像，否则「点了禁用但当前轮不生效」。
   */
  function currentValue(): Record<string, unknown> {
    if (pendingWrites > 0) return mirror
    try {
      const row = namespaceOf(service.describe(), namespace)
      if (!row.found) return mirror
      mirror = row.value
      revision = row.revision
      return mirror
    } catch {
      return mirror
    }
  }

  function write(ops: ConfigWriteOp[]): void {
    // 先更新本地镜像再发请求：调用方拿到的同步返回值与 UI 显示都以此为准。
    mirror = applyOps(mirror, ops)
    pendingWrites += 1
    // mutate 的调用本身必须包在 try 里。
    //
    // 宿主 facade 若在构造请求时就校验 schema / 比对 revision，mutate 可能
    // **同步**抛错而不是返回 rejected Promise。那样执行流会直接跳出本函数，
    // 后面挂的 .finally 根本没机会执行，pendingWrites 永久停在 >0；而
    // currentValue() 一见 pendingWrites > 0 就返回已被乐观改写的 mirror，
    // 本 sink 的读路径就此永久失效，直到插件重载。
    //
    // 只包调用这一句，不改变「同步发起、异步等回执」的时序——
    // 早先试过用 Promise.resolve().then() 整体延后，那会把 mutate 变成
    // 异步才执行，破坏调用方对"发起即生效"的既有假设。
    let pending: Promise<unknown>
    try {
      pending = service.mutate(namespace, ops, revision)
    } catch (error) {
      logger?.warn(`[ponytail] 配置写入发起失败（下次读取会带回真实值）：${String(error)}`)
      pendingWrites -= 1
      return
    }
    pending
      .then((response) => {
        const next = (response as { value?: { revision?: number } } | undefined)?.value?.revision
        if (typeof next === 'number') revision = next
      })
      .catch((error: unknown) => {
        // 写入被宿主拒绝（schema 校验、上层补丁覆盖、revision 冲突）时如实记录。
        // 不抛给同步调用方：命令层没有 await 链可走，抛出只会变成未处理拒绝。
        // 乐观镜像此刻已经错了，下一次 describe 会把服务端真值带回来。
        logger?.warn(`[ponytail] 配置写入被拒（下次读取会带回真实值）：${String(error)}`)
        // 命令层的乐观值必须一起回收（S2-2）：host 拒绝后没有任何后续事件会清它，
        // 诊断链会永久显示一个实盘不存在的档位。
        try {
          onWriteRejected?.()
        } catch {
          // 回调故障不影响读路径自愈
        }
      })
      .finally(() => {
        pendingWrites -= 1
      })
  }

  return {
    readDefaultMode(): RuntimeMode {
      const raw = currentValue()['defaultMode']
      return typeof raw === 'string' ? (normalizeMode(raw) ?? DEFAULT_MODE) : DEFAULT_MODE
    },
    peekDefaultMode(): string | undefined {
      const raw = currentValue()['defaultMode']
      return typeof raw === 'string' ? normalizeMode(raw) ?? undefined : undefined
    },
    readDisabled(): string[] {
      const raw = currentValue()['disabledSkills']
      return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : []
    },
    writeDefaultMode(mode: string): RuntimeMode | null {
      const normalized = normalizeMode(mode)
      if (normalized === null) return null
      write([{ op: 'set', path: ['defaultMode'], value: normalized }])
      return normalized
    },
    writeDisabled(skills: string[]): void {
      write([{ op: 'set', path: ['disabledSkills'], value: skills.filter((item): item is string => typeof item === 'string') }])
    },
    reset(): void {
      write([
        { op: 'unset', path: ['defaultMode'] },
        { op: 'unset', path: ['disabledSkills'] },
      ])
    },
  }
}

function applyOps(value: Record<string, unknown>, ops: ConfigWriteOp[]): Record<string, unknown> {
  const next = { ...value }
  for (const op of ops) {
    if (op.op === 'unset') delete next[op.path[0] as string]
    else next[op.path[0] as string] = op.value
  }
  return next
}

/**
 * 崩溃安全原子写盘（Crash-Safe Atomic Write）：
 * 先写入同目录下的唯一临时文件，再通过系统级原子重命名替换目标文件，
 * 从物理底层杜绝掉电或中断导致的文件 0 字节与半截断破坏。
 */
export function safeAtomicWriteFile(filePath: string, content: string): boolean {
  const dir = dirname(filePath)
  try {
    mkdirSync(dir, { recursive: true })
  } catch {
    // 忽略目录已存在
  }
  const tmpPath = join(
    dir,
    `.tmp.${basename(filePath)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`,
  )
  try {
    writeFileSync(tmpPath, content, 'utf8')
    try {
      renameSync(tmpPath, filePath)
      return true
    } catch {
      // Windows 极端文件占用环境下 renameSync 会失败（目标被别的进程持有）。
      // 旧实现直接 writeFileSync 覆盖目标，把「崩溃安全」退化成了最不安全的直写——
      // 那正是本函数声称要防的半截 JSON 场景（S3-3）。
      //
      // 现在的顺序：先校验内容 → 把临时文件改名成二级临时名 → 用它替换目标。
      // 每一步落地的都是完整内容，最坏结果是写入失败（返回 false），绝不留下半截文件。
      if (!validateJsonIfJson(filePath, content)) {
        discard(tmpPath)
        return false
      }
      const swapPath = tmpPath + '.swap'
      try {
        renameSync(tmpPath, swapPath)
      } catch {
        // 二级临时名不可用（极罕见）：直接用原临时文件继续，下面统一判成败
      }
      try {
        renameSync(existsSync(swapPath) ? swapPath : tmpPath, filePath)
        return true
      } catch {
        discard(swapPath)
        discard(tmpPath)
        return false
      }
    }
  } catch {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath)
    } catch {
      // ignore
    }
    return false
  }
}

/** 清理临时文件；失败不阻断（孤儿临时文件比半截目标文件无害） */
function discard(path: string): void {
  try {
    if (existsSync(path)) unlinkSync(path)
  } catch {
    // ignore
  }
}

/**
 * 替换目标前的最后一道内容闸门：.json 目标必须是可解析的 JSON。
 *
 * 非 JSON 目标（如 .ponytail-active 这类纯文本 flag）不做校验直接放行——
 * 它们本来就不是 JSON，强行 parse 只会把正常写入判失败。
 */
function validateJsonIfJson(filePath: string, content: string): boolean {
  if (!filePath.toLowerCase().endsWith('.json')) return true
  try {
    JSON.parse(content)
    return true
  } catch {
    return false
  }
}

const MAX_CORRUPTED_BACKUPS = 3

/**
 * 损坏现场留样备份与历史轮转：
 * 将损坏原文备份为 <file>.corrupted.<timestamp>，并仅保留最近 3 份历史留样，避免磁盘无限膨胀。
 */
export function backupCorruptedFile(filePath: string, content: string): string | null {
  try {
    const dir = dirname(filePath)
    const base = basename(filePath)
    const backupPath = join(dir, `${base}.corrupted.${Date.now()}`)
    writeFileSync(backupPath, content, 'utf8')

    // 轮转清理：仅保留最近 MAX_CORRUPTED_BACKUPS 份
    try {
      const files = readdirSync(dir)
      const corruptedFiles = files
        .filter((f) => f.startsWith(`${base}.corrupted.`))
        .sort()
      if (corruptedFiles.length > MAX_CORRUPTED_BACKUPS) {
        const toDelete = corruptedFiles.slice(0, corruptedFiles.length - MAX_CORRUPTED_BACKUPS)
        for (const f of toDelete) {
          try {
            unlinkSync(join(dir, f))
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }

    return backupPath
  } catch {
    return null
  }
}

/**
 * 通用 JSON 语法轻度清洗与未闭合括号对齐补全（自愈第一阶纯函数，零 I/O）
 */
export function repairJsonSyntax(raw: string): string {
  const clean = String(raw ?? '').replace(/^\uFEFF/, '').trim()
  if (!clean) return ''
  // 清除尾部悬挂逗号：, } -> }  以及 , ] -> ]
  let healed = clean.replace(/,\s*([}\]])/g, '$1')
  let openBraces = 0
  let closeBraces = 0
  let openBrackets = 0
  let closeBrackets = 0
  let inString = false
  let escaped = false
  for (let i = 0; i < healed.length; i++) {
    const char = healed[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      inString = !inString
      continue
    }
    if (!inString) {
      if (char === '{') openBraces++
      else if (char === '}') closeBraces++
      else if (char === '[') openBrackets++
      else if (char === ']') closeBrackets++
    }
  }
  // 补全缺失的括号
  if (openBrackets > closeBrackets) {
    healed += ']'.repeat(openBrackets - closeBrackets)
  }
  if (openBraces > closeBraces) {
    healed += '}'.repeat(openBraces - closeBraces)
  }
  return healed
}

export interface SalvageConfigResult {
  salvaged: boolean
  data: FullConfigData
  recoveredFields: Record<string, unknown>
}

/**
 * 启发式破损配置挽救提取器：
 * 当 config.json 遭遇截断、缺失括号、多余逗号或乱码污染导致标准 JSON.parse 失败时，
 * 通过轻度语法修补与模式正则深度提取，最大化捞回用户原有的 defaultMode、disabledSkills 与扩展键。
 */
export function salvageConfig(raw: string): SalvageConfigResult {
  const clean = String(raw ?? '').replace(/^\uFEFF/, '').trim()
  if (!clean) {
    return {
      salvaged: false,
      data: { defaultMode: DEFAULT_MODE, disabledSkills: [] },
      recoveredFields: {},
    }
  }

  // 1. 第一阶：轻度语法清洗与括号补全修补
  try {
    const healed = repairJsonSyntax(clean)
    const parsed = JSON.parse(healed) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>
      const dm = typeof obj['defaultMode'] === 'string' ? normalizeMode(obj['defaultMode']) : null
      const ds = Array.isArray(obj['disabledSkills'])
        ? obj['disabledSkills'].filter((s: unknown): s is string => typeof s === 'string')
        : []
      return {
        salvaged: true,
        data: { defaultMode: dm ?? DEFAULT_MODE, disabledSkills: ds },
        recoveredFields: obj,
      }
    }
  } catch {
    // 语法修补未果，进入第二阶正则模式抢救
  }

  // 2. 第二阶：字段级正则模式匹配提取（字典使用 Object.create(null) 防范原型属性污染）
  const recovered: Record<string, unknown> = Object.create(null)

  // 提取 defaultMode
  const modeMatch = clean.match(/"defaultMode"\s*:\s*"([a-zA-Z]+)"/i)
  if (modeMatch && modeMatch[1]) {
    const nm = normalizeMode(modeMatch[1])
    if (nm) recovered['defaultMode'] = nm
  }

  // 提取 disabledSkills 数组内部的项
  const skillsMatch = clean.match(/"disabledSkills"\s*:\s*\[([\s\S]*?)(\]|$)/)
  if (skillsMatch && skillsMatch[1]) {
    const extractedSkills: string[] = []
    const itemRegex = /"([^"]+)"/g
    let match: RegExpExecArray | null
    while ((match = itemRegex.exec(skillsMatch[1])) !== null) {
      if (match[1]) extractedSkills.push(match[1])
    }
    recovered['disabledSkills'] = extractedSkills
  }

  // 提取 skillDescriptionLang
  const langMatch = clean.match(/"skillDescriptionLang"\s*:\s*"(zh|en)"/i)
  if (langMatch && langMatch[1]) {
    recovered['skillDescriptionLang'] = langMatch[1].toLowerCase()
  }

  // 尽可能抢救其它合法的标量键值对
  const scalarRegex = /"([a-zA-Z0-9_-]+)"\s*:\s*("(?:[^"\\]|\\.)*"|true|false|null|-?\d+(?:\.\d+)?)/g
  let scalarMatch: RegExpExecArray | null
  while ((scalarMatch = scalarRegex.exec(clean)) !== null) {
    const key = scalarMatch[1]
    const valRaw = scalarMatch[2]
    if (key && valRaw && !Object.hasOwn(recovered, key)) {
      try {
        recovered[key] = JSON.parse(valRaw)
      } catch {
        // ignore
      }
    }
  }

  const dm = typeof recovered['defaultMode'] === 'string' ? normalizeMode(String(recovered['defaultMode'])) : null
  const ds = Array.isArray(recovered['disabledSkills'])
    ? (recovered['disabledSkills'] as unknown[]).filter((s: unknown): s is string => typeof s === 'string')
    : []

  return {
    salvaged: Object.keys(recovered).length > 0,
    data: { defaultMode: dm ?? DEFAULT_MODE, disabledSkills: ds },
    recoveredFields: recovered,
  }
}

/**
 * 读取本地配置文件文本
 */
function readConfigFileRaw(profileDir?: string): string | null {
  try {
    return readFileSync(getConfigPath(profileDir), 'utf8').replace(/^\uFEFF/, '')
  } catch {
    return null
  }
}

/**
 * 配置读写的底层读取实现（供 readFullConfig 等测试表面调用）。
 * 具备自愈防御引擎：若检测到磁盘文件破损，自动启动启发式提取、留样备份损坏现场、
 * 并原地安全原子重写一份合法的干净配置文件，使系统平稳运转且后续直读完全自愈。
 */
export function readDiskConfig(profileDir?: string): FullConfigData {
  const configPath = getConfigPath(profileDir)
  const raw = readConfigFileRaw(profileDir)
  if (raw === null || raw.trim().length === 0) {
    return { defaultMode: DEFAULT_MODE, disabledSkills: [] }
  }

  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>
      const dm = typeof obj['defaultMode'] === 'string' ? normalizeMode(obj['defaultMode']) : null
      const ds = Array.isArray(obj['disabledSkills'])
        ? obj['disabledSkills'].filter((s: unknown): s is string => typeof s === 'string')
        : []
      return { defaultMode: dm ?? DEFAULT_MODE, disabledSkills: ds }
    }
  } catch {
    // 标准解析失败，启动自愈引擎！
  }

  // 1. 启动启发式提取抢救
  const result = salvageConfig(raw)

  // 2. 现场留样备份损坏文件
  backupCorruptedFile(configPath, raw)

  // 3. 自动重新生成一份合法的标准文件！
  const regenerated: Record<string, unknown> = {
    ...result.recoveredFields,
    defaultMode: result.data.defaultMode,
    disabledSkills: result.data.disabledSkills,
  }
  safeAtomicWriteFile(configPath, JSON.stringify(regenerated, null, 2))

  return result.data
}

/** 配置读写的底层写入实现（字段级 merge，保留未知键，原子落盘）。 */
export function writeDiskConfig(patch: Partial<FullConfigData>, profileDir?: string): FullConfigData | null {
  try {
    const configPath = getConfigPath(profileDir)
    let config: Record<string, unknown> = {}
    try {
      const raw = readConfigFileRaw(profileDir)
      if (raw !== null && raw.trim().length > 0) {
        try {
          const parsed = JSON.parse(raw) as unknown
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            config = parsed as Record<string, unknown>
          }
        } catch {
          // 若原文件破损，先抢救已有字段并留样备份
          const salvaged = salvageConfig(raw)
          backupCorruptedFile(configPath, raw)
          config = { ...salvaged.recoveredFields }
        }
      }
    } catch {
      // 容错处理
    }
    if (patch.defaultMode !== undefined) {
      const nm = normalizeMode(patch.defaultMode)
      if (nm === null) return null
      config['defaultMode'] = nm
    }
    if (patch.disabledSkills !== undefined) {
      config['disabledSkills'] = patch.disabledSkills.filter((s: unknown) => typeof s === 'string')
    }
    const written = safeAtomicWriteFile(configPath, JSON.stringify(config, null, 2))
    if (!written) return null
    return {
      defaultMode: (normalizeMode(config['defaultMode'] as string) ?? DEFAULT_MODE) as RuntimeMode,
      disabledSkills: Array.isArray(config['disabledSkills'])
        ? config['disabledSkills'].filter((s: unknown): s is string => typeof s === 'string')
        : [],
    }
  } catch {
    return null
  }
}

/** 配置读写的底层重置实现。 */
export function resetDiskConfig(profileDir?: string): FullConfigData | null {
  return writeDiskConfig({ defaultMode: DEFAULT_MODE, disabledSkills: [] }, profileDir)
}

/**
 * 文件回退通道深模块实现：无 settings 服务的组合（headless / CLI）直接读写 profile 内 config.json。
 * 完整内聚 config.json 读写、字段级 merge 与异常容错，对外提供统一的 PonytailConfigSink 契约。
 */
export function createFileSink(profileDir?: string): PonytailConfigSink {
  return {
    readDefaultMode(): RuntimeMode {
      return readDiskConfig(profileDir).defaultMode
    },
    peekDefaultMode(): string | undefined {
      try {
        const raw = readConfigFileRaw(profileDir)
        if (raw === null || raw.trim().length === 0) return undefined
        const parsed = JSON.parse(raw) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
        const dm = (parsed as Record<string, unknown>)['defaultMode']
        return typeof dm === 'string' ? normalizeMode(dm) ?? undefined : undefined
      } catch {
        // 破损文件的自愈归 readDefaultMode；这里只回答「显式配置过没有」
        return undefined
      }
    },
    writeDefaultMode(mode: string): RuntimeMode | null {
      const normalized = normalizeMode(mode)
      if (normalized === null) return null
      const written = writeDiskConfig({ defaultMode: normalized }, profileDir)
      return written === null ? null : written.defaultMode
    },
    readDisabled(): string[] {
      return readDiskConfig(profileDir).disabledSkills
    },
    writeDisabled(skills: string[]): void {
      writeDiskConfig({ disabledSkills: skills }, profileDir)
    },
    reset(): void {
      resetDiskConfig(profileDir)
    },
  }
}

