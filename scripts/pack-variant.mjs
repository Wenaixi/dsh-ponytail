/**
 * 包名变体打包：以同一份源码在临时目录生成指定包名的 npm tarball。
 *
 * 当前仓库只维护/发布 scoped `@wenaixi/dsh-ponytail`；本脚本作为未来所有权变更后的
 * 无 scope 变体能力与 CI smoke 保留，不表示当前双包名发布。
 * 直接复制 package.json 会漂移，所以在临时目录里完整重建产物，工作树保持干净。
 *
 * 用法：node scripts/pack-variant.mjs <目标包名>
 * 产物：临时目录里的 tarball，仅在本次运行内自检；脚本退出时连同暂存目录一并清理。
 *
 * 关键约束（源码实证 @deepseek-ai/dsh-app-boot）：
 * - cordis.patch.yml 的 name 必须等于安装后的包名，否则 resolveBundleDir 抛错；
 * - 客户端产物 id、RPC 命名空间与插槽 key 必须等于安装后的包名，否则宿主拒绝注册；
 * - 因此 package.json name、patch name 与客户端产物三处必须同步。
 *
 * 与 superpower 的差异：本仓库的 lib/*.js 由 tsc 从 src/*.ts 编译而来，
 * 变体必须在临时目录重跑完整构建（tsc + build-client），不能只重建客户端。
 */

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

import { createVariantOutputDir, extractRuntimeIds, runtimeIdMatches } from './pack-variant-ids.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const targetName = process.argv[2]
if (typeof targetName !== 'string' || targetName.length === 0) {
  console.error('[pack-variant] 用法：node scripts/pack-variant.mjs <目标包名>')
  process.exit(2)
}

const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const sourceName = manifest.name
const version = manifest.version
// 版本号会被拼进 shell 命令行（Windows 下 npm 是 npm.cmd，shell:true 才能解析），
// 只允许 SemVer 合法字符；含 & | $() 等元字符时直接拒绝，不让它进入命令行。
if (typeof version !== 'string' || !/^[0-9A-Za-z.+-]+$/.test(version)) {
  console.error(`[pack-variant] 版本号含不安全字符，拒绝拼入命令行：${String(version)}`)
  process.exit(2)
}
if (targetName === sourceName) {
  console.error('[pack-variant] 目标包名与当前包名相同，变体打包无意义')
  process.exit(2)
}

const staged = mkdtempSync(join(tmpdir(), 'dsh-variant-'))
let outDir = null
const cleanup = () => {
  rmSync(staged, { recursive: true, force: true })
  if (outDir !== null) rmSync(outDir, { recursive: true, force: true })
}
process.on('exit', cleanup)

function stagePath(relative) {
  const source = join(root, relative)
  if (!existsSync(source)) return false
  const target = join(staged, relative)
  mkdirSync(dirname(target), { recursive: true })
  cpSync(source, target, { recursive: true, dereference: true })
  return true
}

// 目录清单取自 package.json files，外加构建必需项
const always = ['package.json', 'cordis.patch.yml', 'LICENSE', 'README.md', 'README.zh-CN.md', 'CHANGELOG.md', 'tsconfig.build.json', 'tsconfig.json']
for (const entry of [...(manifest.files ?? []), ...always]) {
  stagePath(entry.replace(/\/$/, ''))
}
stagePath('scripts')
stagePath('src')

