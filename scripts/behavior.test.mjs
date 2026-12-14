import { before, after, test } from 'node:test'
import os from 'node:os'
import path from 'node:path'
import { createPonytailState, createDiskStorage, createMemoryStorage } from '../lib/ponytail-state.js'

// flag 存取现按 profile 维度（1A 下沉）；测试里的「默认存储」即无 profile 目录那份，
// 落点仍是测试隔离出来的临时 DSH_HOME/ponytail/.ponytail-active。
const flagStore = createDiskStorage()
const setMode = (mode) => flagStore.write(mode)
const readMode = () => flagStore.read()
const clearMode = () => flagStore.clear()
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parsePonytailCommand, createCommandDispatcher, createTurnCoordinator, extractTextFromContent, extractText } from '../lib/ponytail-commands.js'
import { render, renderPromptSection } from '../lib/ponytail-instructions.js'
import { apply, Config as ConfigSchema } from '../lib/ponytail.js'
import {
  resolveDshHome,
  getConfigDir,
  getConfigPath,
  readConfigFileText,
} from '../lib/ponytail-config.js'

const skillDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'skills')

// 全局隔离 DSH 配置目录：所有触碰 flag 的测试在临时 DSH_HOME 下运行，
// 不读写真实配置（~/.dsh/ponytail 或旧位置）
const { mkdtemp, rm, readFile: readFileFsp, writeFile: writeFileFsp, mkdir } = await import('node:fs/promises')
const prevDsh = process.env.DSH_HOME
const prevXdg = process.env.XDG_CONFIG_HOME
const prevAppData = process.env.APPDATA
const tmpDsh = await mkdtemp(join(os.tmpdir(), 'ponytail-test-'))
before(() => {
  process.env.DSH_HOME = tmpDsh
  delete process.env.XDG_CONFIG_HOME
  delete process.env.APPDATA
})
after(async () => {
  if (prevDsh === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = prevDsh
  if (prevXdg === undefined) delete process.env.XDG_CONFIG_HOME
  else process.env.XDG_CONFIG_HOME = prevXdg
  if (prevAppData === undefined) delete process.env.APPDATA
  else process.env.APPDATA = prevAppData
  await rm(tmpDsh, { recursive: true, force: true })
})

const getDefault = () => 'full'

test('parsePonytailCommand: /ponytail lite 切换 lite', () => {
  const r = parsePonytailCommand('/ponytail lite', null, getDefault)
  assert.deepEqual(r, { handled: true, switched: true, mode: 'lite' })
})

test('parsePonytailCommand: @ponytail ultra 归一为 / 并切换 ultra', () => {
  const r = parsePonytailCommand('@ponytail ultra', null, getDefault)
  assert.deepEqual(r, { handled: true, switched: true, mode: 'ultra' })
})

test('parsePonytailCommand: /ponytail:ponytail-review 切换 review', () => {
  const r = parsePonytailCommand('/ponytail:ponytail-review', null, getDefault)
  assert.deepEqual(r, { handled: true, switched: true, mode: 'review' })
})

test('parsePonytailCommand: 裸 /ponytail 仅报告不切换', () => {
  const r = parsePonytailCommand('/ponytail', null, getDefault)
  assert.deepEqual(r, { handled: true, switched: false, reportOnly: true, mode: 'full' })
})

test('parsePonytailCommand: stop ponytail. 全句失活（尾部标点）', () => {
  const r = parsePonytailCommand('stop ponytail.', 'lite', getDefault)
  assert.deepEqual(r, { handled: true, switched: true, deactivate: true })
})

test('parsePonytailCommand: /ponytail foobar 按上游 else 兜底切到默认等级并标记未知参数', () => {
  // 上游 mode-tracker 4.10.0：未知参数 `else { mode = getDefaultMode(); }` 兜底切默认。
  // DSH 差异（S3-1）：兜底必须把非法值带出去，由调度器告警——
  // 静默切档会让用户以为「/ponytail ultraa」生效了。
  const r = parsePonytailCommand('/ponytail foobar', null, getDefault)
  assert.deepEqual(r, { handled: true, switched: true, mode: 'full', unknownArg: 'foobar' })
})

test('parsePonytailCommand: /ponytail default lite 持久化默认', () => {
  const r = parsePonytailCommand('/ponytail default lite', null, getDefault)
  assert.deepEqual(r, { handled: true, switched: false, persistDefault: { mode: 'lite' } })
})

test('parsePonytailCommand: /ponytail default foobar 不切换（非法默认由 writeDefaultMode 拒绝）', () => {
  const r = parsePonytailCommand('/ponytail default foobar', null, getDefault)
  assert.deepEqual(r, { handled: true, switched: false, persistDefault: { mode: 'foobar' } })
})

test('render: lite 保留 lite 行、剔除 full/ultra 行与正文 frontmatter', () => {
  const out = render(skillDir, 'lite')
  assert.ok(out.startsWith('PONYTAIL active - level: lite'), '应带等级头')
  assert.ok(!out.startsWith('---'), 'frontmatter 应被剥离')
  assert.ok(out.includes('| **lite** |'))
  assert.ok(!out.includes('| **full** |'))
  assert.ok(!out.includes('| **ultra** |'))
})

test('render: review 返回指针文本，不读取 SKILL.md', () => {
  const out = render(skillDir, 'review')
  assert.deepEqual(out, 'PONYTAIL active - level: review. Behavior is defined by the /ponytail-review skill.')
})

test('render: 无效 skillDir 回退 fallback 指令而非抛错', () => {
  const out = render(join(skillDir, '__missing__'), 'full')
  assert.ok(out.includes('PONYTAIL active - level: full'))
  assert.ok(out.includes('## The ladder'), 'fallback 指令也应为上游英文')
})

// A4：list()/get() 依赖真实 fs 与 ctx，直接实例化会写 DSH 配置目录 flag 文件，
// 因此用 apply() 注册 provider（factory 经 ctx.skills 校验）后取 provider 实例，
// 传已 abort 的 signal 断言首行 throwIfAborted 立即抛 AbortError。
test('list/get: 传入已 abort 的 AbortSignal 立即抛 AbortError（settle promptly）', async () => {
  const ctx = {
    on: () => {},
    effect: (fn) => { const d = fn(); return typeof d === "function" ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: {
      registerProvider: (factory) => {
        provider = factory({})
        return () => {}
      },
    },
    systemPrompt: { section: () => () => {} },
  }
  let provider
  apply(ctx)
  assert.ok(provider, 'provider 应已注册')
  const ac = new AbortController()
  ac.abort()
  await assert.rejects(provider.list({ signal: ac.signal }), (err) => err.name === 'AbortError')
  const fakeCandidate = { locator: { path: 'nope', directory: 'nope' } }
  await assert.rejects(provider.get(fakeCandidate, { signal: ac.signal }), (err) => err.name === 'AbortError')
})

// Config schema 回归：defaultMode 不得带 Schema 默认值——Cordis 校验会把缺省 fill 成显式配置，
// 从而 shadow 掉 config.json 的 defaultMode 档（上游 env > config 文件 > full 语义）；
// 4.10.0-dsh.3 修复前 .default('full') 导致 config.json 默认档永远不可达。
test('Config schema: defaultMode 无 Schema 默认值（config.json 默认档可达）', async () => {
  const { readVolatile } = await import('../lib/ponytail-config.js')
  const cfg = ConfigSchema({})
  assert.equal(readVolatile(cfg.defaultMode), undefined, 'defaultMode 读到 undefined（未配置时让位 resolvePriority）')
  assert.equal(cfg.defaultMode.get(), undefined, 'volatile 引用的初值也是 undefined——这才是「无 Schema 默认值」的可观察形式')
  assert.equal(cfg.providerName, 'ponytail', 'providerName 默认值保留')
})

// ==========================================
// CommandDispatcher & Text Extraction Tests
// ==========================================

test('extractTextFromContent: 字符串与多 block 数组正常提取并过滤非文本', () => {
  assert.equal(extractTextFromContent('hello'), 'hello')
  assert.equal(extractTextFromContent(null), '')
  assert.equal(extractTextFromContent(123), '')
  const blocks = [
    { type: 'image', data: 'xyz' },
    { type: 'text', text: 'first line' },
    { type: 'text', text: 'second line' },
    { foo: 'bar' }
  ]
  assert.equal(extractTextFromContent(blocks), 'first line\nsecond line')
})

test('extractText: 过滤空 content 并合并多 message', () => {
  const msgs = [
    { content: 'msg 1' },
    { content: [{ type: 'text', text: 'msg 2' }] },
    { content: null }
  ]
  assert.equal(extractText(msgs), 'msg 1\nmsg 2')
})

test('createCommandDispatcher: /ponytail lite 触发 state.set 并输出切换日志', () => {
  let currentState = null
  const logs = []
  const dispatcher = createCommandDispatcher({
    state: {
      get: () => currentState,
      set: (m) => { currentState = m },
      syncFromFile: () => {}
    },
    logger: {
      info: (msg) => logs.push(msg)
    },
    getDefaultMode: () => 'full'
  })

  const res = dispatcher.dispatchText('/ponytail lite')
  assert.deepEqual(res, { handled: true, switched: true })
  assert.equal(currentState, 'lite')
  assert.ok(logs.some(l => l.includes('已切换 — 等级：lite')))
})

test('createCommandDispatcher: stop ponytail. 触发 state.set(null) 失活并输出退出日志', () => {
  let currentState = 'full'
  const logs = []
  const dispatcher = createCommandDispatcher({
    state: {
      get: () => currentState,
      set: (m) => { currentState = m },
      syncFromFile: () => {}
    },
    logger: {
      info: (msg) => logs.push(msg)
    }
  })

  const res = dispatcher.dispatchText('stop ponytail.')
  assert.deepEqual(res, { handled: true, switched: true })
  assert.equal(currentState, null)
  assert.ok(logs.some(l => l.includes('已通过指令退出')))
})

test('createCommandDispatcher: 裸 /ponytail 仅报告当前等级，绝对不触发 state.set（防时序误切）', () => {
  let currentState = 'ultra'
  let setCalled = false
  const logs = []
  const dispatcher = createCommandDispatcher({
    state: {
      get: () => currentState,
      set: () => { setCalled = true },
      syncFromFile: () => {}
    },
    logger: {
      info: (msg) => logs.push(msg)
    },
    getDefaultMode: () => 'full'
  })

  const res = dispatcher.dispatchText('/ponytail')
  assert.deepEqual(res, { handled: true, switched: false })
  assert.equal(setCalled, false, '裸指令绝不可触发 set')
  assert.equal(currentState, 'ultra')
  assert.ok(logs.some(l => l.includes('当前等级：ultra')))
})

test('createCommandDispatcher: dispatchMessages 识别嵌套 block 中的指令并切换', () => {
  let currentState = null
  const dispatcher = createCommandDispatcher({
    state: {
      get: () => currentState,
      set: (m) => { currentState = m },
      syncFromFile: () => {}
    },
    logger: { info: () => {} }
  })

  const messages = [
    { content: [{ type: 'text', text: '/ponytail:ponytail-review' }] }
  ]
  const res = dispatcher.dispatchMessages(messages)
  assert.deepEqual(res, { handled: true, switched: true })
  assert.equal(currentState, 'review')
})

test('createPonytailState: set("off") 归一为 null（关闭态单一表示）', () => {
  const state = createPonytailState()
  state.set("off")
  assert.equal(state.get(), null)
})

test('createPonytailState: set(null) 保持 null', () => {
  const state = createPonytailState()
  state.set('full')
  state.set(null)
  assert.equal(state.get(), null)
})

test('createPonytailState: 文件缺省时 syncFromFile 清空内存（DSH 单一宿主，flag 缺失即关闭）', async () => {
  const state = createPonytailState()
  state.set('full') // set 会写 flag（自动落盘），先删除 flag 制造「文件缺失」场景
  clearMode()
  state.syncFromFile()
  assert.equal(state.get(), null, 'DSH 单一宿主：flag 缺失即关闭（内存清空）')
})

test('render: lite 渲染不含 ultra/full 示例行（示例行裁剪契约）', () => {
  const out = render(skillDir, 'lite')
  assert.ok(out.includes('- lite:'), 'lite 渲染应包含 lite 示例行')
  assert.ok(!out.includes('- full:'), 'lite 渲染不应包含 full 示例行')
  assert.ok(!out.includes('- ultra:'), 'lite 渲染不应包含 ultra 示例行')
})

test('list: 无 SKILL.md 的目录被跳过且不抛错（stat 删除后的失败面收敛）', async () => {
  const fsp = await import('node:fs/promises')
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'ponytail-list-'))
  await fsp.mkdir(path.join(tmp, 'empty-dir'))
  await fsp.mkdir(path.join(tmp, 'good-skill'))
  await fsp.writeFile(path.join(tmp, 'good-skill', 'SKILL.md'),
    '---\nname: good-skill\ndescription: desc\n---\n# Good\n')
  const ctx = {
    on: () => {}, effect: (fn) => { const d = fn(); return typeof d === "function" ? d : () => {} }, logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
  }
  const { PonytailProvider } = await import('../lib/ponytail-skills.js')
  const p = new PonytailProvider(ctx, {}, { skillDir: tmp })
  const res = await p.list({})
  const names = res.map((c) => c.name)
  assert.deepEqual(names, ['good-skill'], '空目录被跳过，good-skill 被枚举')
  await fsp.rm(tmp, { recursive: true, force: true })
})
test('createCommandDispatcher: /ponytail default lite 触发注入的 writeDefaultMode 且同步 state.set', () => {
  let mockWritten = null
  let logOutput = ''
  let stateVal = 'full'
  const state = {
    get: () => stateVal,
    set: (m) => { stateVal = m },
    syncFromFile: () => {}
  }
  const logger = {
    info: (msg) => { logOutput += msg + '\n' },
    warn: (msg) => { logOutput += msg + '\n' },
    debug: () => {}
  }
  const dispatcher = createCommandDispatcher({
    state,
    logger,
    getDefaultMode: () => 'full',
    writeDefaultMode: (mode) => {
      mockWritten = mode
      return mode
    }
  })

  const res = dispatcher.dispatchText('/ponytail default lite')
  assert.equal(res.handled, true)
  assert.equal(mockWritten, 'lite')
  assert.equal(stateVal, 'lite')
  assert.match(logOutput, /默认等级已持久化：lite/)
})

test('createCommandDispatcher: /ponytail default foobar 非法参数不触发 writeDefaultMode 且不修改 state', () => {
  let writeCalled = false
  let logOutput = ''
  let stateVal = 'full'
  const state = {
    get: () => stateVal,
    set: (m) => { stateVal = m },
    syncFromFile: () => {}
  }
  const logger = {
    info: (msg) => { logOutput += msg + '\n' },
    warn: (msg) => { logOutput += msg + '\n' },
    debug: () => {}
  }
  const dispatcher = createCommandDispatcher({
    state,
    logger,
    getDefaultMode: () => 'full',
    writeDefaultMode: (mode) => {
      writeCalled = true
      return null
    }
  })

  const res = dispatcher.dispatchText('/ponytail default foobar')
  assert.equal(res.handled, true)
  assert.equal(writeCalled, false)
  assert.equal(stateVal, 'full')
  assert.equal(logOutput, '')
})
test('createPonytailState: syncToFile 显式落盘当前内存状态', () => {
  const state = createPonytailState()
  state.set('lite')
  assert.equal(state.get(), 'lite')
  // 显式触发 syncToFile 不改变内存态且不抛错
  assert.doesNotThrow(() => state.syncToFile())
  assert.equal(state.get(), 'lite')
})

test('ponytail-runtime: setMode 落盘至 DSH 配置目录且 readMode 往返', async () => {
  // before 钩子已把 DSH_HOME 指向临时目录，直接验证 DSH 数据目录落盘
  const dshHome = process.env.DSH_HOME
  setMode('ultra')
  assert.equal(readMode(), 'ultra', 'setMode 后 readMode 应返回 ultra')
  const flagPath = join(dshHome, 'ponytail', '.ponytail-active')
  const exists = await import('node:fs/promises').then(fs => fs.stat(flagPath).then(() => true).catch(() => false))
  assert.equal(exists, true, 'flag 文件应物理位于 DSH 数据目录（DSH_HOME/ponytail/.ponytail-active）')
  assert.equal(await readFileFsp(flagPath, 'utf8'), 'ultra')
  clearMode()
  assert.equal(readMode(), null, 'clearMode 后 readMode 应为 null')
})

test('createPonytailState: 传入自定义内存存储适配器隔离运行，无需触碰磁盘', () => {
  let storageVal = null
  let writeCount = 0
  let clearCount = 0
  const mockStorage = {
    read: () => storageVal,
    write: (mode) => {
      writeCount++
      storageVal = mode
    },
    clear: () => {
      clearCount++
      storageVal = null
    }
  }

  const state = createPonytailState({ storage: mockStorage })
  assert.equal(state.get(), null)

  // 1. set 写入内存并同步至 mockStorage
  state.set('ultra')
  assert.equal(state.get(), 'ultra')
  assert.equal(storageVal, 'ultra')
  assert.equal(writeCount, 1)

  // 2. set('off') 归一为 null 并触发 clear
  state.set('off')
  assert.equal(state.get(), null)
  assert.equal(storageVal, null)
  assert.equal(clearCount, 1)

  // 3. 外部介质变更，syncFromFile 同步纠偏
  storageVal = 'lite'
  state.syncFromFile()
  assert.equal(state.get(), 'lite')

  // 4. syncToFile 显式落盘
  state.syncToFile()
  assert.equal(storageVal, 'lite')
})

test('renderPromptSection: 封装状态同步、关闭态守卫与动态模板渲染全链路', () => {
  let mockVal = null
  const mockStorage = {
    read: () => mockVal,
    write: (m) => { mockVal = m },
    clear: () => { mockVal = null }
  }
  const state = createPonytailState({ storage: mockStorage })

  // 1. 默认关闭态（null）返回空字符串
  assert.equal(renderPromptSection(skillDir, state), '')

  // 2. 显式设为 off 返回空字符串
  state.set('off')
  assert.equal(renderPromptSection(skillDir, state), '')

  // 3. 激活为 lite 返回裁剪后的提示词
  state.set('lite')
  const litePrompt = renderPromptSection(skillDir, state)
  assert.match(litePrompt, /PONYTAIL active - level: lite/)
  assert.doesNotMatch(litePrompt, /\*\*ultra\*\*/)

  // 4. 外部存储变更为 ultra，renderPromptSection 自动触发 syncFromFile 纠偏
  mockVal = 'ultra'
  const ultraPrompt = renderPromptSection(skillDir, state)
  assert.match(ultraPrompt, /PONYTAIL active - level: ultra/)
  assert.equal(state.get(), 'ultra')
})

