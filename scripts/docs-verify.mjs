import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { minVersion, validRange } from 'semver'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
const read = (file) => readFile(resolve(root, file), 'utf8')
const failures = []

// 本地版本号只由 package.json 决定，门禁只校验它的形状，不在文档里比对具体版本号（ADR-0010）
if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) failures.push('package.json.version 必须是本地标准 SemVer')

// README 不承载版本对照（ADR-0010）：版本号散落在多处必然漂移，npm 页面也不需要核验日期。
// 这里锁两件事：README 仍说出「独立维护 / maintained independently」定性策略，且指向上游仓库。
const readme = await read('README.md')
const readmeZh = await read('README.zh-CN.md').catch(() => '')
for (const text of ['https://github.com/DietrichGebert/ponytail']) {
  if (!readme.includes(text)) failures.push('README 缺少：' + text)
}
if (!readme.includes('maintained independently') && !readmeZh.includes('独立维护')) {
  failures.push('README 缺少独立维护策略说明')
}
if (readme.includes('bump:dsh')) failures.push('README 仍包含已废弃的 bump:dsh')

// 开发命令必须真的可运行：本仓没有 dsh 的 script/devDependency，
// `pnpm dsh` 在 node_modules/.bin 里找不到可执行文件，全局安装的 dsh 才是正确用法。
const readmePairs = [['README.md', readme]]
if (readmeZh) readmePairs.push(['README.zh-CN.md', readmeZh])
for (const [file, text] of readmePairs) {
  if (/pnpm dsh\b/.test(text)) failures.push(file + ' 仍把 pnpm dsh 当作可运行命令')
}

// 开发命令必须列出真正的测试入口：package.json 的 test 是行为套件加其列出的其余 Node 测试套件，
// README 只写 behavior.test.mjs 会让贡献者跳过打包、导出等门禁。
for (const [file, text] of readmePairs) {
  if (!/\bpnpm test\b/.test(text)) failures.push(file + ' 的开发命令未列出 pnpm test（真正的测试入口）')
}

const changelog = await read('CHANGELOG.md')
if (!changelog.includes('## [' + pkg.version + ']')) failures.push('CHANGELOG 缺少 ' + pkg.version + ' 段')

// ADR-0010 决策 3：CHANGELOG 顶部是外部贡献者随包能看到的唯一参考快照，
// 必须在前 10 行内写出上游参考版本；静默消失等于版本对照失效。
const changelogHead = changelog.split('\n').slice(0, 10).join('\n')
if (!changelogHead.includes('4.10.3')) failures.push('CHANGELOG 前 10 行缺少上游参考快照 4.10.3（ADR-0010 决策 3）')

const publish = await read('.github/workflows/publish.yml')
const ciWorkflow = await read('.github/workflows/ci.yml')
const hardcodedCount = /Behavior tests\s*\(\d+\s+cases\)|\b\d+\s+(?:cases|tests)\b|测试用例[：:]\s*\d+/i
for (const [file, text] of [
  ...readmePairs,
  ['CHANGELOG.md', changelog],
  ['.github/workflows/ci.yml', ciWorkflow],
  ['.github/workflows/publish.yml', publish],
]) {
  if (hardcodedCount.test(text)) failures.push(`${file} 写死测试数量（计数会漂移，应去掉数字）`)
}

// 发布后 gitHead 审计：npm 上的 gitHead 是发布时的提交快照，tag 被移动或重打后两者
// 永久错位（5.6.13 就是同树不同提交）。校验步骤被删掉就等于这个风险再也不被发现。
const gitHeadGuardParts = [
  'npm view "@wenaixi/dsh-ponytail@$VERSION" gitHead',
  'git rev-parse "v$VERSION^{commit}"',
  'git rev-parse "$NPM_GITHEAD^{tree}"',
  'git rev-parse "$TAG_COMMIT^{tree}"',
]
for (const part of gitHeadGuardParts) {
  if (!publish.includes(part)) failures.push('publish.yml 缺少发布后 gitHead 与 tag 提交的一致性校验：' + part)
}

