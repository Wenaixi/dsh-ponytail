/**
 * ponytail-config — 移植自 hooks/ponytail-config.js
 *
 * 三级默认解析：环境变量 > Profile 补丁 > 内置兜底
 * 保留已核对的上游行为边界，并按 DSH 运行时契约适配：
 * - review 不可作默认 (#377)
 * - isDeactivationCommand 全句匹配
 * - isShellSafe 仅白名单路径字符
 * - BOM 去除、config 文件容错
 *
 * 数据根契约（见 docs/adr/0005）：配置与 flag 一律落在 DSH 统一用户数据根
 * $DSH_HOME/ponytail（默认 ~/.dsh/ponytail），与 cordis 内置包
 * （.credentials.yaml / profiles/ / attachments/ 等）保持同一根，
 * 从而跨平台一致、跟随 DSH_HOME 覆盖。
 * 配置与 flag 的 profile 隔离由 getConfigDir(profileDir) 单独承担（ADR-0009）。
 */

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  readDiskConfig,
  writeDiskConfig,
  resetDiskConfig,
  createFileSink,
} from './ponytail-settings.js'

export const DEFAULT_MODE = 'full'
export const RUNTIME_MODES = ['off', 'lite', 'full', 'ultra'] as const

export type RuntimeMode = (typeof RUNTIME_MODES)[number]

export function normalizeMode(mode: string): RuntimeMode | null {
  if (typeof mode !== 'string') return null
  const n = mode.trim().toLowerCase()
  return (RUNTIME_MODES as readonly string[]).includes(n) ? (n as RuntimeMode) : null
}


// 诊断提示：仅白名单路径字符，不构成 shell 注入防护
// （白名单允许空格与连字符，`foo -rf /` 也通过；本函数无任何执行点，
// 只用于在日志里提示路径含非常规字符）
export function isShellSafe(p: string): boolean {
  return typeof p === 'string' && /^[A-Za-z0-9 _.\-:/\\~]+$/.test(p)
}

// ---------------------------------------------------------------------------
// DSH 统一数据根解析
// ---------------------------------------------------------------------------

/** DSH 数据根环境变量（与 @deepseek-ai/dsh-home-paths 的 DSH_HOME_ENV 一致） */
export const DSH_HOME_ENV = 'DSH_HOME'

/** 默认 DSH 数据根目录名（与 @deepseek-ai/dsh-home-paths 的 DSH_HOME_DIR_NAME 一致） */
const DSH_HOME_DIR_NAME = '.dsh'

/**
 * 展开 ~ / ~/ / ~（反斜杠）前缀为操作系统家目录（复刻官方 expandHomePath 语义）。
 * 官方解析器未就绪或不可达时，由本地等价实现使用。
 */
function expandHomePath(p: string): string {
  if (p === '~') return homedir()
  if (p.startsWith('~/') || p.startsWith('~\\')) return join(homedir(), p.slice(2))
  return p
}

/**
 * 解析 DSH 统一数据根（逐行复刻 @deepseek-ai/dsh-home-paths 的 resolveDshHome 语义）。
 *
 * 优先级（高到低）：显式传入的 configured > $DSH_HOME（空白视为未设置）> ~/.dsh。
 *
 * 为何不 import 官方实现：该包由 DSH 宿主提供、本仓不声明依赖；实测从插件实际运行
 * 视角解析会抛 ERR_MODULE_NOT_FOUND，静态 import 会让真实用户环境加载即崩，而动态
 * 导入的异步预热又会让「用官方还是用本地」随调用时机漂移。官方实现是 6 行纯函数，
 * 此处等价复刻，行为确定且零依赖；契约漂移风险由 verify.mjs 的路径断言兜底。
 */
export function resolveDshHome(configured?: string, env: Record<string, string | undefined> = process.env): string {
  const fromEnv = env[DSH_HOME_ENV]
  const base =
    configured ?? (fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : join(homedir(), DSH_HOME_DIR_NAME))
  return resolve(expandHomePath(base))
}

/**
 * 配置目录：DSH 数据根下的 ponytail 子目录。
 * 平台无关——路径分隔符一律由 node:path 生成，不含任何平台判断。
 */
export function getConfigDir(profileDir?: string): string {
  return profileDir === undefined || profileDir === '' ? join(resolveDshHome(), 'ponytail') : join(profileDir, 'ponytail')
}

export function getConfigPath(profileDir?: string): string {
  return join(getConfigDir(profileDir), 'config.json')
}

/**
 * 读取配置文件原文。
 * 返回 null 表示不存在或不可读。
 */
export function readConfigFileText(profileDir?: string): string | null {
  try {
    return readFileSync(getConfigPath(profileDir), 'utf8').replace(/^\uFEFF/, '')
  } catch {
    return null
  }
}

// getDefaultMode 已删除（S3-2）：它与 PonytailConfigSink 的语义分叉——
// 自己读 env + config.json，既不经 priority 链（patch 层缺失）也不经 sink 通道。
// 生产路径（apply）同时注入 getDefaultMode 与 sink，这条永远是末位兜底、从不被调。
// 需要「当前默认档」的地方一律走 resolvePriority(...).effective 或 sink.readDefaultMode()。
//


export interface FullConfigData {
  defaultMode: RuntimeMode
  disabledSkills: string[]
}

/**
 * 读取完整配置。
 *
 * 生产路径走 PonytailConfigSink（createFileSink / createSettingsSink），
 * 这三个函数是配置读写的可测试表面：behavior.test.mjs 用它们验证落盘
 * 形态、字段级 merge 与重置语义，底层与 sink 共用同一实现。
 */
export function readFullConfig(profileDir?: string): FullConfigData {
  return readDiskConfig(profileDir)
}

