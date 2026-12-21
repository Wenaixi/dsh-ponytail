/**
 * exports 映射的解析门禁。
 *
 * 宿主通过 exports['.'] 加载 Host 入口、exports['./client'] 加载客户端，
 * 而其余测试都是从 '../lib/*.js' 直接导入，exports 写错时没有任何测试会红。
 * 这里按包名走一遍真实解析与加载（self-reference 使用包自身的 exports，
 * 不需要预先安装）。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'

const PACKAGE = '@wenaixi/dsh-ponytail'
const require = createRequire(import.meta.url)

test('exports 让 Host 入口与客户端入口都解析到存在的产物', () => {
  for (const specifier of [
    PACKAGE,
    `${PACKAGE}/client`,
    `${PACKAGE}/package.json`,
    `${PACKAGE}/locale/en.json`,
    `${PACKAGE}/locale/zh.json`,
  ]) {
    const resolved = require.resolve(specifier)
    assert.ok(existsSync(resolved), `${specifier} 解析到不存在的文件：${resolved}`)
  }
})

test('两个入口都能被加载', async () => {
  const host = await import(PACKAGE)
  assert.equal(typeof host.apply, 'function', 'Host 入口必须导出 apply')

  // 客户端产物顶层调用 window.__ModuleLoader__.load({ id, factory })，
  // 在 Node 里用最小桩捕获它：只验证能加载、标识正确，不执行 factory
  //（factory 内部才 require('react')）。
  const captured = []
  globalThis.window = { __ModuleLoader__: { load: (mod) => captured.push(mod) } }
  try {
    await import(`${PACKAGE}/client`)
  } finally {
    delete globalThis.window
  }
  assert.equal(captured.length, 1, '客户端入口必须恰好调用一次 __ModuleLoader__.load')
  assert.equal(captured[0].id, PACKAGE, '客户端模块 id 必须等于包名')
  assert.equal(typeof captured[0].factory, 'function', '客户端模块必须提供 factory')
})
