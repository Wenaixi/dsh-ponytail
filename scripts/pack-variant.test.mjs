import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createVariantOutputDir, extractRuntimeIds, runtimeIdMatches } from './pack-variant-ids.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGE = '@wenaixi/dsh-ponytail'

// 合成产物复刻真实 lib/client.js 的形态：React 列表键 key: "panel-" 出现在
// slots.register 之前（真实产物第 213 行是它，真正插槽键在第 654 行），
// 另有一个无关对象的 package 字段出现在 RPC 描述符之前。
const artifact = `window.__ModuleLoader__.load({
  id: "${PACKAGE}",
  factory: (require) => {
    const tabs = options.map((option) => ({ key: "panel-" + option.value }))
    const meta = { package: "react", version: "19.3.1" }
    var PONYTAIL_REMOTE = {
      package: "${PACKAGE}",
      descriptors: [{ id: "${PACKAGE}#ponytailRemote/snapshot" }],
    };
    ctx.slots.register(
      { name: "plugins.bundle.config", key: "${PACKAGE}", locale: NS, inject: face },
      PonytailConfigPanel
    );
  },
})
`

test('前置列表键与无关 package 字段不干扰：三处运行时标识都取到包名', () => {
  assert.deepEqual(extractRuntimeIds(artifact), {
    loaderId: PACKAGE,
    rpcPackage: PACKAGE,
    slotKey: PACKAGE,
  })
})

test('合成产物确实含有前置诱饵（否则本测试无法暴露原缺陷）', () => {
  assert.ok(artifact.indexOf('key: "panel-"') < artifact.indexOf('slots.register('))
  assert.ok(artifact.indexOf('package: "react"') < artifact.indexOf('PONYTAIL_REMOTE'))
})

test('运行时标识校验必须完整全等，错误后缀或前缀变体不得放行', () => {
  assert.equal(runtimeIdMatches(PACKAGE, PACKAGE), true)
  for (const bad of [
    `${PACKAGE}-evil`,
    `${PACKAGE}2`,
    '@wenaixi/dsh-ponytail-old',
    'dsh-ponytail',
    '',
    null,
  ]) {
    assert.equal(runtimeIdMatches(bad, PACKAGE), false, `${String(bad)} 不得被全等校验放行`)
  }
  const evil = extractRuntimeIds(artifact.replaceAll(PACKAGE, `${PACKAGE}-evil`))
  assert.equal(runtimeIdMatches(evil.loaderId, PACKAGE), false)
  assert.equal(runtimeIdMatches(evil.rpcPackage, PACKAGE), false)
  assert.equal(runtimeIdMatches(evil.slotKey, PACKAGE), false)
})

test('变体输出目录每次唯一，清理 A 不得删除 B', () => {
  const a = createVariantOutputDir('5.6.13')
  const b = createVariantOutputDir('5.6.13')
  try {
    assert.notEqual(a, b, '同版本两次构建必须得到不同输出目录')
    writeFileSync(join(b, 'keep.txt'), 'keep', 'utf8')
    rmSync(a, { recursive: true, force: true })
    assert.equal(existsSync(a), false)
    assert.equal(readFileSync(join(b, 'keep.txt'), 'utf8'), 'keep', '清理 A 不得影响 B 的内容')
  } finally {
    rmSync(a, { recursive: true, force: true })
    rmSync(b, { recursive: true, force: true })
  }
})

test('TMP 含 & 时变体打包仍成功：命令行不得出现用户可控的绝对路径', { timeout: 300_000 }, () => {
  // shell:true 时 Node 只按空格拼接参数，路径里的 & 会被 cmd.exe / sh 重新解释。
  // 脚本因此只把相对 cwd 的 ../dsh-variant-out-<version> 交给 npm，绝对路径留在内部。
  const hostile = mkdtempSync(join(tmpdir(), 'variant-tmp-&-'))
  try {
    const result = spawnSync(process.execPath, [join(root, 'scripts', 'pack-variant.mjs'), 'dsh-ponytail'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, TMP: hostile, TEMP: hostile, TMPDIR: hostile },
    })
    assert.equal(
      result.status,
      0,
      `脚本必须成功，实际退出码 ${result.status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`,
    )
    assert.match(result.stdout, /\[pack-variant\] OK/)
  } finally {
    rmSync(hostile, { recursive: true, force: true })
  }
})
