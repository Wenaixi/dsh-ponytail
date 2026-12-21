#!/usr/bin/env node
// 从 package.json 的 engines.dsh 提取「支持的版本区间」并盖到 README 徽章上。
//
// 为什么需要它：徽章一旦手写就必然漂移。本轮就出现过同一仓库两个 README
// 一个写 `0.2.x`、一个还钉着 `v0.2.1--rc.2` 的情况——而那时 engines.dsh
// 早就是 `>=0.2.2-rc.1 <0.3.0-0` 了。徽章是给人看的承诺，必须和声明同源。
//
// 用法：
//   node scripts/update-badges.mjs           # 改写 README
//   node scripts/update-badges.mjs --check   # 只检查，不一致时退出码 1
//
// 提取规则：把 `>=A <B` 的上限 B 归约成主次版本 `X.Y.x`。
// 例如 `<0.3.0-0` -> `0.2.x`（表示「0.2 系列」）。
// 闭区间的 `<=X.Y.99` 是「整条 X.Y 线」的哨兵写法（99 不是真实版本），显示 `X.Y.x`。
// 没有上限时如实显示 `>=A`，而不是假装有上限。
import { readFileSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)) + '/..';

/**
 * 从 engines.dsh 推导徽章文本。
 *
 * 三种形态，按优先级：
 *   1. 闭区间上限 `<=X`：X 就是「支持的最高版本」，原样显示；但 patch 为 `99`
 *      时是「整条 X.Y 线」的哨兵（如 `<=0.3.99`），显示 `X.Y.x` 而不是一个
 *      从未发布的版本号。这是首选写法——它把支持范围说得最清楚。
 *   2. 开区间上限 `<X.Y.Z`：归约成该系列。注意这里**不能减一**：
 *      `<0.3.0` 在 includePrerelease 判定下放行的是整条 0.3.0 预发布线
 *      （0.3.0-alpha.1、0.3.0-rc.1 都通过），所以徽章是 `0.3.x`。
 *      旧写法 `<0.3.0-0` 的语义才是「0.2 系列」，单独识别以保持历史可读性。
 *   3. 无上限：如实写明从哪个版本起，`>=0.2.2-rc.1` -> `0.2.2-rc.1+`。
 */
export function badgeText(enginesDsh) {
  if (typeof enginesDsh !== 'string' || enginesDsh.trim() === '') return null;
  // 1. `<=0.2.3-alpha.4` 这类闭区间：直接就是最能说明问题的那个版本号；
  //    patch 99 是整线哨兵，归约成 `X.Y.x`。
  const inclusive = enginesDsh.match(/<=\s*(\d+)\.(\d+)\.(\d+)((?:-[0-9A-Za-z.-]+)?)/);
  if (inclusive) {
    const [, major, minor, patch, suffix] = inclusive;
    return patch === '99' ? `${major}.${minor}.x` : `${major}.${minor}.${patch}${suffix}`;
  }
  // 2. 旧写法 `<X.Y.0-0`：语义是「X.(Y-1) 系列」，保留历史可读性
  const zeroPre = enginesDsh.match(/<\s*(\d+)\.(\d+)\.\d+-0\b/);
  if (zeroPre) {
    const major = Number(zeroPre[1]);
    const minor = Number(zeroPre[2]);
    return `${major}.${minor > 0 ? minor - 1 : 0}.x`;
  }
  // 排他上界 `X.Y.Z` 归约成 `X.Y.x`：它放行的是整条 X.Y 预发布线
  const upper = enginesDsh.match(/<\s*(\d+)\.(\d+)\./);
  if (upper) {
    return `${Number(upper[1])}.${Number(upper[2])}.x`;
  }
  // 3. 没有上限：如实写明从哪个版本起
  const lower = enginesDsh.match(/>=?(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)/);
  return lower ? `${lower[1]}+` : null;
}

/** shields.io 的 badge 路径段要求把 `-` 写成 `--`，`_` 写成 `__`。 */
function escapeBadge(text) {
  return text.replace(/-/g, '--').replace(/_/g, '__');
}

const BADGE_RE = /\[!\[DSH\]\(https:\/\/img\.shields\.io\/badge\/DSH-[^)]*\)\]\(https:\/\/github\.com\/deepseek-ai\/deepseek-harness\)/g;
// 有的 README（searchfuse）整排徽章写成 HTML，同一条目两种形态都要能管到。
const BADGE_HTML_RE = /<a href="https:\/\/github\.com\/deepseek-ai\/deepseek-harness"><img src="https:\/\/img\.shields\.io\/badge\/DSH-[^"]*"[^>]*><\/a>/g;

