# 技能正文的本地上游改写清单

`skills/*/SKILL.md` 的正文以上游 DietrichGebert/ponytail 的英文原文为基准，
DSH 侧不适用、或实测数值有出入的段落就地改写。本文件是这些改写的唯一登记处：
同步上游前先读它，按「哪些是本地改写」决定保留还是覆盖，而不是把整份正文当原文覆盖回来。

`node scripts/verify.mjs` 会解析下方 JSON 清单，逐条断言 `assert` 片段仍存在于对应技能正文中。
片段消失只有两种可能：改写被上游同步覆盖（必须恢复），或改写被有意撤销
（必须同时删除本条记录并在 CHANGELOG 说明）。

| 技能 | 本地改写 |
|---|---|
| `ponytail-debt` | 扫描命令加入 `--exclude-dir`，跳过 `node_modules`、`.git` 与 `lib`/`dist`/`build` 等构建产物 |
| `ponytail-gain` | 数据源指向本仓 `assets/*.svg`（上游 `benchmarks/` 未随仓分发） |
| `ponytail-gain` | 成本区间取本地发布基准的实测值 `25–58%` |
| `ponytail-help` | 配置与更新章节改为 DSH 的 profile 补丁与 `dsh plugin` 命令 |

```json
[
  { "skill": "ponytail-debt", "assert": "--exclude-dir={node_modules,.git,dist,build,lib}", "reason": "扫描时跳过构建产物，否则债务台账混入编译输出" },
  { "skill": "ponytail-gain", "assert": "assets/benchmark-3model.svg", "reason": "上游 benchmarks/ 未随仓分发，数据源改为本仓 assets/" },
  { "skill": "ponytail-gain", "assert": "25–58%", "reason": "成本区间按本地发布基准的实测值校正" },
  { "skill": "ponytail-help", "assert": "dsh plugin --profile", "reason": "配置与更新章节改为 DSH 的 profile 补丁与插件命令" }
]
```