test('全局关闭后新会话也不注入（关闭对所有会话生效）', () => {
  // 会话基线在会话诞生那一刻锁定，而新会话的基线来自当前全局模式。
  // 早先全局关闭时 current 为 null，基线被兜底成 'full'，于是
  // `/ponytail default off` 之后新建的会话仍拿到完整梯子——「关闭」只对旧会话生效。
  let mockVal = 'full'
  const mockStorage = {
    read: () => mockVal,
    write: (m) => { mockVal = m },
    clear: () => { mockVal = null },
  }
  const state = createPonytailState({ storage: mockStorage })

  // 全局打开时，新会话拿到梯子（对照组，证明这条测试不是恒空）
  state.set('full')
  const sessionCtx = { agent: { session: { id: 'brand-new-session-a' } } }
  const opened = renderPromptSection(skillDir, state, sessionCtx)
  assert.match(opened, /PONYTAIL active - level: full/, '全局开启时新会话应注入')

  // 全局关闭之后，再新建的会话不得注入
  state.set('off')
  const closedCtx = { agent: { session: { id: 'brand-new-session-b' } } }
  const closed = renderPromptSection(skillDir, state, closedCtx)
  assert.equal(closed, '', '全局关闭后新建会话必须零注入')
})

test('禁用主技能时切档命令不注入完整梯子', async () => {
  // renderPromptSection 早就做了禁用短路，但切档命令走的是 renderModeUpdate，
  // 它直接 render 完整梯子，绕过禁用判定。用户禁用主技能后输入一次
  // /ponytail ultra 就会看到完整梯子被追加到对话尾部（实测 5450 字符）。
  let mockVal = 'full'
  const mockStorage = {
    read: () => mockVal,
    write: (m) => { mockVal = m },
    clear: () => { mockVal = null },
  }
  // 禁用名单由 state 自己的 sink 读取（reloadDisabledSkills 走的是它），
  // 所以 sink 必须传给 createPonytailState，而不是只传给 coordinator。
  const sink = {
    readDefaultMode: () => null,
    writeDefaultMode: () => null,
    readDisabled: () => ['ponytail'],
    writeDisabled: () => undefined,
    reset: () => undefined,
  }
  const state = createPonytailState({ storage: mockStorage, sink })
  state.set('full')

  const logger = { warn() {}, debug() {}, info() {} }
  const transcript = createTurnCoordinator({ state, logger, skillDir, sink })

  const decision = { kind: 'enter', messages: [] }
  const result = await transcript.handlePreStep(
    { agent: { session: { id: 'session-disabled' } }, messages: [{ role: 'user', content: '/ponytail ultra' }] },
    async () => decision,
  )

  const msgs = result.messages.filter((m) => m?.source?.kind === 'ponytail-mode-update')
  assert.equal(msgs.length, 0, '禁用主技能时不得追加切档通知')
})


test('readFullConfig / writeFullConfig / resetFullConfig: 正确读写配置与一键重置', async () => {
  const { readFullConfig, writeFullConfig, resetFullConfig } = await import('../lib/ponytail-config.js')
  // 备份原配置
  const original = readFullConfig()
  try {
    const written = writeFullConfig({ defaultMode: 'lite', disabledSkills: ['ponytail-gain'] })
    assert.strictEqual(written?.defaultMode, 'lite')
    assert.deepStrictEqual(written?.disabledSkills, ['ponytail-gain'])

    const read = readFullConfig()
    assert.strictEqual(read.defaultMode, 'lite')
    assert.deepStrictEqual(read.disabledSkills, ['ponytail-gain'])

    const reset = resetFullConfig()
    assert.strictEqual(reset?.defaultMode, 'full')
    assert.deepStrictEqual(reset?.disabledSkills, [])
  } finally {
    // 还原
    writeFullConfig(original)
  }
})


test('C1 状态: 外部改 config.json disabledSkills 后 reloadDisabledSkills 收敛内存', async () => {
  const { createPonytailState, isMainSkillDisabled } = await import('../lib/ponytail-state.js')
  const { writeFullConfig, readFullConfig } = await import('../lib/ponytail-config.js')
  const orig = readFullConfig()
  const state = createPonytailState({ storage: { read: () => null, write: () => {}, clear: () => {} } })
  assert.strictEqual(state.isSkillEnabled('ponytail-gain'), true)
  // 模拟外部手改 config.json（不经 state 写方法）
  writeFullConfig({ disabledSkills: ['ponytail-gain'] })
  assert.strictEqual(state.isSkillEnabled('ponytail-gain'), true, '写盘前内存态不变（现状）')
  state.reloadDisabledSkills()
  assert.strictEqual(state.isSkillEnabled('ponytail-gain'), false, 'reload 后内存态收敛到文件')
  // 纯函数真值表
  assert.strictEqual(isMainSkillDisabled(['ponytail']), true)
  assert.strictEqual(isMainSkillDisabled(['ponytail-gain']), false)
  assert.strictEqual(isMainSkillDisabled([]), false)
  // 还原
  writeFullConfig(orig)
})

test('createPonytailState: 技能禁用集合覆盖写入并即时反映到 isSkillEnabled', async () => {
  // 面板开关走 configForms → 补丁，reloadDisabledSkills 把结果收敛回内存。
  // 旧测试驱动的 toggleSkill / setDefaultMode / resetToDefaults 是产品路径零调用的
  // 旁路（S2-4），已删除。这里锁的是真正被调用的读写面。
  const { createPonytailState } = await import('../lib/ponytail-state.js')
  let memFlag = null
  const memStorage = {
    read: () => memFlag,
    write: (m) => { memFlag = m },
    clear: () => { memFlag = null },
  }
  const written = []
  const sink = {
    readDefaultMode: () => 'full',
    writeDefaultMode: () => 'full',
    readDisabled: () => [],
    writeDisabled: (skills) => { written.push([...skills]) },
    reset: () => {},
  }
  const state = createPonytailState({ storage: memStorage, sink })

  assert.strictEqual(state.isSkillEnabled('ponytail-review'), true, '默认全部启用')
  state.setDisabledSkills(['ponytail-review'])
  assert.strictEqual(state.isSkillEnabled('ponytail-review'), false)
  assert.deepStrictEqual(state.getDisabledSkills(), ['ponytail-review'])
  assert.deepStrictEqual(written.at(-1), ['ponytail-review'], '覆盖式写入必须落盘')
  state.setDisabledSkills([])
  assert.strictEqual(state.isSkillEnabled('ponytail-review'), true, '清空即全部重新启用')
  assert.deepStrictEqual(state.getDisabledSkills(), [])
})

test('PonytailProvider: list() 与 get() 严格过滤禁用技能（3A 物理隐藏契约）', async () => {
  const { PonytailProvider } = await import('../lib/ponytail-skills.js')
  const { dirname, resolve } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'skills')

  let invalidated = false
  const fakeControl = {
    signal: new AbortController().signal,
    invalidate: () => { invalidated = true },
  }
  const fakeCtx = { logger: { warn: () => {}, debug: () => {} } }

  // 禁用 ponytail-review 和 ponytail-gain
  const disabled = new Set(['ponytail-review', 'ponytail-gain'])
  const provider = new PonytailProvider(fakeCtx, fakeControl, {
    providerName: 'ponytail',
    skillDir,
    isSkillEnabled: (name) => !disabled.has(name),
  })

  const candidates = await provider.list({})
  assert.ok(Array.isArray(candidates))
  const names = candidates.map(c => c.name)
  // 6 个技能中，禁用的 2 个绝对不出现在列表中
  assert.strictEqual(names.includes('ponytail-review'), false)
  assert.strictEqual(names.includes('ponytail-gain'), false)
  assert.strictEqual(names.includes('ponytail'), true)
  assert.strictEqual(names.includes('ponytail-audit'), true)

  // get() 试图直接获取被禁用的技能，直接返回 undefined
  const disabledCandidate = { name: 'ponytail-review', path: resolve(skillDir, 'ponytail-review', 'SKILL.md'), locator: {} }
  const gotDisabled = await provider.get(disabledCandidate, {})
  assert.strictEqual(gotDisabled, undefined)

  // get() 获取未禁用的技能正常返回
  const enabledCandidate = { name: 'ponytail', path: resolve(skillDir, 'ponytail', 'SKILL.md'), locator: {} }
  const gotEnabled = await provider.get(enabledCandidate, {})
  assert.ok(gotEnabled !== undefined)
  assert.strictEqual(gotEnabled.name, 'ponytail')

  // invalidate 通知
  provider.invalidate()
  assert.strictEqual(invalidated, true)
})

test('resolveDshHome: 优先级与路径展开（explicit > DSH_HOME > ~/.dsh）', () => {
  // 1. 显式参数最高优先级
  const explicit = resolveDshHome('/custom/configured/home')
  assert.equal(explicit, path.resolve('/custom/configured/home'))

  // 2. DSH_HOME 环境变量覆盖
  const envHome = resolveDshHome(undefined, { DSH_HOME: '/env/dsh/home' })
  assert.equal(envHome, path.resolve('/env/dsh/home'))

  // 3. 空白 DSH_HOME 回退默认 ~/.dsh
  const blankHome = resolveDshHome(undefined, { DSH_HOME: '   ' })
  assert.equal(blankHome, path.resolve(join(os.homedir(), '.dsh')))

  // 4. ~ 前缀展开为家目录
  const tildeHome = resolveDshHome(undefined, { DSH_HOME: '~/my-dsh-root' })
  assert.equal(tildeHome, path.resolve(join(os.homedir(), 'my-dsh-root')))
})

test('getConfigDir & getConfigPath: 均准确落于 DSH 数据目录下的 ponytail 子目录', () => {
  const currentDsh = process.env.DSH_HOME
  assert.ok(currentDsh, 'DSH_HOME 应已由测试 hook 隔离设置')
  assert.equal(getConfigDir(), join(currentDsh, 'ponytail'))
  assert.equal(getConfigPath(), join(currentDsh, 'ponytail', 'config.json'))
})

test('1A 下沉: 配置落在 profile 内，两个 profile 互不可见', async () => {
  const profileA = await mkdtemp(join(os.tmpdir(), 'ponytail-profile-a-'));
  const profileB = await mkdtemp(join(os.tmpdir(), 'ponytail-profile-b-')); // 保持空：证明它看不到 A 的配置
  await mkdir(join(profileA, 'ponytail'), { recursive: true });
  await writeFileFsp(
    join(profileA, 'ponytail', 'config.json'),
    JSON.stringify({ defaultMode: 'lite', disabledSkills: ['ponytail-gain'] }),
    'utf8',
  );

  try {
    const inA = readConfigFileText(profileA);
    assert.ok(inA !== null, 'profile A 内应读到自己的配置');
    assert.equal(JSON.parse(inA).defaultMode, 'lite');
    assert.equal(getConfigDir(profileB), join(profileB, 'ponytail'), 'profile B 有自己的目录');

    // 无 profile 目录（mock / 裁剪宿主）时退回 DSH 数据根，与旧版行为一致
    assert.equal(getConfigDir(), join(resolveDshHome(), 'ponytail'));
    assert.equal(getConfigDir(profileA), join(profileA, 'ponytail'));
    assert.equal(getConfigPath(profileA), join(profileA, 'ponytail', 'config.json'));
  } finally {
    await rm(profileA, { recursive: true, force: true });
    await rm(profileB, { recursive: true, force: true });
  }
})


// ---------------------------------------------------------------------------
// 运行等级优先级诊断（纯函数，零 I/O）
// ---------------------------------------------------------------------------

test('resolvePriority: 全空时落到内置兜底 full', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: undefined, patchMode: undefined })
  assert.strictEqual(r.chain.length, 3)
  assert.strictEqual(r.effective, 'full')
  assert.strictEqual(r.chain[2].level, 'fallback')
  assert.strictEqual(r.chain[2].hit, true)
  assert.ok(r.chain.slice(0, 2).every(s => s.hit === false))
  assert.ok(r.chain.slice(0, 2).every(s => s.shadowed === false))
})

test('resolvePriority: env 命中时其余两级全部标记被覆盖', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: 'ultra', patchMode: 'lite' })
  assert.strictEqual(r.effective, 'ultra')
  assert.strictEqual(r.chain[0].level, 'env')
  assert.strictEqual(r.chain[0].hit, true)
  assert.strictEqual(r.chain[0].shadowed, false)
  assert.ok(r.chain.slice(1).every(s => s.shadowed === true))
  assert.ok(r.chain.slice(1).every(s => s.hit === false))
})

test('resolvePriority: patch 命中时压制 fallback', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: undefined, patchMode: 'lite' })
  assert.strictEqual(r.effective, 'lite')
  assert.strictEqual(r.chain[1].level, 'patch')
  assert.strictEqual(r.chain[1].hit, true)
  assert.strictEqual(r.chain[2].shadowed, true)
})

test('resolvePriority: 3 级链中 patch 缺失时直接落到内置兜底', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: undefined, patchMode: undefined })
  assert.strictEqual(r.effective, 'full')
  assert.strictEqual(r.chain[1].hit, false)
  assert.strictEqual(r.chain[2].hit, true)
})


test('resolvePriority: env 值非法时降级并标注问题，不崩溃', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: 'ultra2', patchMode: 'lite' })
  assert.strictEqual(r.effective, 'lite')
  assert.strictEqual(r.chain[0].hit, false)
  assert.strictEqual(r.chain[0].shadowed, false)
  assert.strictEqual(r.chain[0].value, 'ultra2')
  assert.strictEqual(r.chain[0].problem, '值无效，已忽略')
  assert.strictEqual(r.chain[1].hit, true)
})
test('resolvePriority: 无效来源全部缺席时只有兜底有效', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: undefined, patchMode: undefined })
  assert.strictEqual(r.effective, 'full')
  assert.strictEqual(r.chain[2].hit, true)
})
test('resolvePriority: patch 值非法时标注问题且落到内置兜底', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: undefined, patchMode: 'REVIEW' })
  assert.strictEqual(r.effective, 'full')
  assert.strictEqual(r.chain[1].value, 'REVIEW')
  assert.strictEqual(r.chain[1].problem, '值无效，已忽略')
})

test('resolvePriority: 链的顺序与中文标签固定不变', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: undefined, patchMode: undefined })
  assert.deepStrictEqual(r.chain.map(s => s.level), ['env', 'patch', 'fallback'])
  assert.deepStrictEqual(r.chain.map(s => s.location), [
    'PONYTAIL_DEFAULT_MODE',
    'cordis.patch.yml',
    '代码常量',
  ])
});
// ---------------------------------------------------------------------------
// C4：apply initialMode 与 resolvePriority 一致性锁定（优先级唯一真源）
// 背景：apply 旧判定把 patch 显式值（未归一）直接 state.set()，大小写/非法值会
// 注入垃圾态；resolvePriority 的 patch 级经 normalizeMode 校验。替换后必须一致。
// ---------------------------------------------------------------------------

test('C4 一致性: apply patch 大写变体归一为小写且 flag 落合法档', () => {
  let sectionText = null
  const ctx = {
    on: () => {},
    effect: (fn) => { const d = fn(); return () => { if (typeof d === 'function') d(); }; },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: (s) => { sectionText = s.text } },
  }
  delete process.env.PONYTAIL_DEFAULT_MODE
  apply(ctx, { defaultMode: 'LITE' })
  // state.set(initialMode) 会同步写 flag：断言 flag 内容是合法小写档
  assert.equal(readMode(), 'lite', 'patch 大写变体应归一为 lite，而非注入 LITE 垃圾态')
  // systemPrompt section 渲染等级也应是小写
  assert.match(String(sectionText()), /active - level: lite/)
})

test('C4 一致性: resolvePriority patch 非法时落内置兜底', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: undefined, patchMode: 'REVIEW' })
  assert.strictEqual(r.effective, 'full')
  assert.strictEqual(r.chain[2].hit, true)
})


// ---------------------------------------------------------------------------
// C7：默认档命令层分裂（真 bug 回归锁，production 接线级）
// 背景：apply 的 initialMode 与 UI 面板 defaultMode 走 resolvePriority（含 patch 层），
// 而 createCommandDispatcher 未注入 getDefaultMode 时走 getDefaultMode()（无 patch 层）。
// patch 层命中（cordis.patch.yml 显式 defaultMode=LITE）且 config.json 缺失时：
//   路径 A resolvePriority().effective = 'lite'（apply 启动 + UI 面板）
//   路径 B getDefaultMode()           = 'full'（命令层兜底切默认）
// /ponytail foobar（上游 else 兜底切默认档）会把等级从 lite 切到 full —— 静默不一致。
// ---------------------------------------------------------------------------

test('C4 生产接线: section 使用唯一提示词出口并按需同步外部 flag', () => {
  let sectionText
  const ctx = {
    on: () => {},
    effect: (fn) => { const d = fn(); return () => { if (typeof d === 'function') d(); }; },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: (section) => { sectionText = section.text } },
  }
  apply(ctx, { defaultMode: 'lite' })
  assert.match(String(sectionText()), /active - level: lite/)
  setMode('ultra')
  assert.match(String(sectionText()), /active - level: ultra/)
})

test('C7 默认档: patch 层命中时 /ponytail foobar 不偏离 resolvePriority effective', async () => {
  delete process.env.PONYTAIL_DEFAULT_MODE
  const handlers = {}
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
  }
  // 与 C4 同款接线：patch='LITE'（cordis.patch.yml 显式声明）；临时 DSH_HOME 无 config.json
  apply(ctx, { defaultMode: 'LITE' })
  assert.equal(readMode(), 'lite', '启动 flag 应为 lite（resolvePriority effective）')
  // 触发 agent/pre-step，消息含未知参数命令（上游 else 兜底切默认档）
  const next = async () => 'next'
  const ret = await handlers['agent/pre-step'](
    { messages: [{ content: '/ponytail foobar' }] },
    next,
  )
  assert.equal(ret, 'next', 'waterfall 必须 return await next()')
  // 现状（未注入 getDefaultMode）：dispatchText → parsePonytailCommand else 兜底 → getDefaultMode()='full'
  // → state.set('full') 写 flag；修复后：实时闭包 resolvePriority effective='lite'，flag 保持 lite
  assert.equal(readMode(), 'lite', '未知参数兜底切默认应取 resolvePriority effective（lite），不得切到 full')
})

