/**
 * ponytail-settings — 可持久化配置的读写通道（方案 B 深模块）
 *
 * 迁移到 DSH 官方插件配置组合后，本插件的可持久化字段（defaultMode、disabledSkills、skillDescriptionLang）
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
  lstatSync,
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
  /**
   * 官方 settings 服务的写入面。0.3.0-rc.4 的进程内实现返回 Promise<void>
   * （dsh-settings 的 SettingsForms.mutate，packages/settings/settings/src/index.ts:370），
   * 回执里没有 revision；revision 只能经 describe() 读取。只有 Remote 侧的
   * SettingsController 才返回 namespaceView，不要按它写。
   */
  mutate(ns: string, ops: ConfigWriteOp[], expectedRevision?: number): Promise<void>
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
  /** 写入默认档；非法档或通道同步拒绝时返回 null 且不写入 */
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
): { found: boolean; revision?: number; value: Record<string, unknown> } {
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
  // revision 缺失属于「未知」，不得伪造为 0：宿主只在 expected !== undefined 时校验围栏。
  return { found: row !== undefined, revision: typeof row?.revision === 'number' ? row.revision : undefined, value }
}

export interface SettingsSinkOptions {
  logger?: { warn(msg: string): void }
  /**
   * 写入被宿主拒绝（schema 校验 / revision 冲突 / 上层补丁覆盖）后的回调。
   * 参数是本次被拒的原始 ops：调用方据此区分 set / unset（只有 unset 才允许
   * 重定会话注入基线，ADR-0012）。存在它才可能回收命令层的乐观值：
   * sink 自己只知道「这次写没落地」，不知道该把谁改回真实值。
   */
  onWriteRejected?: (ops: ConfigWriteOp[]) => void
  /**
   * 实例存活判定：所属插件 fiber 卸载后返回 false。
   *
   * mutate 的回执链挂在 Promise 上，fiber 清理无法取消它。卸载后回执若继续
   * 回调 onWriteRejected，命令层会用旧实例的闭包重写 flag 与会话状态，
   * 覆盖新实例（HMR 重挂）已经建立的状态。返回 false 时只归还本地计数，
   * 不再触碰任何外部状态。
   */
  isAlive?: () => boolean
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
  // undefined 表示当前不知道服务端 revision（describe 失败/未找到/回执缺失）；
  // 已知 revision 时仍严格作为写围栏，未知时省略围栏而不是拿 0 或旧值去撞冲突。
  let revision: number | undefined
  // 最近一次 describe 成功时的服务端投影。mirror 会被写入的乐观更新改写，
  // 它不会：describe 不可用时读路径只能相信这份「已确认值」，
  // 否则会长期返回一个从未落盘的值（诊断链与实盘分叉）。
  let confirmed: Record<string, unknown> = {}
  // 写入代次：乐观镜像回滚只允许发生在「本次仍是最新写入」时，
  // 否则会把后一次写入的乐观值一起抹掉。
  let writeGeneration = 0
  // 飞行中的 mutate 数量。>0 时 currentValue() 优先信乐观镜像：mutate 是异步的，
  // 发出后到落地前 describe() 仍是旧值，若在这个窗口现读会把刚写的值冲掉。
  let pendingWrites = 0
  // 按代记录每次写入及其结局：mirror 由 confirmed + 所有非 rejected 记录按序重放得到。
  // 单代 previousMirror 在逆序拒绝时会丢掉旧代回滚归属，导致被拒值永久污染镜像。
  type WriteRecord = {
    generation: number
    ops: ConfigWriteOp[]
    state: 'pending' | 'succeeded' | 'rejected'
  }
  const writeRecords: WriteRecord[] = []
  function pruneSucceededRecords(): void {
    for (let i = writeRecords.length - 1; i >= 0; i -= 1) {
      if (writeRecords[i]!.state === 'succeeded') writeRecords.splice(i, 1)
    }
  }
  function rebuildMirror(): void {
    let next: Record<string, unknown> = { ...confirmed }
    for (const record of writeRecords) {
      if (record.state === 'rejected') continue
      next = applyOps(next, record.ops)
    }
    mirror = next
  }
  /**
   * 现读一份 settings 投影。每次调用都必须显式请求脱敏（第35轮 #17）：
   * describe() 默认返回全体命名空间的原值，本插件只读自己的字段，没有理由
   * 把其它插件的密钥明文物化进本进程内存。redactSecrets 只遮蔽 secret role
   * 字段，本插件读取的 defaultMode / disabledSkills 不受影响。
   */
  const describeProjection = (): unknown => service.describe({ redactSecrets: true })
  try {
    const row = namespaceOf(describeProjection(), namespace)
    if (row.found && typeof row.revision === 'number') {
      mirror = row.value
      confirmed = row.value
      revision = row.revision
    }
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
      const row = namespaceOf(describeProjection(), namespace)
      if (!row.found) {
        revision = undefined
        return mirror
      }
      confirmed = row.value
      revision = row.revision
      pruneSucceededRecords()
      rebuildMirror()
      return mirror
    } catch {
      // describe 不可用：回退到最近一次成功投影，而不是可能还没落盘的乐观镜像。
      revision = undefined
      return confirmed
    }
  }

  /**
   * 从 describe() 现读 revision 与已确认投影；命名空间不在投影里或 describe
   * 不可用时保留旧值。
   *
   * revision 只在 currentValue() 与成功回执里刷新，而官方设置面板走的是另一个
   * 消费者（configForms 的 mutate），本 sink 收不到任何通知。若写入围栏直接复用
   * 缓存值，面板刚写完后的首条命令写入必然携带过期 revision，被宿主以
   * SettingsConflictError 拒绝（packages/settings/settings/src/index.ts 的
   * write -> descriptor.revision 严格比对）。
   */
  function refreshRevision(): boolean {
    try {
      const row = namespaceOf(describeProjection(), namespace)
      if (!row.found || typeof row.revision !== 'number') {
        revision = undefined
        return false
      }
      revision = row.revision
      confirmed = row.value
      pruneSucceededRecords()
      rebuildMirror()
      return true
    } catch {
      // describe 不可用：revision 回到未知，下一写省略围栏。
      revision = undefined
      return false
    }
  }

  function write(ops: ConfigWriteOp[]): boolean {
    // 先更新本地镜像再发请求：调用方拿到的同步返回值与 UI 显示都以此为准。
    const generation = ++writeGeneration
    const record: WriteRecord = { generation, ops, state: 'pending' }
    writeRecords.push(record)
    // revision 围栏只在没有飞行中写入时下发。
    //
    // revision 的唯一来源是 describe()：rc.4 的 mutate 返回 Promise<void>，回执里没有
    // 新 revision，只能等落地后再 describe 刷新。若上一次写入还在飞时又发起一次并携带
    // 同一个旧 revision，宿主会在提交时比对 descriptor.revision 并抛
    // SettingsConflictError（packages/settings/settings/src/index.ts:396-397）。
    // 这是必然失败的请求，因此重叠写放弃这一次的乐观并发检查（不携带 expectedRevision），
    // 而不是拿一个已知过期的值去撞冲突。
    // 且围栏必须是「此刻」的 revision：缓存值可能落后于另一个消费者
    //（官方设置面板）刚完成的写入，拿它去比对必然冲突。没有飞行中写入时
    // 先现读一次，再决定围栏。
    if (pendingWrites === 0) refreshRevision()
    rebuildMirror()
    const fence = pendingWrites === 0 ? revision : undefined
    pendingWrites += 1
    // mutate 的调用本身必须包在 try 里。
    //
    // 宿主 facade 若在构造请求时就校验 schema / 比对 revision，mutate 可能
    // **同步**抛错而不是返回 rejected Promise。那样执行流会直接跳出本函数，
    // 挂在 Promise 上的回收链根本没机会执行，pendingWrites 永久停在 >0；而
    // currentValue() 一见 pendingWrites > 0 就返回已被乐观改写的 mirror，
    // 本 sink 的读路径就此永久失效，直到插件重载。
    //
    // 只包调用这一句，不改变「同步发起、异步等回执」的时序——
    // 早先试过用 Promise.resolve().then() 整体延后，那会把 mutate 变成
    // 异步才执行，破坏调用方对"发起即生效"的既有假设。
    //
    // 同步抛错与异步拒绝收敛到同一条回收路径：告警、归还飞行中计数、通知命令层。
    // 旧实现只在异步 catch 里回调 onWriteRejected，同步 catch 仅 warn + 递减；
    // 命令层因此把一次注定失败的写入当成成功，patchOverride 永久停在乐观值，
    // 诊断链与真补丁分叉（R-13）。
    const rejectWrite = (error: unknown): void => {
      pendingWrites -= 1
      record.state = 'rejected'
      // 实例已卸载（第22轮 #6，第32轮 #5 前移）：回执链挂在 mutate 的 Promise 上，
      // fiber 清理无法取消它。此时若继续回调，命令层会用旧实例的闭包重写 flag 与
      // 会话状态，覆盖新实例（HMR 重挂）已经建立的状态。describe() 同样是外部调用，
      // 必须一并跳过：返回 false 时只归还本地计数，不再触碰任何外部状态。
      // 已卸载实例连告警都不再产生，避免旧生命周期影响新实例。
      if (options.isAlive?.() === false) return
      logger?.warn(`[ponytail] 配置写入被拒（下次读取会带回真实值）：${String(error)}`)
      // 拒绝只标记本代记录并归还计数；无论代次，只要没有飞行写就尝试一次
      // describe 刷新 confirmed，随后统一按记录表重建镜像（排除所有 rejected）。
      if (pendingWrites === 0) {
        try {
          const row = namespaceOf(describeProjection(), namespace)
          if (row.found) {
            confirmed = row.value
            revision = typeof row.revision === 'number' ? row.revision : undefined
            if (revision !== undefined) pruneSucceededRecords()
          } else {
            revision = undefined
          }
        } catch {
          // describe 不可用：保留 confirmed 回退，revision 回到未知。
          revision = undefined
        }
      }
      rebuildMirror()
      // 被更新写入取代的旧写入（第31轮 #16）：乐观镜像已经归后一次写入所有，
      // 命令层回调同样必须受代次保护。否则旧写入迟到拒绝时会清掉后一次写入的
      // patchOverride，并按旧档重算运行态。
      if (generation !== writeGeneration) return
      // 命令层的乐观值必须一起回收（S2-2）：host 拒绝后没有任何后续事件会清它，
      // 诊断链会永久显示一个实盘不存在的档位。
      //
      // 只有涉及 defaultMode 的写入才需要回滚档位：disabledSkills 被拒不改变
      // 运行等级，若也触发回调，命令层会按一次并不存在的档位变更重算当前档，
      // 反而把本来正确的运行态推去别处。
      if (!ops.some((op) => op.path[0] === 'defaultMode')) return
      try {
        onWriteRejected?.(ops)
      } catch {
        // 回调故障不影响读路径自愈
      }
    }
    let pending: Promise<unknown>
    try {
      pending = service.mutate(namespace, ops, fence)
    } catch (error) {
      // 同步拒绝必须如实回报失败：回调是在本函数栈内触发的，命令层此刻还没
      // 设置乐观值，单靠 onWriteRejected 清不掉接下来会被设上的 patchOverride。
      rejectWrite(error)
      return false
    }
    pending.then(
      () => {
        pendingWrites -= 1
        // 实例已卸载（第32轮 #5）：与拒绝回执同一契约，返回 false 时不再触碰
        // 外部状态。describe 刷新只服务于本实例后续的读取与诊断，卸载后没有
        // 意义，只会把调用留在旧 settings 服务上。
        if (options.isAlive?.() === false) return
        record.state = 'succeeded'
        // mutate 返回 void：回执里没有 revision。唯一可靠的刷新方式是重新 describe
        //（每次调用都是实时投影）。describe 失败则保留旧 revision，下次读取会再试。
        // 命名空间不在投影里时不写 0：那会把已知的较大 revision 倒退。
        if (!refreshRevision()) rebuildMirror()
      },
      // 写入被宿主拒绝（schema 校验、上层补丁覆盖、revision 冲突）时如实记录。
      // 不抛给同步调用方：命令层没有 await 链可走，抛出只会变成未处理拒绝。
      // 乐观镜像此刻已经错了，下一次 describe 会把服务端真值带回来。
      (error: unknown) => rejectWrite(error),
    )
    return true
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
      // 同步拒绝（mutate 构造期抛错）如实回报 null：命令层据此走「未落地」分支，
      // 不会再把乐观值设回去（回调在 write 栈内已触发，早于命令层设值）。
      const started = write([{ op: 'set', path: ['defaultMode'], value: normalized }])
      return started ? normalized : null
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
 * Windows 上 rename 目标被瞬时占用的常见 errno（与官方 atomic-write 的判定集合一致）。
 * 在别的平台上这些码通常意味着真实权限问题，但有界退避最多多花约 900ms，
 * 换来的是「不因一次瞬时占用丢掉整次配置写入」，这个取舍值得。
 */
const TRANSIENT_RENAME_CODES = new Set(['EACCES', 'EBUSY', 'EPERM'])
const RENAME_RETRY_INITIAL_MS = 20
const RENAME_RETRY_MAX_MS = 200
const RENAME_RETRY_LIMIT = 8

/** 同步退避等待：调用链全是同步 fs API，没有 await 可用；Atomics.wait 不占 CPU。 */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/**
 * 带界退避的重命名（纯逻辑，rename 与 sleep 可注入，便于脱机锁定语义）。
 *
 * 只对瞬时占用类 errno 重试：其它错误（ENOSPC、ENOENT）立即失败，不把真实故障
 * 拖成无谓等待。重试耗尽返回 false，由调用方走二级临时名兜底。
 */
export function renameWithRetry(
  rename: (from: string, to: string) => void,
  from: string,
  to: string,
  sleep: (ms: number) => void = sleepSync,
): boolean {
  let delay = RENAME_RETRY_INITIAL_MS
  for (let attempt = 0; ; attempt += 1) {
    try {
      rename(from, to)
      return true
    } catch (error: unknown) {
      const code = (error as { code?: string } | null)?.code
      if (!code || !TRANSIENT_RENAME_CODES.has(code) || attempt >= RENAME_RETRY_LIMIT) return false
    }
    sleep(delay)
    delay = Math.min(delay * 2, RENAME_RETRY_MAX_MS)
  }
}

/**
 * 目标是否为普通文件（lstat 判定，不跟随符号链接）。
 *
 * 留样备份与自愈重写只应作用于「自己刚读过的那份普通文件」。若路径被预置成
 * 指向他人文件的符号链接，继续写就会把受害文件当成备份目标或覆盖目标；
 * 目录 / 设备等特殊文件同理。探测失败时除「不存在」外一律保守判否，
 * 由调用方跳过写入；'wx' 独占创建仍是最后一道防线。
 */
export function isRegularFile(filePath: string): boolean {
  try {
    return lstatSync(filePath).isFile()
  } catch (error) {
    return (error as { code?: string } | null)?.code === 'ENOENT'
  }
}

/**
 * 崩溃安全原子写盘（Crash-Safe Atomic Write）：
 * 先写入同目录下的唯一临时文件，再通过系统级原子重命名替换目标文件，
 * 从物理底层杜绝掉电或中断导致的文件 0 字节与半截断破坏。
 *
 * 临时文件用 'wx' 独占创建：名字里虽有 pid / 时间 / 随机数，但都可被观察或
 * 穷举，若用普通写模式，预置一个同名链接就能让本函数写穿到任意文件。
 */
export function safeAtomicWriteFile(filePath: string, content: string): boolean {
  const dir = dirname(filePath)
  try {
    // mode 只对本次新建的目录生效；已存在的目录保持原权限，需要收紧时由操作员自行 chmod。
    // 同目录的数据文件以 0600 写入，目录若随默认 umask 变成 0755，其他本地用户就能列举文件名。
    mkdirSync(dir, { recursive: true, mode: 0o700 })
  } catch {
    // 忽略目录已存在
  }
  const tmpPath = join(
    dir,
    `.tmp.${basename(filePath)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`,
  )
  try {
    writeFileSync(tmpPath, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    if (renameWithRetry(renameSync, tmpPath, filePath)) return true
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
    let swapped = false
    try {
      renameSync(tmpPath, swapPath)
      swapped = true
    } catch {
      // 二级临时名不可用（极罕见）：原临时文件仍在原位，下面从真实来源提交。
    }
    try {
      renameSync(swapped ? swapPath : tmpPath, filePath)
      return true
    } catch {
      // 只有本次确实把 tmp 改成了 swap 才清理 swapPath；否则同名 swap 可能是
      // 预先存在的无关文件，不能借失败清理把它删掉。
      if (swapped) discard(swapPath)
      discard(tmpPath)
      return false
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
/** 留样文件名冲突时的最大尝试次数（首次用纯时间戳，之后追加序号与随机段）。 */
const MAX_BACKUP_NAME_ATTEMPTS = 5

/**
 * 损坏现场留样备份与历史轮转：
 * 将损坏原文备份为 <file>.corrupted.<timestamp>，并仅保留最近 3 份历史留样，避免磁盘无限膨胀。
 *
 * 备份文件用 'wx' 独占创建：路径名（时间戳）是公开可预测的，若用普通写模式，
 * 预置一个指向受害文件的链接就能借备份把任意文件覆盖成损坏配置内容。
 * 名字被占用（EEXIST）时换一个带序号与随机段的新名有限重试，全部失败返回 null，
 * 由调用方保留原文件不覆盖。
 */
export function backupCorruptedFile(filePath: string, content: string): string | null {
  const dir = dirname(filePath)
  const base = basename(filePath)
  for (let attempt = 0; attempt < MAX_BACKUP_NAME_ATTEMPTS; attempt += 1) {
    const suffix = attempt === 0
      ? `${Date.now()}`
      : `${Date.now()}.${attempt}.${Math.random().toString(36).slice(2, 8)}`
    const backupPath = join(dir, `${base}.corrupted.${suffix}`)
    try {
      writeFileSync(backupPath, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'EEXIST') continue
      return null
    }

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
  }
  return null
}

/**
 * 通用 JSON 语法轻度清洗与未闭合括号对齐补全（自愈第一阶纯函数，零 I/O）
 */
export function repairJsonSyntax(raw: string): string {
  const clean = String(raw ?? '').replace(/^\uFEFF/, '').trim()
  if (!clean) return ''
  // 悬挂逗号清洗与括号栈必须在同一趟逐字符状态机里完成：
  // 旧实现先用正则 /,\s*([}\]])/ 全局删逗号，完全不区分字符串内外，
  // 字符串值里的 ", }" 会被吞成 "}"，随后 recoveredFields 又被原子写回磁盘，
  // 篡改被永久持久化（R-14）。现在只有「字符串外、且逗号后（跳过空白）
  // 紧跟闭括号」的逗号才丢弃。
  //
  // 未闭合括号用栈记录真实嵌套顺序，而不是只计数：
  // 旧实现固定先补 ] 再补 }，只对「数组包对象」一个方向成立——
  // '[{"a": 1' 被补成 '[{"a": 1]}'、'{"a": [1, {"b": 2' 被补成 '{"a": [1, {"b": 2]}}'，
  // 都解析失败，第一阶自愈必然退回正则抢救，字段恢复能力下降。
  let healed = ''
  const stack: string[] = []
  let inString = false
  let escaped = false
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i]
    if (escaped) {
      healed += char
      escaped = false
      continue
    }
    if (char === '\\') {
      healed += char
      escaped = true
      continue
    }
    if (char === '"') {
      inString = !inString
      healed += char
      continue
    }
    if (!inString) {
      if (char === ',') {
        let j = i + 1
        while (j < clean.length && /\s/.test(clean[j])) j++
        if (clean[j] === '}' || clean[j] === ']') continue
      }
      if (char === '{' || char === '[') {
        stack.push(char)
      } else if (char === '}' || char === ']') {
        // 只关闭能匹配的层：错位时连同其上的残层一起丢弃，
        // 否则会留下永远补不平的嵌套。
        const idx = stack.lastIndexOf(char === '}' ? '{' : '[')
        if (idx !== -1) stack.length = idx
      }
    }
    healed += char
  }
  // 按栈逆序补全：最后打开的最内层先闭合。
  for (let i = stack.length - 1; i >= 0; i--) {
    healed += stack[i] === '{' ? '}' : ']'
  }
  // 自检：补完后仍不是合法 JSON 就把清洗后的原文交回，由下一阶正则抢救处理。
  // 返回一份「看起来补过、其实解析不了」的文本只会让下游误判。
  try {
    JSON.parse(healed)
    return healed
  } catch {
    return clean
  }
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
    // 数组未闭合时捕获体会一直延伸到文件末尾，后续键名与其它字段值都会被
    // 当成技能项，自愈重写又把这批污染持久化，可能误禁用真实技能。
    // 技能名不含冒号：在第一个形如 "key": 的边界截断，只抢救数组本身的内容。
    const body = skillsMatch[1]
    const boundary = body.search(/"[^"]+"\s*:/)
    const scoped = boundary >= 0 ? body.slice(0, boundary) : body
    const extractedSkills: string[] = []
    const itemRegex = /"([^"]+)"/g
    let match: RegExpExecArray | null
    while ((match = itemRegex.exec(scoped)) !== null) {
      if (match[1]) extractedSkills.push(match[1])
    }
    recovered['disabledSkills'] = Array.from(new Set(extractedSkills))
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
export function readDiskConfig(
  profileDir?: string,
  logger?: { warn(msg: string): void },
): FullConfigData {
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
  // 先确认 config.json 本身是普通文件：它若被预置成指向他人文件的符号链接，
  // 留样会把受害文件内容复制进 .corrupted（任意读），自愈重写也可能写穿链接。
  // 此时保留内存抢救结果并告警，磁盘保持原样。
  if (!isRegularFile(configPath)) {
    logger?.warn(`[ponytail] 配置路径不是普通文件，跳过留样与自愈重写：${configPath}`)
    return result.data
  }
  const backupPath = backupCorruptedFile(configPath, raw)
  // 备份失败（磁盘满、权限不足）时，原文件是唯一现场：绝不能覆盖它。
  // 只返回抢救结果并告警，用户仍有机会手工取出内容。
  if (backupPath === null) {
    logger?.warn(`[ponytail] 损坏配置留样备份失败，已保留原文件不覆盖：${configPath}`)
    return result.data
  }

  // 3. 自动重新生成一份合法的标准文件！
  //
  // 只写「原文件真实存在过」的键（recoveredFields 是抢救出的原始键集）：
  // 用 result.data 的默认值补齐会把「从未配置」永久变成「显式 full / []」，
  // 之后 peekDefaultMode() 报命中、优先级链的兜底级被永久压掉（R-15 守的就是
  // 这个三态区分）。损坏文件里没有的键，重生后也不应该出现。
  const regenerated: Record<string, unknown> = { ...result.recoveredFields }
  if (Object.hasOwn(result.recoveredFields, 'defaultMode')) {
    regenerated['defaultMode'] = result.data.defaultMode
  }
  if (Object.hasOwn(result.recoveredFields, 'disabledSkills')) {
    regenerated['disabledSkills'] = result.data.disabledSkills
  }
  // 重写失败（磁盘满、权限不足、目标被占用）时磁盘仍是破损文件：每次读取都会
  // 重复抢救与留样，日志里却没有「自愈没成功」的线索。必须如实告警（第35轮 #16），
  // 但照常返回内存抢救结果，本次运行不因此中断。
  if (!safeAtomicWriteFile(configPath, JSON.stringify(regenerated, null, 2))) {
    logger?.warn(`[ponytail] 配置自愈重写失败，已保留损坏现场：${configPath}`)
  }

  return result.data
}

/** 配置读写的底层写入实现（字段级 merge，保留未知键，原子落盘）。 */
export function writeDiskConfig(
  patch: Partial<FullConfigData>,
  profileDir?: string,
  logger?: { warn(msg: string): void },
): FullConfigData | null {
  try {
    const configPath = getConfigPath(profileDir)
    let config: Record<string, unknown> = {}
    try {
      const raw = readConfigFileRaw(profileDir)
      if (raw !== null && raw.trim().length > 0) {
        try {
          const parsed = JSON.parse(raw) as unknown
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('配置根不是普通对象')
          }
          config = parsed as Record<string, unknown>
        } catch {
          // 若原文件破损，先抢救已有字段并留样备份。
          // 备份失败（磁盘满、权限不足）时原文件是唯一现场：中止覆盖并如实回报失败，
          // 与只读路径 readDiskConfig 的处置保持一致。
          // 目标不是普通文件（被预置成指向他人的链接）时同样中止：留样会把受害文件
          // 内容复制出来，重写会写穿链接。
          const salvaged = salvageConfig(raw)
          if (!isRegularFile(configPath)) {
            logger?.warn(`[ponytail] 配置路径不是普通文件，跳过留样与重写：${configPath}`)
            return null
          }
          if (backupCorruptedFile(configPath, raw) === null) {
            logger?.warn(`[ponytail] 损坏配置留样备份失败，已保留原文件不覆盖：${configPath}`)
            return null
          }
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

/**
 * 配置读写的底层重置实现：与 settings 通道的 reset() 同语义——unset 两个可持久化字段，
 * 而不是写回默认值。
 *
 * 写回 full/[] 会让 peekDefaultMode() 把「刚重置」报成「显式配置了 full」，
 * 压掉优先级链的兜底级，与另一通道（真 unset）语义相反（R-15）。
 * 未知键原样保留，与 writeDiskConfig 的字段级 merge 一致。
 */
export function resetDiskConfig(
  profileDir?: string,
  logger?: { warn(msg: string): void },
): FullConfigData | null {
  try {
    const configPath = getConfigPath(profileDir)
    let config: Record<string, unknown> = {}
    const raw = readConfigFileRaw(profileDir)
    if (raw !== null && raw.trim().length > 0) {
      try {
        const parsed = JSON.parse(raw) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('配置根不是普通对象')
        }
        config = parsed as Record<string, unknown>
      } catch {
        // 原文件破损：先抢救未知字段并留样备份，与 writeDiskConfig 同一处置。
        // 备份失败时返回抢救值但不写盘：原文件是唯一现场，不能为了「重置」把它抹掉。
        // 非普通文件（链接 / 特殊文件）同样跳过留样与重写。
        const salvaged = salvageConfig(raw)
        if (!isRegularFile(configPath)) {
          logger?.warn(`[ponytail] 配置路径不是普通文件，跳过留样与重写：${configPath}`)
          return salvaged.data
        }
        if (backupCorruptedFile(configPath, raw) === null) {
          logger?.warn(`[ponytail] 损坏配置留样备份失败，已保留原文件不覆盖：${configPath}`)
          return salvaged.data
        }
        config = { ...salvaged.recoveredFields }
      }
    }
    delete config['defaultMode']
    delete config['disabledSkills']
    const written = safeAtomicWriteFile(configPath, JSON.stringify(config, null, 2))
    if (!written) return null
    return { defaultMode: DEFAULT_MODE, disabledSkills: [] }
  } catch {
    return null
  }
}

/**
 * 文件回退通道深模块实现：无 settings 服务的组合（headless / CLI）直接读写 profile 内 config.json。
 * 完整内聚 config.json 读写、字段级 merge 与异常容错，对外提供统一的 PonytailConfigSink 契约。
 */
export function createFileSink(
  profileDir?: string,
  logger?: { warn(msg: string): void },
): PonytailConfigSink {
  return {
    readDefaultMode(): RuntimeMode {
      return readDiskConfig(profileDir, logger).defaultMode
    },
    peekDefaultMode(): string | undefined {
      try {
        const raw = readConfigFileRaw(profileDir)
        if (raw === null || raw.trim().length === 0) return undefined
        const parsed = JSON.parse(raw) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
        const dm = (parsed as Record<string, unknown>)['defaultMode']
        // 诊断链需要原始事实：归一与有效/无效三态判定统一交给 resolvePriority。
        return typeof dm === 'string' && dm.trim().length > 0 ? dm : undefined
      } catch {
        // 破损文件的自愈归 readDefaultMode；这里只回答「显式配置过没有」
        return undefined
      }
    },
    writeDefaultMode(mode: string): RuntimeMode | null {
      const normalized = normalizeMode(mode)
      if (normalized === null) return null
      const written = writeDiskConfig({ defaultMode: normalized }, profileDir, logger)
      return written === null ? null : written.defaultMode
    },
    readDisabled(): string[] {
      return readDiskConfig(profileDir, logger).disabledSkills
    },
    writeDisabled(skills: string[]): void {
      writeDiskConfig({ disabledSkills: skills }, profileDir, logger)
    },
    reset(): void {
      resetDiskConfig(profileDir, logger)
    },
  }
}