/**
 * 数一个 README 里可识别的 DSH 徽章（Markdown 与 HTML 两种形态都算）。
 *
 * 为什么要先数一遍：rewriteReadme 只替换命中的徽章，徽章被删掉或格式改成
 * 认不出的样子时它无事可做，before === after，旧逻辑就会记「已是最新」并
 * 静默放行。--check 必须先确认徽章存在，同源比对才有意义。
 */
export function countDshBadges(text) {
  const markdown = text.match(BADGE_RE)?.length ?? 0;
  const html = text.match(BADGE_HTML_RE)?.length ?? 0;
  return markdown + html;
}

export function rewriteReadme(text, label) {
  const escaped = escapeBadge(label);
  const badge = `[![DSH](https://img.shields.io/badge/DSH-${escaped}-7c3aed)](https://github.com/deepseek-ai/deepseek-harness)`;
  const badgeHtml = `<a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DSH-${escaped}-7c3aed?style=flat-square" alt="DSH"></a>`;
  return text.replace(BADGE_RE, badge).replace(BADGE_HTML_RE, badgeHtml);
}

/**
 * 单个 README 的判定结果（纯函数，main 与测试共用）。
 *
 * reason：
 *   - missing：一个可识别的 DSH 徽章都没有。rewriteReadme 对它恒等，
 *     若不单独区分，--check 会把「没找到」误报成「已是最新」。
 *   - stale：徽章存在但与 engines.dsh 推导出的 label 不一致，next 是应写入的内容。
 *   - current：徽章已是最新，next 与原文相同。
 */
export function reviewReadme(text, label) {
  if (countDshBadges(text) === 0) {
    return { drift: true, next: text, reason: 'missing' };
  }
  const next = rewriteReadme(text, label);
  if (next === text) return { drift: false, next, reason: 'current' };
  return { drift: true, next, reason: 'stale' };
}

function main() {
  const check = process.argv.includes('--check');
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const label = badgeText(pkg.engines?.dsh);
  if (label === null) {
    console.error('[badges] package.json 没有可解析的 engines.dsh，跳过');
    process.exit(check ? 1 : 0);
  }
  console.log(`[badges] engines.dsh = ${pkg.engines.dsh} -> 徽章显示 "${label}"`);

  const readmes = ['README.md', 'README.zh.md', 'README.zh-CN.md', 'README.en.md']
    .filter((f) => existsSync(join(root, f)));

  let drift = 0;
  for (const file of readmes) {
    const path = join(root, file);
    const before = readFileSync(path, 'utf8');
    const { drift: drifted, next, reason } = reviewReadme(before, label);
    if (!drifted) {
      console.log(`[badges] ${file} 已是最新`);
      continue;
    }
    if (reason === 'missing' && !check) {
      // 非 --check 模式没有可重写的内容，保持旧行为：不写盘、不计漂移。
      console.log(`[badges] ${file} 未找到可识别的 DSH 徽章，跳过`);
      continue;
    }
    drift += 1;
    if (check) {
      if (reason === 'missing') {
        console.error(`[badges] ${file} 未找到可识别的 DSH 徽章（被删除或格式已变化）`);
      } else {
        console.error(`[badges] ${file} 徽章与 engines.dsh 不一致（应为 "${label}"）`);
      }
    } else {
      writeFileSync(path, next);
      console.log(`[badges] ${file} 已更新`);
    }
  }

  if (check && drift > 0) {
    console.error(`[badges] ${drift} 个 README 需要更新，跑 node scripts/update-badges.mjs`);
    process.exit(1);
  }
  console.log(check ? '[badges] 全部一致' : '[badges] 完成');
}

// 只有被当脚本直接跑时才执行；被 import 时只暴露纯函数供测试使用。
function invokedDirectly() {
  // Windows/junction/相对路径/盘符大小写都会让原始字符串不相等；两侧都归一后再比较。
  if (!process.argv[1]) return false;
  try {
    const normalize = (p) => {
      const real = realpathSync(p);
      return process.platform === 'win32' ? real.toLowerCase() : real;
    };
    return normalize(fileURLToPath(import.meta.url)) === normalize(process.argv[1]);
  } catch {
    return false;
  }
}
if (invokedDirectly()) {
  main();
}