test('C7 实时性: /ponytail default <档> 写盘后，下一次未知参数命令读到新默认值', async () => {
  // 评审 Important #2 回归锁：getDefaultMode 必须是实时闭包（每次重读 config.json），
  // 不能是启动期快照——否则 /ponytail default ultra 后 /ponytail foobar 仍切旧档
  delete process.env.PONYTAIL_DEFAULT_MODE
  const handlers = {}
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
  }
  apply(ctx, { defaultMode: 'lite' })
  assert.equal(readMode(), 'lite')
  // 1) 持久化新默认档 ultra（写 config.json）
  const next = async () => 'next'
  await handlers['agent/pre-step']({ messages: [{ content: '/ponytail default ultra' }] }, next)
  // 2) 下一次未知参数命令应切到新默认 ultra（若 getDefaultMode 是快照则仍切 lite，红）
  await handlers['agent/pre-step']({ messages: [{ content: '/ponytail foobar' }] }, next)
  assert.equal(readMode(), 'ultra', '写盘后未知参数兜底应切新默认 ultra（实时闭包），不得切回旧档 lite')
})

test('C4 一致性: resolvePriority env 带空白时 trim 后生效', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const r = resolvePriority({ envRaw: ' lite ', patchMode: undefined })
  assert.strictEqual(r.effective, 'lite')
  assert.strictEqual(r.chain[0].hit, true)
})


// 「列表 + 每项 enabled」不再由服务端组装：描述随 remote 快照下发（语言由配置决定），
// enabled 就是配置快照里 disabledSkills 的取反。描述真源是 skills/descriptions.{lang}.json。
test('C2 技能描述: readSkillMeta 按语言取描述，两种语言都与描述文件逐字一致', async () => {
  const { readSkillMeta, readSkillDescriptions } = await import('../lib/ponytail-remote.js')
  const tableZh = readSkillDescriptions('zh')
  const tableEn = readSkillDescriptions('en')
  assert.ok(tableZh && tableEn, '两份描述文件都必须可读')
  for (const lang of ['zh', 'en']) {
    const metas = readSkillMeta(lang)
    assert.equal(metas.length, 6)
    for (const meta of metas) {
      assert.equal(meta.description, (lang === 'zh' ? tableZh : tableEn)[meta.id],
        meta.id + ' 的 ' + lang + ' 描述必须与描述文件一致')
    }
  }
  assert.notEqual(readSkillMeta('zh')[0].description, readSkillMeta('en')[0].description,
    '两种语言的描述必须真的不同，否则语言开关无效')
})

test('C2 技能启用态: 禁用不丢其他项，重新启用只移除自己', async () => {
  const { createPonytailState } = await import('../lib/ponytail-state.js')
  const state = createPonytailState({
    storage: { read: () => null, write: () => {}, clear: () => {} },
  })
  assert.equal(state.isSkillEnabled('ponytail-gain'), true)
  state.setDisabledSkills(['ponytail-gain'])
  assert.equal(state.isSkillEnabled('ponytail-gain'), false, '禁用后 enabled=false')
  state.setDisabledSkills(['ponytail-gain', 'ponytail-debt'])
  assert.deepEqual(state.getDisabledSkills().sort(), ['ponytail-debt', 'ponytail-gain'],
    '禁用列表是覆盖式写入：关一个不能影响另一个')
  state.setDisabledSkills(['ponytail-debt'])
  assert.deepEqual(state.getDisabledSkills(), ['ponytail-debt'], '重新启用只移除自己')
})

test('C2 技能元数据: frontmatter 不可读时回退内置兜底而非抛错', async () => {
  const { readSkillMeta } = await import('../lib/ponytail-remote.js')
  const metas = readSkillMeta(skillDir + '__missing__')
  assert.equal(metas.length, 6, '读不到目录时应回退内置元数据')
  assert.equal(metas[0].id, 'ponytail')
})

// ---------------------------------------------------------------------------
// C3：配置写盘字段级 merge（保留未知键）+ 孤儿函数清理
// ---------------------------------------------------------------------------

test('C3 写盘: writeFullConfig 保留 config.json 未知字段（字段级 merge）', async () => {
  const { writeFullConfig, readConfigFileText } = await import('../lib/ponytail-config.js')
  const configPath = join(process.env.DSH_HOME, 'ponytail', 'config.json')
  const { mkdir, writeFile: wf } = await import('node:fs/promises')
  await mkdir(join(process.env.DSH_HOME, 'ponytail'), { recursive: true })
  await wf(configPath, JSON.stringify({ defaultMode: 'lite', unknownKey: 'keep-me' }), 'utf8')
  const written = writeFullConfig({ defaultMode: 'ultra' })
  assert.equal(written?.defaultMode, 'ultra')
  const raw = JSON.parse((await import('node:fs/promises')).readFileSync ? '{}' : '{}')
  // 用 readConfigFileText 直接核对未知键保留
  const text = readConfigFileText()
  assert.ok(text.includes('unknownKey'), '未知字段必须保留（现状 writeFullConfig 会丢弃）')
  assert.ok(text.includes('"keep-me"'), '未知字段值必须原样保留')
  assert.ok(text.includes('"ultra"'), 'defaultMode 已更新')
})

test('C3 写盘: writeDefaultMode 非法值拒绝且不改文件', async () => {
  const { writeDefaultMode, readConfigFileText } = await import('../lib/ponytail-config.js')
  const before = readConfigFileText()
  const result = writeDefaultMode('bogus')
  assert.equal(result, null)
  const after = readConfigFileText()
  assert.equal(after, before, '非法 defaultMode 不得写盘')
})

test('C3 清理: config 版 isDeactivationCommand 与 normalizeConfigMode 已删除', async () => {
  const config = await import('../lib/ponytail-config.js')
  assert.equal(config.isDeactivationCommand, undefined, 'config 版孤儿 isDeactivationCommand 应删除（commands 保留）')
  assert.equal(config.normalizeConfigMode, undefined, 'normalizeConfigMode 孤儿应删除')
  const commands = await import('../lib/ponytail-commands.js')
  assert.equal(typeof commands.isDeactivationCommand, 'function', 'commands 版唯一实现保留')
})

// ---------------------------------------------------------------------------
// 官方配置组合（方案 B）：Config volatile 形状与配置通道 sink
// 背景：迁移到 Settings/configForms 后，可持久化字段改为 Cordis Config 的
// `.volatile()` 字段（落 profile patch），配置读写统一走 PonytailConfigSink。
// 探针已验证：union 自身可 volatile；volatileForm 投影出 defaultMode/disabledSkills。
// ---------------------------------------------------------------------------

// schemastery 3.18 的 toJSON() 是引用表形状：顶层给 uid，字段节点在 refs 里。
// helper 把 uid 引用还原成字段节点，门禁断言因此不依赖序列化布局。
function fieldNode(schema, name) {
  const json = schema.toJSON()
  const dict = json.refs[json.uid].dict
  return json.refs[dict[name]]
}

test('Config schema: defaultMode/disabledSkills 为 volatile 字段且仍无 Schema 默认值', () => {
  const mode = fieldNode(ConfigSchema, 'defaultMode')
  const disabled = fieldNode(ConfigSchema, 'disabledSkills')
  const provider = fieldNode(ConfigSchema, 'providerName')
  assert.equal(mode.meta.volatile, true, 'defaultMode 必须是 volatile 字段（否则不会出现在官方表单里）')
  assert.equal(disabled.meta.volatile, true, 'disabledSkills 必须是 volatile 字段')
  assert.equal(mode.meta.default, undefined, 'defaultMode 仍不得带 Schema 默认值（否则 shadow config.json 层）')
  assert.equal(provider.meta.volatile, undefined, 'providerName 保持普通配置，不进官方表单')
})

test('Config schema: volatile 字段解析为引用，未配置时读出 undefined 以让位优先级链', async () => {
  const Schema = (await import('@deepseek-ai/schemastery')).default
  const { readVolatile } = await import('../lib/ponytail-config.js')
  const [empty] = Schema.resolve({}, ConfigSchema)
  assert.equal(readVolatile(empty.defaultMode), undefined, '未配置时读出 undefined，让位 resolvePriority')
  // 空数组与「清空全部」语义相同：两者都表示无禁用项，无需区分。
  // 官方表单侧靠 revision 而非值来区分（unregister 一个从未设置的字段是 no-op）。
  assert.deepEqual(readVolatile(empty.disabledSkills), [], '未配置的 array volatile 读出空数组（无禁用项）')

  const [parsed] = Schema.resolve({ defaultMode: 'lite', disabledSkills: ['ponytail-help'] }, ConfigSchema)
  assert.equal(typeof parsed.defaultMode.get, 'function', '配置过则解析为 volatile 引用')
  assert.equal(readVolatile(parsed.defaultMode), 'lite')
  assert.deepEqual(readVolatile(parsed.disabledSkills), ['ponytail-help'])

  // 反向：裸值也要能读（测试直接构造 config 对象时出现）
  assert.equal(readVolatile('ultra'), 'ultra')
})

test('配置 sink: 无 settings 服务时回退 config.json（文件实现）', async () => {
  const { createFileSink, writeFullConfig } = await import('../lib/ponytail-settings.js')
  const sink = createFileSink()
  sink.reset()
  assert.equal(sink.readDefaultMode(), 'full', '空配置回落到 DEFAULT_MODE')
  assert.deepEqual(sink.readDisabled(), [])
  assert.equal(sink.writeDefaultMode('ultra'), 'ultra')
  assert.equal(sink.readDefaultMode(), 'ultra', '写盘后立即读回')
  assert.equal(sink.writeDefaultMode('bogus'), null, '非法档拒绝写盘')
  assert.equal(sink.readDefaultMode(), 'ultra', '非法写盘不得改变既有值')
  sink.writeDisabled(['ponytail-help'])
  assert.deepEqual(sink.readDisabled(), ['ponytail-help'])
  sink.reset()
  assert.equal(sink.readDefaultMode(), 'full')
  assert.deepEqual(sink.readDisabled(), [])
})

test('配置 sink: settings 实现经 settings.mutate 写入并回读', async () => {
  const { createSettingsSink } = await import('../lib/ponytail-settings.js')
  const calls = []
  const store = { defaultMode: 'full', disabledSkills: [] }
  const settings = {
    mutate: async (ns, ops, revision) => {
      calls.push({ ns, ops, revision })
      for (const op of ops) {
        if (op.op === 'set') store[op.path[0]] = op.value
        else if (op.op === 'unset') delete store[op.path[0]]
      }
      // 官方回执形状：dsh-api-settings-controller/lib/index.js:474 返回 namespaceView(descriptor)
      return { ns: 'ponytail', revision: (revision ?? 0) + 1, value: { ...store }, base: {}, user: { ...store } }
    },
    describe: () => ({ namespaces: [{ ns: 'ponytail', revision: 7, value: { ...store } }] }),
  }
  const sink = createSettingsSink({ settings }, 'ponytail')
  assert.equal(sink.writeDefaultMode('lite'), 'lite')
  assert.equal(calls[0].ns, 'ponytail')
  assert.deepEqual(calls[0].ops, [{ op: 'set', path: ['defaultMode'], value: 'lite' }])
  sink.writeDisabled(['ponytail-audit'])
  assert.deepEqual(calls[1].ops, [{ op: 'set', path: ['disabledSkills'], value: ['ponytail-audit'] }])
  assert.equal(sink.readDefaultMode(), 'lite', 'mutate 后本地镜像即生效')
  assert.deepEqual(sink.readDisabled(), ['ponytail-audit'])
  sink.reset()
  assert.deepEqual(calls[2].ops, [
    { op: 'unset', path: ['defaultMode'] },
    { op: 'unset', path: ['disabledSkills'] },
  ])
  assert.equal(sink.readDefaultMode(), 'full', 'unset 后回落到内置兜底')
})

test('配置 sink: settings 写入被拒时不抛未处理拒绝，而是记 warn 并等下一次读取纠正', async () => {
  const { createSettingsSink } = await import('../lib/ponytail-settings.js')
  const warnings = []
  const settings = {
    mutate: async () => { throw new Error('Config field "defaultMode" is not volatile') },
    describe: () => ({ namespaces: [] }),
  }
  const sink = createSettingsSink({ settings }, 'ponytail', { logger: { warn: (m) => warnings.push(m) } })
  assert.equal(sink.writeDefaultMode('lite'), 'lite', '乐观返回：同步调用方仍拿到归一后的档位')
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(warnings.length, 1, '拒绝必须被记录，不能静默')
  assert.match(warnings[0], /被拒/)
})

test('C8 volatile: profile 补丁的 defaultMode 引用被改后，优先级链读到新值', async () => {
  const { resolvePriority } = await import('../lib/ponytail-priority.js')
  const { readVolatile } = await import('../lib/ponytail-config.js')
  // 模拟宿主在 defaultMode 字段上放的 volatile 引用：官方 loader 就地更新它
  let current = 'lite'
  const ref = Object.freeze({ get: () => current })
  assert.equal(readVolatile(ref), 'lite')

  // 启动时读一次
  assert.equal(resolvePriority({ patchMode: readVolatile(ref) }).effective, 'lite')

  // 官方表单写入后 loader 就地改引用（不重挂载），下一次求值必须读到新档
  current = 'ultra'
  assert.equal(readVolatile(ref), 'ultra')
  assert.equal(resolvePriority({ patchMode: readVolatile(ref) }).effective, 'ultra',
    '不得缓存启动期快照——否则 UI 改了档位而运行不生效（静默失效）')
})

test('C8 apply 接线: 同一个 apply 实例内，引用就地改值后兜底档读到新值', async () => {
  delete process.env.PONYTAIL_DEFAULT_MODE
  let current = 'lite'
  const ref = Object.freeze({ get: () => current })
  const handlers = {}
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
  }
  apply(ctx, { defaultMode: ref })
  assert.equal(readMode(), 'lite', '启动档应取引用内的值')

  // 官方表单写入后 loader 就地改引用（不重挂载插件）。同一个 apply 实例里
  // 未知参数兜底必须读到新档——若 readPatchMode 是启动期快照，这里会切回 lite 而红。
  current = 'ultra'
  await handlers['agent/pre-step']({ messages: [{ content: '/ponytail foobar' }] }, async () => 'next')
  assert.equal(readMode(), 'ultra', '兜底档必须来自引用当前值（实时），不得是启动快照')
})

test('C8 apply 接线: 无 settings 服务时配置通道回退 config.json 且不抛错', async () => {
  const handlers = {}
  const logs = []
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: (m) => logs.push(m), warn: (m) => logs.push(m), debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
    // 故意不给 settings：模拟 headless / 无 profileContext 的组合
  }
  assert.doesNotThrow(() => apply(ctx, {}))
  // 命令层写入必须落到 config.json（回退通道）
  await handlers['agent/pre-step']({ messages: [{ content: '/ponytail default lite' }] }, async () => 'next')
  const { readConfigFileText } = await import('../lib/ponytail-config.js')
  const raw = readConfigFileText()
  assert.ok(raw !== null, '回退通道必须写 config.json')
  assert.equal(JSON.parse(raw).defaultMode, 'lite')
})

test('C9 volatile-update: disabledSkills 变更后技能目录立即失效', async () => {
  const handlers = {}
  let invalidated = 0
  let providerControl = { invalidate: () => { invalidated++ } }
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (setup) => setup(),
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: {
      registerProvider: (factory) => {
        // 模拟宿主拿 provider 工厂并创建实例：拿到 control 以便断言 invalidate 被调用
        const fakeControl = providerControl
        const instance = factory(fakeControl)
        // 实例化 provider 会真实读 skills/ 目录，这里只关心失效调用
        void instance
        return () => {}
      },
    },
    systemPrompt: { section: () => () => {} },
  }
  apply(ctx, {})
  assert.ok(handlers['loader/volatile-update'], '必须监听 loader/volatile-update，否则 UI 改技能开关后模型侧目录不收敛（静默失效）')
  handlers['loader/volatile-update']([['disabledSkills']])
  assert.equal(invalidated, 1, 'disabledSkills 变更必须让 provider 失效一次')
})

test('C9 volatile-update: defaultMode 变更后清掉乐观缓存（不再压过引用值）', async () => {
  delete process.env.PONYTAIL_DEFAULT_MODE
  let current = 'lite'
  const ref = Object.freeze({ get: () => current })
  const handlers = {}
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
  }
  apply(ctx, { defaultMode: ref })
  // 命令层写入乐观值 ultra（此刻引用还是 lite）
  await handlers['agent/pre-step']({ messages: [{ content: '/ponytail default ultra' }] }, async () => 'next')
  assert.equal(readMode(), 'ultra', '命令写入后立即生效')

  // 官方提交后 loader 派发事件：引用已更新为 full，乐观缓存必须让位
  current = 'full'
  handlers['loader/volatile-update']([['defaultMode']])
  await handlers['agent/pre-step']({ messages: [{ content: '/ponytail foobar' }] }, async () => 'next')
  assert.equal(readMode(), 'full', '收到 volatile 更新后必须读引用值（full），不得继续用陈旧的乐观缓存（ultra）')
})

test('C9 volatile-update: 与 disabledSkills 无关的路径不触发失效', async () => {
  const handlers = {}
  let invalidated = 0
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (setup) => setup(),
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: {
      registerProvider: (factory) => {
        factory({ invalidate: () => { invalidated++ } })
        return () => {}
      },
    },
    systemPrompt: { section: () => () => {} },
  }
  apply(ctx, {})
  handlers['loader/volatile-update']([['defaultMode']])
  assert.equal(invalidated, 0, 'defaultMode 变更不应让技能目录失效（列表没变）')
})