// 构建链依赖 node_modules（tsc 与 yaml 解析），用链接避免整树拷贝。
// 链接类型必须按平台选择：'junction' 仅 Windows 有效，在 Linux/macOS 上会抛 EINVAL。
const modules = join(root, 'node_modules')
if (existsSync(modules)) symlinkSync(modules, join(staged, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')

// 1) 改写 package.json 的 name
const stagedManifestPath = join(staged, 'package.json')
const stagedManifest = JSON.parse(readFileSync(stagedManifestPath, 'utf8'))
stagedManifest.name = targetName
writeFileSync(stagedManifestPath, JSON.stringify(stagedManifest, null, 2) + '\n')

// 2) 改写 cordis.patch.yml 的 name（只替换包名行，保留其余结构）
const patchPath = join(staged, 'cordis.patch.yml')
const patch = readFileSync(patchPath, 'utf8')
const nextPatch = patch.split(`name: "${sourceName}"`).join(`name: "${targetName}"`).split(`name: '${sourceName}'`).join(`name: '${targetName}'`)
if (nextPatch === patch) {
  console.error(`[pack-variant] FAIL: cordis.patch.yml 中未找到 name: "${sourceName}"`)
  process.exit(1)
}
writeFileSync(patchPath, nextPatch)

// 2b) 改写 staged README 的包名引用：徽章与安装命令必须指向变体自己的包名，
//     否则用户照 README 会装到另一个包。URL 编码形式（徽章里的 %2F / %40）一并替换；
//     只改临时目录里的副本，仓库 README 保持原样。
const nameVariants = [
  [sourceName.replace('/', '%2F'), targetName.replace('/', '%2F')],
  [sourceName.replace('@', '%40'), targetName.replace('@', '%40')],
  [encodeURIComponent(sourceName), encodeURIComponent(targetName)],
  [sourceName, targetName],
]
for (const file of ['README.md', 'README.zh-CN.md']) {
  const readmePath = join(staged, file)
  if (!existsSync(readmePath)) continue
  let text = readFileSync(readmePath, 'utf8')
  for (const [from, to] of nameVariants) text = text.split(from).join(to)
  writeFileSync(readmePath, text)
}

// 3) 在临时目录完整重建（tsc 编译 src/*.ts，再生成客户端产物）
execFileSync('node', [join(staged, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.build.json'], { cwd: staged, stdio: 'inherit' })
execFileSync(process.execPath, [join(staged, 'scripts', 'build-client.mjs')], { cwd: staged, stdio: 'inherit' })

// 4) 自检：功能性位置必须等于目标包名。
// 客户端产物有三处参与运行时寻址：loader id、RPC package、插槽 key。
// 提取器锚定结构而非「第一个 key:」，否则会命中 React 列表键 key: "panel-"。
const artifact = readFileSync(join(staged, 'lib', 'client.js'), 'utf8')
const { loaderId, rpcPackage, slotKey } = extractRuntimeIds(artifact)
const runtimeIds = [loaderId, rpcPackage, slotKey].filter((value) => typeof value === 'string')
if (runtimeIds.length !== 3) {
  console.error(`[pack-variant] FAIL: 运行时包名定位不完整（loader=${loaderId}，rpc=${rpcPackage}，slot=${slotKey}）`)
  process.exit(1)
}
for (const value of runtimeIds) {
  // 三处运行时标识都是完整包名，必须与目标包名全等，不接受前缀/后缀变体。
  if (!runtimeIdMatches(value, targetName)) {
    console.error(`[pack-variant] FAIL: 运行时包名为 ${value}，应完整等于 ${targetName}`)
    process.exit(1)
  }
}
if (readFileSync(patchPath, 'utf8').includes(sourceName)) {
  console.error('[pack-variant] FAIL: cordis.patch.yml 仍含源包名')
  process.exit(1)
}
// README 同样是随包文档：变体的徽章与安装命令不得再把用户引向源包名（含 URL 编码形式）。
for (const file of ['README.md', 'README.zh-CN.md']) {
  const readmePath = join(staged, file)
  if (!existsSync(readmePath)) continue
  const text = readFileSync(readmePath, 'utf8')
  for (const [from] of nameVariants) {
    if (text.includes(from)) {
      console.error(`[pack-variant] FAIL: ${file} 仍含源包名 ${from}`)
      process.exit(1)
    }
  }
}

// 5) 打包并在退出前自检 tarball 内容：包名与随包文档必须真的进包。
// Windows 下 npm 是 npm.cmd，execFileSync 直接调会 ENOENT，因此走 shell 解析。
// shell:true 时 Node 只按空格拼接参数，绝对路径里的 & | $() 会被 shell 重新解释，
// 所以命令行传相对 cwd(staged) 的路径（npm 相对 cwd 解析），绝对路径只留在脚本内部。
outDir = createVariantOutputDir(version)
// 输出目录与 staged 都在同一 tmpdir 下：只把安全的相对路径交给 shell 解析。
const packDestination = relative(staged, outDir)
const packJson = execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', packDestination], { cwd: staged, encoding: 'utf8', shell: true })
const [packedMeta] = JSON.parse(packJson)
const tarball = join(outDir, packedMeta.filename)
if (!existsSync(tarball)) {
  console.error('[pack-variant] FAIL: tarball 未生成')
  process.exit(1)
}
if (packedMeta.name !== targetName) {
  console.error(`[pack-variant] FAIL: tarball 内包名为 ${packedMeta.name}，应为 ${targetName}`)
  process.exit(1)
}
const packedPaths = (packedMeta.files ?? []).map((entry) => (typeof entry === 'string' ? entry : entry.path))
for (const required of ['package.json', 'README.zh-CN.md']) {
  if (!packedPaths.includes(required)) {
    console.error(`[pack-variant] FAIL: tarball 缺少 ${required}`)
    process.exit(1)
  }
}

console.log(`[pack-variant] OK: ${packedMeta.filename}（name=${packedMeta.name}，含 README.zh-CN.md）`)