// pnpm 最低版本的口径必须一致：README 徽章是展示面，真源是 workflow 里
// pnpm/action-setup 固定的 version。徽章写一个 CI 从未验证过的 major，等于对用户做假承诺。
// action 引用既可能是可移动 tag（@v4），也可能是安全加固后的 40 位 commit SHA，
// 两种形态都要能读到其后的 version 输入。
const workflowMajors = [ciWorkflow, publish].map((workflow) =>
  [...workflow.matchAll(/pnpm\/action-setup@(?:v\d+|[0-9a-f]{40})[\s\S]{0,120}?version:\s*(\d+)/g)].map((match) => match[1]),
)
if (workflowMajors.some((list) => list.length !== 1)) {
  failures.push('ci/publish workflow 必须各自恰好声明一个 pnpm/action-setup 固定 major，不得为空或重复')
}
const pnpmMajors = new Set(workflowMajors.flat())
if (pnpmMajors.size !== 1) failures.push('workflow 之间的 pnpm major 必须唯一且一致：' + [...pnpmMajors].join(' / '))
for (const [file, text] of readmePairs) {
  const badge = text.match(/pnpm-%3E%3D(\d+)/)
  if (badge === null) failures.push(file + ' 缺少 pnpm 徽章')
  else if (pnpmMajors.size === 1 && !pnpmMajors.has(badge[1])) {
    failures.push(`${file} 的 pnpm 徽章 >=${badge[1]} 与 workflow 固定的 pnpm ${[...pnpmMajors].join('/')} 不一致`)
  }
}

// Node 最低版本的口径必须一致：README 徽章是展示面，真源是 package.json 的 engines.node。
// 徽章落后时用户会按徽章装旧版 Node，然后在安装期被 engine 拒绝，却不知道是谁在拒绝。
const nodeRange = pkg.engines?.node
if (typeof nodeRange !== 'string' || nodeRange.length === 0) {
  failures.push('package.json 缺少 engines.node')
} else {
  for (const [file, text] of readmePairs) {
    const badge = text.match(/badge\/node-([^)\s]+)/)
    if (badge === null) failures.push(file + ' 缺少 Node 徽章')
    else {
      // 去掉末尾的 shields 颜色段，再解码成人类可读的区间。
      const raw = badge[1].replace(/-[0-9A-Fa-f]{6,8}$/, '')
      let message = raw
      try { message = decodeURIComponent(raw) } catch { /* 解码失败时保留原文参与比对 */ }
      // engines.node 可能是 `a || b` 这样的多段：每段的下界都必须在徽章里出现。
      for (const alternative of nodeRange.split('||').map((part) => part.trim())) {
        const floor = alternative.replace(/^[\^~>=<]+/, '')
        if (!message.includes(floor)) {
          failures.push(`${file} 的 Node 徽章 ${message} 未覆盖 engines.node ${nodeRange}（缺 ${floor}）`)
        }
      }
    }
  }
}

const adr = await read('docs/adr/0008-independent-local-versioning.md')
for (const text of ['5.0.0', '4.10.3', '独立', '不再由版本脚本生成']) {  // ADR-0008 是历史决策快照，版本号不随之更新
  if (!adr.includes(text)) failures.push('ADR-0008 缺少：' + text)
}

// 版本对照的真源落点是项目记忆库（ADR-0010）。它被 .gitignore 排除，缺失时不判失败；
// 存在时必须写全「上游参考」与「独立演进」，否则维护者失去版本对照。
const memory = await read('CLAUDE.md').catch(() => null)
if (memory !== null) {
  for (const text of ['上游参考', '独立演进', '4.10.3']) {
    if (!memory.includes(text)) failures.push('CLAUDE.md 缺少版本对照项：' + text)
  }
}

// ---------------------------------------------------------------------------
// 文档陈述一致性反向断言（第 7 轮修复的回归锁）
// ---------------------------------------------------------------------------