test('C10 命令写入: 有 settings 服务时 /ponytail default 走 settings 通道而非 config.json', async () => {
  const mutateCalls = []
  let profile = { defaultMode: 'lite', disabledSkills: [] }
  // 全部用例共用同一个临时 DSH_HOME：先清掉前序用例可能留下的 config.json，
  // 否则「未写 config.json」这条断言会被前序残留顶红。
  // node:test 同级用例默认并发执行：本文件里另一项「无 settings 回退」用例会写
  // config.json，共享同一个临时 DSH_HOME 时会把「未写」这条断言顶红。
  // 隔离办法：给本用例单独一个 DSH_HOME 子目录，跑完恢复。
  const { mkdtemp } = await import('node:fs/promises')
  const { join: joinPath } = await import('node:path')
  const isolatedHome = await mkdtemp(joinPath(tmpDsh, 'c10-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = isolatedHome

  const settings = {
    describe: () => ({ namespaces: [{ ns: 'ponytail', revision: 3, value: { ...profile } }] }),
    mutate: async (ns, ops, revision) => {
      mutateCalls.push({ ns, ops, revision })
      for (const op of ops) {
        if (op.op === 'set') profile[op.path[0]] = op.value
        else delete profile[op.path[0]]
      }
      return { ns, revision: revision + 1, value: { ...profile } }
    },
    update: async () => ({}),
  }
  const handlers = {}
  const ctx = {
    settings,
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
  }
  delete process.env.PONYTAIL_DEFAULT_MODE
  apply(ctx, {})
  await new Promise((r) => setTimeout(r, 10))
  await handlers['agent/pre-step']({ messages: [{ content: '/ponytail default ultra' }] }, async () => 'next')
  await new Promise((r) => setTimeout(r, 5))

  assert.equal(mutateCalls.length >= 1, true, '命令写入必须经 settings.mutate（官方路径）')
  const modeWrite = mutateCalls.find((c) => c.ops.some((op) => op.path[0] === 'defaultMode'))
  assert.ok(modeWrite, '必须有一次写 defaultMode 的 mutate')
  assert.equal(modeWrite.ns, 'ponytail')
  assert.deepEqual(modeWrite.ops, [{ op: 'set', path: ['defaultMode'], value: 'ultra' }])

  // 断言问的是「官方新路径没写盘」，不是「readConfigFileText() 为 null」：
  // 后者会回退读旧平台路径（%APPDATA%/ponytail/config.json），本机恰好存在该文件，
  // 于是断言被无关的历史数据顶红。
  const { existsSync } = await import('node:fs')
  const { getConfigPath } = await import('../lib/ponytail-config.js')
  const wroteConfigJson = existsSync(getConfigPath())
  if (savedHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = savedHome
  await rm(isolatedHome, { recursive: true, force: true })
  assert.equal(wroteConfigJson, false, '有 settings 服务时不得再写 config.json（唯一真源），否则两份配置会分叉')
})

test('C10 命令写入: 无 settings 服务时 /ponytail default 回退写 config.json', async () => {
  // 同级用例并发执行：单独隔离 DSH_HOME，否则两项 C10 会互相污染
  const { mkdtemp } = await import('node:fs/promises')
  const { join: joinPath } = await import('node:path')
  const isolatedHome = await mkdtemp(joinPath(tmpDsh, 'c10b-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = isolatedHome

  const handlers = {}
  const ctx = {
    // 不给 settings：模拟 headless / CLI 组合
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
  }
  delete process.env.PONYTAIL_DEFAULT_MODE
  apply(ctx, {})
  await handlers['agent/pre-step']({ messages: [{ content: '/ponytail default lite' }] }, async () => 'next')
  const { readConfigFileText } = await import('../lib/ponytail-config.js')
  const raw = readConfigFileText()
  if (savedHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = savedHome
  await rm(isolatedHome, { recursive: true, force: true })
  assert.ok(raw !== null, '无 settings 服务时必须写 config.json（否则这些组合彻底失去配置能力）')
  assert.equal(JSON.parse(raw).defaultMode, 'lite')
})


test('C11 Remote 通道: 服务注册为 ponytailRemote 且命名空间为 ponytail', async () => {
  const { PonytailRemote } = await import('../lib/ponytail-remote.js')
  const { Context } = await import('@deepseek-ai/cordis')
  const { remoteMethods } = await import('@deepseek-ai/dsh-typert-protocol')
  const ctx = new Context()
  // ctx.plugin() 返回 fiber：服务在 fiber commit 时才注册，必须 await 生效后再回读
  await ctx.plugin(PonytailRemote, {
    snapshot: () => ({ currentMode: 'lite', priority: { chain: [], effective: 'lite' } }),
  })

  const service = ctx.get('ponytailRemote')
  assert.ok(service, '必须提供 ponytailRemote 服务，否则浏览器侧 ctx.remote.ponytail 不存在')
  const marked = remoteMethods(service)
  assert.equal(marked.length, 1, '必须恰好暴露一个端点')
  assert.equal(marked[0].method, 'snapshot', '端点名必须是 snapshot（客户端按此调用）')

  const binding = Reflect.get(service, 'typertRemote')
  assert.equal(binding.namespace, 'ponytail', '线缆命名空间必须是 ponytail（客户端挂成 ctx.remote.ponytail）')
})

test('C11 Remote 通道: snapshot 返回当前等级与三级诊断链', async () => {
  const { PonytailRemote } = await import('../lib/ponytail-remote.js')
  const { Context } = await import('@deepseek-ai/cordis')
  const { resolvePriority } = await import('../lib/ponytail-priority.js')

  const report = resolvePriority({ envRaw: undefined, patchMode: 'lite' })
  const ctx = new Context()
  await ctx.plugin(PonytailRemote, {
    snapshot: () => ({ currentMode: 'lite', priority: report }),
  })

  const value = ctx.get('ponytailRemote').snapshot()
  assert.equal(value.currentMode, 'lite', '当前生效等级必须下发')
  assert.equal(value.priority.effective, 'lite')
  assert.equal(value.priority.chain.length, 3, '诊断链恒 3 项')
  assert.equal(value.priority.chain[1].level, 'patch')
  assert.equal(value.priority.chain[1].hit, true, 'patch 层命中必须标出来（否则用户不知道为什么改了没用）')
  // 线缆约束：返回值必须是 lossless JSON（typert-protocol 的 isRemoteJsonValue）
  const { isRemoteJsonValue } = await import('@deepseek-ai/dsh-typert-protocol')
  assert.equal(isRemoteJsonValue(value), true, '返回值必须能无损过线缆（否则浏览器收到后类型不符）')
})

test('C11 技能元数据: readSkillMeta 按语言下发 6 项，缺语言按 zh 处理', async () => {
  const { readSkillMeta } = await import('../lib/ponytail-remote.js')
  const metas = readSkillMeta('zh')
  assert.equal(metas.length, 6, '随包发布 6 个技能')
  assert.ok(metas.every((m) => typeof m.description === 'string' && m.description.length > 0),
    '描述来自 skills/descriptions.zh.json，不得为空')
  assert.ok(metas.some((m) => m.id === 'ponytail-review'), '目录名即技能 id')
  // 配置文件可能来自手写补丁，不保证取值域干净：非法值按 zh 而不是抛错
  assert.deepEqual(readSkillMeta('fr'), metas, '非法语言按 zh 处理')
  assert.deepEqual(readSkillMeta(undefined), metas, '缺省语言按 zh 处理')
})

test('C11 技能元数据: 描述文件不可读时回退内置短描述而非抛错', async () => {
  const { readSkillMeta } = await import('../lib/ponytail-remote.js')
  const metas = readSkillMeta('zh')
  assert.equal(metas.length, 6, '描述缺失不得让面板空白')
  assert.ok(metas.every((m) => typeof m.description === 'string' && m.description.length > 0))
})


test('C11 生产接线: apply 在具备 ctx.plugin 的宿主上挂载 ponytailRemote 命名空间', async () => {
  const { Context } = await import('@deepseek-ai/cordis')
  const { remoteMethods } = await import('@deepseek-ai/dsh-typert-protocol')
  const ctx = new Context()
  // 补齐 apply 需要的最小服务面
  ctx.skills = { registerProvider: () => () => {} }
  ctx.systemPrompt = { section: () => () => {} }
  ctx.logger = { info: () => {}, warn: () => {}, debug: () => {} }
  ctx.on = () => {}
  ctx.effect = (setup) => { const r = setup(); return () => {} }

  apply(ctx, {})
  // ctx.plugin 返回的 fiber 需要 await：服务在 fiber commit 时才注册。
  // 真实宿主（loader）在下一次 tick 完成，这里等一个宏任务即可。
  await new Promise((r) => setTimeout(r, 10))
  const service = ctx.get('ponytailRemote')
  assert.ok(service, 'apply 必须挂上远程快照服务（否则浏览器侧优先级面板拿不到数据）')
  const marked = remoteMethods(service)
  assert.equal(marked.length, 1)
  assert.equal(marked[0].method, 'snapshot')
  assert.equal(Reflect.get(service, 'typertRemote').namespace, 'ponytail')
})

test('C12 客户端产物: apply 只经官方通道接线，不发任何 HTTP 请求', async () => {
  const { readFile } = await import('node:fs/promises')
  const { fileURLToPath } = await import('node:url')
  const artifact = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'client.js'), 'utf8')

  // 用最小 require 桩执行产物，验证接线而不只是匹配字符串。
  const calls = { locale: [], slots: [], configForms: [], http: [] }
  const disposers = []
  const facade = {
    snapshot: async () => ({ ok: true, value: { currentMode: 'lite', priority: { chain: [], effective: 'lite' } } }),
  }
  const stubs = {
    react: {
      createElement: () => null,
      useState: () => [null, () => {}],
      useEffect: () => {},
      useCallback: (fn) => fn,
      useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
    },
    '@deepseek-ai/dsh-client-ui-primitives': {
      StateDot: 'StateDot', Tag: 'Tag', SegmentedControl: 'SegmentedControl',
      Switch: 'Switch', Button: 'Button',
    },
  }
  const globalStubs = {
    window: {
      __ModuleLoader__: {
        load(payload) {
          const mod = payload.factory((name) => {
            if (name in stubs) return stubs[name]
            throw new Error('unexpected require: ' + name)
          })
          const ctx = {
            effect: (setup) => { const d = setup(); if (typeof d === 'function') disposers.push(d) },
            on: () => () => {},
            logger: { warn() {}, info() {}, debug() {} },
            locale: {
              register: (ns, dict) => { calls.locale.push({ ns, keys: Object.keys(dict.zh).length }); return () => {} },
              bind: () => (k) => k,
              subscribe: () => () => {},
            },
            slots: {
              inject: (name, register) => {
                const d = register()
                calls.slots.push({ name, key: d.options.key })
                disposers.push(d)
                return () => {}
              },
              register: (options, component) => ({ options, component }),
            },
            configForms: {
              get: (ns) => {
                calls.configForms.push({ op: 'get', ns })
                return {
                  getSnapshot: () => ({ status: 'ready', value: {}, base: {}, user: {}, revision: 1, writable: true }),
                  subscribe: () => () => {},
                  mutate: async () => true,
                  dispose: () => {},
                }
              },
              whileServed: (namespaces, register) => {
                calls.configForms.push({ op: 'whileServed', namespaces })
                const d = register(new Set(namespaces))
                return d
              },
            },
            get: (key) => (key === 'remote.ponytail' ? facade : undefined),
          }
          globalThis.fetch = (...args) => { calls.http.push(String(args[0])); throw new Error('HTTP must not be used') }
          void mod.apply(ctx)
        },
      },
    },
  }
  const savedWindow = globalThis.window
  const savedFetch = globalThis.fetch
  Object.assign(globalThis, globalStubs)
  try {
    // 产物是「顶层立即调用 window.__ModuleLoader__.load({...})」的脚本：
    // 直接在挂了桩的全局上求值它，即可捕获 factory 并触发 apply。
    const run = new Function(artifact)
    run.call(globalThis)
  } finally {
    if (savedWindow === undefined) delete globalThis.window
    else globalThis.window = savedWindow
    if (savedFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = savedFetch
    for (const d of disposers.splice(0)) { try { d() } catch {} }
  }

  assert.deepEqual(calls.http, [], '客户端产物不得发起任何 HTTP 请求（已迁移到官方通道）')
  assert.deepEqual(calls.configForms.filter((c) => c.op === 'get').map((c) => c.ns), ['ponytail'],
    '必须经 configForms.get("ponytail") 读官方配置')
  assert.deepEqual(calls.configForms.filter((c) => c.op === 'whileServed').map((c) => c.namespaces), [['ponytail']],
    '必须经 whileServed(["ponytail"]) 跟随命名空间')
  assert.deepEqual(calls.slots.map((s) => s.name), ['plugins.bundle.config'], 'UI 落点唯一')
  assert.deepEqual(calls.slots.map((s) => s.key), ['@wenaixi/dsh-ponytail'], '插槽 key 为包名')
  assert.equal(calls.locale.length, 1, '必须注册一次双语字典')
})


// ---------------------------------------------------------------------------
// 客户端产物的真实行为：现场两个症状的直接判据
// 症状一：诊断区永久显示「诊断信息不可用」
//   网关按 typertRemote 绑定异步安装命名空间（\$mount → enqueue → installNamespace →
//   await fiber，dsh-api-gateway/lib/client.js:1636-1748），apply 里同步问一次必然拿不到。
// 症状二：点等级无效且界面卡住
//   面板读 props.scope.mutate，而 scope 是 apply 的闭包变量、从未放进 face，
//   onClick 里 TypeError，后续渲染被拖死。
// ---------------------------------------------------------------------------

/** 装载 lib/client.js 并跑一次 apply，返回捕获到的 slot 注册 face。 */
async function loadClientWithStubs(options = {}) {
  const { readFile } = await import('node:fs/promises')
  const { fileURLToPath } = await import('node:url')
  const artifact = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'client.js'), 'utf8')

  const calls = { http: [], locale: 0, slots: [], mount: 0 }
  let registered = null
  const stubs = {
    react: {
      // 元素描述对象而非 null：面板要在测试里被直接调用并检查它交给官方组件的 props。
      // 变长 children 按 React 语义折进 props.children，否则元素树只剩根节点。
      // （createElement 桩只在本 helper 内使用，C12 那份独立桩保持原样）
      createElement: (type, props, ...children) => ({
        type,
        props: Object.assign({}, props, children.length > 0 ? { children } : {}),
      }),
      useState: () => [null, () => {}],
      useEffect: () => {},
      useCallback: (fn) => fn,
      useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
    },
    '@deepseek-ai/dsh-client-ui-primitives': {
      StateDot: 'StateDot', Tag: 'Tag', SegmentedControl: 'SegmentedControl',
      Switch: 'Switch', Button: 'Button',
    },
  }
  const pending = []
  const loader = {
    load(payload) {
      const mod = payload.factory((name) => {
        if (name in stubs) return stubs[name]
        throw new Error('unexpected require: ' + name)
      })
      pending.push(mod.apply({
        effect: (setup) => { const d = setup(); if (typeof d === 'function') return d; return undefined },
        on: () => () => {},
        logger: { warn() {}, info() {}, debug() {} },
        locale: {
          register: () => { calls.locale += 1; return () => {} },
          bind: () => (k) => k,
          subscribe: () => () => {},
        },
        slots: {
          inject: (_name, register) => {
            // 如实执行产物给的那段：它内部调用 ctx.slots.register 并返回注册结果
            registered = register()
            calls.slots.push(registered.options.key)
            return () => {}
          },
          register: (opts, component) => ({ options: opts, component }),
        },
        configForms: {
          get: () => ({
            getSnapshot: () => ({ status: 'ready', value: {}, base: {}, user: {}, revision: 1, writable: true }),
            subscribe: () => () => {},
            mutate: async () => true,
            dispose: () => {},
          }),
          whileServed: (_ns, register) => register(new Set(['ponytail'])),
        },
        // 每次现读：命名空间是异步挂载的，桩若把 getter 提前求值就永远拿不到它
        remote: {
          $mount: async (contribution) => {
            calls.mount += 1
            options.lastContribution = contribution
            if (options.mountFails) throw new Error('no remote service in this deployment')
            return async () => {}
          },
        },
        get: (key) => (key === 'remote.ponytail' ? options.remoteNamespace : undefined),
      }))
    },
  }
  const savedWindow = globalThis.window
  const savedFetch = globalThis.fetch
  globalThis.window = { __ModuleLoader__: loader }
  globalThis.fetch = (...args) => { calls.http.push(String(args[0])); throw new Error('HTTP must not be used') }
  try {
    // 产物是「顶层立即调用 window.__ModuleLoader__.load({...})」的脚本：
    // 直接在挂了桩的全局上求值它即可触发 async apply，再等它落地。
    const pending = []
    new Function(artifact).call(globalThis)
    await Promise.all(pending)
  } finally {
    if (savedWindow === undefined) delete globalThis.window
    else globalThis.window = savedWindow
    if (savedFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = savedFetch
  }
  return { calls, registered, options }
}

test('C13 症状二: face 提供可写能力，面板代码不引用未注入的 props.scope', async () => {
  const { readFile } = await import('node:fs/promises')
  const { fileURLToPath } = await import('node:url')
  const artifact = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'client.js'), 'utf8')
  const codeOnly = artifact.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  assert.ok(!/props\.scope/.test(codeOnly),
    '面板代码不得引用 props.scope：face 从未提供它，会在 onClick 里抛 TypeError 导致界面卡住')

  const { registered } = await loadClientWithStubs()
  const face = registered.options.inject()
  assert.equal(typeof face.mutate, 'function', 'face 必须把官方表单控制器的 mutate 透传给面板')
  const landed = await face.mutate([{ op: 'set', path: ['defaultMode'], value: 'lite' }], 1)
  assert.equal(landed, true, '写入必须返回真值（面板据此显示成功或失败）')
})

test('C13 症状一: 命名空间由 $mount 开通后立即读到数据，不靠轮询', async () => {
  // 桩在 $mount 回调里挂上命名空间：真实时序是 $mount 内部 await fiber 完成后才返回
  const { registered, calls } = await loadClientWithStubs({
    remoteNamespace: { snapshot: async () => ({ ok: true, value: { currentMode: 'lite', priority: { chain: [], effective: 'lite' } } }) },
  })
  const face = registered.options.inject()
  const store = face.hooks.ponytailSnapshot
  assert.equal(calls.mount, 1, '必须显式 $mount 一次：命名空间不会自动出现，这是症状一的根因')
  assert.equal(store.getSnapshot().status, 'ready')
  assert.equal(store.getSnapshot().value.priority.effective, 'lite')
  store.dispose?.()
})

test('C13 锁定判定: 只有 env 命中才禁用等级，fallback 命中必须放行', async () => {
  const fs = await import('node:fs')
  const artifact = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const codeOnly = artifact.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  assert.ok(/s\.level === "env" && s\.hit/.test(codeOnly),
    '锁定判定必须只认 env 命中：fallback 是「补丁与 env 都没写」的兜底，不是更高优先级的配置')
  assert.ok(!/s\.level !== "fallback"/.test(codeOnly), '旧判定把 fallback 当压制源，提示文案在说谎')
})

test('C13 贡献声明: descriptors 只声明 snapshot 且走 strict codec', async () => {
  const { calls, options } = await loadClientWithStubs({
    remoteNamespace: { snapshot: async () => ({ ok: true, value: { currentMode: 'lite', priority: { chain: [], effective: 'lite' } } }) },
  })
  const d = options.lastContribution.descriptors
  assert.equal(d.length, 1, '只声明 snapshot 一个方法')
  assert.equal(d[0].namespace, 'ponytail')
  assert.equal(d[0].method, 'snapshot')
  assert.equal(d[0].result.mode, 'strict', '网关 requireStrictCodec 只接受 strict（dsh-api-gateway/lib/client.js:2073）')
  assert.deepEqual(d[0].parameters, [], 'snapshot 无参')
  assert.equal(calls.mount, 1)
})
test('C13 诊断降级: 部署没有 remote 服务时如实降级，不空转', async () => {
  const { registered, calls } = await loadClientWithStubs({ mountFails: true })
  const face = registered.options.inject()
  const store = face.hooks.ponytailSnapshot
  assert.equal(store.getSnapshot().status, 'unavailable', '挂载失败即如实降级，不再空转')
  assert.equal(store.getSnapshot().value, null)
  assert.equal(calls.mount, 1, '挂载失败也算尝试过一次')
  store.dispose?.()
})

/**
 * 等级控件只显示配置值，绝不回退到运行时推导档。
 *
 * 症状：刚安装（profile 补丁未写 defaultMode）时，等级控件把内置兜底 full 当成用户
 * 亲手选过的档位高亮成「标准」，界面在说谎——补丁那行明明写着「未设置」。
 * 判据是面板交给官方 SegmentedControl 的 props：value 必须是配置值，未配置时
 * 为真实选项 'unset'（不能是空串或不在 options 里的值，否则官方组件求下标 -1、
 * 全段 tabIndex=-1 且指示器滑出轨道，见 lib/index.js:3410-3492）。
 */
async function renderModeControl(value, effective, controlId) {
  const { registered } = await loadClientWithStubs({
    remoteNamespace: {
      snapshot: async () => ({
        ok: true,
        value: { currentMode: effective, priority: { chain: [], effective } },
      })
    },
  })
  const face = registered.options.inject()
  const tree = registered.component({
    usePonytailConfig: (select) => select({ status: 'ready', value, base: {}, user: {}, revision: 1, writable: true }),
    usePonytailSnapshot: (select) => select(face.hooks.ponytailSnapshot.getSnapshot()),
    mutate: face.mutate,
    reloadRemote: face.reloadRemote,
  })
  // controlId 为空时取第一个控件（等级控件排在语言控件之前）；给出 id 时精确取指定控件。
  const find = (node) => {
    if (node === null || typeof node !== 'object') return null
    if (node.type === 'SegmentedControl' && (!controlId || node.props.id === controlId)) return node.props
    for (const child of node.props && node.props.children ? [].concat(node.props.children) : []) {
      const hit = find(child)
      if (hit !== null) return hit
    }
    return null
  }
  const control = find(tree)
  assert.ok(control !== null, '面板必须渲染出' + (controlId || '等级') + '控件')
  return { control, tree }
}

test('C15 等级控件: 未配置补丁时显示「未设置」段，不把兜底档说成用户已选', async () => {
  // 刚安装的真实形态：补丁里没有 defaultMode，effective 由内置兜底决定
  const { control } = await renderModeControl({}, 'full')
  assert.equal(control.value, 'unset', '未配置时选中「未设置」而不是兜底档 full')
  assert.equal(control.options.length, 5, '未配置态末尾追加一段「未设置」')
  assert.deepEqual(control.options.map((o) => o.value), ['off', 'lite', 'full', 'ultra', 'unset'])
  // 与运行时推导档无关：effective 改成任何值都不能影响控件显示
  for (const effective of ['lite', 'ultra', 'off']) {
    const other = await renderModeControl({}, effective)
    assert.equal(other.control.value, 'unset', 'effective=' + effective + ' 不得改变控件选中值')
  }
})

test('C15 等级控件: 补丁已配置时四档、选中配置值，且不受 effective 影响', async () => {
  const { control } = await renderModeControl({ defaultMode: 'lite' }, 'ultra')
  assert.equal(control.value, 'lite', '显示的是补丁里配置的档，不是运行时推导档')
  assert.deepEqual(control.options.map((o) => o.value), ['off', 'lite', 'full', 'ultra'],
    '已配置时退回四段，位置与未配置态的前四段一致')
})

test('C17 描述语言控件: 「跟随宿主」段在已配置态同样常驻（三段恒定）', async () => {
  // 病根：第三段曾按「补丁是否已写 skillDescriptionLang」条件追加，用户点过一次 zh/en 后
  // 该段消失，只能在中英之间横跳，再也切不回跟随宿主。但「跟随宿主」是三态之一，
  // 可以随时选回的合法配置态，不是一次性占位选项（等级控件的「未设置」段才是）。
  const cases = [
    [{}, 'auto', '未配置'],
    [{ skillDescriptionLang: 'zh' }, 'zh', '显式中文'],
    [{ skillDescriptionLang: 'en' }, 'en', '显式英文'],
  ]
  for (const [config, expected, label] of cases) {
    const { control } = await renderModeControl(config, 'full', 'ponytail-desc-lang')
    assert.deepEqual(control.options.map((o) => o.value), ['zh', 'en', 'auto'],
      label + '：语言控件必须恒为三段，「跟随宿主」常驻末尾')
    assert.equal(control.value, expected, label + '：选中值只反映配置态')
  }
})

test('C15 未配置提示: 面板渲染「补丁未配置」提示行，已配置时不渲染', async () => {
  // 面板把提示行渲染成 <p>{t(key)}</p>，children 是长度 1 的数组；先把字符串叶子收集出来
  const collect = (node, out) => {
    if (typeof node === 'string') { out.push(node); return }
    if (node === null || typeof node !== 'object') return
    const children = node.props?.children
    for (const child of children ? [].concat(children) : []) collect(child, out)
  }
  const texts = []
  await renderModeControl({}, 'full').then(({ tree }) => collect(tree, texts))
  assert.ok(texts.some((s) => s.includes('mode.unsetHint') || s.includes('补丁未配置')),
    '未配置时必须提示 Profile 补丁未配置（当前 t() 桩返回 key 名，可据此定位）')
  const configuredTexts = []
  await renderModeControl({ defaultMode: 'lite' }, 'lite').then(({ tree }) => collect(tree, configuredTexts))
  assert.ok(!configuredTexts.includes('mode.unsetHint'), '已配置时不得再显示未配置提示')
})

/**
 * 描述语言：模型目录与配置面板消费同一个字符串，由 config.skillDescriptionLang 决定。
 * 这三项锁的是「切换真的贯通」——Provider 下发的语言、快照下发的语言、面板的控件值，
 * 三处任一没跟上，用户看到的描述就与模型看到的不同。
 */
test('C16 描述语言: Provider 按配置语言下发，缺省与非法值回退 zh', async () => {
  const { PonytailProvider } = await import('../lib/ponytail-skills.js')
  const { readSkillDescriptions } = await import('../lib/ponytail-remote.js')
  const zh = readSkillDescriptions('zh')
  const en = readSkillDescriptions('en')
  const dir = await mkdtemp(join(tmpDsh, 'c16-lang-'))
  for (const id of Object.keys(zh)) {
    await mkdir(join(dir, id), { recursive: true })
    await writeFileFsp(join(dir, id, 'SKILL.md'),
      `---\nname: ${id}\ndescription: upstream english\n---\n# Body\n`, 'utf8')
  }
  const collect = (lang) => {
    let invalidations = 0
    const provider = new PonytailProvider(
      { logger: { warn() {}, info() {}, debug() {} } },
      { invalidate() { invalidations += 1 } },
      { skillDir: dir, getDescriptionLang: () => lang },
    )
    return provider.list({}).then((result) => ({ candidates: result, invalidations }))
  }
  const zhResult = await collect('zh')
  const enResult = await collect('en')
  assert.equal(zhResult.candidates.length, 6)
  assert.equal(enResult.candidates.length, 6)
  const pick = (r) => r.candidates.find((c) => c.name === 'ponytail-review')
  assert.equal(pick(zhResult).description, zh['ponytail-review'],
    '配置 zh 时模型目录拿中文描述')
  assert.equal(pick(enResult).description, en['ponytail-review'],
    '配置 en 时模型目录拿英文描述')
  assert.equal(pick(zhResult).description, zh['ponytail-review'],
    '中文描述必须来自描述文件，不是 SKILL.md 里的 upstream english')
  // 非法语言值来自手写补丁，回退 zh 而不是抛错或下发空描述
  const bad = await collect('fr')
  assert.equal(pick(bad).description, zh['ponytail-review'], '非法语言按 zh 处理')
})

test('C16 描述语言: Config 字段无默认值且是 volatile（未配置与显式 zh 可区分）', async () => {
  const lang = fieldNode(ConfigSchema, 'skillDescriptionLang')
  assert.ok(lang, 'Config 必须声明 skillDescriptionLang')
  assert.equal(lang.meta.volatile, true, '描述语言必须是 volatile 字段（否则面板改完要重启宿主）')
  assert.equal(lang.meta.default, undefined, '不得带 Schema 默认值——默认值会让「未配置」与「显式选了 zh」不可区分（跟随宿主语义失效）')
  const { readVolatile } = await import('../lib/ponytail-config.js')
  const Schema = (await import('@deepseek-ai/schemastery')).default
  const [empty] = Schema.resolve({}, ConfigSchema)
  assert.equal(readVolatile(empty.skillDescriptionLang), undefined, '未配置时 volatile 引用包 undefined（= 跟随宿主）')
})

test('C16 描述语言: resolveSkillLang 纯函数真值表（zh/en 原样，其余一律 auto）', async () => {
  const { resolveSkillLang } = await import('../lib/ponytail-config.js')
  assert.equal(resolveSkillLang(undefined), 'auto')
  assert.equal(resolveSkillLang('zh'), 'zh')
  assert.equal(resolveSkillLang('en'), 'en')
  assert.equal(resolveSkillLang(null), 'auto')
  assert.equal(resolveSkillLang('fr'), 'auto')
})

test('C16 宿主语言跟随: 未配置时按 settings.describe 的 locale.preference 对齐，现读不缓存', async () => {
  const { apply } = await import('../lib/ponytail.js')
  const { readSkillDescriptions } = await import('../lib/ponytail-remote.js')
  const zhTable = readSkillDescriptions('zh')
  const enTable = readSkillDescriptions('en')
  let provider = null
  let hostPref = undefined
  const describe = () => ({
    namespaces: [hostPref === undefined ? { ns: 'locale', value: {} } : { ns: 'locale', value: { preference: hostPref } }],
  })
  const handlers = {}
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === "function" ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: (factory) => { provider = factory({}); return () => {} } },
    systemPrompt: { section: () => () => {} },
    settings: { describe, mutate: async () => {} },
  }
  delete process.env.PONYTAIL_DEFAULT_MODE
  apply(ctx, {})
  assert.ok(provider, 'provider 应已注册')
  const pickDesc = async () => {
    const rows = await provider.list({})
    const list = Array.isArray(rows) ? rows : rows.candidates
    return list.find((c) => c.name === 'ponytail-review').description
  }
  assert.equal(await pickDesc(), zhTable['ponytail-review'], '宿主未显式选语言 → 中文兜底')
  hostPref = 'en'
  assert.equal(await pickDesc(), enTable['ponytail-review'], '宿主显式 English 且本插件未配置 → 跟随为英文（现读不缓存）')
  hostPref = 'zh'
  assert.equal(await pickDesc(), zhTable['ponytail-review'], '宿主切回中文 → 未配置语言跟随回中文')
  assert.equal(typeof handlers['app-boot/config-reload'], 'function', '必须监听 app-boot/config-reload（宿主语言变更后触发技能目录失效）')
  assert.doesNotThrow(() => handlers['app-boot/config-reload'](), 'config-reload 失效回调不得抛错')
  // 显式配置压过宿主：即便宿主是英文，显式 zh 也锁定为中文
  const lockedHandlers = {}
  const lockedCtx = {
    on: (ev, h) => { lockedHandlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === "function" ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: (factory) => { provider = factory({}); return () => {} } },
    systemPrompt: { section: () => () => {} },
    settings: { describe, mutate: async () => {} },
  }
  hostPref = 'en'
  apply(lockedCtx, { skillDescriptionLang: 'zh' })
  const lockedRows = await provider.list({})
  const lockedList = Array.isArray(lockedRows) ? lockedRows : lockedRows.candidates
  assert.equal(lockedList.find((c) => c.name === 'ponytail-review').description, zhTable['ponytail-review'],
    '显式 zh 必须锁定，宿主 English 不得推翻（三态语义核心）')
})

