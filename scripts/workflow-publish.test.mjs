/**
 * publish.yml 的静态与行为门禁。
 *
 * 发布 job 持有 NPM_TOKEN 且声明 contents: write，因此：
 * - uses 若停在可移动 tag 上，上游 tag 被移动或 action 被投毒时，恶意代码就在
 *   持有发布凭据的环境里执行。钉 40 位 commit SHA 是最小加固。
 * - workflow_dispatch 可从任意分支触发；没有 tag 锚定时，tag 一致性与 gitHead
 *   审计两条步骤会被整体跳过，直接发布并在当前提交创建标签与 Release。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const workflowPath = join(root, '.github', 'workflows', 'publish.yml')
const workflow = parse(readFileSync(workflowPath, 'utf8'))

test('publish.yml 的所有 uses 都钉在 40 位 commit SHA 上', () => {
  const unpinned = []
  for (const [jobId, job] of Object.entries(workflow.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      const uses = String(step.uses ?? '')
      if (!uses || uses.startsWith('./')) continue
      if (/@[0-9a-f]{40}$/.test(uses)) continue
      unpinned.push(`${jobId}: ${uses}`)
    }
  }
  assert.deepEqual(
    unpinned,
    [],
    '以下 uses 未钉到不可变的 commit SHA（tag 可被移动，持有 NPM_TOKEN 的发布流程尤其不能依赖它）:\n' +
      unpinned.join('\n'),
  )
})

test('dispatch 守卫：无 tag 或 tag 不指向 dispatch 提交时失败，指向时通过', (t) => {
  const guard = Object.values(workflow.jobs ?? {})
    .flatMap((job) => job.steps ?? [])
    .find(
      (step) =>
        /workflow_dispatch/.test(String(step.if ?? '')) && /git rev-parse/.test(String(step.run ?? '')),
    )
  assert.ok(guard, 'publish.yml 缺少 dispatch 的 tag 锚定步骤')

  // 守卫本身是 bash 脚本：在 POSIX 上直接跑；Windows 只有在 Git Bash 可用时才跑。
  const bash = spawnSync('bash', ['--version'], { encoding: 'utf8' })
  if (bash.error || bash.status !== 0) {
    t.skip('本机没有 bash，跳过 shell 行为验证')
    return
  }

  const dir = mkdtempSync(join(tmpdir(), 'pt-publish-guard-'))
  const remote = dir + '-remote.git'
  try {
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir })
    git('config', 'user.email', 'test@example.com')
    git('config', 'user.name', 'test')
    execFileSync('git', ['init', '-q', '--bare', remote])
    git('remote', 'add', 'origin', remote)
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '1.2.3' }))
    git('add', '.')
    git('commit', '-qm', 'init')
    const sha = git('rev-parse', 'HEAD')
    git('push', '-q', 'origin', 'HEAD:refs/heads/main')

    // 与 GitHub Actions 的 bash 一致带 -e：任何一步失败都必须让整个步骤失败。
    const runGuard = (githubSha) =>
      spawnSync('bash', ['-e', '-c', guard.run], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, GITHUB_SHA: githubSha },
      })

    const missing = runGuard(sha)
    assert.notEqual(missing.status, 0, missing.stdout + missing.stderr)
    assert.match(missing.stdout + missing.stderr, /v1\.2\.3 不存在/)

    git('tag', 'v1.2.3')
    git('push', '-q', 'origin', 'v1.2.3')
    const ok = runGuard(sha)
    assert.equal(ok.status, 0, ok.stdout + ok.stderr)

    writeFileSync(join(dir, 'next.txt'), 'next')
    git('add', '.')
    git('commit', '-qm', 'next')
    const next = git('rev-parse', 'HEAD')
    const mismatch = runGuard(next)
    assert.notEqual(mismatch.status, 0, mismatch.stdout + mismatch.stderr)
    assert.match(mismatch.stdout + mismatch.stderr, /不是 tag v1\.2\.3 指向的提交/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(remote, { recursive: true, force: true })
  }
})
