import { subset, validRange } from 'semver'

/**
 * verify.mjs 的宿主版本门禁判定（纯函数，可独立测试）。
 *
 * 判据：package.json 的 engines.dsh 必须与 dsh 相关 peerDependencies 同代。
 * 旧实现用字符串 includes('<=0.2.1') 判断覆盖范围，既无法表达「同代」语义，
 * 又在声明升级到 0.2.2 代后把发布门禁永久打成 FAIL。
 */

/** dsh 系包名：裸 `dsh` 或 `@deepseek-ai/dsh*`。只有它们与宿主代绑定。 */
function isHostPackage(name) {
  return typeof name === 'string' && (name === 'dsh' || name.startsWith('@deepseek-ai/dsh'))
}

/**
 * 从 peerDependencies 条目里挑出与宿主代相关的项。
 *
 * 按包名筛选而不是按范围前缀：`^0.3.0`、`~0.3.0`、`0.3.0` 与 `>=0.3.0-0`
 * 语义上都在声明宿主代，旧实现只认 `>=` 会把前三种静默忽略。
 * react/schemastery/cordis 即使写成 `^`/`~` 也不在 dsh 命名空间下，不参与判定。
 *
 * @param {Array<{name: string, range: string}>} peers
 */
function hostPeers(peers) {
  if (!Array.isArray(peers)) return []
  return peers.filter((peer) => peer && isHostPackage(peer.name) && typeof peer.range === 'string')
}

/**
 * 提取范围里的下界版本号；无法解析时返回 null。
 *
 * 支持四种声明形态：`>=0.3.0-0`、`^0.3.0`、`~0.3.0` 与裸版本 `0.3.0`。
 * 开区间（`<` / `>`）没有可比较的下界，如实返回 null。
 */
export function lowerBoundOf(range) {
  if (typeof range !== 'string') return null
  const m = range.trim().match(/^(?:>=|\^|~)?\s*v?(\d[^\s|]*)/)
  return m ? m[1] : null
}

/**
 * 取版本号的代标识（major.minor.patch）。
 *
 * 不能用 major.minor：DSH 的兼容性按 patch 级分裂，0.2.1 与 0.2.2 是两套 API，
 * 只比到 minor 会把它们误判为同代，门禁就失效了。
 */
export function generationOf(version) {
  const m = String(version).match(/^(\d+\.\d+\.\d+)/)
  return m ? m[1] : null
}

/**
 * 校验 engines.dsh 与 dsh 系 peer 的下界是否同代。
 *
 * @param {string|undefined} enginesDsh - package.json engines.dsh
 * @param {Array<{name: string, range: string}>} peerEntries - peerDependencies 的 {name, range} 条目
 * @returns {{ok: boolean, message: string}}
 */
export function checkEngineRange(enginesDsh, peerEntries) {
  if (typeof enginesDsh !== 'string' || enginesDsh.length === 0) {
    return { ok: false, message: '缺少 engines.dsh 声明' }
  }
  if (validRange(enginesDsh) === null) {
    return { ok: false, message: `engines.dsh 不是合法 SemVer 范围：${enginesDsh}` }
  }
  const engineLower = lowerBoundOf(enginesDsh)
  if (engineLower === null) {
    return { ok: false, message: `engines.dsh 无法解析下界：${enginesDsh}` }
  }
  const engineGen = generationOf(engineLower)
  if (engineGen === null) {
    return { ok: false, message: `engines.dsh 下界无法取代号：${engineLower}` }
  }

  for (const peer of hostPeers(peerEntries)) {
    if (validRange(peer.range) === null) {
      return { ok: false, message: `peer ${peer.name}@${peer.range} 范围无法解析，不能静默跳过` }
    }
    const peerLower = lowerBoundOf(peer.range)
    if (peerLower === null) {
      return { ok: false, message: `peer ${peer.name}@${peer.range} 无法解析下界（纯上界等声明不可静默放行）` }
    }
    // 显式比较符或 OR 分支必须完整覆盖 engines.dsh；窄上界/窄首分支与宽引擎声明矛盾。
    const explicit = peer.range.includes('||') || /(?:^|\s)(?:>=|<=|>|<)/.test(peer.range)
    if (explicit && !subset(enginesDsh, peer.range, { includePrerelease: true })) {
      return {
        ok: false,
        message: `engines.dsh ${enginesDsh} 超出 peer ${peer.name}@${peer.range} 的覆盖范围，声明矛盾`,
      }
    }
    const peerGen = generationOf(peerLower)
    if (peerGen !== null && peerGen !== engineGen) {
      return {
        ok: false,
        message: `engines.dsh 下界 ${engineLower}（${engineGen} 代）与 peer ${peer.name}@${peer.range}（${peerGen} 代）不同代，声明矛盾`,
      }
    }
  }
  return { ok: true, message: `engines.dsh "${enginesDsh}" 与 peer 依赖同代（${engineGen}）` }
}
