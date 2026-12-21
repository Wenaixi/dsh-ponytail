import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function makeStaleCopy() {
  const dir = mkdtempSync(join(tmpdir(), 'pt-badges-'))
  mkdirSync(join(dir, 'scripts'), { recursive: true })
  cpSync(join(root, 'scripts', 'update-badges.mjs'), join(dir, 'scripts', 'update-badges.mjs'))
  cpSync(join(root, 'package.json'), join(dir, 'package.json'))
  const stale = '[![DSH](https://img.shields.io/badge/DSH-0.2.x-7c3aed)](https://github.com/deepseek-ai/deepseek-harness)\n'
  writeFileSync(join(dir, 'README.md'), stale, 'utf8')
  return dir
}

function runCheck(scriptPath, cwd) {
  return spawnSync(process.execPath, [scriptPath, '--check'], { cwd, encoding: 'utf8' })
}

test('CLI 正常路径在徽章过期时 exit 1 并输出 [badges]', () => {
  const dir = makeStaleCopy()
  try {
    const result = runCheck(join(dir, 'scripts', 'update-badges.mjs'), dir)
    assert.equal(result.status, 1, result.stderr + result.stdout)
    assert.match(result.stderr, /\[badges\]/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Windows junction 别名入口同样 exit 1，不得静默 exit 0', (t) => {
  if (process.platform !== 'win32') {
    t.skip('junction 仅 Windows 可用')
    return
  }
  const dir = makeStaleCopy()
  const alias = dir + '-alias'
  try {
    symlinkSync(dir, alias, 'junction')
    const normal = runCheck(join(dir, 'scripts', 'update-badges.mjs'), dir)
    const viaAlias = runCheck(join(alias, 'scripts', 'update-badges.mjs'), alias)
    assert.equal(normal.status, 1)
    assert.equal(viaAlias.status, 1, 'junction 别名入口必须与正常路径一致失败：' + viaAlias.stdout + viaAlias.stderr)
    assert.match(viaAlias.stderr, /\[badges\]/)
  } finally {
    rmSync(alias, { recursive: true, force: true })
    rmSync(dir, { recursive: true, force: true })
  }
})

test('仓库当前 README 徽章与 engines.dsh 一致时 --check exit 0', () => {
  const result = runCheck(join(root, 'scripts', 'update-badges.mjs'), root)
  assert.equal(result.status, 0, result.stderr + result.stdout)
  assert.match(result.stdout, /全部一致/)
})