/**
 * 字段级 merge 写盘（测试表面，见 readFullConfig 说明）。
 */
export function writeFullConfig(patch: Partial<FullConfigData>, profileDir?: string): FullConfigData | null {
  return writeDiskConfig(patch, profileDir)
}

/**
 * 重置配置（测试表面，见 readFullConfig 说明）。
 */
export function resetFullConfig(profileDir?: string): FullConfigData | null {
  return resetDiskConfig(profileDir)
}

/**
 * 写入默认档（测试表面；生产代码用 sink.writeDefaultMode）。
 */
export function writeDefaultMode(mode: string, profileDir?: string): RuntimeMode | null {
  return createFileSink(profileDir).writeDefaultMode(mode)
}

/**
 * volatile 配置引用：宿主在 `.volatile()` 字段上放的活值容器（cosmokit/lib/index.js:102-108）。
 * 写入经 settings 落到 profile 补丁；进程内由 loader 就地更新，无需重挂载插件。
 */
export interface VolatileRef<T> {
  get(): T
}

/**
 * 插件配置（entry 与 skill provider 共享，避免 ponytail-skills 反向导入 entry 造成循环依赖）
 * 默认值写 schema（Schemastery），review 不可作默认（#377）
 *
 * 迁移到官方配置组合后，可持久化字段声明为 volatile：解析结果是 VolatileRef 而非裸值，
 * 读侧一律经 readVolatile()。未配置时引用内部是 undefined（不是缺字段），让位 resolvePriority。
 */
export interface PonytailConfig {
  /** 禁用的技能名称列表（volatile 引用） */
  disabledSkills?: VolatileRef<string[]>
  /** 注册到 ctx.skills 的 provider 名称 */
  providerName?: string
  /** skill 目录绝对路径，默认取包内 skills/ */
  skillDir?: string
  /** 默认强度，off 则不自动激活（volatile 引用） */
  defaultMode?: VolatileRef<'off' | 'lite' | 'full' | 'ultra'>
  /**
   * 技能描述下发给模型目录与配置面板的语言（volatile 引用，三态语义）。
   *
   * 三态：显式 'zh' / 显式 'en' / 未配置（引用包 undefined → 运行时 'auto'）。
   * 不带 Schema 默认值：未配置必须与显式 zh 可区分——未配置时语言跟随宿主
   * locale.preference（见 ponytail.ts 的 resolveSkillLang），显式 zh 则锁定。
   */
  skillDescriptionLang?: VolatileRef<'zh' | 'en'>
}

/** 技能描述语言的有效值域：'auto' 仅作为「未配置」的运行时解析态，不落盘。 */
export type SkillLangSetting = 'zh' | 'en' | 'auto'

/**
 * 配置值归一：undefined/非法 → 'auto'（未配置，由调用方决定跟随宿主或兜底 zh），
 * zh/en 原样。纯函数，零 I/O；宿主语言对齐逻辑在 ponytail.ts（本模块不读任何服务）。
 *
 * 入参既可能是裸值也可能是 volatile 引用（类型就是这么声明的），因此必须先经
 * readVolatile 解包：引用对象既不是 'zh' 也不是 'en'，不解包就会被静默判成 'auto'，
 * 让「显式锁定英文」在下一个按类型直接传引用的调用者手里变成「跟随宿主」。
 */
export function resolveSkillLang(
  raw: VolatileRef<'zh' | 'en'> | 'zh' | 'en' | undefined,
): SkillLangSetting {
  const value = readVolatile(raw)
  return value === 'en' ? 'en' : value === 'zh' ? 'zh' : 'auto'
}

/**
 * Resolve the host language for automatic skill descriptions.
 *
 * DSH uses an explicit locale.preference first, then the browser/native system
 * language, and falls back to English. The Host can read the preference plus
 * Node's ICU locale (the desktop process follows the OS language list); only
 * a Chinese primary subtag selects Chinese, matching DSH's English fallback
 * for every other language (including unsupported ones).
 */
export function resolveHostSkillLanguage(preference: string | undefined, systemLocale?: string): 'zh' | 'en' {
  const explicit = typeof preference === 'string' && preference.trim().length > 0 ? preference : undefined
  const source = explicit ?? systemLocale
  const primary = typeof source === 'string' ? source.trim().toLowerCase().split(/[-_]/)[0] : ''
  return primary === 'zh' ? 'zh' : 'en'
}

/**
 * 读一个可能是 volatile 引用、可能是裸值、也可能读到 undefined 的字段。
 *
 * 为什么必须容这三态：schemastery 对 `.volatile()` 字段无条件造出引用（其值取 schema 默认值，
 * schemastery/lib/index.mjs:480），没有默认值时也是「引用包着 undefined」；
 * 而直接构造 config 对象的测试路径拿到的是裸值。两者必须读出同一业务值，
 * 否则同一字段在不同入口会给出不同结果。
 */
export function readVolatile<T>(field: VolatileRef<T> | T | undefined): T | undefined {
  if (field === undefined || field === null) return undefined
  if (typeof field === 'object' && typeof (field as VolatileRef<T>).get === 'function') {
    return (field as VolatileRef<T>).get()
  }
  return field as T
}

/**
 * 统一从多层级宿主上下文对象中安全提取会话 ID（支持 agent.session.id、scope.session.id 与直接 session.id）
 * 纯函数，零 I/O；下沉至基础配置模块作为单一真源，消除 instructions 与 commands 之间的潜在循环依赖。
 */
export function resolveSessionId(target: unknown): string | undefined {
  const t = target as {
    agent?: { session?: { id?: string } }
    scope?: { session?: { id?: string } }
    session?: { id?: string }
  } | undefined
  return t?.agent?.session?.id ?? t?.scope?.session?.id ?? t?.session?.id
}