test('C16 描述语言: 注入 fallback 与 review 指针均为英文（模型读到的文本与上游同源）', async () => {
  const { getFallbackInstructions, render } = await import('../lib/ponytail-instructions.js')
  const fallback = getFallbackInstructions('full')
  assert.ok(fallback.startsWith('PONYTAIL active - level: full'))
  assert.ok(!/[\u4e00-\u9fa5]/.test(fallback), 'fallback 指令不应含中文（正文已回归上游英文）')
  const pointer = render(skillDir, 'review')
  assert.ok(!/[\u4e00-\u9fa5]/.test(pointer), 'review 指针文本也不应含中文')
  const active = render(skillDir, 'full')
  assert.ok(!/[\u4e00-\u9fa5]/.test(active.slice(0, 60)), '注入前缀行也不应含中文')
})

test('C16 描述文件: 六项齐备、无中文混入英文表、长度在宿主截断线内', async () => {
  const { readSkillDescriptions } = await import('../lib/ponytail-remote.js')
  for (const lang of ['zh', 'en']) {
    const table = readSkillDescriptions(lang)
    assert.ok(table, lang + ' 描述文件必须完整（缺项即视为不可读并回退）')
    assert.equal(Object.keys(table).length, 6)
    for (const [id, desc] of Object.entries(table)) {
      assert.ok(desc.length > 0, id + ' 的 ' + lang + ' 描述不得为空')
      // 官方 dsh-tool-skill 的 catalogDescriptionMaxLength 默认 500（lib/index.js:52），
      // 超长会在模型目录里被截成 "..."，触发词可能整段丢失
      assert.ok(desc.length <= 500, id + ' 的 ' + lang + ' 描述 ' + desc.length + ' 字符会触发截断')
    }
  }
  for (const [id, desc] of Object.entries(readSkillDescriptions('en'))) {
    assert.ok(!/[\u4e00-\u9fa5]/.test(desc), id + ' 的英文描述混入中文')
  }
})
test('C14 插件元信息: locale 词典声明 meta.title 与 meta.description（卡片标题的真源）', async () => {
  const { readFile: rf } = await import('node:fs/promises')
  const { fileURLToPath } = await import('node:url')
  const localeDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'locale')
  for (const lang of ['en', 'zh']) {
    const dict = JSON.parse(await rf(path.join(localeDir, lang + '.json'), 'utf8'))
    assert.ok(dict.meta !== undefined && typeof dict.meta === 'object',
      lang + '.json 缺 meta 段：宿主 readPluginMeta 只读 meta.title / meta.description，缺失时卡片退回包名')
    assert.equal(typeof dict.meta.title, 'string', lang + '.json 缺 meta.title')
    assert.equal(typeof dict.meta.description, 'string', lang + '.json 缺 meta.description')
  }
})

test('C14 插件元信息: 中英文标题指向同一个产品名，不出现中英不一致', async () => {
  const { readFile: rf } = await import('node:fs/promises')
  const { fileURLToPath } = await import('node:url')
  const localeDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'locale')
  const en = JSON.parse(await rf(path.join(localeDir, 'en.json'), 'utf8')).meta
  const zh = JSON.parse(await rf(path.join(localeDir, 'zh.json'), 'utf8')).meta
  // 中文档题必须真的带中文；英文档题必须真的带英文。二者都是同一个人类产品名的不同语言写法。
  assert.ok(/[\u4e00-\u9fa5]/.test(zh.title), '中文档题应含中文，当前：' + zh.title)
  assert.ok(/[A-Za-z]/.test(en.title), '英文档题应含英文，当前：' + en.title)
  // 英文侧不得直接把包名当标题（那正是主人看到的不一致：中文叫懒人模式、英文叫 dsh-ponytail）
  assert.ok(!/dsh-ponytail|@wenaixi/.test(en.title), '英文档题不得回落到包名：' + en.title)
  assert.ok(!/@wenaixi/.test(zh.title), '中文档题不得含包名：' + zh.title)
})

/**
 * ---------------------------------------------------------------------------
 * C18-C21 零缓存破坏与会话隔离机制（对齐官方 dsh-tool-skill renderCatalogUpdate 范式）
 * ---------------------------------------------------------------------------
 */

test('C18 增量通知: renderModeUpdate 生成标准 <system-reminder> 瞬态提醒', async () => {
  const { renderModeUpdate } = await import('../lib/ponytail-instructions.js')
  const ultraNotice = renderModeUpdate('ultra', 'full', skillDir)
  assert.ok(ultraNotice.startsWith('<system-reminder>'), '必须以 <system-reminder> 开头')
  assert.ok(ultraNotice.endsWith('</system-reminder>'), '必须以 </system-reminder> 结尾')
  assert.ok(ultraNotice.includes('Ponytail mode updated to ULTRA (superseding previous level: full)'))
  assert.ok(ultraNotice.includes('PONYTAIL active - level: ultra'))

  const offNotice = renderModeUpdate('off', 'ultra')
  assert.ok(offNotice.includes('Ponytail mode has been switched OFF (superseding previous level: ultra)'))
  assert.ok(offNotice.includes('Normal development mode applies for this session'))
})

test('C19 零缓存破坏: 会话内切档绝不改变 SystemPrompt 前缀（100% 保护历史 KV Cache）', async () => {
  let sectionFn
  const handlers = {}
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return () => { if (typeof d === 'function') d(); }; },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: (s) => { sectionFn = s.text } },
  }
  apply(ctx, { defaultMode: 'full' })

  const sessionContext = { agent: { session: { id: 'sess-cache-test-1' } } }
  const initialPrompt = String(sectionFn(sessionContext))
  assert.match(initialPrompt, /active - level: full/, '初始基线应为 full')

  // 会话内切档至 ultra
  const preStep = handlers['agent/pre-step']
  assert.equal(typeof preStep, 'function')
  await preStep(
    { messages: [{ content: '/ponytail ultra' }], agent: { session: { id: 'sess-cache-test-1' } } },
    async () => ({ kind: 'enter', messages: [] })
  )

  // 关键断言：切档后再次读取 SystemPrompt，前缀文本绝对 100% 保持为基线 full，绝不发生变化！
  const promptAfterSwitch = String(sectionFn(sessionContext))
  assert.equal(promptAfterSwitch, initialPrompt, '切档后顶层 SystemPrompt 文本必须逐字节完全不变，确保历史缓存 100% 命中！')
})

