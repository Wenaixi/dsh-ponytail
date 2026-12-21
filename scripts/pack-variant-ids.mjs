import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * 从 lib/client.js 产物中提取三处参与运行时寻址的包名标识：loader id、RPC package、插槽 key。
 *
 * 为什么不取「第一个 key:」：产物里先出现的是 React 列表键（key: "panel-" + option.value），
 * 朴素正则 /key:\s*(['"])(.*?)\1/ 会命中它，使 pack-variant 冒烟对任何目标包名都失败。
 * 因此每个提取器都锚定到它所属的结构，而不是依赖出现顺序。
 */
export function extractRuntimeIds(artifact) {
  // loader：window.__ModuleLoader__.load({ id: "<包名>", factory ... })
  const loaderId = artifact.match(/__ModuleLoader__\.load\(\{\s*id:\s*(['"])(.*?)\1/)?.[2]
  // RPC 描述符：var <X>_REMOTE = { package: "<包名>", descriptors: [...] }
  const rpcPackage = artifact.match(/package:\s*(['"])(.*?)\1,\s*descriptors:/)?.[2]
  // 插槽注册：ctx.slots.register({ name: "...", key: "<包名>", ... }, ...)
  const slotKey = artifact.match(/slots\.register\(\s*\{[^}]*?\bkey:\s*(['"])(.*?)\1/)?.[2]
  return { loaderId, rpcPackage, slotKey }
}

/** 三处运行时标识必须完整等于目标包名，不接受前缀/后缀变体。 */
export function runtimeIdMatches(value, targetName) {
  return typeof value === 'string' && typeof targetName === 'string' && value === targetName
}

/** 每次变体构建拥有唯一输出目录，避免同版本并发构建互相删除。 */
export function createVariantOutputDir(version) {
  return mkdtempSync(join(tmpdir(), `dsh-variant-out-${version}-`))
}