// 1) 裸 /ponytail 只报告当前等级（src/ponytail-commands.ts 的 reportOnly 分支，switched:false），
//    文档不得把它写成切档/激活命令：用户照做后没反应，会以为插件失效。
const switchVerbPattern = /switch|activate|enable|切到|切档|启用|激活/i
for (const [file, text] of readmePairs) {
  for (const line of text.split('\n')) {
    if (/^\/ponytail\s{2,}/.test(line) && switchVerbPattern.test(line) && !/report|报告/i.test(line)) {
      failures.push(file + ' 把裸 /ponytail 写成切档：' + line.trim())
    }
  }
}
const helpCard = await read('skills/ponytail-help/SKILL.md')
if (/(?:Resume anytime with|activate manually with) `\/ponytail`/.test(helpCard)) {
  failures.push('ponytail-help 仍把裸 /ponytail 写成恢复/激活命令')
}
if (/\|\s*\*\*Full\*\*\s*\|\s*`\/ponytail`\s*\|/.test(helpCard)) {
  failures.push('ponytail-help 的 Levels 表仍把裸 /ponytail 当作 Full 的触发命令')
}

// 2) 本插件只支持 DSH：帮助卡不得再教其它宿主的调用方式。
if (/\b(?:Codex|Claude Code|OpenCode)\b/.test(helpCard)) {
  failures.push('ponytail-help 仍出现非 DSH 宿主名（本插件只支持 DSH）')
}

// 3) 技能描述是 zh/en 双语（按 skillDescriptionLang 或宿主 locale 选择），正文才是上游英文原文；
//    容灾提示词 getFallbackInstructions 是英文。CONTEXT.md 与 locale 不得再写旧说法。
const context = await read('CONTEXT.md')
for (const stale of ['保持中文不翻译', '6 个中文', '中文硬编码应急提示词']) {
  if (context.includes(stale)) failures.push('CONTEXT.md 含过时陈述：' + stale)
}
const zhLocale = JSON.parse(await read('locale/zh.json'))
const enLocale = JSON.parse(await read('locale/en.json'))
// 宿主 readPluginMeta 只读嵌套 meta（package-meta.ts），扁平 meta.title/meta.description
// 曾是第二份真源并与嵌套值分叉。现在只认嵌套；缺键显式失败，不再用 ?? '' 静默跳过。
const zhMetaDescription = zhLocale.meta?.description
if (typeof zhMetaDescription !== 'string' || zhMetaDescription.length === 0) {
  failures.push('locale/zh.json 缺嵌套 meta.description（宿主 readPluginMeta 只读 meta.title / meta.description）')
} else if (/6 个中文/.test(zhMetaDescription)) {
  failures.push('locale/zh.json 的 meta.description 仍写「6 个中文」技能')
}
for (const [lang, dict] of [['zh', zhLocale], ['en', enLocale]]) {
  for (const field of ['title', 'description']) {
    const value = dict.meta?.[field]
    if (typeof value !== 'string' || value.trim().length === 0) {
      failures.push(`locale/${lang}.json 缺非空嵌套 meta.${field}`)
    }
  }
}

// 4) 版本对照的唯一落点是 CLAUDE.md（ADR-0010）：README 不得承载上游版本号。
for (const [file, text] of readmePairs) {
  if (/4\.10\./.test(text)) failures.push(file + ' 含上游版本号 4.10.x（版本对照只写 CLAUDE.md）')
}