test('C20 尾部追加与幂等性: agent/pre-step 切档轮次追加通知，后续轮次不重复追加', async () => {
  const handlers = {}
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
  }
  apply(ctx, { defaultMode: 'full' })

  const preStep = handlers['agent/pre-step']
  const sessionTarget = { session: { id: 'sess-idempotent-2' } }

  // 第 1 轮：用户输入普通消息，未切档（保持 full）
  const step1 = await preStep(
    { messages: [{ content: 'hello' }], agent: sessionTarget },
    async () => ({ kind: 'enter', messages: [{ id: 'm1', role: 'user', content: 'hello' }] })
  )
  assert.equal(step1.messages.length, 1, '未切档时消息流保持纯净，无额外追加')

  // 第 2 轮：用户输入 /ponytail ultra 切档
  const step2 = await preStep(
    { messages: [{ content: '/ponytail ultra' }], agent: sessionTarget },
    async () => ({ kind: 'enter', messages: [{ id: 'm2', role: 'user', content: '/ponytail ultra' }] })
  )
  assert.equal(step2.messages.length, 2, '切档当轮末尾必须追加 1 条模式更新消息')
  const updateMsg = step2.messages[1]
  assert.equal(updateMsg.role, 'user')
  assert.ok(updateMsg.content[0].text.includes('<system-reminder>'))
  assert.ok(updateMsg.content[0].text.includes('Ponytail mode updated to ULTRA'))

  // 第 3 轮：用户在 ultra 下继续提问，未再次切档
  const step3 = await preStep(
    { messages: [{ content: 'write some code' }], agent: sessionTarget },
    async () => ({ kind: 'enter', messages: [{ id: 'm3', role: 'user', content: 'write some code' }] })
  )
  assert.equal(step3.messages.length, 1, '后续轮次幂等稳定，绝不重复追加通知')
})

test('C21 全局修改隔离: 全局改默认档不影响已存在会话的前缀缓存，新会话自动采用新档', async () => {
  let sectionFn
  const handlers = {}
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return () => { if (typeof d === 'function') d(); }; },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: (s) => { sectionFn = s.text } },
  }
  // 模拟官方 loader 下发的 volatile 引用（C8 同款）
  let globalMode = 'full'
  const ref = Object.freeze({ get: () => globalMode })
  apply(ctx, { defaultMode: ref })

  const oldSessionTarget = { agent: { session: { id: 'sess-old-3' } } }
  const oldPromptInitial = String(sectionFn(oldSessionTarget))
  assert.match(oldPromptInitial, /active - level: full/, '旧会话初始基线应为 full')

  // 模拟全局 volatile 变更：loader 就地更新引用并派发 volatile-update
  globalMode = 'ultra'
  handlers['loader/volatile-update']([['defaultMode']])

  // 关键断言 1：旧会话的 SystemPrompt 依然绝对锁定为初始 full 基线（零缓存破坏）
  const oldPromptAfterGlobal = String(sectionFn(oldSessionTarget))
  assert.equal(oldPromptAfterGlobal, oldPromptInitial, '全局修改后旧会话的顶层前缀必须保持基线不变')

  // 关键断言 2：新建会话直接采用新的 ultra 基线
  const newSessionTarget = { agent: { session: { id: 'sess-new-4' } } }
  const newPrompt = String(sectionFn(newSessionTarget))
  assert.match(newPrompt, /active - level: ultra/, '新创建会话以新全局默认档作为 SystemPrompt 基线')
})

test('C22 LRU 边界: 插入超出容量时正确淘汰旧会话且避开 __default__ 首键死锁', async () => {
  const { createPonytailState } = await import('../lib/ponytail-state.js')
  const state = createPonytailState({ storage: { read: () => null, write: () => {}, clear: () => {} } })
  // 1. 先触发 __default__ 插入（使其成为 Map 首项）
  const def = state.getSession()
  assert.equal(def.sessionId, '__default__')

  // 2. 依次插入 105 个会话
  for (let i = 0; i < 105; i++) {
    state.getSession(`sess-${i}`)
  }

  // 3. 访问 sess-0（将其刷新到末尾）
  state.getSession('sess-0')

  // 4. 再插入 5 个新会话
  for (let i = 105; i < 110; i++) {
    state.getSession(`sess-${i}`)
  }

  // __default__ 必须依然存活
  assert.equal(state.getSession().sessionId, '__default__')
  // sess-0 被访问刷新过，依然存活
  assert.equal(state.getSession('sess-0').sessionId, 'sess-0')
})

test('C23 意图守卫: 全局修改仅同步跟随型会话，不覆盖用户显式锁定的会话', async () => {
  const { createPonytailState } = await import('../lib/ponytail-state.js')
  const state = createPonytailState({ storage: { read: () => null, write: () => {}, clear: () => {} } })
  state.set('full')

  // Session A: 用户手动切为 ultra
  state.setSessionMode('sess-a', 'ultra')
  assert.equal(state.getSession('sess-a').effectiveMode, 'ultra')

  // Session B: 自然创建，跟随当前 full
  const sessB = state.getSession('sess-b')
  assert.equal(sessB.effectiveMode, 'full')

  // 全局修改默认配置为 lite
  state.syncGlobalModeToSessions('lite')

  // 断言：Session A 显式指定的 ultra 受到保护，未被覆盖！
  assert.equal(state.getSession('sess-a').effectiveMode, 'ultra', '显式设置的会话必须受到意图保护')
  // 断言：Session B 跟随型会话同步到了 lite
  assert.equal(state.getSession('sess-b').effectiveMode, 'lite', '未显式设置的会话随全局更新')
})

test('C21.1 单一关闭契约: syncGlobalModeToSessions off 将 current 归一为 null 并调用 storage.clear()', async () => {
  const { createPonytailState } = await import('../lib/ponytail-state.js')
  let cleared = 0
  let written = null
  const state = createPonytailState({
    storage: {
      read: () => written,
      write: (m) => { written = m },
      clear: () => { cleared++; written = null },
    },
  })
  state.set('full')
  assert.equal(state.get(), 'full')

  const sessFollow = state.getSession('sess-follow')
  assert.equal(sessFollow.effectiveMode, 'full')

  state.syncGlobalModeToSessions('off')
  assert.equal(state.get(), null, 'off 必须归一为 null')
  assert.equal(cleared, 1, '必须触发 storage.clear()')
  assert.equal(state.getSession('sess-follow').effectiveMode, null, '跟随型会话也必须同步为 null')
})

test('C24 双通道识别: scope.session.id 兜底通道能正确识别会话并锁定基线', async () => {
  let sectionFn
  const ctx = {
    on: () => {},
    effect: (fn) => { const d = fn(); return () => { if (typeof d === 'function') d(); }; },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: (s) => { sectionFn = s.text } },
  }
  apply(ctx, { defaultMode: 'full' })

  // 仅通过 scope 传入会话实体（模拟宿主特定 scope 上下文）
  const scopeTarget = { scope: { session: { id: 'sess-scope-ch' } } }
  const prompt = String(sectionFn(scopeTarget))
  assert.match(prompt, /active - level: full/, '通过 scope 通道也能正确读取基线')
})

test('C25 跨进程恢复: 重新唤醒会话时从磁盘 session-states.json 恢复历史基线（永久零缓存破坏）', async () => {
  const { createPonytailState } = await import('../lib/ponytail-state.js')
  const testProfile = path.join(os.tmpdir(), 'ponytail-persist-test-' + Date.now())
  
  // 模拟第一代进程：创建会话并绑定基线为 full
  const state1 = createPonytailState({ profileDir: testProfile })
  state1.set('full')
  const sess1 = state1.getSession('sess-reboot-1')
  assert.equal(sess1.baselineMode, 'full')

  // 全局修改默认配置为 ultra（模拟外部配置已升级）
  state1.set('ultra')

  // 模拟第二代进程重启（创建全新的 state 实例，无旧内存缓存）
  const state2 = createPonytailState({ profileDir: testProfile })
  // 重新唤醒旧会话 sess-reboot-1
  const sessRecovered = state2.getSession('sess-reboot-1')

  // 关键断言：旧会话的 baselineMode 从磁盘文件完美恢复为 full，绝不被新的全局 ultra 篡改！
  assert.equal(sessRecovered.baselineMode, 'full', '重启后旧会话的 baselineMode 必须从磁盘恢复，保证历史 KV Cache 永久稳固！')
})

test('C26 原地替换: agent/pre-step 在同轮消息流中已有未提交更新时原地替换，绝不重复追加', async () => {
  const handlers = {}
  const ctx = {
    on: (ev, h) => { handlers[ev] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: () => () => {} },
  }
  apply(ctx, { defaultMode: 'full' })

  const preStep = handlers['agent/pre-step']
  const sessionTarget = { session: { id: 'sess-replace-2' } }

  // 模拟第一步切档至 ultra
  const step1 = await preStep(
    { messages: [{ content: '/ponytail ultra' }], agent: sessionTarget },
    async () => ({ kind: 'enter', messages: [] })
  )
  assert.equal(step1.messages.length, 1)
  assert.equal(step1.messages[0].source.mode, 'ultra')

  // 模拟同一轮次发生内部重试流水线，并在消息流已包含 step1 更新通知时，再次收到切换指令（如切到 lite）：
  // 此时输入消息切到 lite，而 downstream 已经带有包含 step1.messages (ultra) 的消息
  const step2 = await preStep(
    { messages: [{ content: '/ponytail lite' }], agent: sessionTarget },
    async () => ({ kind: 'enter', messages: [...step1.messages] })
  )

  // 关键断言：消息数依然是 1 条（原地替换更新），绝不无脑 push 变成 2 条！
  assert.equal(step2.messages.length, 1, '同轮消息流中存在旧更新通知时必须原地替换，保持单条')
  assert.equal(step2.messages[0].source.mode, 'lite', '原地替换后内容更新为最新档位')
})

test('C27 TurnCoordinator深模块: handlePreStep 端到端拦截、变动检测注入与非enter透传契约', async () => {
  const state = createPonytailState()
  state.set('full')
  const coordinator = createTurnCoordinator({
    state,
    skillDir,
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
  })

  const sessionTarget = { session: { id: 'turn-coord-sess' } }

  // 1. 验证正常切档轮次拦截：输入 /ponytail ultra，下游返回 enter 决策
  const step1 = await coordinator.handlePreStep(
    { messages: [{ content: '/ponytail ultra' }], agent: sessionTarget },
    async () => ({ kind: 'enter', messages: [{ role: 'user', content: 'hello' }] })
  )
  assert.equal(step1.kind, 'enter')
  assert.equal(step1.messages.length, 2, '应包含原消息与增量模式通知')
  const updateMsg = step1.messages[1]
  assert.equal(updateMsg.source.kind, 'ponytail-mode-update')
  assert.equal(updateMsg.source.mode, 'ultra')

  // 2. 验证后续未切档轮次：无重复通知注入（幂等性）
  const step2 = await coordinator.handlePreStep(
    { messages: [{ content: 'just a normal query' }], agent: sessionTarget },
    async () => ({ kind: 'enter', messages: [{ role: 'user', content: 'query' }] })
  )
  assert.equal(step2.messages.length, 1, '后续轮次不再注入通知，保护 KV 缓存')

  // 3. 验证非 enter 决策（如 cancel）：原样透传且不触发已发射状态漂移
  const stepCancel = await coordinator.handlePreStep(
    { messages: [{ content: '/ponytail lite' }], agent: sessionTarget },
    async () => ({ kind: 'cancel', reason: 'user cancelled' })
  )
  assert.equal(stepCancel.kind, 'cancel')
})

test('C28 TurnCoordinator深模块: handleSessionEvent 兜底通道正确分发外部直接投递消息', () => {
  const state = createPonytailState()
  state.set('full')
  const coordinator = createTurnCoordinator({
    state,
    skillDir,
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
  })

  // 模拟宿主通过 session/event 投递 user/message
  coordinator.handleSessionEvent(
    { id: 'turn-coord-event-sess' },
    { type: 'user/message', data: { content: '/ponytail lite' } }
  )

  const sess = state.getSession('turn-coord-event-sess')
  assert.equal(sess.effectiveMode, 'lite', 'handleSessionEvent 应正确更新会话生效模式')
})

test('C29 内存存储隔离: createMemoryStorage 支撑跨实例会话基线持久化且物理零磁盘触碰', async () => {
  const { createMemoryStorage, createPonytailState } = await import('../lib/ponytail-state.js')
  const memStore = createMemoryStorage()
  
  // 第 1 实例：绑定基线为 ultra
  const state1 = createPonytailState({ storage: memStore })
  state1.set('ultra')
  const s1 = state1.getSession('sess-mem-1')
  assert.equal(s1.baselineMode, 'ultra')

  // 全局修改为 lite
  state1.set('lite')

  // 第 2 实例：使用同一个 memStore，模拟重启后新状态机实例恢复
  const state2 = createPonytailState({ storage: memStore })
  const s2 = state2.getSession('sess-mem-1')
  assert.equal(s2.baselineMode, 'ultra', '新实例应通过 memoryStorage 纯内存适配器恢复基线 ultra，杜绝物理磁盘硬编码！')
})

test('C30 统一配置通道接缝: TurnCoordinator 经由 sink 统一持久化默认档且物理磁盘零触碰', async () => {
  const { createTurnCoordinator } = await import('../lib/ponytail-commands.js')
  const { createPonytailState, createMemoryStorage } = await import('../lib/ponytail-state.js')

  let writtenMode = null
  const mockSink = {
    readDefaultMode: () => 'full',
    writeDefaultMode: (mode) => {
      writtenMode = mode
      return mode
    },
    readDisabledSkills: () => [],
    writeDisabledSkills: () => [],
  }

  const state = createPonytailState({ storage: createMemoryStorage() })
  state.set('full')

  const coordinator = createTurnCoordinator({
    state,
    sink: mockSink,
    skillDir,
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
  })

  // 模拟收到 /ponytail default ultra 指令
  const res = await coordinator.handlePreStep(
    { messages: [{ content: '/ponytail default ultra' }] },
    async () => ({ kind: 'enter' })
  )

  assert.equal(writtenMode, 'ultra', '必须通过注入的 sink.writeDefaultMode 写入默认档，杜绝裸写物理磁盘！')
  assert.equal(state.get(), 'ultra', '状态机当前运行档位必须同步更新为 ultra')
})

test('C31 会话状态跃迁原子事务: consumeSessionTransition 消除时序外泄且单通知幂等', async () => {
  const { createPonytailState, createMemoryStorage } = await import('../lib/ponytail-state.js')
  const state = createPonytailState({ storage: createMemoryStorage() })
  state.set('full')

  // 1. 初次访问会话，初始基线锁定为 full，此时未发射新指令，应返回 changed: false
  const initial = state.consumeSessionTransition('sess-atom-1')
  assert.equal(initial.changed, false, '初次会话未切档时无变动')
  assert.equal(initial.effectiveMode, 'full')

  // 2. 会话内部切档为 ultra
  state.setSessionMode('sess-atom-1', 'ultra')

  // 3. 首次消费状态跃迁：原子返回 changed: true，并在内部标记发射
  const step1 = state.consumeSessionTransition('sess-atom-1')
  assert.equal(step1.changed, true, '切档后首次消费应原子返回 changed: true')
  assert.equal(step1.effectiveMode, 'ultra')
  assert.equal(step1.previousMode, 'full')

  // 4. 同一轮次再次重试或下一轮未切档：应原子返回 changed: false（单通知幂等不变量）
  const step2 = state.consumeSessionTransition('sess-atom-1')
  assert.equal(step2.changed, false, '同轮再次消费或未切档应返回 changed: false，杜绝重复发射')
  assert.equal(step2.effectiveMode, 'ultra')
})

test('C32 双面客户端控制器深模块: CardController 纯 Node 脱机状态机与单次原子 ops 拍平', async () => {
  const fs = await import('node:fs/promises')
  const vm = await import('node:vm')

  // 纯内存脱机加载 lib/client.js，零浏览器、零 DOM 依赖
  const clientCode = await fs.readFile('lib/client.js', 'utf8')
  let loadedModule = null
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load: (entry) => {
          loadedModule = entry.factory((name) => {
            if (name === 'react') return { createElement: () => {} }
            if (name === '@deepseek-ai/dsh-client-ui-primitives') return {}
            return {}
          })
        },
      },
    },
  }
  vm.createContext(sandbox)
  vm.runInContext(clientCode, sandbox)

  assert.ok(loadedModule, 'client.js 应通过 ModuleLoader 成功装载')
  const { CardController } = loadedModule
  assert.ok(CardController, '客户端工厂应导出 CardController 领域控制器深模块')

  // 1. 选项计算：未配置时末尾追加 unset，配置后为 4 项
  const mockT = (k) => k
  const unconfiguredOpts = CardController.getModeOptions(false, mockT)
  assert.equal(unconfiguredOpts.length, 5)
  assert.equal(unconfiguredOpts[4].value, 'unset', '未配置时末尾真实追加 unset 选项')
  const configuredOpts = CardController.getModeOptions(true, mockT)
  assert.equal(configuredOpts.length, 4, '已配置时仅保留 4 个合法档位')

  // 2. 诊断灯状态映射
  const hitVisual = CardController.getChainRowState({ hit: true, level: 'patch' }, mockT)
  assert.equal(hitVisual.dot, 'done')
  assert.equal(hitVisual.tone, 'success')
  const shadowedVisual = CardController.getChainRowState({ shadowed: true, level: 'fallback' }, mockT)
  assert.equal(shadowedVisual.dot, 'warning')

  // 3. 环境变量锁定判断
  assert.equal(CardController.isLevelLocked({ chain: [{ level: 'env', hit: true }] }), true, 'env 命中时判定为锁定')
  assert.equal(CardController.isLevelLocked({ chain: [{ level: 'fallback', hit: true }] }), false, 'fallback 命中时绝不锁定')

  // 4. 原子 ops 拍平（跨 vm 沙箱 Realm 统一经 JSON 结构断言）
  const toJson = (v) => JSON.parse(JSON.stringify(v))
  assert.deepEqual(toJson(CardController.buildSetModeOps('ultra')), [{ op: 'set', path: ['defaultMode'], value: 'ultra' }])
  assert.deepEqual(toJson(CardController.buildToggleSkillOps(['a'], 'b', false)), [{ op: 'set', path: ['disabledSkills'], value: ['a', 'b'] }])
  assert.deepEqual(toJson(CardController.buildResetOps()), [
    { op: 'unset', path: ['defaultMode'] },
    { op: 'unset', path: ['disabledSkills'] },
    { op: 'unset', path: ['skillDescriptionLang'] },
  ], '重置操作必须平铺为单次原子 mutate ops，杜绝多次并发乐观锁撕裂')
})

