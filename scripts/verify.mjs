import { existsSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parse } from 'yaml'
import { checkEngineRange } from './verify-engine.mjs'

const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'skills')
console.log(`[verify] skillDir: ${skillDir}`)

const entries = await readdir(skillDir, { withFileTypes: true })
const skillDirs = entries.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name).sort()
console.log(`[verify] found ${skillDirs.length} skill directories: ${skillDirs.join(', ')}`)

let ok = true
for (const dir of skillDirs) {
  const p = join(skillDir, dir, 'SKILL.md')
  try { await stat(p) } catch { console.error(`[verify] MISSING ${p}`); ok = false; continue }
  const rawNorm = (await readFile(p, 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const hasFrontmatter = rawNorm.startsWith('---\n') && rawNorm.includes('\n---\n')
  const nameMatch = rawNorm.match(/name:\s*([a-z0-9-]+)/)
  const descMatch = rawNorm.match(/description:\s*["']?(.+)["']?/)
  if (!hasFrontmatter) { console.error(`[verify] ${dir}: missing frontmatter`); ok = false }
  else if (!nameMatch) { console.error(`[verify] ${dir}: missing name`); ok = false }
  else console.log(`[verify] ✓ ${dir} -> ${nameMatch[1]} ${descMatch ? `(${descMatch[1].slice(0,60)})` : ''}`)
}

// 技能描述长度断言：官方 dsh-tool-skill 的 catalogDescriptionMaxLength 默认 500
// （dsh-tool-skill/lib/index.js:52），超长会在模型目录里被截断成 "...", 触发词可能整段丢失。
// 断言对象是 skills/descriptions.{lang}.json —— 那才是真正下发给模型目录的字符串；
// SKILL.md frontmatter 的 description 是上游原文（可超长，宿主只在选中文言时才用）。
const DESC_MAX = 500
const skillIds = skillDirs
for (const lang of ['zh', 'en']) {
  let table
  try {
    table = JSON.parse(await readFile(join(skillDir, `descriptions.${lang}.json`), 'utf8'))
  } catch (err) {
    console.error(`[verify] descriptions.${lang}.json 读取失败：${err instanceof Error ? err.message : String(err)}`)
    ok = false
    continue
  }
  for (const id of skillIds) {
    const desc = table[id]
    if (typeof desc !== 'string' || desc.length === 0) {
      console.error(`[verify] descriptions.${lang}.json 缺少 ${id}`)
      ok = false
      continue
    }
    if (desc.length > DESC_MAX) {
      console.error(`[verify] ${id} (${lang}) description ${desc.length} chars > ${DESC_MAX} (模型目录会截断)`)
      ok = false
    }
  }
}
console.log(`[verify] ✓ 技能描述 zh/en 各 ${skillIds.length} 项且均在 ${DESC_MAX} 内`)

// SKILL.md frontmatter 必须保持上游英文原文：模型读到的指令正文不应被中文化，
// 而描述的两种语言由配置选择（见 skills/descriptions.*.json）。
for (const dir of skillDirs) {
  const p = join(skillDir, dir, 'SKILL.md')
  const rawNorm = (await readFile(p, 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const end = rawNorm.indexOf('\n---\n')
  const fm = parse(rawNorm.slice(4, end))
  if (typeof fm?.description !== 'string' || fm.description.trim() === '') {
    console.error(`[verify] ${dir}: frontmatter description 缺失`)
    ok = false
    continue
  }
  const cjk = fm.description.match(/[\u4e00-\u9fa5]/)
  if (cjk) {
    console.error(`[verify] ${dir}: frontmatter description 含中文「${cjk[0]}」（上游真源为英文）`)
    ok = false
  }
}

// 技能卡是模型会真的读到的内容：退役的配置路径或链路数写在里面会主动误导模型去改不生效的文件
for (const dir of skillDirs) {
  const p = join(skillDir, dir, 'SKILL.md')
  const rawNorm = (await readFile(p, 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const body = rawNorm.slice(rawNorm.indexOf('\n---\n') + 5)
  // 上游原文里的宿主落点对 DSH 全是错的（XDG/APPDATA 路径、Claude Code 的 /plugin 自动更新），
  // 因此这些表述在 DSH 侧同样要判失败：模型读到会带用户去改不存在的路径。
  const retired = body.match(
    /\$DSH_HOME\/ponytail\/config\.json|环境变量 > 配置文件|四级|~\/\.config\/ponytail|%APPDATA%\\ponytail|\/plugin marketplace update/,
  )
  if (retired) {
    console.error(`[verify] ${dir}: 技能正文含对 DSH 无效的表述「${retired[0]}」（模型会读到并据此误导用户）`)
    ok = false
  }
}

// 技能正文改写清单（#16）：正文以上游英文原文为基准，本地改写逐条登记在
// docs/upstream-rewrites.md 的 JSON 清单里。上游同步若把某处改写覆盖回原文，
// 断言片段消失、门禁变红；有意撤销改写时必须同步更新清单并写 CHANGELOG。
{
  const rewriteDocPath = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'upstream-rewrites.md')
  const rewriteDoc = await readFile(rewriteDocPath, 'utf8').catch(() => '')
  const jsonBlock = rewriteDoc.match(/```json\n([\s\S]*?)```/)
  let rewrites = null
  if (!jsonBlock) {
    console.error('[verify] FAIL: docs/upstream-rewrites.md 缺失或没有 ```json 改写清单')
    ok = false
  } else {
    try {
      rewrites = JSON.parse(jsonBlock[1])
    } catch (err) {
      console.error('[verify] FAIL: 改写清单不是合法 JSON：' + (err instanceof Error ? err.message : String(err)))
      ok = false
    }
  }
  if (Array.isArray(rewrites)) {
    let rewritesOk = true
    if (rewrites.length === 0) {
      console.error('[verify] FAIL: 改写清单为空（至少登记 ponytail-debt 与 ponytail-gain 的已知改写）')
      rewritesOk = false
    }
    for (const entry of rewrites) {
      const id = entry?.skill
      const needle = entry?.assert
      if (typeof id !== 'string' || typeof needle !== 'string' || needle.length === 0) {
        console.error('[verify] FAIL: 改写清单条目缺少 skill / assert：' + JSON.stringify(entry))
        rewritesOk = false
        continue
      }
      if (!skillDirs.includes(id)) {
        console.error(`[verify] FAIL: 改写清单指向不存在的技能 ${id}`)
        rewritesOk = false
        continue
      }
      const body = await readFile(join(skillDir, id, 'SKILL.md'), 'utf8')
      if (!body.includes(needle)) {
        console.error(`[verify] FAIL: ${id} 的已登记本地改写片段消失：${needle}（上游同步可能覆盖了本地修复；有意撤销请同步更新 docs/upstream-rewrites.md）`)
        rewritesOk = false
      }
    }
    if (rewritesOk) console.log(`[verify] ✓ 上游改写清单 ${rewrites.length} 条全部仍在技能正文中`)
    ok = rewritesOk && ok
  } else if (rewrites !== null) {
    // 清单被写成对象（如 {"rewrites": [...]}）时，上面的数组分支整段跳过，
    // 改写保护会无声消失。缺块与 JSON 解析失败已各自报错，这里只兜「解析成功但不是数组」。
    console.error('[verify] FAIL: docs/upstream-rewrites.md 的改写清单必须是数组')
    ok = false
  }
}

console.log(`\n[verify] expected 7 skills, found ${skillDirs.length} -> ${skillDirs.length === 7 ? 'PASS' : 'FAIL'}`)
if (skillDirs.length !== 7) ok = false

const expected = ['ponytail', 'ponytail-audit', 'ponytail-debt', 'ponytail-gain', 'ponytail-help', 'ponytail-review', 'ponytail-task-to-pr']
for (const n of expected) {
  if (!skillDirs.includes(n)) { console.error(`[verify] missing expected skill: ${n}`); ok = false }
}

// 额外检查 lib 产出与关键文件
const checks = [
  'lib/ponytail.js',
  'lib/ponytail-commands.js',
  'lib/ponytail-config.js',
  'lib/ponytail-instructions.js',
  'lib/ponytail-priority.js',
  'lib/ponytail-remote.js',
  'lib/ponytail-skills.js',
  'lib/ponytail-state.js',
  'lib/client.js',
  'cordis.patch.yml',
  'package.json',
  'skills/ponytail/SKILL.md',
  'skills/ponytail-review/SKILL.md',
  'skills/ponytail-task-to-pr/SKILL.md',
  'skills/descriptions.zh.json',
  'skills/descriptions.en.json',
]
for (const rel of checks) {
  const p = resolve(dirname(fileURLToPath(import.meta.url)), '..', rel)
  try { await stat(p); console.log(`[verify] ✓ ${rel}`) } catch { console.error(`[verify] MISSING ${rel}`); ok = false }
}

// lib/client.* 只允许 client.js：客户端产物唯一来源是 scripts/build-client.mjs，不走 tsc。
// 历史上 tsc 生成的 client.d.ts 与 source map 是孤儿文件，却会被 files:["lib/"] 带进发布包；
// exports 的 "./client" 又没有 types 条件，TypeScript 可能命中这份空声明。
{
  const libDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'lib')
  const stray = (await readdir(libDir)).filter((name) => name.startsWith('client.') && name !== 'client.js')
  if (stray.length > 0) {
    console.error('[verify] FAIL: lib/ 残留非构建源生成的 client 产物：' + stray.join(', '))
    ok = false
  } else {
    console.log('[verify] ✓ lib/client.* 只有 client.js')
  }
}

// 不应注册任何 tool 的静态检查：src/ 全部 .ts 中不应出现 ctx.tools.register 或 defineTool
// （扫描整个 src/ 而非单文件，保证新增模块（如 ponytail-state.ts）也在覆盖内）
const srcDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src')
let badTool = null
for (const f of (await readdir(srcDir)).filter(f => f.endsWith('.ts'))) {
  const code = await readFile(join(srcDir, f), 'utf8')
  const m = code.match(/\btools\s*\.\s*register\b|\bdefineTool\b/i)
  if (m) { badTool = `${f}: ${m[0]}`; break }
}
if (badTool) { console.error(`[verify] FAIL: found tool registration (must not register tools): ${badTool}`); ok = false }
else console.log('[verify] ✓ no tool registration')

// UI 落点门禁：本插件只在「插件卡片详情」提供配置面板（plugins.bundle.config，key 为包名），
// 并在会话输入区上方提供常驻工作条（conversation.input.dock，id 为 ponytail-qstrip）。
// 2026-10-04 实测确认：宿主 listBundles 的 name 即包名，卡片详情页按 entryKey 匹配即可命中。
// 禁止再往 settings.section / sidebar.footer.action / shell.overlay / plugins.item 等位置加落点。
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const clientSrc = await readFile(join(rootDir, 'scripts', 'build-client.mjs'), 'utf8')
const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
const clientCode = stripComments(clientSrc)
const dockSrc = stripComments(await readFile(join(rootDir, 'src', 'client-dock.js'), 'utf8'))
const clientLocaleCode = clientCode + '\n' + dockSrc
const slotCalls = [...clientCode.matchAll(/ctx\.slots\.inject\(\s*(['"`])([^'"`]+)\1/g)].map((m) => m[2])
const allowed = ['plugins.bundle.config', 'conversation.input.dock']
const extra = slotCalls.filter((s) => !allowed.includes(s))
// 插槽 key 必须等于发布包名（当前仓库只维护 scoped 包名，构建期从 package.json 注入），
// 判据为「要么是未插值的字面量包名，要么是构建期注入的 PACKAGE_NAME」，
// 并额外确认脚本确实从 package.json 读取 name，防止出现自造常量。
const keyByLiteral = /key:\s*["']@wenaixi\/dsh-ponytail["']/.test(clientSrc)
const keyByInterpolation = clientSrc.includes('key: "${PACKAGE_NAME}"') && /package\.json/.test(clientSrc)
if (extra.length > 0) {
  console.error('[verify] FAIL: 出现多余 UI 落点 ' + extra.join(', ') + '（会让面板在多个位置重复出现）')
  ok = false
} else if (!keyByLiteral && !keyByInterpolation) {
  console.error('[verify] FAIL: plugins.bundle.config 未以包名为 key 注册')
  ok = false
} else {
  console.log('[verify] ✓ client UI slots: plugins.bundle.config (key = 包名) + conversation.input.dock (ponytail-qstrip)')
}
// 客户端 i18n 接入反向断言：面板文案必须经 ctx.locale 双语字典（C6），
// 产物构建脚本不得回退到硬编码中文文案（t( 调用之外无中文字符串字面量，字典 JSON 除外）。
const clientArtifact2 = await readFile(join(rootDir, 'lib', 'client.js'), 'utf8')
const artifactCode = stripComments(clientArtifact2)
const requiredInject = ['slots', 'locale', 'configForms', 'remote']
const parseInject = (code) => {
  const m = code.match(/exports\.inject\s*=\s*\[([^\]]*)\]/)
  return m ? [...m[1].matchAll(/["']([^"']+)["']/g)].map((item) => item[1]) : []
}
const injectProblems = []
for (const [label, code] of [['scripts/build-client.mjs', clientCode], ['lib/client.js', artifactCode]]) {
  if (!code.includes('ctx.locale.register(NS')) injectProblems.push(label + ' 缺 ctx.locale.register')
  const declared = parseInject(code)
  for (const svc of requiredInject) {
    if (!declared.includes(svc)) injectProblems.push(`${label} exports.inject 缺 ${svc}`)
  }
}
if (injectProblems.length > 0) {
  console.error('[verify] FAIL: 客户端必须接入 ctx.locale（register + bind）并完整注入：' + injectProblems.join('；'))
  ok = false
} else {
  console.log('[verify] ✓ client exports.inject 覆盖 slots/locale/configForms/remote')
}
if (!clientCode.includes('t("level." + source.level)')) {
  console.error('[verify] FAIL: 诊断链 label 必须经字典按 level 覆盖（英文界面不可显示中文 label）')
  ok = false
}
console.log('[verify] ✓ client i18n via ctx.locale (bilingual panel)')

// locale 键集正向契约（独立于当前字典）：必需键来自去注释客户端源码里的真实消费字面量，
// 加上消费者明确枚举的动态键；若 zh/en 同时删除仍有消费者的键（如 mode.ultra / chain.hit /
// confirm.resetLocked），requiredKeys 不会跟着缩小，missingT 必然报出。meta 归 docs-verify。
const zhDict = JSON.parse(await readFile(join(rootDir, 'locale', 'zh.json'), 'utf8'))
const enDict = JSON.parse(await readFile(join(rootDir, 'locale', 'en.json'), 'utf8'))
const resolveKey = (dict, key) => dict[key]
const LOCALE_KEY_NAMESPACES = [
  'button', 'chain', 'confirm', 'dock', 'error', 'lang', 'level', 'location',
  'mode', 'panel', 'priority', 'problem', 'skills', 'state', 'toast',
]
const consumedKeyLiterals = new Set(
  [...clientLocaleCode.matchAll(/["']([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+)["']/g)]
    .map((m) => m[1])
    .filter((key) => LOCALE_KEY_NAMESPACES.some((ns) => key.startsWith(ns + '.'))),
)
const DYNAMIC_LOCALE_KEYS = {
  problem: ['env', 'patch'],
  level: ['env', 'patch', 'fallback'],
  location: ['env', 'patch', 'fallback'],
}
const dynamicConsumedKeys = new Set()
for (const [ns, suffixes] of Object.entries(DYNAMIC_LOCALE_KEYS)) {
  if (!clientLocaleCode.includes(`"${ns}." +`)) continue
  for (const suffix of suffixes) dynamicConsumedKeys.add(`${ns}.${suffix}`)
}
const requiredKeys = [...new Set([...consumedKeyLiterals, ...dynamicConsumedKeys])].sort()
const messageKeys = Object.keys(zhDict).filter((k) => k !== 'meta')
const missingT = requiredKeys.filter((k) => typeof resolveKey(zhDict, k) !== 'string' || typeof resolveKey(enDict, k) !== 'string')
const orphanKeys = messageKeys.filter((k) => !requiredKeys.includes(k))
const zhKeys = Object.keys(zhDict).sort()
const enKeys = Object.keys(enDict).sort()
if (JSON.stringify(zhKeys) !== JSON.stringify(enKeys)) {
  console.error('[verify] FAIL: zh/en locale 键集不一致')
  ok = false
}
if (missingT.length > 0) {
  console.error('[verify] FAIL: t() 引用但 locale 字典缺失的键: ' + missingT.join(', '))
  ok = false
} else if (orphanKeys.length > 0) {
  console.error('[verify] FAIL: locale 存在无消费者消息键（死键只删不补）: ' + orphanKeys.join(', '))
  ok = false
} else {
  console.log(`[verify] ✓ locale 消息键 ${requiredKeys.length} 个（源码消费字面量 ${consumedKeyLiterals.size} + 动态展开 ${dynamicConsumedKeys.size}）全部在 zh/en 字典中`)
}

// 优先级链 location 本地化反向断言：宿主下发的 fallback location 是中文「代码常量」，
// 直接拼接 source.location 会让英文界面出现同一面板里唯一未翻译的宿主文案。
{
  const localizedByLevel = /"location\." \+ source\.level/.test(clientArtifact2)
  const noRawConcat = !/source\.location\s*\+/.test(clientArtifact2)
  if (!localizedByLevel || !noRawConcat) {
    console.error('[verify] FAIL: 优先级链 location 必须按 level 查本地字典，不得直接拼接 source.location')
    ok = false
  } else {
    console.log('[verify] ✓ priority chain location localized by level')
  }
}


// 客户端产物不得残留宿侧 Node API（C4 回归断言）：lib/client.js 是浏览器 CJS factory，
// `import.meta` / `process.` 在 <script src> 上下文是 SyntaxError，会让整个 combo 加载失败
// （面板静默消失，0.6~0.9 教训同族）。此断言针对产物本身，而非本脚本源码。
const clientArtifact = await readFile(join(rootDir, 'lib', 'client.js'), 'utf8')
if (clientArtifact.includes('import.meta') || clientArtifact.includes('process.')) {
  console.error('[verify] FAIL: lib/client.js 含宿侧 Node API 残留（import.meta/process.），浏览器加载必崩')
  ok = false
} else {
  console.log('[verify] ✓ lib/client.js 无 Node API 残留（import.meta/process.）')
}

// 客户端产物的 require 目标必须全在 dsh.client.inject ∪ peerDependencies 里。
// 上一次真实事故：lib/client.js 直接 require("@deepseek-ai/dsh-client-ui-primitives")，
// 而 package.json 的 inject 只声明了 locale 与 ui-settings —— 宿主把浏览器模块表
// 收窄时，这个 require 会抛错、整个 client factory 加载失败，配置面板静默消失。
{
  const clientPkg = JSON.parse(await readFile(join(rootDir, 'package.json'), 'utf8'))
  const declared = new Set([
    ...((clientPkg.dsh?.client?.inject) ?? []),
    ...Object.keys(clientPkg.peerDependencies ?? {}),
    ...Object.keys(clientPkg.dependencies ?? {}),
  ])
  const required = [...clientArtifact.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1])
  const missing = [...new Set(required)].filter((name) => !declared.has(name))
  if (missing.length > 0) {
    console.error(
      `[verify] FAIL: lib/client.js require 了未声明的包（须补进 dsh.client.inject 或 peerDependencies）：${missing.join(', ')}`,
    )
    ok = false
  } else {
    console.log('[verify] ✓ lib/client.js 的 require 目标全部已在 dsh.client.inject / peer 中声明')
  }
}


// 技能描述单一真源反向断言：描述只能来自 skills/descriptions.{lang}.json，
// 出现「懒人模式本体」等硬编码短摘要即失败（防漂移回潮）。
// 客户端构建脚本不得出现硬编码技能描述（描述经 remote 快照下发，按配置语言取）。
// 接线门禁必须对「去注释后的代码」断言：旧正则只能命中文档注释，
// 真实接线（ctx.configForms.get("ponytail") / ctx.get("remote." + ns)）回归时门禁仍会 PASS。
const clientDrift = clientCode.match(/懒人模式本体|过度设计评审|全仓过度设计审计|债务台账收割|收益看板：展示[^，。]*|速查卡：模式/)
if (clientDrift) {
  console.error(`[verify] FAIL: build-client.mjs 出现硬编码技能描述（必须由 remote 快照下发）：${clientDrift[0]}`)
  ok = false
}
console.log('[verify] ✓ skill description single-source (skills/descriptions.{lang}.json)')

// 官方配置组合的接线契约（替代已失效的 settings.register 断言）：
// @deepseek-ai/dsh-settings@0.2.0-rc.2 没有 register 方法（全文件 0 次 register）——命名空间由
// 「唯一 profile 条目 + 含 volatile 字段的 Config」自动产生（dsh-settings/lib/index.js:413-464，
// volatileForm(schema) === undefined 即跳过该条目）。因此这里断言的是让命名空间出现的三个前提。
const hostSrc = stripComments(await readFile(join(rootDir, 'src', 'ponytail.ts'), 'utf8'))
const settingsSrc = stripComments(await readFile(join(rootDir, 'src', 'ponytail-settings.ts'), 'utf8'))
const ponytailPatch = await readFile(resolve(rootDir, 'cordis.patch.yml'), 'utf8')
const remoteSrc = stripComments(await readFile(join(rootDir, 'src', 'ponytail-remote.ts'), 'utf8'))
const officialConfigChecks = [
  ['Config 含 volatile 的 defaultMode（纯类型节点，单个非法手写值不得掀翻整插件）', /defaultMode: Schema\.any\(\)\.volatile\(\)/.test(hostSrc)],
  ['Config 含 volatile 的 disabledSkills（同上，读侧过滤字符串）', /disabledSkills: Schema\.any\(\)\.volatile\(\)/.test(hostSrc)],
  ['defaultMode 仍无 Schema 默认值（否则补丁的缺省与显式写入不可区分，诊断面板失去判别力）', !/defaultMode:\s*Schema[^\n]*\.default\(/.test(hostSrc)],
  ['cordis.patch.yml 保持纯 insert 形态（官方 bundle 惯例；重启后 overlay 行被 Include 激活、config-editor 认，无需 profile 顶层条目）', /- insert:\s*\n(?:\s+- id: ponytail\b)/.test(ponytailPatch) && !/^- id: ponytail\b/m.test(ponytailPatch)],
  ['配置通道经 settings.mutate 写入（官方路径；重叠写不携带过期 revision）', /const fence = pendingWrites === 0 \? revision : undefined/.test(settingsSrc) && /mutate\(namespace, ops, fence\)/.test(settingsSrc)],
  ['patchMode 实时读取 volatile 引用（非启动快照）', /readVolatile\(resolved\.defaultMode\)/.test(hostSrc)],
  ['删除不存在的 settings.register 调用', !/settings\.register\(|service\.register\('ponytail'/.test(hostSrc)],
  ['远程服务命名空间为 ponytail（客户端挂成 ctx.remote.ponytail）', /super\(ctx, 'ponytailRemote', \{ namespace: 'ponytail' \}\)/.test(remoteSrc)],
  ['远程通道只暴露只读端点 snapshot', /@Remote\(\s*['"]snapshot['"]\s*\)/.test(remoteSrc)],
  ['远程通道不含写端点（写操作归 settings）', !/@Remote\(\s*['"](set|write|update|reset|toggle)['"]\s*\)/.test(remoteSrc)],
  ['技能描述语言为无默认值的 volatile 字段（未配置与显式 zh 可区分，跟随宿主；读侧 resolveSkillLang 归一）', /skillDescriptionLang: Schema\.any\(\)\.volatile\(\)/.test(hostSrc) && !/skillDescriptionLang:\s*Schema[^\n]*\.default\(/.test(hostSrc)],
  ['技能元数据随远程通道提供（readSkillMeta 按语言下发）', /export function readSkillMeta\(\s*lang\?: SkillLang[,)]/.test(remoteSrc)],
  ['远程快照携带技能描述语言与 7 项元数据', /skills: readSkillMeta\(skillLang\)/.test(hostSrc)],
  ['描述语言变更触发技能目录失效（否则模型侧读旧语言）', /touched\.has\('skillDescriptionLang'\)/.test(hostSrc)],
  ['src/ponytail-http.ts 已删除（不再有自制端点）', !existsSync(join(rootDir, 'src', 'ponytail-http.ts'))],
  ['宿主不再注入 webServer', !/webServer/.test(hostSrc)],
  ['宿主不注册 HTTP 路由', !/api\/plugins\/ponytail/.test(hostSrc)],
  ['客户端经 configForms.get 读取官方配置', /ctx\.configForms\.get\(["']ponytail["']\)/.test(clientCode)],
  ['客户端经 whileServed 跟随命名空间', /configForms\.whileServed\(\s*\[\s*['"]ponytail['"]/.test(clientCode)],
  ['客户端注入 configForms 服务', /exports\.inject\s*=\s*\[[^\]]*["']configForms["']/.test(clientCode)],
  ['客户端经 remote 读取只读推导值', /ctx\.get\(["']remote\./.test(clientCode)],
  ['客户端不再请求自制 HTTP 端点', !/\/api\/plugins\/ponytail/.test(clientCode)],
]
const failedOfficial = officialConfigChecks.filter(([, pass]) => !pass).map(([name]) => name)
if (failedOfficial.length > 0) {
  console.error('[verify] FAIL: 官方配置组合接线不完整：' + failedOfficial.join('、'))
  ok = false
} else {
  console.log('[verify] ✓ official plugin-config wiring (volatile Config + settings channel + profile entry)')
}

// 检查 engines.dsh 与 dsh 相关 peerDependencies 同代（判据见 verify-engine.mjs）
const pkgData = JSON.parse(await readFile(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'))
// 带上包名：判定只看 dsh 系 peer，react/cordis/schemastery 的 ^ / ~ 范围不参与
const peerEntries = Object.entries(pkgData.peerDependencies ?? {}).map(([name, range]) => ({ name, range: String(range) }))
const engineCheck = checkEngineRange(pkgData.engines?.dsh, peerEntries)
if (!engineCheck.ok) {
  console.error('[verify] FAIL: ' + engineCheck.message)
  ok = false
} else {
  console.log('[verify] ✓ ' + engineCheck.message)
}

// 检查 cordis.patch.yml 用 YAML 解析后的条目名等于 package.json.name
const patch = await readFile(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'cordis.patch.yml'), 'utf8')
const patchDoc = parse(patch)
const patchEntries = Array.isArray(patchDoc)
  ? patchDoc.flatMap((item) => (Array.isArray(item?.insert) ? item.insert : []))
  : []
const patchEntry = patchEntries.find((entry) => entry?.id === 'ponytail')
if (patchEntry?.name === pkgData.name) console.log('[verify] ✓ cordis.patch.yml uses package name')
else {
  console.error(`[verify] FAIL: cordis.patch.yml 的 ponytail name=${String(patchEntry?.name)}，应等于 package.json.name=${pkgData.name}`)
  ok = false
}

// 跨平台路径门禁（见 docs/adr/0005）：
// 存储路径必须由 DSH 数据根解析得出，不得出现平台判断或平台特定路径字面量。
// 1A 下沉后已无豁免：旧平台位置（APPDATA / XDG_CONFIG_HOME / ~/.config）的兼容读取
// 随 getLegacyConfigDir 一并删除，src/ 下任何位置出现平台约定即判失败。
// 已移除：1A 迁移后 src/ 下无平台位置兼容分支
const platformPathPattern = /%APPDATA%|XDG_CONFIG_HOME|process\.platform|\.config[\\/]ponytail|AppData[\\/]Roaming/
const offenders = []
for (const f of (await readdir(srcDir)).filter(f => f.endsWith('.ts'))) {
  const code = await readFile(join(srcDir, f), 'utf8')
  const m = code.match(platformPathPattern)
  if (m) offenders.push(`src/${f}: ${m[0]}`)
}
// 客户端面板文案同样不得出现平台特定路径（唯一来源为构建期脚本，产物同源）
for (const rel of ['scripts/build-client.mjs', 'lib/client.js']) {
  const code = await readFile(resolve(dirname(fileURLToPath(import.meta.url)), '..', rel), 'utf8')
  const m = code.match(/%APPDATA%|XDG_CONFIG_HOME/)
  if (m) offenders.push(`${rel}: ${m[0]}`)
}
if (offenders.length > 0) {
  console.error(`[verify] FAIL: platform-specific path literal found (must resolve via DSH home): ${offenders.join(', ')}`)
  ok = false
} else console.log('[verify] ✓ no platform-specific path literals')

console.log(`\n[verify] ${ok ? 'ALL PASS' : 'FAIL'}`)
process.exit(ok ? 0 : 1)