// 5) CHANGELOG 结构：每个版本标题都要有引用式链接定义，Unreleased 基线必须是最新 tag。
//    否则 5.5.0 之后的标题全部退化成纯文本，Unreleased 比较也会漏掉新版本。
const definedLinks = new Set(
  [...changelog.matchAll(/^\[([^\]]+)\]:\s*\S+/gm)].map((m) => m[1]),
)
const changelogHeadings = [...changelog.matchAll(/^## \[([^\]]+)\]/gm)]
  .map((m) => m[1])
  .filter((heading) => heading !== 'Unreleased')
for (const heading of changelogHeadings) {
  if (!definedLinks.has(heading)) failures.push('CHANGELOG 标题 [' + heading + '] 缺少对应链接定义')
}
const hasUnreleasedHeading = /^## \[Unreleased\]/m.test(changelog)
const unreleasedTarget = (changelog.match(/^\[Unreleased\]:\s*(\S+)/m) ?? [])[1]
const latestTag = changelogHeadings[0]
if (hasUnreleasedHeading && !unreleasedTarget) {
  // 上面的 definedLinks 检查刻意排除了 Unreleased 标题，链接行缺失时没有别的检查兜底，
  // 整段基线比对会静默消失（基线指向旧 tag 也永远发现不了）。
  failures.push('CHANGELOG 有 [Unreleased] 段但缺少 [Unreleased]: 链接定义')
} else if (unreleasedTarget && latestTag && !unreleasedTarget.includes('/v' + latestTag + '...HEAD')) {
  failures.push(`CHANGELOG [Unreleased] 基线不是最新 tag：期望 v${latestTag}...HEAD，实际 ${unreleasedTarget}`)
}

// 6) Unreleased 段必须与 HEAD 的开发依赖同步：devDependencies 里的 dsh 家族精确版本
//    若没出现在最近一个已发布段里，就必须写进 Unreleased（本仓维护规则：tag 前与 HEAD 同步）。
const headingMatches = [...changelog.matchAll(/^## \[([^\]]+)\]/gm)]
const sectionBody = (i) => {
  const start = headingMatches[i].index + headingMatches[i][0].length
  const end = i + 1 < headingMatches.length ? headingMatches[i + 1].index : changelog.length
  return changelog.slice(start, end)
}
const unreleasedIndex = headingMatches.findIndex((m) => m[1] === 'Unreleased')
const unreleasedBody = unreleasedIndex >= 0 ? sectionBody(unreleasedIndex) : ''

// 6b) CHANGELOG 章节类型：`Breaking` / `Compatible` 是本地扩展类型，只允许留在历史段落。
//     [Unreleased] 再写它们会与 Keep a Changelog 的标准类型混用，按标准类型解析的工具会漏条。
const nonstandardHeadings = [...unreleasedBody.matchAll(/^### (Breaking|Compatible)\s*$/gm)].map((m) => m[1])
if (nonstandardHeadings.length) {
  failures.push('[Unreleased] 使用了非标准章节类型：' + nonstandardHeadings.join(', ') + '（只允许 Added/Changed/Deprecated/Removed/Fixed/Security）')
}

// 6b-2) [Unreleased] 段内同一章节标题只能出现一次：重复的 ### Changed 会让按标题
//       分组的解析器以后者覆盖前者，发布说明里静默丢掉一段。
const unreleasedHeadings = [...unreleasedBody.matchAll(/^### (.+?)\s*$/gm)].map((m) => m[1])
const duplicatedHeadings = [
  ...new Set(unreleasedHeadings.filter((heading, index) => unreleasedHeadings.indexOf(heading) !== index)),
]
if (duplicatedHeadings.length) {
  failures.push('[Unreleased] 重复章节标题：' + duplicatedHeadings.join(', '))
}
if (!changelog.includes('本地扩展类型')) {
  failures.push('CHANGELOG 头部缺少 Breaking/Compatible 本地扩展类型声明')
}
const latestReleasedIndex = unreleasedIndex >= 0 ? unreleasedIndex + 1 : 0
const latestReleasedBody = headingMatches[latestReleasedIndex] ? sectionBody(latestReleasedIndex) : ''
// 这三个工具版本已在 Unreleased 以整体口径记录（Node 类型 / semver 新增 / TypeScript），
// 走显式受控清单；任何新版本或其它 devDependency 变更仍必须写进 CHANGELOG。
const documentedToolVersions = new Map([
  ['@types/node', '24.0.0'],
  ['semver', '7.8.6'],
  ['typescript', '5.6.0'],
])
for (const [name, range] of Object.entries(pkg.devDependencies ?? {})) {
  if (validRange(String(range)) === null) {
    failures.push(`devDependencies ${name}@${String(range)} 不是合法 SemVer 范围`)
    continue
  }
  const resolved = minVersion(String(range))
  if (resolved === null) {
    failures.push(`devDependencies ${name}@${String(range)} 无法解析最低版本`)
    continue
  }
  const version = resolved.version
  if (latestReleasedBody.includes(version) || unreleasedBody.includes(version)) continue
  if (documentedToolVersions.get(name) === version) continue
  failures.push(`CHANGELOG 顶段未记录开发依赖 ${name}@${version}（package.json 当前范围 ${String(range)}，说明缺失）`)
}

// engines.node 同理：它是用户安装期真正会被拒绝的声明，抬升必须写进 Unreleased，
// 否则 Node 20/22 用户只看到 engine 拒绝，看不到原因与替代版本。
const declaredNodeRange = pkg.engines?.node
if (typeof declaredNodeRange === 'string' && declaredNodeRange.length > 0
  && !latestReleasedBody.includes(declaredNodeRange) && !unreleasedBody.includes(declaredNodeRange)) {
  failures.push(`CHANGELOG 顶段未记录 engines.node ${declaredNodeRange}（package.json 已声明，说明缺失）`)
}

// ---------------------------------------------------------------------------
// 文档陈述与源码/官方段位的反向断言（第 17 轮修复的回归锁）
// ---------------------------------------------------------------------------

// 7) 提示词段位的相邻关系以宿主 SECTION_ORDERS 为准：persona 前缀是 0，第一个工具段
//    TOOL_BASH 是 1000；100 是上下文段位，不是提示词段位。
for (const [file, text] of readmePairs) {
  if (/tools?\s*\(100\)|工具[（(]100[）)]/.test(text)) {
    failures.push(file + ' 把工具段位写成 100（宿主首个工具段 TOOL_BASH 是 1000）')
  }
}

// 8) 零缓存破坏承诺必须写明 unset 例外：恢复默认会重定跟随型会话的基线（S2-3）。
const sectionOf = (text, heading) => {
  const start = text.indexOf(heading)
  if (start < 0) return ''
  const rest = text.slice(start + heading.length)
  const end = rest.indexOf('\n## ')
  return end < 0 ? rest : rest.slice(0, end)
}
for (const [file, text, heading] of [
  ['README.md', readme, '### Zero Cache Miss Architecture'],
  ['README.zh-CN.md', readmeZh, '### 零缓存破坏架构'],
]) {
  if (!text) continue
  const section = sectionOf(text, heading)
  if (section === '') failures.push(file + ' 缺少零缓存破坏架构章节')
  else if (!/unset/i.test(section)) failures.push(file + ' 的零缓存破坏承诺未写明 unset 例外（恢复默认会重定基线）')
}

// 9) 版本对照的唯一落点是 CLAUDE.md（ADR-0010）：入口文件头不得再把上游参考版本指到
//    README，该注释会随 tsc 进入 lib 的 js 与 d.ts。
const entryHeader = (await read('src/ponytail.ts')).split('\n').slice(0, 10).join('\n')
if (/上游参考版本[^\n]*README/.test(entryHeader)) {
  failures.push('src/ponytail.ts 头注释仍把上游参考版本指向 README（应指向 CLAUDE.md）')
}

// 10) CONTEXT 模块职责表必须与源码真实导出一致：Config 定义在 ponytail.ts，不在 ponytail-config.ts。
const contextRow = (file) => context.split('\n').find((line) => line.startsWith('| `' + file + '`')) ?? ''
for (const name of ['PonytailConfig', 'readVolatile', 'resolveDshHome', 'normalizeMode']) {
  if (!contextRow('ponytail-config.ts').includes(name)) {
    failures.push('CONTEXT.md 的 ponytail-config.ts 行缺少实际导出 ' + name)
  }
}
if (!contextRow('ponytail.ts').includes('`Config`')) {
  failures.push('CONTEXT.md 的 ponytail.ts 行缺少 Config（真实定义在 src/ponytail.ts）')
}

// 10b) 技能元数据的真源表述必须与实现一致：短描述真源是 descriptions.*.json，
//     frontmatter 只做校验与兜底（src/ponytail-skills.ts 的 SKILL_IDS 与 FALLBACK_DESCRIPTION）。
const contextLines = context.split('\n')
const skillMetaIndex = contextLines.findIndex((line) => line.includes('Skill Meta Single Source'))
const skillMetaBlock = skillMetaIndex < 0 ? '' : contextLines.slice(skillMetaIndex, skillMetaIndex + 2).join('\n')
for (const expected of ['FALLBACK_DESCRIPTION', 'descriptions.{zh,en}.json']) {
  if (!skillMetaBlock.includes(expected)) {
    failures.push('CONTEXT.md 的 Skill Meta Single Source 未写明 ' + expected)
  }
}

// 11) 隔离实例红线：核验清单不得要求直接启动正在服务的主实例。
const compatibility = await read('docs/compatibility.md')
if (/真启动 web profile/.test(compatibility)) {
  failures.push('docs/compatibility.md 仍要求真启动 web profile（必须先起隔离 DSH_HOME）')
}
if (!/DSH_HOME=/.test(compatibility)) {
  failures.push('docs/compatibility.md 的 web 核验步骤缺少隔离 DSH_HOME 说明')
}

// 11b) engines.dsh 的文档拷贝必须与 package.json 同步：docs/compatibility.md 与 CLAUDE.md
//      各自存有一份区间文本，没有断言比对时宿主升级后文档会继续宣称旧区间。
//      CLAUDE.md 被 .gitignore 排除，干净检出上不存在，缺失时跳过。
const declaredDshRange = pkg.engines?.dsh
if (typeof declaredDshRange !== 'string' || declaredDshRange.length === 0) {
  failures.push('package.json 缺少 engines.dsh')
} else {
  const dshRangeCopies = [['docs/compatibility.md', compatibility]]
  if (memory !== null) dshRangeCopies.push(['CLAUDE.md', memory])
  for (const [file, text] of dshRangeCopies) {
    if (!text.includes(declaredDshRange)) {
      failures.push(`${file} 未包含 engines.dsh ${declaredDshRange}（与 package.json 不一致）`)
    }
  }
}

// 12) isShellSafe 只是字符白名单诊断，不是注入防护：文档与源码注释不得再宣传
//    「确保免受 Shell 元字符注入」（第 18 轮修复的回归锁）。白名单允许空格与连字符，
//    且插件不在 shell 里拼接路径，任何「安全路径」承诺都会给读者虚假保证。
const shellSafeSources = [
  ['CONTEXT.md', context],
  ['src/ponytail-config.ts', await read('src/ponytail-config.ts')],
  ['src/ponytail.ts', await read('src/ponytail.ts')],
]
for (const [file, text] of shellSafeSources) {
  if (/确保免受\s*Shell\s*元字符注入|避免注入\s*shell\s*元字符/i.test(text)) {
    failures.push(file + ' 仍把 isShellSafe 宣传成 shell 注入防护（它只是白名单诊断）')
  }
}
if (!context.includes('不构成 shell 注入防护')) {
  failures.push('CONTEXT.md 的 Shell Safe Path 条目缺少「不构成 shell 注入防护」的澄清')
}

// 13) 隔离实例与包名口径反回潮：不得再教 Windows Junction 直通/跳过安装，也不得声称当前双包名发布。
if (memory !== null) {
  if (memory.includes('通过 Windows Junction 直通本地工作区') || memory.includes('坚决跳过 `pnpm install`')) {
    failures.push('CLAUDE.md 仍写 Windows Junction 直通/跳过 pnpm install，与新隔离规范冲突')
  }
}
const packVariantHead = (await read('scripts/pack-variant.mjs')).split('\n').slice(0, 15).join('\n')
if (/同时维护\s*scoped\s*包名与无\s*scope\s*包名|双包名变体打包/.test(packVariantHead)) {
  failures.push('pack-variant.mjs 头注仍声称当前双包名发布（应改为 scoped 包名 + 未来所有权中性口径）')
}
const buildClientHead = (await read('scripts/build-client.mjs')).split('\n').slice(0, 60).join('\n')
if (buildClientHead.includes('双包名同源发布')) {
  failures.push('build-client.mjs 仍写双包名同源发布旧口径')
}
if (/dual package name/i.test(ciWorkflow)) {
  failures.push('ci.yml 的 pack-variant 步骤名仍写 dual package name 旧口径')
}

// ---------------------------------------------------------------------------
// 第 37 轮修复的回归锁
// ---------------------------------------------------------------------------

// 14) 技能正文改写必须登记并被 verify.mjs 断言（#16）：README 不得再宣称只有两处宿主适配，
//     清单必须存在且包含已知改写片段，verify.mjs 必须真的读取它。
{
  const rewriteDoc = await read('docs/upstream-rewrites.md').catch(() => '')
  if (!rewriteDoc) failures.push('缺少 docs/upstream-rewrites.md（技能正文本地改写的登记处）')
  else {
    if (!/```json/.test(rewriteDoc)) failures.push('docs/upstream-rewrites.md 缺少机器可读的 JSON 清单')
    for (const needle of ['--exclude-dir={node_modules,.git,dist,build,lib}', 'assets/benchmark-agentic.svg']) {
      if (!rewriteDoc.includes(needle)) failures.push('docs/upstream-rewrites.md 未登记已知改写：' + needle)
    }
  }
  const verifyScript = await read('scripts/verify.mjs')
  if (!verifyScript.includes('upstream-rewrites.md')) failures.push('scripts/verify.mjs 未断言 docs/upstream-rewrites.md 的改写清单')
  for (const [file, text] of readmePairs) {
    if (/Two host-incompatible details are tailored|有两处内容在 DSH 里不适用/.test(text)) {
      failures.push(file + ' 仍宣称技能正文只有两处宿主适配（清单在 docs/upstream-rewrites.md）')
    }
  }
}

// 15) 可持久化字段的枚举必须含第三个 volatile 字段 skillDescriptionLang（#17）：
//     漏掉它会让排查持久化问题时以为语言偏好不落盘。
{
  for (const [file, text] of readmePairs) {
    if (/Default level & disabled skills|默认等级与禁用的技能/.test(text)) {
      failures.push(file + ' 仍只列两个可持久化字段（缺 skillDescriptionLang）')
    }
  }
  const officialIndex = contextLines.findIndex((line) => line.includes('Official Config Channels'))
  const officialBlock = officialIndex < 0 ? '' : contextLines.slice(officialIndex, officialIndex + 3).join('\n')
  for (const field of ['defaultMode', 'disabledSkills', 'skillDescriptionLang']) {
    if (!officialBlock.includes(field)) failures.push('CONTEXT.md 的 Official Config Channels 未列出可持久化字段 ' + field)
  }
  const settingsHead = (await read('src/ponytail-settings.ts')).split('\n').slice(0, 8).join('\n')
  if (!settingsHead.includes('skillDescriptionLang')) failures.push('src/ponytail-settings.ts 头注未列全可持久化字段（缺 skillDescriptionLang）')
}

// 16) 重建产物的生效时机（#18）：默认 HMR 不监听插件源码，重建只在下次 profile
//     重组时被替换。README 与帮助卡不得再承诺「重建即自动热替换」。
{
  const helpCardForUpdate = await read('skills/ponytail-help/SKILL.md')
  for (const [file, text] of [...readmePairs, ['skills/ponytail-help/SKILL.md', helpCardForUpdate]]) {
    if (/rebuilds itself through HMR|改动通过 HMR 自动重载|rebuild hot-swaps the plugin automatically/.test(text)) {
      failures.push(file + ' 仍宣称重建后自动热替换（默认 HMR 不监听插件源码）')
    }
  }
  if (!/recomposition/.test(readme)) failures.push('README.md 未说明重建产物在下次 profile 重组时生效')
  if (!/重组/.test(readmeZh)) failures.push('README.zh-CN.md 未说明重建产物在下次 profile 重组时生效')
  if (!/recomposition/.test(helpCardForUpdate)) failures.push('ponytail-help 未说明重建产物在下次 profile 重组时生效')
}

if (failures.length) {
  console.error('[docs-verify] FAIL')
  for (const failure of failures) console.error('- ' + failure)
  process.exit(1)
}
console.log('[docs-verify] PASS: 版本策略文档一致')