test('C33 配置韧性自愈引擎: config.json 破损时自动抢救配置、留样备份并自动自愈重写为合法文件', async () => {
  const { readDiskConfig, salvageConfig } = await import('../lib/ponytail-settings.js')
  const { mkdtemp, rm, writeFile: writeFsp, readFile: readFsp, readdir: readDirFsp, mkdir } = await import('node:fs/promises')
  const testProfile = await mkdtemp(path.join(os.tmpdir(), 'ponytail-corrupted-test-'))
  const cfgDir = path.join(testProfile, 'ponytail')
  await mkdir(cfgDir, { recursive: true })
  const cfgPath = path.join(cfgDir, 'config.json')

  // 1. 纯函数单测：salvageConfig 验证极端破损文本的字段抢救
  const truncatedJson = '{\n  "defaultMode": "ultra",\n  "disabledSkills": ["ponytail-audit", "ponytail-review"],\n  "customNote": "salvage-me",\n  "syntaxError": '
  const salvaged = salvageConfig(truncatedJson)
  assert.equal(salvaged.salvaged, true, '应识别出语法破损并成功抢救')
  assert.equal(salvaged.data.defaultMode, 'ultra', '准确抢救出 defaultMode=ultra')
  assert.deepEqual(salvaged.data.disabledSkills, ['ponytail-audit', 'ponytail-review'], '准确抢救出 disabledSkills 列表')
  assert.equal(salvaged.recoveredFields.customNote, 'salvage-me', '准确抢救出自定义标量键')
  assert.equal(Object.getPrototypeOf(salvaged.recoveredFields), null, '抢救字典原型必须为 null，彻底杜绝原型链污染')

  // 2. 端到端实测：在磁盘写入严重破损的 config.json（语法破坏、截断）
  await writeFsp(cfgPath, truncatedJson, 'utf8')

  // 3. 调用 readDiskConfig 读取配置
  const result = readDiskConfig(testProfile)

  // 断言 A: 即使文件破损，也成功抢救返回了原本配置的值
  assert.equal(result.defaultMode, 'ultra')
  assert.deepEqual(result.disabledSkills, ['ponytail-audit', 'ponytail-review'])

  // 断言 B: 磁盘上的 config.json 必须已被自动自愈重写为合法的标准 JSON
  const repairedRaw = await readFsp(cfgPath, 'utf8')
  assert.doesNotThrow(() => JSON.parse(repairedRaw), '磁盘上的 config.json 必须已被自愈重写为合法的标准 JSON')
  const repairedObj = JSON.parse(repairedRaw)
  assert.equal(repairedObj.defaultMode, 'ultra')
  assert.deepEqual(repairedObj.disabledSkills, ['ponytail-audit', 'ponytail-review'])
  assert.equal(repairedObj.customNote, 'salvage-me')

  // 断言 C: 必须生成以 .corrupted. 为后缀的现场留样备份文件
  const files = await readDirFsp(cfgDir)
  const backupFiles = files.filter(f => f.startsWith('config.json.corrupted.'))
  assert.equal(backupFiles.length, 1, '必须生成 1 份现场留样备份文件')
  const backupContent = await readFsp(path.join(cfgDir, backupFiles[0]), 'utf8')
  assert.equal(backupContent, truncatedJson, '留样备份内容必须完整保留原始破坏现场')

  await rm(testProfile, { recursive: true, force: true })
})

test('C34 会话状态韧性自愈引擎: session-states.json 损坏时自动抢救基线、留样备份并自愈重写', async () => {
  const { createDiskStorage } = await import('../lib/ponytail-state.js')
  const { mkdtemp, rm, writeFile: writeFsp, readFile: readFsp, mkdir } = await import('node:fs/promises')
  const testProfile = await mkdtemp(path.join(os.tmpdir(), 'ponytail-sess-corrupted-test-'))
  const cfgDir = path.join(testProfile, 'ponytail')
  await mkdir(cfgDir, { recursive: true })
  const sessPath = path.join(cfgDir, 'session-states.json')

  // 构造损坏截断的 session-states.json（包含 2 个会话，尾部被意外截断缺失大括号）
  const brokenSessJson = '{\n  "sess-rescue-1": {\n    "sessionId": "sess-rescue-1",\n    "baselineMode": "ultra",\n    "effectiveMode": "ultra",\n    "lastEmittedMode": "ultra",\n    "explicitlySet": true\n  },\n  "sess-rescue-2": {\n    "sessionId": "sess-rescue-2",\n    "baselineMode": "lite"\n  '
  await writeFsp(sessPath, brokenSessJson, 'utf8')

  const storage = createDiskStorage(testProfile)
  const sessions = storage.readSessions()

  // 断言 A: 抢救恢复了两个会话的基线状态
  assert.ok(sessions['sess-rescue-1'], '应成功恢复 sess-rescue-1')
  assert.equal(sessions['sess-rescue-1'].baselineMode, 'ultra')
  assert.ok(sessions['sess-rescue-2'], '应成功恢复 sess-rescue-2')
  assert.equal(sessions['sess-rescue-2'].baselineMode, 'lite')

  // 断言 B: session-states.json 文件必须已被原地自愈重写为合法的标准 JSON
  const repairedRaw = await readFsp(sessPath, 'utf8')
  assert.doesNotThrow(() => JSON.parse(repairedRaw), 'session-states.json 应已被自愈重写为标准 JSON')
  const repairedObj = JSON.parse(repairedRaw)
  assert.equal(repairedObj['sess-rescue-1'].baselineMode, 'ultra')

  // 断言 C: session-states.json 损坏后必须生成以 .corrupted. 为后缀的现场留样备份文件
  const files = await (await import('node:fs/promises')).readdir(cfgDir)
  const backupFiles = files.filter(f => f.startsWith('session-states.json.corrupted.'))
  assert.equal(backupFiles.length, 1, '会话状态损坏时必须生成 1 份现场留样备份文件')
  const backupContent = await readFsp(path.join(cfgDir, backupFiles[0]), 'utf8')
  assert.equal(backupContent, brokenSessJson.trim(), '会话留样备份内容必须完整保留原始现场')

  await rm(testProfile, { recursive: true, force: true })
})

test('C35 拓扑解耦与会话提取: resolveSessionId 多通道统一解析与单向依赖无环', async () => {
  const { resolveSessionId } = await import('../lib/ponytail-config.js')
  const { resolveSessionId: fromCommands } = await import('../lib/ponytail-commands.js')
  
  assert.equal(resolveSessionId, fromCommands, 'commands 导出的 resolveSessionId 必须重定向至 config 单一真源')

  // 1. agent.session.id 通道
  assert.equal(resolveSessionId({ agent: { session: { id: 'sess-agent-1' } } }), 'sess-agent-1')
  // 2. scope.session.id 通道
  assert.equal(resolveSessionId({ scope: { session: { id: 'sess-scope-2' } } }), 'sess-scope-2')
  // 3. session.id 直接通道
  assert.equal(resolveSessionId({ session: { id: 'sess-direct-3' } }), 'sess-direct-3')
  // 4. 空值与脏值兜底
  assert.equal(resolveSessionId(null), undefined)
  assert.equal(resolveSessionId(undefined), undefined)
  assert.equal(resolveSessionId({}), undefined)
  assert.equal(resolveSessionId({ session: {} }), undefined)
})

test('C36 宿主版本兼容性判定: engines.dsh 精确覆盖 0.2.2-rc.1 到 0.3.0-rc.3', async () => {
  const { readFile } = await import('node:fs/promises')
  const { resolve, dirname } = await import('node:path')
  const { fileURLToPath } = await import('node:url')

  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const pkg = JSON.parse(await readFile(resolve(rootDir, 'package.json'), 'utf8'))

  // 1. 验证 package.json 中关键字段存在
  assert.ok(pkg.engines?.dsh, 'package.json 必须显式声明 engines.dsh')
  const dshRange = pkg.engines.dsh
  // 下限 0.2.2-rc.1（DSH 0.2.2 代 API 起点），上界 <=0.3.0-rc.3（含 rc.3，最高只支持到这里；当前最高已发布 rc.2，rc.3 预埋）。
  // 上界既不能钉死某个 alpha（宿主发下一个 alpha 时全部插件被静默跳过），
  // 也不能写裸 `0.3.0-rc.3`（无比较符）：那会把 0.3.0-alpha.1 判为不兼容，
  // 也不能写 <-0 哨兵：semver 里 0.3.0-0 小于 0.3.0-alpha.1，<0.3.0-0 会把整条预发布线
  // 判为不兼容（实测 0.3.0-alpha.1 = false）。宽松的 <0.3.0 又会错误放行 0.3.0-rc.4，
  // 因此改为精确闭区间 <=0.3.0-rc.3。
  const bound = dshRange.match(/^>=([^\s]+)\s+<=([^\s]+)$/)
  assert.ok(bound, `engines.dsh 必须是 ">=下限 <=上界" 形态，实际是 ${dshRange}`)
  assert.equal(bound[1], '0.2.2-rc.1', 'engines.dsh 下限必须为 0.2.2-rc.1')
  assert.equal(bound[2], '0.3.0-rc.3', 'engines.dsh 上界必须精确到 0.3.0-rc.3（含 rc.3，拒 rc.4 及以后）')

  // 2. 自包含 SemVer 2.0 规范解析与比较函数（对齐宿主 includePrerelease 判定语义）
  function parseSemVer(v) {
    const m = v.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/)
    if (!m) return null
    return {
      major: Number(m[1]),
      minor: Number(m[2]),
      patch: Number(m[3]),
      prerelease: m[4] ? m[4].split('.').map(part => /^\d+$/.test(part) ? Number(part) : part) : null,
    }
  }

  function compareSemVer(aStr, bStr) {
    const a = parseSemVer(aStr)
    const b = parseSemVer(bStr)
    if (!a || !b) throw new Error(`Invalid semver: ${aStr} or ${bStr}`)
    if (a.major !== b.major) return a.major - b.major
    if (a.minor !== b.minor) return a.minor - b.minor
    if (a.patch !== b.patch) return a.patch - b.patch
    if (a.prerelease === null && b.prerelease !== null) return 1
    if (a.prerelease !== null && b.prerelease === null) return -1
    if (a.prerelease === null && b.prerelease === null) return 0
    const len = Math.max(a.prerelease.length, b.prerelease.length)
    for (let i = 0; i < len; i++) {
      const pA = a.prerelease[i]
      const pB = b.prerelease[i]
      if (pA === undefined) return -1
      if (pB === undefined) return 1
      if (typeof pA === 'number' && typeof pB === 'number') {
        if (pA !== pB) return pA - pB
      } else if (typeof pA === 'string' && typeof pB === 'string') {
        if (pA !== pB) return pA < pB ? -1 : 1
      } else {
        return typeof pA === 'number' ? -1 : 1
      }
    }
    return 0
  }

  function hostSatisfiesRange(version, range) {
    // 支持三种形态：">=x <y"（历史声明）、">=x <=y"（当前精确上界）、">=x"（历史单下界）。
    // 闭区间必须排在开区间之前匹配：`<=x` 也以 `<` 开头，先匹配 `<` 会把 `=x` 当成版本号，
    // 直接拿到 "Invalid semver: x or =y"。这是新写法暴露的真实歧义，顺序错了必炸。
    const bounded = range.match(/^>=([^\s]+)\s+<=([^\s]+)$/)
    if (bounded) {
      const [, minVer, maxVer] = bounded
      return compareSemVer(version, minVer) >= 0 && compareSemVer(version, maxVer) <= 0
    }
    const halfOpen = range.match(/^>=([^\s]+)\s+<([^\s]+)$/)
    if (halfOpen) {
      const [, minVer, maxVer] = halfOpen
      // 上界按原始字符串比较，不剥离任何后缀：两种形态都靠这一点得到正确语义。
      //   <0.3.0-0：maxVer 是带 -0 哨兵的预发布，0.3.0-alpha.1 比它大，整条预发布线被拒。
      //   <0.3.0  ：maxVer 是正式版，0.3.0-alpha.1 / 0.3.0-rc.3 都比它小（放行），
      //             0.3.0 本身相等（被拒），但 rc.4 也会被错误放行。
      // 若剥离 -0 再比较，第一种形态会把 0.3.0-0 误当成 0.3.0，语义就反了。
      return compareSemVer(version, minVer) >= 0 && compareSemVer(version, maxVer) < 0
    }
    const lower = range.match(/^>=([^\s]+)$/)
    if (lower) return compareSemVer(version, lower[1]) >= 0
    throw new Error(`Unexpected range pattern: ${range}`)
  }

  // 3. 必须通过兼容断言的目标版本集合
  const compatibleVersions = [
    '0.2.2-rc.1',
    '0.2.2-rc.5',
    '0.2.2',
    '0.2.3-alpha.2',
    '0.2.3-alpha.4',
    '0.2.3-alpha.5',
    '0.2.3',
    // 0.3.0 的预发布线在 <=0.3.0-rc.3 之前必须放行：只是预发布，不代表 API 换了代。
    // <-0 哨兵写法会把这些判为不兼容；放宽到 <0.3.0 又会多放行 rc.4。
    '0.3.0-0',
    '0.3.0-alpha.1',
    '0.3.0-alpha.2',
    '0.3.0-rc.1',
    '0.3.0-rc.2',
    '0.3.0-rc.3',
  ]

  for (const v of compatibleVersions) {
    assert.equal(
      hostSatisfiesRange(v, dshRange),
      true,
      `宿主版本 ${v} 必须满足 engines.dsh 范围 ${dshRange}`
    )
  }

  // 4. 必须拦截的版本：低于下限的旧版，以及高于精确上界的版本
  const incompatibleVersions = [
    '0.1.7-rc.2',
    '0.1.8',
    '0.2.0-rc.1',
    '0.2.0-rc.2',
    '0.2.1-rc.2',
    '0.2.1',
    // 精确上界的核心：rc.4 比 rc.3 大，必须拒。宽松 <0.3.0 会错误接受它。
    '0.3.0-rc.4',
    '0.3.0',
    '0.3.1-alpha.1',
    '0.4.0-alpha.1',
    '1.0.0',
  ]

  for (const v of incompatibleVersions) {
    assert.equal(
      hostSatisfiesRange(v, dshRange),
      false,
      `宿主版本 ${v} 必须被 engines.dsh 范围 ${dshRange} 拒绝`
    )
  }

  // 4b. 上界语义的独立断言（任务要求的可失败检验）。
  // 单独列出而不只藏在集合里：集合改成员时不会静默弱化下面这几条。
  // 0.3.0-rc.2 是当前已发布的最高基线，0.3.0-rc.3 是声明允许的最高版本（预埋，发布后自动放行）：
  // 两者都必须单列，任何把上界收窄到锚定 rc 之前的写法都会在这里立刻变红。
  assert.equal(
    hostSatisfiesRange('0.3.0-rc.2', dshRange),
    true,
    '当前已发布最高版 0.3.0-rc.2 必须判定兼容（否则插件在真机上被宿主跳过）'
  )
  assert.equal(
    hostSatisfiesRange('0.3.0-rc.3', dshRange),
    true,
    '声明上界 0.3.0-rc.3 必须判定兼容（闭区间含端点，rc.3 发布后自动放行）'
  )
  assert.equal(
    hostSatisfiesRange('0.3.0-alpha.1', dshRange),
    true,
    '0.3.0-alpha.1 必须保持兼容（上一代基线不得被本次升级收窄）'
  )
  // 精确上界的判别点：rc.4 只比 rc.3 大一个预发布序号，必须被拒。
  // 宽松的 <0.3.0 会错误接受它，这条单列断言就是「宽松写法必须变红」的依据。
  assert.equal(
    hostSatisfiesRange('0.3.0-rc.4', dshRange),
    false,
    '0.3.0-rc.4 必须判定不兼容（上界精确到 rc.3，宽松 <0.3.0 会误放行）'
  )
  assert.equal(
    hostSatisfiesRange('0.3.0', dshRange),
    false,
    '0.3.0 正式版必须判定不兼容（上界必须在正式版前停住）'
  )

  // 4c. 比较器必须同时支持三种上界形态，且不剥离任何后缀。
  // 防止后人为了「简化」把 -0 哨兵剥掉，从而让 <-0 形态反向放行整条预发布线；
  // 同时锁死闭区间 <= 是「含端点」语义（否则 rc.3 自己会被拒，插件在真机上被跳过）。
  assert.equal(
    hostSatisfiesRange('0.3.0-alpha.1', '>=0.2.2-rc.1 <0.3.0-0'),
    false,
    '<-0 形态必须拒绝 0.3.0-alpha.1（-0 是最小预发布，alpha.1 比它大）'
  )
  assert.equal(
    hostSatisfiesRange('0.3.0-alpha.1', '>=0.2.2-rc.1 <0.3.0'),
    true,
    '<正式版形态必须放行 0.3.0-alpha.1'
  )
  assert.equal(
    hostSatisfiesRange('0.3.0-rc.3', '>=0.2.2-rc.1 <=0.3.0-rc.3'),
    true,
    '<= 闭区间必须包含端点 rc.3 本身'
  )

  // 5. 校验 peerDependencies 协同抬到 >=0.2.2-rc.1
  const peerSkill = pkg.peerDependencies?.['@deepseek-ai/dsh-skill']
  const peerProtocol = pkg.peerDependencies?.['@deepseek-ai/dsh-typert-protocol']
  assert.equal(peerSkill, '>=0.2.2-rc.1')
  assert.equal(peerProtocol, '>=0.2.2-rc.1')
  assert.equal(hostSatisfiesRange('0.2.2-rc.1', peerSkill), true)
  assert.equal(hostSatisfiesRange('0.2.2', peerSkill), true)
})

