/**
 * 真实发布包的内容门禁。
 *
 * package.json 的 files 是逐条手写白名单，而 skills/ponytail-gain/SKILL.md 等
 * 运行期文档会引用 assets/ 下的文件：漏写一行，npm 包就静默缺文件，
 * 只有装到用户机器上才发现。这里直接对 npm pack 的清单做断言，
 * 让白名单与真实产物的漂移在 CI 里立即变红。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve, normalize, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// npm 在 Windows 上是 npm.cmd，execFile 直接调会 ENOENT，因此统一走 shell 解析。
function packFileList() {
  const result = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: root,
    encoding: 'utf8',
    shell: true,
  })
  assert.equal(
    result.status,
    0,
    `npm pack --dry-run 失败（退出码 ${result.status}）\nstdout: ${result.stdout}\nstderr: ${result.stderr}`,
  )
  const [meta] = JSON.parse(result.stdout)
  return new Set((meta.files ?? []).map((entry) => (typeof entry === 'string' ? entry : entry.path)))
}

// exports 的值可以是字符串，也可以是按条件嵌套的字典（types/default/import/require...）。
function collectExportTargets(value, out = []) {
  if (typeof value === 'string') {
    out.push(value)
  } else if (value !== null && typeof value === 'object') {
    for (const inner of Object.values(value)) collectExportTargets(inner, out)
  }
  return out
}

// 把 './locale/*.json' 这类通配目标按磁盘实际文件展开为具体路径。
function expandTarget(target) {
  const normalized = target.replace(/^\.\//, '')
  const star = normalized.indexOf('*')
  if (star === -1) return [normalized]
  const slash = normalized.lastIndexOf('/', star)
  const dir = slash === -1 ? '' : normalized.slice(0, slash)
  const namePrefix = normalized.slice(slash + 1, star)
  const suffix = normalized.slice(star + 1)
  const entries = readdirSync(join(root, dir), { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.startsWith(namePrefix) && entry.name.endsWith(suffix))
    .map((entry) => (dir === '' ? entry.name : `${dir}/${entry.name}`))
}

test('真实发布包的清单覆盖全部运行期入口、技能与随包资源', { timeout: 120_000 }, () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const packed = packFileList()

  const required = new Set()
  // main / types：宿主按这两个字段加载 Host 入口。
  required.add(manifest.main)
  required.add(manifest.types)
  // manifest.icon：宿主设置页与 npm 页面都按它取图标，缺失时宿主只回 error 诊断。
  required.add(manifest.icon)
  required.add('assets/icon.png')
  required.add('assets/logo.png')
  assert.ok(manifest.exports?.['./package.json'], 'exports 必须保留 ./package.json 元信息子路径')
  assert.ok(manifest.exports?.['./locale/*.json'], 'exports 必须保留 ./locale/*.json 元信息子路径')
  // exports 的每个目标：宿主走 exports['.'] 与 exports['./client']。
  for (const target of collectExportTargets(manifest.exports ?? {})) {
    for (const expanded of expandTarget(target)) required.add(expanded)
  }
  required.add('package.json')
  required.add('cordis.patch.yml')
  required.add('README.zh-CN.md')
  required.add('skills/descriptions.en.json')
  required.add('skills/descriptions.zh.json')
  // locale 真源：客户端构建期内嵌，同时经 exports 通配对外暴露。
  for (const entry of readdirSync(join(root, 'locale'))) required.add(`locale/${entry}`)
  // 每个技能的正文。
  for (const entry of readdirSync(join(root, 'skills'), { withFileTypes: true })) {
    if (entry.isDirectory()) required.add(`skills/${entry.name}/SKILL.md`)
  }
  // 技能正文里引用的随包资源（当前是 ponytail-gain 的两张 benchmark 图）。
  const gainSkill = readFileSync(join(root, 'skills', 'ponytail-gain', 'SKILL.md'), 'utf8')
  const benchmarkRefs = [...new Set(gainSkill.match(/assets\/benchmark-[A-Za-z0-9._-]+\.svg/g) ?? [])]
  assert.ok(
    benchmarkRefs.length > 0,
    'ponytail-gain/SKILL.md 里没有找到 benchmark-*.svg 引用：正则或文档已漂移，门禁失去意义',
  )
  for (const ref of benchmarkRefs) required.add(ref)

  // README 引用的随包图片（Markdown 图片与 HTML img 两种写法）：npm 页面直接从包里取，
  // files 白名单漏写一行，页面上就是 404。只收相对路径，外链徽章不属于包内容。
  for (const file of ['README.md', 'README.zh-CN.md']) {
    const text = readFileSync(join(root, file), 'utf8')
    const refs = new Set()
    for (const match of text.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) refs.add(match[1])
    for (const match of text.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/g)) refs.add(match[1])
    const relative = [...refs]
      .map((ref) => ref.replace(/^\.\//, ''))
      .filter((ref) => !/^[a-z][a-z0-9+.-]*:/i.test(ref))
    assert.ok(
      relative.length > 0,
      `${file} 未解析到任何相对图片引用：正则或文档已漂移，门禁失去意义`,
    )
    for (const ref of relative) required.add(ref)
  }

  // README 的相对链接同样必须落在包内：npm 页面按包内路径解析，链到未随包发布的
  // 目录（例如 docs/）就是 404。绝对 URL 与纯锚点不在此列。
  for (const file of ['README.md', 'README.zh-CN.md']) {
    const text = readFileSync(join(root, file), 'utf8')
    const links = [...text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)]
      .map((match) => match[1])
      .filter((ref) => !/^[a-z][a-z0-9+.-]*:/i.test(ref) && !ref.startsWith('#'))
      .map((ref) => ref.replace(/^\.\//, '').replace(/[?#].*$/, ''))
    for (const ref of links) {
      assert.ok(packed.has(ref), `${file} 里的相对链接 ${ref} 不在发布包内（npm 页面会 404）`)
    }
  }

  const missing = [...required].filter((path) => !packed.has(path))
  assert.deepEqual(missing, [], `真实发布包缺少以下条目：\n  ${missing.join('\n  ')}`)

  // icon 约束对齐宿主 readPluginMeta/iconOf：相对包内路径、普通文件、白名单图片类型且 <=256 KiB。
  assert.equal(typeof manifest.icon, 'string')
  assert.ok(!isAbsolute(manifest.icon), 'manifest.icon 必须是包内相对路径')
  const normalizedIcon = normalize(manifest.icon)
  assert.ok(!normalizedIcon.startsWith('..'), 'manifest.icon 不得跳出包目录')
  assert.match(normalizedIcon, /\.(?:svg|png|jpe?g|webp)$/i, 'manifest.icon 必须是宿主支持的图片类型')
  const iconStat = statSync(join(root, normalizedIcon))
  assert.ok(iconStat.isFile(), 'manifest.icon 必须指向普通文件')
  assert.ok(iconStat.size <= 256 * 1024, `manifest.icon 超过宿主 256 KiB 上限：${iconStat.size}`)
})
