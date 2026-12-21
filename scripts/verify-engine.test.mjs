import test from 'node:test'
import assert from 'node:assert/strict'
import { checkEngineRange, lowerBoundOf } from './verify-engine.mjs'

const peer = (name, range) => ({ name, range })

test('接受与 peerDependencies 同代的下界声明', () => {
  // package.json 实际值：engines.dsh 与 dsh-skill peer 都在 0.3.0 代
  const result = checkEngineRange('>=0.3.0-0 <=0.3.99', [peer('@deepseek-ai/dsh-skill', '>=0.3.0-0'), peer('@deepseek-ai/schemastery', '^3.20.0')])
  assert.equal(result.ok, true, result.message)
})

test('拒绝声称支持旧代却依赖新代的矛盾声明', () => {
  // engines 说支持 0.2.x，但 peer 已经锁在 0.3.0：宿主会按 engines 放行旧版，
  // 装上后 peer 解析失败 —— 这正是本门禁要拦的元数据自相矛盾
  const result = checkEngineRange('>=0.2.0-rc.1 <=0.2.1', [peer('@deepseek-ai/dsh-skill', '>=0.3.0-0')])
  assert.equal(result.ok, false)
  assert.match(result.message, /同代|矛盾/)
})

test('缺失 engines.dsh 时明确报错', () => {
  const result = checkEngineRange(undefined, [peer('@deepseek-ai/dsh-skill', '>=0.3.0-0')])
  assert.equal(result.ok, false)
  assert.match(result.message, /engines\.dsh/)
})

test('对非 dsh 相关 peer 一律忽略，不影响判定', () => {
  const result = checkEngineRange('>=0.3.0-0 <=0.3.99', [
    peer('react', '^19.3.1'),
    peer('@deepseek-ai/cordis', '~4.2.0'),
    peer('@deepseek-ai/schemastery', '^3.20.0'),
  ])
  assert.equal(result.ok, true, result.message)
})

test('dsh peer 写成 ^ / ~ / 裸版本时同样参与同代判定', () => {
  // 旧实现只保留以 >= 开头的范围，这三种形态被静默忽略，门禁形同虚设
  for (const range of ['^0.3.0', '~0.3.0', '0.3.0']) {
    const same = checkEngineRange('>=0.3.0-0 <=0.3.99', [peer('@deepseek-ai/dsh-skill', range)])
    assert.equal(same.ok, true, `${range} 与 engines 同代应放行：${same.message}`)
    const conflict = checkEngineRange('>=0.3.0-0 <=0.3.99', [peer('@deepseek-ai/dsh-skill', range.replace('0.3.0', '0.2.0'))])
    assert.equal(conflict.ok, false, `${range} 换成 0.2.0 代必须报红`)
    assert.match(conflict.message, /同代|矛盾/)
  }
})

test('裸 dsh 包名与 @deepseek-ai/dsh 前缀都算宿主 peer', () => {
  assert.equal(checkEngineRange('>=0.3.0-0 <=0.3.99', [peer('dsh', '^0.3.0')]).ok, true)
  assert.equal(checkEngineRange('>=0.3.0-0 <=0.3.99', [peer('@deepseek-ai/dsh-typert-protocol', '^0.2.0')]).ok, false)
})

test('lowerBoundOf 覆盖 >= / ^ / ~ / 裸版本，开区间无下界', () => {
  assert.equal(lowerBoundOf('>=0.3.0-0'), '0.3.0-0')
  assert.equal(lowerBoundOf('^0.3.0'), '0.3.0')
  assert.equal(lowerBoundOf('~0.3.0'), '0.3.0')
  assert.equal(lowerBoundOf('0.3.0'), '0.3.0')
  assert.equal(lowerBoundOf('>=0.3.0-0 <=0.3.99'), '0.3.0-0')
  assert.equal(lowerBoundOf('<0.3.0'), null)
  assert.equal(lowerBoundOf(undefined), null)
})

test('纯上界或不可解析下界不得静默通过', () => {
  for (const range of ['<0.3.0', '<=0.2.99', '<=0.3.0-rc.1', 'garbage']) {
    const result = checkEngineRange('>=0.3.0-0 <=0.3.99', [peer('@deepseek-ai/dsh-skill', range)])
    assert.equal(result.ok, false, `${range} 不得被判 ok：${result.message}`)
  }
  const badEngine = checkEngineRange('<0.3.0', [peer('@deepseek-ai/dsh-skill', '>=0.3.0-0')])
  assert.equal(badEngine.ok, false, '纯上界 engines.dsh 没有可核对的下界')
})

test('显式窄上界与窄首分支 OR 与宽引擎声明冲突', () => {
  for (const range of [
    '>=0.3.0-0 <=0.3.0-rc.1',
    '>=0.3.0-0 <0.3.0-rc.2 || >=0.4.0',
  ]) {
    const result = checkEngineRange('>=0.3.0-0 <=0.3.99', [peer('@deepseek-ai/dsh-skill', range)])
    assert.equal(result.ok, false, `${range} 覆盖不了 engines 应失败：${result.message}`)
    assert.match(result.message, /矛盾|同代/)
  }
  const wide = checkEngineRange('>=0.3.0-0 <=0.3.99', [
    peer('@deepseek-ai/dsh-skill', '>=0.3.0-0 <=0.3.99 || >=0.4.0'),
  ])
  assert.equal(wide.ok, true, wide.message)
})