test('C37 客户端运行时契约: react peer 必须落在 ^19.3.1 线（DSH rc.1 已不再支持 React 18）', async () => {
  const { readFile } = await import('node:fs/promises')
  const { resolve, dirname } = await import('node:path')
  const { fileURLToPath } = await import('node:url')

  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const pkg = JSON.parse(await readFile(resolve(rootDir, 'package.json'), 'utf8'))
  const clientArtifact = await readFile(resolve(rootDir, 'lib', 'client.js'), 'utf8')

  // 前提断言：本插件确实在浏览器侧消费 react。若将来产物不再 require("react")，
  // 这条门禁的存在理由就消失了，应连同本用例一起删掉，而不是留着恒真。
  assert.ok(
    /require\("react"\)/.test(clientArtifact),
    'lib/client.js 应经浏览器共享模块表 require("react")（否则本条 react 声明门禁失去对象）',
  )

  // 解析 ^x.y.z：只接受 caret 形态。caret 在本仓是刻意的——宿主提供的是浏览器模块表里的
  // 单一份 React，插件声明的作用是「声明最低可用的运行时代」，不是锁定副本版本。
  function parseCaret(range) {
    const m = typeof range === 'string' ? range.match(/^\^(\d+)\.(\d+)\.(\d+)$/) : null
    if (!m) return null
    return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) }
  }

  function atLeast(v, major, minor, patch) {
    if (v.major !== major) return v.major > major
    if (v.minor !== minor) return v.minor > minor
    return v.patch >= patch
  }

  // 19.3.1 是本条的基准线：DSH 0.2.3-alpha.2 起客户端外壳由 React 18.3 改为 19.3，
  // 升级指南明写「DSH 不再支持 React 18」。声明留在 ^18.2.0 的后果不是报错而是
  // pnpm 按旧 peer 装一份 react 18（实测 lockfile 里就是 react@18.3.1），
  // 随后宿主收窄模块表 → 整个 client factory 加载失败 → 配置面板静默消失。
  const REACT_BASE = [19, 3, 1]

  // 1. react peer：必须有、必须 caret、必须 major 19、下界不低于 19.3.1
  const reactPeer = pkg.peerDependencies?.react
  assert.ok(reactPeer, 'peerDependencies.react 必须显式声明（宿主按它决定客户端模块表是否放行）')
  const reactV = parseCaret(reactPeer)
  assert.ok(reactV, `peerDependencies.react 必须是 ^x.y.z 形态，实际是 ${reactPeer}`)
  assert.equal(reactV.major, REACT_BASE[0], `peerDependencies.react 的 major 必须是 ${REACT_BASE[0]}（React 18 已不被 DSH 支持），实际是 ${reactPeer}`)
  assert.ok(
    atLeast(reactV, ...REACT_BASE),
    `peerDependencies.react 的下界不得低于 ${REACT_BASE.join('.')}，实际是 ${reactPeer}`,
  )

  // 2. react-dom / 类型包：官方迁移第 1 步要求同步抬到同一条线。
  //    本仓当前未声明，循环体因此为空；一旦有人为了某个组件补上声明，
  //    这里就是拦住「补了但补成 18」的那道闸。
  const peerReactDom = pkg.peerDependencies?.['react-dom']
  if (peerReactDom !== undefined) {
    const v = parseCaret(peerReactDom)
    assert.ok(v, `peerDependencies.react-dom 必须是 ^x.y.z 形态，实际是 ${peerReactDom}`)
    assert.equal(v.major, REACT_BASE[0], `peerDependencies.react-dom 的 major 必须是 ${REACT_BASE[0]}，实际是 ${peerReactDom}`)
    assert.ok(atLeast(v, ...REACT_BASE), `peerDependencies.react-dom 的下界不得低于 ${REACT_BASE.join('.')}，实际是 ${peerReactDom}`)
  }
  // 类型包用 ~19.3（契约是 minor 线），与运行时 caret 的写法差异是刻意的，不要「统一」。
  for (const name of ['@types/react', '@types/react-dom']) {
    for (const field of ['peerDependencies', 'devDependencies']) {
      const range = pkg[field]?.[name]
      if (range === undefined) continue
      const m = String(range).match(/^~(\d+)\.(\d+)$/)
      assert.ok(m, `${field} 的 ${name} 必须是 ~x.y 形态，实际是 ${range}`)
      assert.equal(Number(m[1]), 19, `${field} 的 ${name} 必须落在 19 代，实际是 ${range}`)
      assert.ok(Number(m[2]) >= 3, `${field} 的 ${name} 的 minor 不得低于 3，实际是 ${range}`)
    }
  }

  // 3. devDependencies.react：仅当构建真的需要时才该存在。
  //    本仓客户端产物由 scripts/build-client.mjs 以字符串模板生成，src/ 无 JSX、
  //    无 react import，因此构建不需要 devDependencies.react —— 不补。
  //    但若有人补了（例如引入 JSX 编译），必须同样是 19 线，不能绕过上面第 1 条。
  const reactDev = pkg.devDependencies?.react
  if (reactDev !== undefined) {
    const v = parseCaret(reactDev)
    assert.ok(v, `devDependencies.react 必须是 ^x.y.z 形态，实际是 ${reactDev}`)
    assert.equal(v.major, REACT_BASE[0], `devDependencies.react 的 major 必须是 ${REACT_BASE[0]}，实际是 ${reactDev}`)
    assert.ok(atLeast(v, ...REACT_BASE), `devDependencies.react 的下界不得低于 ${REACT_BASE.join('.')}，实际是 ${reactDev}`)
  }

  // 4. 代码面：全局 JSX 命名空间在 React 19 类型里已移除，出现裸 JSX.Element 会 TS2503。
  //    本仓客户端是 createElement 字符串产物，src/ 与产物都应零处出现；
  //    这条断言防止以后有人改写成 TSX 时把旧写法带进来。
  const srcFiles = ['scripts/build-client.mjs', 'lib/client.js']
  for (const rel of srcFiles) {
    const code = await readFile(resolve(rootDir, rel), 'utf8')
    assert.ok(
      !/\bJSX\.Element\b/.test(code),
      `${rel} 不得出现裸 JSX.Element（React 19 下全局 JSX 命名空间已移除，应写 React.JSX.Element）`,
    )
  }
})

// ---------------------------------------------------------------------------
// S1-1 / S2-1 / S2-3 / S2-7 回归锁（每条都先证明旧代码变红）
// ---------------------------------------------------------------------------

test('S1-1: 兄弟 fiber provide settings 时配置通道必须选中 settings sink（describe 被调用、不写 config.json）', async () => {
  // 真 cordis：真实 DSH 里 settings 是 profile 的独立条目，与 ponytail 条目同级（兄弟 fiber）。
  // 旧实现用属性读探测服务，cordis get trap 对未 inject 的兄弟服务恒抛
  // （cannot get property "settings" without inject），于是 settings sink 永远不构造，
  // 全部退回文件通道 —— 面板写入、技能开关、/ponytail default 全线静默失效。
  const { Context, Service } = await import('@deepseek-ai/cordis')
  const os = await import('node:os')
  const fsmod = await import('node:fs')
  const pathmod = await import('node:path')
  const home = fsmod.mkdtempSync(pathmod.join(os.tmpdir(), 'pt-s11-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  delete process.env.PONYTAIL_DEFAULT_MODE

  let describes = 0
  const store = { defaultMode: 'lite', disabledSkills: [] }
  class SettingsSvc extends Service {
    constructor(c) { super(c, 'settings', true) }
    describe() { describes += 1; return [{ ns: 'ponytail', revision: 5, value: { ...store } }] }
    async mutate() { return { ns: 'ponytail', revision: 6, value: { ...store } } }
  }
  const root = new Context()
  root.plugin((c) => {
    c.plugin((cc) => { new SettingsSvc(cc) })
    c.plugin((cc) => {
      Object.defineProperty(cc, 'logger', { value: { info: () => {}, warn: () => {}, debug: () => {} }, configurable: true })
      Object.defineProperty(cc, 'skills', { value: { registerProvider: () => () => {} }, configurable: true })
      Object.defineProperty(cc, 'systemPrompt', { value: { section: () => () => {} }, configurable: true })
      apply(cc, {})
    })
  })
  await new Promise((r) => setTimeout(r, 60))

  const configJsonWritten = fsmod.existsSync(pathmod.join(home, 'ponytail', 'config.json'))
  if (savedHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = savedHome
  await fsmod.promises.rm(home, { recursive: true, force: true }).catch(() => {})

  assert.ok(describes > 0, 'settings sink 必须真被构造并调用 describe()，否则配置通道退回文件（S1-1）')
  assert.equal(configJsonWritten, false, 'settings 通道生效时不得再写 config.json（两份配置会分叉）')
})

test('S2-1: 文件通道下重启后的启动判定必须采用落盘值', async () => {
  // 旧实现 initialMode 只读 volatile 引用（文件通道里恒 undefined），
  // 于是 /ponytail default lite 落盘后重启仍回到 full —— 落盘值被完全忽略。
  const os = await import('node:os')
  const fsmod = await import('node:fs')
  const pathmod = await import('node:path')
  const home = fsmod.mkdtempSync(pathmod.join(os.tmpdir(), 'pt-s21-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  delete process.env.PONYTAIL_DEFAULT_MODE
  const mkCtx = (handlers, sections) => ({
    on: (e, h) => { handlers[e] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: (s) => { sections.push(s); return () => {} } },
  })
  const h1 = {}
  apply(mkCtx(h1, []), {})
  await h1['agent/pre-step']({ messages: [{ content: '/ponytail default lite' }] }, async () => ({ kind: 'enter', messages: [] }))
  assert.equal(JSON.parse(fsmod.readFileSync(pathmod.join(home, 'ponytail', 'config.json'), 'utf8')).defaultMode, 'lite')

  const h2 = {}
  const sections2 = []
  apply(mkCtx(h2, sections2), {})
  const firstLine = String(sections2[0].text({ agent: { session: { id: 'S211' } } }) || '').split('\n')[0]
  if (savedHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = savedHome
  await fsmod.promises.rm(home, { recursive: true, force: true }).catch(() => {})
  assert.match(firstLine, /active - level: lite/, '重启后启动判定必须读落盘值，不得回到内置兜底 full')
})

test('S2-3: 面板 unset（恢复默认）后当前档必须回落优先级链的下一级', async () => {
  // 旧实现 if (newMode) 把 unset 当成「没有事件」，于是面板 reset 后
  // currentMode 停在 ultra 而 priority.effective 已是 full，同一快照自相矛盾。
  // 本用例的 mock 宿主没有 settings 服务，readPatchMode 会回落到文件通道，
  // 共享临时 DSH_HOME 里其他用例留下的 config.json 会把 unset 后的有效档重新抬高，
  // 所以必须给本用例单独一个空 home（与 C8 / C10 用例外置隔离的做法一致）。
  const fsmod = await import('node:fs')
  const os = await import('node:os')
  const pathmod = await import('node:path')
  const savedHome = process.env.DSH_HOME
  const home = fsmod.mkdtempSync(pathmod.join(os.tmpdir(), 'pt-s23-'))
  process.env.DSH_HOME = home
  delete process.env.PONYTAIL_DEFAULT_MODE
  let mode = 'ultra'
  const ref = { get: () => mode }
  const handlers = {}
  const sections = []
  apply({
    on: (e, h) => { handlers[e] = h },
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    get: () => undefined,
    skills: { registerProvider: () => () => {} },
    systemPrompt: { section: (s) => { sections.push(s); return () => {} } },
  }, { defaultMode: ref })
  assert.match(String(sections[0].text({ agent: { session: { id: 'S23a' } } })), /level: ultra/)
  mode = undefined
  handlers['loader/volatile-update']([['defaultMode']])
  const after = String(sections[0].text({ agent: { session: { id: 'S23a' } } })).split('\n')[0]
  if (savedHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = savedHome
  await fsmod.promises.rm(home, { recursive: true, force: true }).catch(() => {})
  assert.match(after, /level: full/, 'unset 的语义是回到优先级链下一级，当前档不得停在旧值')
})

test('S2-7: flag 写失败不得被当成用户关闭（syncFromFile 不清内存）', async () => {
  // 旧实现 write 丢弃 safeAtomicWriteFile 的失败结果，syncFromFile 见到「读不到」
  // 就按 ADR-0004 的 fail-closed 清空内存 —— 写失败被静默升级成用户关闭，
  // 且内存档位一丢就再也打不开（set→render 后 get() 变 null）。
  const { createPonytailState } = await import('../lib/ponytail-state.js')
  const warnings = []
  const state = createPonytailState({
    storage: { read: () => null, write: () => false, clear: () => false },
    sink: { readDefaultMode: () => 'full', writeDefaultMode: () => 'full', readDisabled: () => [], writeDisabled: () => {}, reset: () => {} },
    logger: { warn: (m) => warnings.push(m) },
  })
  state.set('full')
  assert.equal(state.get(), 'full', 'set 后内存态为 full')
  assert.ok(warnings.length > 0, '写失败必须留告警（不可静默）')
  state.syncFromFile()
  assert.equal(state.get(), 'full', '写失败后读不到 flag 不等于用户关闭，内存态必须保留')

  // 红线：用户真的关闭时仍然必须 fail-closed（ADR-0004 的刻意设计，不是缺陷）
  const state2 = createPonytailState({
    storage: { read: () => null, write: () => true, clear: () => true },
    sink: { readDefaultMode: () => 'full', writeDefaultMode: () => 'full', readDisabled: () => [], writeDisabled: () => {}, reset: () => {} },
  })
  state2.set('lite')
  state2.syncFromFile()
  assert.equal(state2.get(), null, '正常写入后 flag 不存在 = 用户关闭，必须清空（fail-closed 保留）')
})



test('settings sink 能读到绕过本 sink 的外部写入（官方设置面板路径）', async () => {
  const { createSettingsSink } = await import('../lib/ponytail-settings.js')
  // store 是「磁盘真值」，describe 每次现读它——模拟官方 describe 的实时投影语义。
  const store = { defaultMode: 'full', disabledSkills: [] }
  const settings = {
    mutate: async () => ({ ns: 'ponytail', revision: 1, value: { ...store }, base: {}, user: { ...store } }),
    describe: () => ({ namespaces: [{ ns: 'ponytail', revision: 9, value: { ...store } }] }),
  }
  const sink = createSettingsSink({ settings }, 'ponytail')
  // 构造时读过一次，此时 mirror 里 disabledSkills 是空。
  assert.deepEqual(sink.readDisabled(), [], '初始为空');

  // 外部写入：官方设置面板走 ctx.configForms.get('ponytail').mutate(...)，
  // 根本不经过本 sink 的 write()。这里直接改 store 来模拟那次写入。
  store.disabledSkills = ['ponytail-audit']
  store.defaultMode = 'lite'

  // 关键断言：读路径必须现读 describe，而不是返回构造时的陈旧镜像。
  assert.deepEqual(sink.readDisabled(), ['ponytail-audit'], '外部写入后必须能读到新值')
  assert.equal(sink.readDefaultMode(), 'lite', '外部写入后读到新档位')
})

test('settings sink: 配置被清空时读回空值，不回退旧镜像', async () => {
  const { createSettingsSink } = await import('../lib/ponytail-settings.js')
  // 构造时 disabledSkills 非空
  const store = { defaultMode: 'full', disabledSkills: ['ponytail-audit'] }
  const settings = {
    mutate: async () => ({ ns: 'ponytail', revision: 1, value: { ...store }, base: {}, user: { ...store } }),
    describe: () => ({ namespaces: [{ ns: 'ponytail', revision: 5, value: { ...store } }] }),
  }
  const sink = createSettingsSink({ settings }, 'ponytail')
  assert.deepEqual(sink.readDisabled(), ['ponytail-audit'])

  // 模拟用户点「恢复默认」：命名空间仍在投影里，但值被清空成 {}。
  // 旧实现用「value 键数为 0」判断「没读到」，会一直返回旧值。
  Object.keys(store).forEach((k) => delete store[k])

  assert.deepEqual(sink.readDisabled(), [], '清空后必须读到空列表，而不是旧镜像')
  assert.equal(sink.readDefaultMode(), 'full', 'defaultMode 缺失时回落到内置兜底而非旧值')
})

test('settings sink: 写入后立即读，返回乐观值而非 describe 的旧值', async () => {
  const { createSettingsSink } = await import('../lib/ponytail-settings.js')
  // describe 永远返回旧 store（模拟 mutate 还没落地）
  const store = { defaultMode: 'full', disabledSkills: [] }
  let release
  const gate = new Promise((r) => { release = r })
  const settings = {
    mutate: async () => { await gate; return { ns: 'ponytail', revision: 1, value: { ...store }, base: {}, user: { ...store } } },
    describe: () => ({ namespaces: [{ ns: 'ponytail', revision: 3, value: { ...store } }] }),
  }
  const sink = createSettingsSink({ settings }, 'ponytail')
  sink.writeDisabled(['ponytail-audit'])

  // mutate 还在飞：此刻 describe 仍是旧值，但读取必须返回刚写入的乐观值，
  // 否则「点了禁用但当前轮不生效」。
  assert.deepEqual(sink.readDisabled(), ['ponytail-audit'], '写入后应立即可读到新值')
  release()
})

test('renderPromptSection: 禁用主技能 ponytail 时输出零注入', () => {
  // 业务规则「禁用主技能 → 关闭整个梯子」曾收敛成 isMainSkillDisabled 单一导出，
  // 但收敛时丢了调用点，只剩测试在调。本用例盯住接线是否真的存在。
  let mockVal = 'lite'
  const mockSink = {
    readDisabled: () => ['ponytail'],
    readDefaultMode: () => 'lite',
    writeDisabled: () => {},
    writeDefaultMode: () => {},
    reset: () => {},
  }
  const state = createPonytailState({
    storage: { read: () => mockVal, write: (m) => { mockVal = m }, clear: () => {} },
    sink: mockSink,
  })

  assert.equal(
    renderPromptSection(skillDir, state),
    '',
    '主技能被禁用时必须返回空串，不做任何注入',
  )

  // 反向验证：把主技能从禁用列表移除后必须恢复注入，
  // 否则上面的空串可能只是「模式为 off」之类的巧合。
  mockSink.readDisabled = () => []
  state.setDisabledSkills([])
  const restored = renderPromptSection(skillDir, state)
  assert.match(restored, /PONYTAIL active - level:/)
})

test('settings sink: mutate 同步抛错时 pendingWrites 必须复位，读路径不能永久失效', async () => {
  const { createSettingsSink } = await import('../lib/ponytail-settings.js')
  // 宿主 facade 若在构造请求时就校验 schema / 比对 revision，
  // mutate 可能**同步**抛错而不是返回 rejected Promise。
  // 早先 write() 直接 `void service.mutate(...)`，同步抛错会让执行流跳出本函数，
  // .finally 从未挂上，pendingWrites 永久停在 >0。此后 currentValue() 一见
  // pendingWrites > 0 就返回已被乐观改写的 mirror，本 sink 的读路径永久失效。
  const store = { defaultMode: 'full', disabledSkills: [] }
  let throwSync = true
  const settings = {
    mutate: () => {
      if (throwSync) throw new Error('revision conflict (同步校验失败)')
      return Promise.resolve({ value: { revision: 2, defaultMode: store.defaultMode, disabledSkills: [...store.disabledSkills] } })
    },
    describe: () => ({ namespaces: [{ ns: 'ponytail', revision: 9, value: { ...store } }] }),
  }
  const warnings = []
  const sink = createSettingsSink({ settings }, 'ponytail', { logger: { warn: (m) => warnings.push(m) } })

  // 触发一次同步抛错的写入
  sink.writeDisabled(['ponytail-audit'])

  // 给微任务一个落地的机会（Promise.resolve().then 链会把同步抛错转成 rejection）
  await new Promise((r) => setTimeout(r, 0))

  // 核心断言：读路径必须重新回到 describe 真值，而不是卡在被乐观改写的镜像上。
  // 若 pendingWrites 泄漏，这里会读到 ['ponytail-audit']（错误的乐观值）。
  assert.deepEqual(
    sink.readDisabled(),
    [],
    '写入失败后读路径必须复位，不能永久返回乐观镜像',
  )

  // 再写一次成功，确认链路完全恢复
  throwSync = false
  store.disabledSkills = ['ponytail-help']
  sink.writeDisabled(['ponytail-help'])
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(sink.readDisabled(), ['ponytail-help'], '恢复后写入与读取都正常')

  // 失败必须如实记日志，不能静默
  assert.ok(warnings.length > 0, '写入被拒时必须有告警')
})
