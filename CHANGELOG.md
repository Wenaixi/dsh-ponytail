# Changelog

本项目所有值得记录的变更都记录在这个文件中。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

> 章节类型说明：`Breaking` 与 `Compatible` 是本地扩展类型（分别表示破坏性变更与宿主兼容性说明），只保留在历史版本段落中，新条目只使用 Keep a Changelog 的标准类型（Added / Changed / Deprecated / Removed / Fixed / Security）。

> 上游参考：DietrichGebert/ponytail 5.4.0（参考快照；本地版本独立演进）

## [Unreleased]

## [5.9.0] - 2026-12-27

### Changed

- **DSH 兼容基线升级到 0.4.0-rc.1**：`engines.dsh` 由 `>=0.4.0-alpha.1 <=0.4.99` 改为
  `>=0.4.0-rc.1 <=0.4.99`，支持当前运行的 `0.4.0-rc.1`、后续 0.4 预发布、正式版 `0.4.0`
  与全部 0.4.x；未验证的较早 0.4 alpha 与旧 0.3 线不再满足声明。`engines.node` 保持
  `^24.22.3 || >=26.13.1`。DSH 系 peerDependencies
  同步收窄为 `>=0.4.0-rc.1 <=0.4.99`，Cordis 与 Schemastery 分别对齐到 `^4.3.0`、`^3.21.0`，
  React 保持 `^19.3.1`。devDependencies 升到 `@deepseek-ai/cordis@4.3.0`（`~4.3.0`）、
  `@deepseek-ai/dsh-skill@0.4.0-rc.1`、`@deepseek-ai/dsh-typert-protocol@0.4.0-rc.1`、
  `@deepseek-ai/schemastery@3.21.0`（`~3.21.0`）；锁文件保持 Cordis 与 Schemastery 各一份实装，
  pnpm overrides 与 supply-chain 白名单同步到这批版本。
- **Remote 关联键迁移到冒号形式**：浏览器侧从 `ctx.get("remote." + namespace)` 改为
  `ctx.get("remote:" + namespace)`，与 DSH 0.4 的 Cordis 关联服务键一致；`ctx.remote.ponytail`
  属性访问保持不变。行为测试夹具与静态接线门禁同步改查 `remote:ponytail`，并拒绝旧点号键回潮。

## [5.8.1] - 2026-12-26

### Removed

- **移除 composer dock 输入区工作条 UI**：本插件定位为隐形的提示词与技能增强，不新增常驻可见界面；composer dock 不符合极简与隐形原则，整项删除。
  移除 `src/client-dock.js`、`src/client-dock.css`、`conversation.input.dock`（id `ponytail-qstrip`）插槽注册、`docs/screenshots/dock-*.png` 与两版 README 的 dock 章节；
  同时删除只服务于它的 `sessionMode` / `setSessionMode` 远程方法、`@deepseek-ai/dsh-client-ui-conversation` 客户端 inject、42 个 `dock.*` locale 键，以及 dock 专用测试与校验白名单。

### Changed

- **保留并归功于 PR #12（作者 [@waelabdrabbo](https://github.com/waelabdrabbo)）**：保留 PR #12 同步的上游 `DietrichGebert/ponytail 5.4.0` 技能正文与元数据、新增的 `ponytail-task-to-pr` 技能（仅显式调用、默认启用）与自动描述语言按宿主偏好/系统 locale 解析并回落英文的修正；
  合并自 [PR #12](https://github.com/Wenaixi/dsh-ponytail/pull/12)，移除的 composer dock 属于该 PR 的本地 UI 实现，不属于上游技能正文。
- **恢复产品定位文案**：`package.json` 与两版 README 恢复“7-rung ladder / 七阶梯子”表述，技能数保持 7 个。
- **兼容基线保持不变**：沿用 `engines.dsh >=0.4.0-alpha.1 <=0.4.99`（只支持 DSH 0.4 线）与
  `engines.node ^24.22.3 || >=26.13.1`；devDependencies 保持 `@deepseek-ai/cordis@4.2.2-alpha.4`（`~4.2.2-alpha.4`）、
  `@deepseek-ai/dsh-skill@0.4.0-alpha.1`、`@deepseek-ai/dsh-typert-protocol@0.4.0-alpha.1`、
  `@deepseek-ai/schemastery@3.20.2-alpha.4`（`~3.20.2-alpha.4`）。

## [5.8.0] - 2026-12-26

合并自 [PR #12](https://github.com/Wenaixi/dsh-ponytail/pull/12)（作者 [@waelabdrabbo](https://github.com/waelabdrabbo)）；该版本误随合并带入的 composer dock UI 已在 [5.8.1] 依极简/隐形原则移除，保留上游技能同步与 locale 修正。

### Added

- **Composer dock 工作条**：在会话输入框上方新增常驻工作条（`conversation.input.dock`，id `ponytail-qstrip`，`order: 1000`）。
  默认紧凑单行显示当前会话档位、费用（最近一轮或平均）、Agent 用时、轮次及 `Review / Audit / Board / Details`；
  展开后显示档位按钮、费用迷你趋势图（最近 24 个已计价轮次）、tokens/轮次/用时读数与测试结果列。
  档位与快捷动作通过输入区正常命令通道提交，测试列在无测试记录时隐藏；新增远程方法 `sessionMode` / `setSessionMode`。
- **新技能 `ponytail-task-to-pr`**：仅在用户显式调用时把任务从 worktree/分支、实现与测试做到 GitHub PR，
  并用独立评审最多 10 轮处理评论（只创建 PR，不自动合并）。
- **自动描述语言跟随宿主/系统 locale**：`skillDescriptionLang: auto` 时优先宿主 `locale.preference`，
  未设置时读取 OS/ICU locale；仅 `zh` 主语言选中文，其余语言按 DSH 回落英文。

### Changed

- **技能正文与元数据同步上游 5.4.0**：更新 `ponytail`、`ponytail-review`、`ponytail-audit`、`ponytail-debt`、
  `ponytail-gain`、`ponytail-help` 六个技能正文与双语描述，并新增第七个技能开关；
  `docs/upstream-rewrites.md` 与两版 README 同步，`package.json` 描述更新为 7 个技能。
- **费用估算**：以内置公开美元标准费率为所有 provider 的首选计价路径，按提供方上报的 token 桶计价；
  `commandCodeTurnCost` 仅在模型不在费率表时回退，既无费率也无原生投影时隐藏费用区。不新增 `dsh-cost-meter` 依赖。
- **客户端清单**：`dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-conversation`。
- **兼容基线保持不变**：沿用 `engines.dsh >=0.4.0-alpha.1 <=0.4.99`（只支持 DSH 0.4 线）与
  `engines.node ^24.22.3 || >=26.13.1`；devDependencies 保持 `@deepseek-ai/cordis@4.2.2-alpha.4`（`~4.2.2-alpha.4`）、
  `@deepseek-ai/dsh-skill@0.4.0-alpha.1`、`@deepseek-ai/dsh-typert-protocol@0.4.0-alpha.1`、
  `@deepseek-ai/schemastery@3.20.2-alpha.4`（`~3.20.2-alpha.4`）。

### Fixed

- **Dock 细节**：输入时保持工作条高度稳定；无测试运行时不显示空测试列；禁用按钮保持普通光标。

## [5.7.0] - 2026-12-26

### Changed

- **DSH 开发依赖对齐 0.4.0-alpha.1 并收窄支持线**：`engines.dsh` 由 `>=0.3.0-0 <=0.3.99` 改为
  `>=0.4.0-alpha.1 <=0.4.99`，只支持 0.4.0 整条线（含预发布与正式版），旧 0.3 线兼容已移除；
  `engines.node` 保持 `^24.22.3 || >=26.13.1`。peerDependencies 的 cordis / schemastery 对齐宿主随带的
  `^4.2.2-alpha.4` / `^3.20.2-alpha.4`，DSH 系 peer 收窄为 `>=0.4.0-alpha.1 <=0.4.99`。
  devDependencies 升到 `@deepseek-ai/cordis@4.2.2-alpha.4`、`@deepseek-ai/schemastery@3.20.2-alpha.4`、
  `@deepseek-ai/dsh-skill@0.4.0-alpha.1`、`@deepseek-ai/dsh-typert-protocol@0.4.0-alpha.1`；
  根目录 `pnpm-workspace.yaml` 增加 cordis / schemastery 的 overrides，消除 dsh-llm 传递依赖把
  schemastery 解析成 alpha.3 的双实例。

### Removed

- **旧宿主兼容分支**：移除 settings presentation 策略接口的存在性守卫（0.4.0-alpha.1 的 settings 服务必有
  `configure`），并移除 `describe()` 返回旧 `{ namespaces }` 对象形状的回退（新版固定返回 descriptors 数组）；
  测试桩与行为测试 C36 同步迁到 0.4 版本表与数组契约。

## [5.6.14] - 2026-12-22

### Changed

- **DSH 开发依赖对齐 0.3.0-rc.4**：`devDependencies` 的 `@deepseek-ai/dsh-skill` /
  `@deepseek-ai/dsh-typert-protocol` 由 `0.3.0-rc.1` 升到 `0.3.0-rc.4`，cordis 声明
  `~4.2.1`、schemastery 声明 `~3.20.1`（均属 rc.4 线）。rc.4 的 `dsh-skill` 自身声明
  cordis peer `~4.2.1`、schemastery 依赖 `~3.20.1`；根声明若停在 `~4.2.0` / `~3.20.0`，
  pnpm 会为它再装一份 3.20.1，形成 schemastery 双实例（跨实例判定可能不一致）。
  本次同步后锁文件只剩单一 cordis 4.2.1 与 schemastery 3.20.1。5.6.13 的 Compatible 段
  记录的是发布当时的 rc.1 状态，以本段为准。
- **Node 与开发工具链**：`engines.node` 由 `>=20` 抬到 `^24.22.3 || >=26.13.1`，对齐
  DSH 0.3.0-rc.4 的运行时要求，Node 20 / 22 不再支持；CI 与发布 workflow 均固定 Node 24。
  `@types/node` 由 `^22` 抬到 `^24`，新增 `semver` 开发依赖（行为测试 C36 宿主版本判定使用）。
  `test` 脚本由单个 `behavior.test.mjs` 扩为行为套件加 `package.json` 的 `test` 中列出的其余
  Node 套件（当前含 `version` / `verify-engine` / `pack-variant` / `pack-manifest` /
  `exports` / `update-badges` / `workflow-publish`，以 `package.json` 为准）；新增
  `workflow-publish.test.mjs` 检查 `publish.yml` 的 action SHA 钉固与 dispatch tag 锚定行为。
- **发布工作流加固**：`publish.yml` 的第三方 `uses` 全部钉到 40 位 commit SHA；
  `workflow_dispatch` 必须指向已存在的 `v<version>` tag 提交；tag 名与 `package.json` 版本不一致时
  提前失败；发布前比对构建产物与提交（`git add --intent-to-add lib` 覆盖未跟踪文件）；
  `NPM_TOKEN` 只经环境变量传入脚本；发布后按版本精确查询 npm，并比对 `gitHead` 与 tag 提交树
  （同树不同提交告警，树不同失败）。CI 同步加入 docs-verify、徽章一致性、变体打包与构建产物一致性检查。
- **配置通道与优先级收口**：settings 晚到/替换时配置通道跟随服务生命周期并切换稳定委托 sink，
  旧实例卸载后的迟到回执不再告警或改写状态；settings revision 未知时省略写围栏，重叠写被拒按代重建镜像；
  文件通道 `peekDefaultMode` 保留原文供诊断链标注值无效；`/ponytail default <档>` 写入后按有效档同步运行态与会话；
  `PONYTAIL_DEFAULT_MODE` 统一为 apply 捕获的启动快照（运行期修改/删除需重载或重启才生效）。
- **会话与通知闭环**：全局 off 期间新建会话只落未激活占位，首次开启时按真实档位锁定基线并保持之后的前缀锁定；
  off 出生占位跨 state 实例或重启恢复时同样按当前有效档首次激活并回写，不再沿用占位 full 基线；
  模式提醒改为宿主确认写入会话历史后才提交已发射标记，未确认提醒在同 id 重试或新消息轮次补发；
  待确认提醒表按会话有界维护（上限 128），长驻宿主不随会话数无限增长；
  会话状态读取失败按未知处理并保留旧磁盘表，不再缓存空基线整表覆盖历史。
- **技能、客户端与门禁口径**：描述回退统一为文件表 → 当前语言短描述 → frontmatter → id，Provider 与面板共用同一出口；
  客户端等级归一与宿主一致，
  未就绪不再输出未配置/无效结论，null/undefined 诊断链元素不再抛错；verify 覆盖全部 locale 消息键与 `exports.inject`
  四项服务、remote/slot/patch 结构门禁，locale 门禁改为从源码正向消费契约推导（zh/en 双册同删会失败）；
  verify-engine 校验范围覆盖；pack-manifest/exports 补图标与元信息子路径；
  pack-variant 使用完整包名全等校验与独立输出目录；update-badges 入口按真实路径归一；过期 host-compat-check 名单同步现行策略；
  文档与注释统一为当前仅维护 scoped 包名、隔离实例走 `link:` 正常安装。

### Fixed

- **配置、命令与文件自愈**：未知 revision 不再携带 0/旧围栏；逆序双拒不再残留被拒值；合法非对象根写入/重置先留样备份；
  自愈重写失败显式告警；`.swap` 兜底只提交并清理本次实际创建的临时文件；非法 `defaultMode` 不被强转或静默归一为合法档位
  （配置通道里数组等非字符串值转为可辨识文本并在诊断链标注无效，文件通道 `peekDefaultMode` 保留字符串原文供诊断链标注无效值）；
  默认档命令的紧贴拼写（如 `defaultlite`）与非法目标告警且不写盘、不切档；
  未闭合的 `disabledSkills` 数组只抢救数组内合法技能项，不吞后续键名与值；多行消息只有首行参与 `/ponytail` 解析，
  第二行正文不再被当成命令参数。
- **会话与面板**：全局关闭不得清空已锁定会话的 SystemPrompt 前缀（ADR-0012）；重置确认按基座部署默认档动态显示，
  env 锁定时如实说明等级不变。Provider 描述异常/缺项与面板同源回退本语言短描述；面板 `LITE`/空白变体正确选中合法档位；
  加载中、不可用和本地非法脏值不再误报未配置；Reset 确认/取消、写入拒绝与异常解锁、成功重载均留下有状态回归锁。

## [5.6.13] - 2026-12-15

### Changed

- **`engines.dsh` 统一为 `>=0.3.0-0 <=0.3.99`**：弃 `<0.3.0` 支持（0.2.x 旧宿主不再被接受）。
  下界带 `-0` 是刻意的：字面 `>=0.3.0` 在宿主 `includePrerelease` 判定下会拒掉当前最新发布的
  `0.3.0-rc.2`（实测 `satisfies('0.3.0-rc.2','>=0.3.0',includePrerelease)=false`），
  `>=0.3.0-0` 放行 0.3.0 整条预发布线（alpha/rc）到正式版 `0.3.0`，但拒绝一切 `<0.3.0`；
  上界 `<=0.3.99` 放行 `0.3.x` 全部补丁（`0.3.0`、`0.3.99`），拒绝 `0.3.100` 与 `0.4.0`。
  此前钉死单个 rc 的精确上界（`<=0.3.0-rc.3`）意味着宿主每发一个 rc 都要跟着抬端点，本次一并退役。
- **`@deepseek-ai/dsh-skill` / `@deepseek-ai/dsh-typert-protocol` peer 下限抬到 `>=0.3.0-0`**，
  与 `engines.dsh` 同代（`scripts/verify-engine.mjs` 同代门禁仍判 0.3.0 代通过）；
  保持开放上界不加 `<=0.3.99`，上界由 `engines.dsh` 独占门禁。cordis peer `^4.2.0`、
  schemastery peer `^3.20.0`、react peer `^19.3.1` 均已在目标线，不动。
- **C36 同步为新语义**：形态断言下限 `0.3.0-0`、上界 `0.3.99`；必过集合换成
  `0.3.0-alpha.1`、`0.3.0-rc.1`、`0.3.0-rc.2`、`0.3.0`、`0.3.99`（及下界端点 `0.3.0-0`），
  必拒集合换成 `0.2.3-alpha.4`、`0.2.2-rc.5`、`0.3.100`、`0.4.0`；
  4b 独立断言同步（`0.3.0` 正式版由拒改放行，新增 `0.3.99` 放行 / `0.3.100`、`0.4.0` 拒绝判别点）；
  第 5 步 peer 期望值改为 `>=0.3.0-0`。可失败检验：把区间改回旧值 `>=0.2.2-rc.1 <=0.3.0-rc.3`，
  C36 先命中形态断言（下限 `0.2.2-rc.1 !== 0.3.0-0`）变红。
- **`scripts/verify-engine.test.mjs` 示例基线同步到 0.3.0 代**：接受用例改用
  `>=0.3.0-0 <=0.3.99` 与 `>=0.3.0-0`，拒绝用例保持「旧代 engines + 新代 peer」的矛盾形态；
  非 dsh peer 忽略用例改用当前真实 peer 线（react `^19.3.1`、cordis `~4.2.0`、schemastery `^3.20.0`）。
- **`docs/compatibility.md` 第五节同步**：声明改写为 `>=0.3.0-0 <=0.3.99`，
  补 `-0` 下界的实测依据与 `<=0.3.99` 上界语义，退役「每发一个预发布都要抬端点」的旧纪律表述。
- **清理残留核查（本轮零代码删除）**：全仓搜索 `ctx.root` 字符串回退、`agents.register`、
  `rewind`、`JSX.Element` 裸写、`useRef` 无初值、`4.1.0`，`src/` 与 `cordis.patch.yml`、
  `scripts/build-client.mjs` 均为零命中（客户端零 JSX、零 `useRef`，见 C37）；`fallback` 字面量
  均为优先级链第三级语义（`src/ponytail-priority.ts`），非旧版本兼容分支，保留。
  `CHANGELOG` 历史版本段落不算残留，未动。

### Compatible

- **开发依赖未升 rc.2**：`devDependencies` 中 `@deepseek-ai/dsh-skill` /
  `@deepseek-ai/dsh-typert-protocol` 仍为 `0.3.0-rc.1`。本机无 pnpm/corepack，
  `npx pnpm add` 因 `ERR_PNPM_IGNORED_BUILDS`（安装脚本未放行）未落盘、
  `pnpm update` 被拒（间接依赖不可指定版本）、npm 侧未在 ponytail 目录成功刷版，
  均未生成可用的 lockfile 变更，按规则还原为 rc.1 真值；装上 pnpm 后再单独刷这一代。
  官方基线真值（2026-12-15）：DSH 最新 `0.3.0-rc.2`、cordis `4.2.0`、schemastery `3.20.0`、
  客户端 React `^19.3.1`，与本次 peer 声明一致。

## [5.6.12] - 2026-12-13

### Changed

- **`engines.dsh` 上界改为精确闭区间 `<=0.3.0-rc.1`**：此前是宽松的 `<0.3.0`，它放行
  `0.3.0` 的整条预发布线，会错误接受 `0.3.0-rc.2` 及后续任何 rc。现改为
  `>=0.2.2-rc.1 <=0.3.0-rc.1`：接受 `0.3.0-rc.1`（最高支持），拒绝 `0.3.0-rc.2`、
  `0.3.0`、`0.3.1-alpha.1`、`0.4.0-alpha.1`、`1.0.0`。下界不变，`verify-engine.mjs`
  的同代门禁仍判定 0.2.2 代。精确上界的代价是宿主每发一个预发布都要跟着抬端点。
- **C36 改为守护精确语义**：形态正则从 `>=下限 <上界` 改为 `>=下限 <=上界`，字面断言锁死
  上界为 `0.3.0-rc.1`；兼容集合换成本次实测的正向版本，拒绝集合补入 `0.3.0-rc.2`；
  新增两条单列断言——`0.3.0-rc.2` 必须被拒、`<=` 必须包含端点 rc.1 本身。
  同时修正测试内比较器的分支顺序：闭区间 `<=` 也以 `<` 开头，若先匹配开区间会被当成
  `=0.3.0-rc.1` 版本号并抛 `Invalid semver`，闭区间分支必须前置。
  可失败检验：上界改回宽松 `<0.3.0` 会因错误接受 `0.3.0-rc.2` 变红；改成收窄的
  `<0.3.0-rc.1` 会因拒掉 rc.1 自己而变红。
- **对齐 DSH 0.3.0-rc.1 基线**：devDeps 升到 cordis `~4.2.0`、schemastery `~3.20.0`、
  `dsh-skill` / `dsh-typert-protocol` `0.3.0-rc.1`；peer 同步改为 `^4.2.0` 与 `^3.20.0`。
  cordis 与 schemastery 由 alpha 线进入正式版，`^4.2.0` / `^3.20.0` 同时覆盖正式版与
  `4.2.x` / `3.20.x` 后续补丁，声明不再依赖预发布标签。
- **React 19 客户端运行时对齐（rc.1 适配的遗漏项）**：`peerDependencies.react` 由
  `^18.2.0` 升到 `^19.3.1`。DSH 0.2.3-alpha.2 起客户端外壳由 React 18.3 改为 React 19.3，
  官方升级指南明写「DSH 不再支持 React 18」；本仓不用 React，但浏览器侧 `lib/client.js`
  确实 `require("react")`，声明留在 18 会让 pnpm 按旧 peer 装一份 `react@18.3.1`
  （实测旧 lockfile 就是它），宿主按 rc.1 的模块表收窄后整个 client factory 加载失败、
  配置面板静默消失。
  实测依据：rc.1 的 `@deepseek-ai/dsh-client-ui-react/package.json` 里 `react` 与
  `react-dom` 的 devDependencies 都是 `^19.3.1`；本次 `pnpm install` 前后本仓
  依赖变动正是 `react 18.3.1 -> react 19.3.1`。
- **补齐 C37 客户端运行时契约门禁**：断言 `peerDependencies.react` 必须落在 `^19.3.1` 线
  （caret 形态、major 19、下界不低于 19.3.1）；`react-dom` / `@types/react` /
  `@types/react-dom` / `devDependencies.react` 一旦被补上，各自按官方迁移规则校验
  （运行时 caret、类型包 `~19.3`）；并断言 `scripts/build-client.mjs` 与 `lib/client.js`
  不得出现裸 `JSX.Element`（React 19 类型里全局 `JSX` 命名空间已移除，应写
  `React.JSX.Element`）。可失败检验：把 peer 改回 `^18.2.0` 立即以 `18 !== 19` 变红；
  往产物注入一行裸 `JSX.Element` 同样变红。
- **`dsh-skill` / `dsh-typert-protocol` 的 peer 下界保持 `>=0.2.2-rc.1`**，与
  `scripts/verify-engine.mjs` 的同代门禁一致；本次只改上界，下界与 peer 都不动。
- **`pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 同步到正式版**：cordis `4.2.0`、
  schemastery `3.20.0`、`dsh-*` 全家族 `0.3.0-rc.1`、cosmokit `1.10.0`。旧条目里的
  alpha.4 / alpha.1 值已随依赖树一起替换。

### Compatible

- **官方破坏性变更核对**：宿主 `docs/upgrade-guide/` 从 `v0.3.0-alpha.1` 起唯一的条目是
  `@deepseek-ai/dsh-client-ui-rewind` 移除（含 `ctx.rewind` 服务与 `rewind` Remote）。
  本插件既未安装也未引用该 bundle，`cordis.patch.yml` 无 `id: rewind` 行，`src/` 无
  `ctx.rewind` 调用，因此不受影响。
- **cordis 4.2.0 正式版的 API 面复核**：`ctx.effect`（立即执行工厂）、
  `ctx.get(name, strict)`（不要求 inject 的 store 查询）、`ctx.plugin(...)`、
  `ctx.logger`、`ctx.on(...)` 的签名与 alpha 线一致；`ctx.root` 仍为
  `Symbol.for("cordis.root")`，本仓 `src/` 零处读取。

## [5.6.11] - 2026-12-12

### Changed

- **对齐 DSH 0.3.0-alpha.1 基线**：devDeps 升到 cordis `~4.2.0-alpha.4`、
  schemastery `~3.20.0-alpha.4`、`dsh-skill` / `dsh-typert-protocol` `0.3.0-alpha.1`；
  peer 同步抬到 `^4.2.0-alpha.4` 与 `^3.20.0-alpha.4`。旧 peer `^4.1.0` 在 semver 默认
  语义下不含 `4.2.0-alpha.4`（预发布被排除），声明与实装互相矛盾。
- **`engines.dsh` 上界改为 `<0.3.0`**：`<0.3.0-0` 会把整条 `0.3.0` 预发布线判为不兼容
  （预发布比较里 `0.3.0-0` 小于 `0.3.0-alpha.1`），宿主在 0.3.0-alpha.1 上会直接跳过本插件。
  `<0.3.0` 放行 alpha/rc 全线，在正式版前停住。C36 增补两条断言锁死这一点。
- **文档去掉精确测试计数**：用例数每次新增都会漂移，写进文档必然变成过时假信息。
  README / README.zh-CN / docs/compatibility.md / CLAUDE.md 改为定性表述（行为测试全绿）。
  ADR 中的历史增量记录（33 → 36 项等）属决策快照，保留原文。
- **README 徽章改由 `scripts/update-badges.mjs` 生成**：此前手写的 `0.2.3--alpha.4`
  与 `engines.dsh` 声明漂移，现统一推导为 `0.2.x`。

## [5.6.10] - 2026-12-06

### Changed

- **`engines.dsh` 补上版本上限 `<0.3.0-0`**：此前只有下限 `>=0.2.2-rc.1`，宿主升到
  0.3 系列时包管理器仍会判定为兼容，装上不兼容的版本却没有明确拒绝。现在区间为
  `>=0.2.2-rc.1 <=0.2.3-alpha.4`，与宿主闸门的 `includePrerelease` 判定一致。
- **README 安装命令改用 profile 占位符**：此前写死 `--profile web`，等于把所有人
  都当成 web profile 用户。现在写成 `--profile <profile>`，并说明可替换为 `web`、
  `tui`、`headless` 或 `$DSH_HOME/profiles` 下任意自定义名。
- **DSH 徽章改为自动提取**：新增 `scripts/update-badges.mjs`，徽章文本由
  `engines.dsh` 推导（当前显示 `0.2.x`），避免手写徽章随版本漂移。支持 `--check`
  模式供 CI 校验。

## [5.6.9] - 2026-12-05

### Fixed

- **全局关闭后新建会话仍注入完整梯子**：会话基线在诞生那一刻锁定（为保护前缀
  缓存，ADR-0012），而新会话的基线来自当前全局模式。`getSession` 写的是
  `current ?? 'full'`——全局关闭时 `current` 为 null，基线被兜底成 `'full'`。
  于是 `/ponytail default off` 之后新建的会话照旧拿到 5224 字符的完整梯子，
  「关闭」只对旧会话生效。现在在会话分支之前统一判一次全局状态：关闭是全局
  状态，不该逐个会话各自为政。

- **主技能禁用短路不覆盖切档通知**：`renderPromptSection` 早就做了禁用短路，
  但切档命令走的是 `renderModeUpdate`——它直接 render 完整梯子，完全绕过禁用
  判定。用户禁用主技能后输入一次 `/ponytail ultra`，完整梯子（实测 5450 字符）
  会被追加到对话尾部。现在在 `renderModeUpdate` 的唯一调用点判一次禁用，命中
  就直接返回 decision，连空文本消息都不插。

- **`mutate` 同步抛错会让 `pendingWrites` 永久泄漏，读路径从此失效**：`write()`
  直接写 `void service.mutate(...)`，随后挂 `.then/.catch/.finally`。宿主 facade
  若在构造请求时就校验 schema / 比对 revision，mutate 可能**同步**抛错而不是
  返回 rejected Promise。那样执行流直接跳出本函数，`.finally` 从未挂上，
  `pendingWrites` 永久停在 >0，`currentValue()` 一见它就返回已被乐观改写的
  mirror，本 sink 的读路径永久失效直到插件重载。现在把 mutate 的调用本身包进
  try，同步抛错时记日志并立即复位计数。

## [5.6.8] - 2026-12-04

### Fixed

- **技能开关在设置面板改动后不生效**：`createSettingsSink` 在构造时把
  `describe()` 的结果冻结进 mirror，而官方面板的写入走
  `ctx.configForms.get('ponytail').mutate(...)`，完全绕过 sink，mirror 永不刷新。
  表现为「在设置里关掉某个技能，当前会话仍旧注入它的正文」。读路径改为每次现读
  `describe()`，镜像降级为兜底。
- **用户清空配置后读回旧值**：修上一个问题时引入的 `Object.keys(row.value).length > 0`
  守卫把「用户主动清空」误判成「没读到」，于是回退镜像、返回被清空前的旧配置。
  `namespaceOf` 增加 `found` 标志，只在命名空间确实缺席时才回退。
- **写入尚未落地时被 `describe()` 的旧值覆盖**：`mutate` 是异步的，发出后到落地前
  `describe()` 仍返回旧值，导致「刚点了禁用、当前轮却不生效」。增加 `pendingWrites`
  计数，存在未落地写入时优先信乐观镜像。
- **「禁用主技能」这条业务规则从未生效**：注释写明它是关闭整个梯子注入的唯一实现，
  但收敛成 `isMainSkillDisabled` 单一导出时把调用点丢了，全仓只有测试在调它。
  `renderPromptSection` 最前处重新接线，用户关掉主技能即得到零注入。
- **`systemPrompt.section()` 返回的 disposer 被丢弃**：热重载或同进程二次 apply 会
  累积同名 ponytail 段（重复注入），卸载也无法还原。改为 `ctx.effect(() => ...)`
  把 disposer 绑定到 fiber。
- **`subagentRe` 编译后从未调用 `.test()`**：匹配形同虚设。改为真正调用，命中时输出
  诊断日志；顺带补 `agent/created` 的 `signal.aborted` 早退。
- **`dsh.client.inject` 缺 `@deepseek-ai/dsh-client-ui-primitives`**：`lib/client.js`
  首行就 require 它，但没在 manifest 里声明。宿主按 inject 收窄浏览器模块表时，
  factory 加载失败、整个配置面板静默消失。已补齐声明，并在 `scripts/verify.mjs`
  加「require 目标必须全在 inject ∪ peer」的静态门禁。

### Changed

- `src/ponytail-settings.ts` 的读路径不再缓存 `describe()` 结果。每次模型请求多一次
  同步调用，实测开销为微秒级；刻意不加 TTL 缓存，因为缓存会把「设置面板改了开关、
  当前轮不生效」的陈旧窗口重新引回来。权衡已写进代码注释。

### Tests

- `scripts/behavior.test.mjs` 的 5 处 `effect: () => {}` mock 改为真实执行工厂。
  真实 cordis 的 `ctx.effect` 会立即执行 runner，mock 不执行会掩盖 `section()` 从未
  被调用的事实。
- 新增可失败用例：清空配置读回空值、写入后立即读到乐观值、禁用主技能零注入。

## [5.6.7] - 2026-11-25

### Changed

- **cordis 4.2 兼容**：`@deepseek-ai/cordis` peer 由 `~4.1.0` 改为 `^4.1.0`。
  `~` 不跨 minor，DSH 0.2.3 系列携带 cordis 4.2.0-alpha.1 时该声明失效；`^4.1.0`
  在不抬下界代的前提下同时接受 4.1 与 4.2，也满足本项目 peer 门禁的「同代」判定。
  `@deepseek-ai/schemastery` 同步改为 `^3.19.0`。`engines.dsh` 保持无上界
  （本项目既有契约：对宿主开放，不设天花板）。

## [5.6.6] - 2026-11-21

### Fixed

- **mutate 失败时面板永久点不动**：`applyOps` 的 `then` 分支只在成功路径复位 busy。
  RPC 抛错时 busy 一直为 true，档位开关从此无法操作，并产生 unhandled rejection。
  补 `catch` 分支。

### Docs

- 新增 `docs/compatibility.md`：`registerProvider` 的 disposer 持有契约、
  `systemPrompt.section` 的 section 名唯一性、`loader/volatile-update` 的失效收敛、
  以及测试桩 `effect` 必须真正执行回调的原因。

## [5.6.5] - 2026-11-21

### Fixed

- **SkillProvider disposer 未持有**：`skills.registerProvider` 返回的 cordis effect
  disposer 此前被丢弃。语义上是「随 fiber 卸载自动注销」，但 HMR 重挂同一 fiber
  期间旧 provider 会残留到 fiber 销毁为止，导致同一技能目录被多份快照重复服务
  （技能列表出现重复项）。现在注册包在 `ctx.effect` 内并在卸载时显式注销与清空
  `providerInstance`。
- **移除多余的 `ctx.skills` 内联类型断言**：`@deepseek-ai/dsh-skill` 的 `.d.ts`
  已声明 `Context.skills: SkillRegistry`，`(ctx as unknown as {...}).skills` 属
  未经检查的形状断言，本无必要（`tsc --noEmit` 通过即为证）。

### Changed

- 测试桩中 4 处 `effect: () => {}` 改为真正执行回调。cordis 的 `ctx.effect(fn)`
  会立即执行 `fn` 并登记其返回值；空实现会让注册路径在测试里完全不跑，
  这正是上述 disposer 缺陷此前被掩盖的原因。

## [5.6.4] - 2026-11-15

### Added

- 包名参数化：客户端产物里的模块 id、RPC 命名空间与插槽 key 改为构建期从 `package.json` 注入，不再硬编码。宿主按安装后的包名逐字校验这三处，硬编码会让改名的变体包注册失败。
- 新增 `scripts/pack-variant.mjs`，可在临时目录副本上按目标包名重建产物并自检，用于同源多包名分发。
- `verify.mjs` 的插槽 key 断言同步放宽：接受字面量包名或构建期注入形式，并额外要求脚本确实读取 `package.json`，防止出现自造常量。

## [5.6.3] - 2026-11-14

### Changed

- 删除 `apply` 里赋值后从未读取的 `settingsService` 变量。通道选择由 `createSinkFor` 内部的 `readService` 完成。

### Fixed

- 修复 `scripts/verify.mjs` 的宿主版本门禁：旧实现用字符串 `includes('<=0.2.1')` 判断覆盖范围，在 `engines.dsh` 升级到 `>=0.2.2-rc.1` 后把发布门禁永久打成 FAIL（`prepublishOnly` 因此必断）。
- 判据改为「`engines.dsh` 下界与 dsh 系 `peerDependencies` 同代」，抽成纯函数 `scripts/verify-engine.mjs` 并配 4 条测试，不再依赖写死的旧版本字符串。
- 纠正 `ponytail-config.ts` 与 `ponytail-settings.ts` 里「向后兼容接缝」的注释。这些薄委托函数在生产代码里没有调用者，但行为测试用它们验证落盘形态、字段级 merge 与重置语义，是配置读写的可测试表面。

## [5.6.2] - 2026-10-24

### Fixed

- 放宽依赖版本范围，全面支持 DSH 0.2.1 全版本系列，包括后续候选版与正式版。
- `engines.dsh` 调整为 `>=0.2.0-rc.1 <=0.2.1`，修复 DSH 0.2.1 系列被宿主预发布支持语义误判为不兼容从而被拦截安装的问题。
- `peerDependencies` 中 `@deepseek-ai/dsh-skill` 与 `@deepseek-ai/dsh-typert-protocol` 同步放宽至 `>=0.2.0-rc.1 <=0.2.1`，消除安装时的依赖冲突警告。

## [5.6.1] - 2026-10-18

### Fixed

- 修复发布包在 DSH 0.2.1-rc.2 宿主环境下的安装兼容性报错。
- `peerDependencies` 中 `@deepseek-ai/dsh-skill` 与 `@deepseek-ai/dsh-typert-protocol` 范围调整为 `>=0.2.0-rc.1 <=0.2.1-rc.2`，修复此前版本范围导致宿主插件管理器拒绝安装的问题。
- 显式声明 `engines.dsh: >=0.2.0-rc.1 <=0.2.1-rc.2`，让 0.2.1-rc.2 宿主优先依据该字段判定兼容性。
- 保持对 0.1.x 旧版历史包袱的拒绝，坚守不兼容旧版的原则。

## [5.6.0] - 2026-10-17

### Changed

- 全面适配 DSH v0.2.1-rc.2 架构，移除旧版兼容包袱。
- `package.json` 引入 v0.2.1-rc.2 新增的 `engines.dsh: >=0.2.1-rc.1` 插件版本兼容性优先判断声明。
- `peerDependencies` 与 `devDependencies` 升级锁定为 `0.2.1-rc.2` 体系，涉及 `@deepseek-ai/dsh-skill` 与 `@deepseek-ai/dsh-typert-protocol`。
- 删除旧版全局路径函数 `getSharedConfigPath()` 及其跨层回退探测，配置文件直接定位当前 profile 目录。
- 删除 `migrateLegacyConfig` 函数与 `LegacyMigrationDeps` 接口，移除向 `.imported` 重命名的旧版迁移代码。
- 移除启动阶段对旧配置文件的一次性迁移调用与相关死代码导入，精简启动链路。

### Fixed

- 修复全局模式设为 `'off'` 时的归一化边界：内存 `current` 归一为 `null` 并彻底删除 `.ponytail-active` flag 文件，所有跟随型会话的 `effectiveMode` 同步归一为 `null`，严格保持单一关闭契约。

## [5.5.0] - 2026-10-10

### Added

- 新增统一存储自愈内核：提炼通用 JSON 语法轻度清洗与未闭合括号对齐补全的纯函数 `repairJsonSyntax`。
- 新增损坏文件留样备份器 `backupCorruptedFile`，按文件名留样轮转，最多保留 3 份历史案发现场。
- `salvageConfig` 字典初始化升级为 `Object.create(null)`，防止原型链继承假阳性与原型污染。
- 会话存储接入同一自愈内核：删除手写重复的括号计数与正则抽取样板，`session-states.json` 接入损坏留样备份，具备与配置文件同等的崩溃自愈能力。
- 会话目标提取函数 `resolveSessionId` 下沉至基础无状态模块 `src/ponytail-config.ts`，统一为单一真源，指令模块与命令模块消除循环依赖。

## [5.4.0] - 2026-10-09

### Added

- 模式切换零缓存破坏机制：顶层 SystemPrompt 在会话生命周期内锁定初始 `baselineMode`，会话期间前缀文本恒定，保护 KV Cache 与 Prompt Cache 命中率。
- 模式切换统一通过 `agent/pre-step` 拦截点在最新轮次用户消息末尾追加一次 `<system-reminder>` 更新通知，后续未切档轮次幂等稳定，不重复追加。
- 状态管理器引入 `SessionModeState`，按访问序 LRU 淘汰，上限 100 会话；`explicitlySet` 显式设置意图守卫保证全局修改不覆盖用户显式锁定的会话。
- 新增轮次拦截深模块 `TurnCoordinator`，完整封装消息提取、指令解析、waterfall 穿透、变动对比、原地替换与发射标记落盘，宿主入口移除 90 余行消息拼接胶水代码。
- 提示词引擎收敛唯一生产出口 `renderPromptSection`，在模块内部接管会话基线锁定与无会话降级判定。
- 存储适配器全虚拟化：扩展 `PonytailStorage` 契约支持会话状态持久化映射解耦，新增纯内存适配器 `createMemoryStorage`，单元测试零触碰磁盘。

### Fixed

- 技能描述语言控件的「自动跟随宿主」段改为常驻：此前该段按配置是否被写过为条件追加，手动锁过一次语言后该段消失、无法切回跟随宿主；三态恒定，选中值只反映配置态。
- 清理 `src/ponytail-remote.ts` 与 `src/ponytail.ts` 中的死导入，精简依赖树。

## [5.3.2] - 2026-10-06

### Changed

- 完善安装、热加载与配置说明，段落空行规范化，安装指引显式锁定最新版本 `@5.3.2`。
- 明确插件基于纯 `insert:` overlay 机制，安装后无需且严禁手动修改 `cordis.patch.yml`。

## [5.3.1] - 2026-10-06

### Fixed

- 安装与配置指引修正为完全零配置热安装与热卸载，无需手动编辑 `cordis.patch.yml`。
- 宿主 `dsh-hmr` 自动监听配置变更，安装后等待 2 至 3 秒刷新浏览器即可自动加载配置卡，界面点击由宿主自动持久化写入。
- 热卸载后用户配置完好保留在 profile 补丁中，热安装新版本后自动继承原配置并生效。

## [5.3.0] - 2026-10-06

### Fixed

- 安装指引修正：`dsh plugin add` 不写 profile 的 `cordis.patch.yml`，包自带补丁只以 `insert:` overlay 形式合进启动树，热装后卡片不渲染；文档明确「安装后手动补顶层条目 + 重启宿主」及其判据。
- 修正此前把包内补丁改成顶层条目的行为，该行为会污染 overlay 合成导致补丁条目找不到，已回滚为 `insert:` 形态。

### Changed

- `skillDescriptionLang` 改为三态语义并去掉 Schema 默认值：未配置时跟随宿主 `locale.preference` 选择，仅英文时对齐英文、其余兜底中文；显式中文与显式英文可区分。
- 面板语言控件新增「自动跟随宿主」段。
- 宿主语言运行期变更时经 `app-boot/config-reload` 失效技能目录，语言切换即时生效。

## [5.2.0] - 2026-10-06

### Added

- 新增技能描述语言开关 `skillDescriptionLang`，默认中文，面板在「原生技能开关」段内切换；两套描述真源为 `skills/descriptions.zh.json` 与 `skills/descriptions.en.json`，经 remote 快照下发，切换后模型目录与界面同时生效。
- 版本对照的唯一落点改到 `CLAUDE.md`，README 不再写版本号。

### Changed

- 六个技能正文与 hook 注入文本回归上游 DietrichGebert/ponytail v4.10.3 英文原文，模型读到的指令不再与上游分叉；`ponytail-gain` 的数据来源指向本仓 `assets/*.svg`，`ponytail-help` 的配置与更新章节改为 profile 补丁与 `dsh plugin`。
- 技能描述从构建期内嵌常量改为 remote 快照下发，语言由配置决定，构建期常量会停留在旧语言。
- 修复 `scripts/version.mjs` 在 Windows 下写盘失败的问题：入口路径改经 `pathToFileURL` 归一。

### Fixed

- 等级控件只显示补丁里真实配置的档位：未配置时显示「未设置」段与提示，此前会把运行时推导的兜底档显示成用户已选。
- README 补充说明补丁条目必须写在顶层：宿主不为包自带补丁管理 `config` 块，面板写入永远被拒。
- 修复 `t()` 键收集正则漏掉含大写字母的键的问题，缺键时界面会静默显示键名。
- 技能卡与 README 同步三级链与 profile 落点。

## [5.1.0] - 2026-10-05

### Changed

- 配置与 flag 的落点从全局数据根改为 profile 目录 `profiles/<name>/ponytail/`，同机多实例不再共享 `$DSH_HOME/ponytail`；升级用户当前档位重置为 `full`。
- 优先级链从四级降为三级 `env > patch > fallback`，`config.json` 层退役。
- 配置卡改用官方插件配置组合：两个可持久化字段声明为 `.volatile()`，客户端经 `ctx.configForms.get('ponytail')` 读写。
- `patchMode` 改为实时读取 volatile 引用，不再缓存启动快照。
- 技能启用态的失效触发点改为监听宿主 `loader/volatile-update`。

### Added

- 配置与 flag 的 profile 维度，目录来自宿主 `profileContext.dir`。
- `src/ponytail-settings.ts`：settings 通道写入 profile 补丁并带 revision 冲突保护；无 settings 服务时回退读写 profile 内 `config.json`；旧全局 `config.json` 一次性导入后改名。
- `src/ponytail-remote.ts`：`TypertRemoteService` 子类，只读端点 `snapshot()` 返回当前等级与诊断链。
- 客户端 Remote 贡献声明：此前只读命名空间从未挂载，网关不会按需开通它，面板因此长期显示「诊断信息不可用」；同时移除窗口轮询。

### Removed

- `src/ponytail-http.ts` 与自制端点、`webServer` 注入。
- `apply()` 里对 `settings.register()` 的调用，该方法是 dsh-settings 不存在的接口，属于从未生效的死代码。
- 平台位置兼容读取，包括 `%APPDATA%`、`XDG_CONFIG_HOME` 与 `~/.config`。

### Fixed

- 技能禁用开关此前改完模型侧目录不收敛，现由 loader 的 volatile 提交事件驱动失效。
- 等级选择器把兜底命中当成更高优先级的配置，导致按钮永久禁用且提示失实；改为只认 env 命中。

## [5.0.0] - 2026-10-04

### Changed

- 版本从 `4.10.0-dsh.12` 切换为独立的标准 SemVer，不再生成 `-dsh.N` 预发布后缀。
- README、架构记录与发布流程明确区分本地版本与上游参考版本。

### Fixed

- 客户端 locale 字典改为 DSH 要求的扁平键，避免界面显示裸 key。

## [4.10.0-dsh.12] - 2026-10-04

### Fixed

- 默认档持久化后 HTTP 诊断仍读旧快照，配置端点改用实时 getter。
- systemPrompt 生产接线此前绕过 `renderPromptSection`，修复为走统一出口。

## [4.10.0-dsh.11] - 2026-10-04

### Fixed

- 移除客户端产物中内嵌的宿侧死代码 `import.meta`：该表达式在浏览器解析时直接抛 SyntaxError，导致整个客户端 bundle 加载失败、面板静默消失。
- 修复默认档命令层分裂：apply 与 UI 面板走含 patch 层的 `resolvePriority`，命令调度器未注入时却落到不含 patch 层的 `getDefaultMode()`，两种解析结果不一致时 `/ponytail foobar` 会把等级切错；三条消费路径统一真源。

### Changed

- `config.json` 读侧收敛为单一解析出口。
- HTTP 快照合并为单次求值。
- 技能禁用补文件的写入优先级收敛与纯函数判定。

### Removed

- `src/ponytail-runtime.ts` 这层 46 行薄壳内联进 `ponytail-state.ts`。

## [4.10.0-dsh.10] - 2026-10-04

### Added

- 客户端面板接入官方 `ctx.locale`，36 键双语字典，语言切换即时刷新。
- HTTP 配置端点剥离为独立深工厂，依赖全注入，不触碰 `ctx`。
- 技能元数据单一真源：`SKILL.md` frontmatter 为唯一真源，删除两处已漂移的硬编码。

### Changed

- 优先级统一以 `resolvePriority` 为唯一真源；行为变更：patch 的大小写变体与非法值从「生效」改为「忽略」。
- 配置写盘改为字段级 merge，保留用户手写的未知字段；非法 `defaultMode` 拒绝写盘。
- 修复 `providerInstance` 死变量：UI 改禁用技能后模型侧目录此前不刷新。

### Removed

- 两个孤儿函数与失效类型；HTTP 端点从 `apply()` 剥离。

## [4.10.0-dsh.9] - 2026-10-04

### Removed

- 移除四条多余 UI 落点，包括设置窗口 Tab、侧边栏按钮、全局浮层与插件条目：设置面板从 0.6 起就正常显示在插件卡片详情，多余落点让同一面板在三处重复出现。
- 卡片配置只以包名注册一个 key，bundle id 那条永不命中，予以删除。

## [4.10.0-dsh.8] - 2026-10-04

### Added

- 两条常驻 UI 落点：侧边栏按钮与全局浮层，上游参照实现从不把可见性赌在单一页面上。

### Changed

- UI 落点由三条扩为五条。

## [4.10.0-dsh.7] - 2026-10-04

### Added

- 设置窗口一级 Tab 作为保底入口，不经插件管理页。
- 卡片配置双 key 保险：包名与 bundle id 同时注册，只渲染一份。

### Fixed

- 桌面版设置界面仍无面板：插槽 spec 缺失时回调永不执行且零报错，插件页链路不通时前两条落点同时失效且无任何错误信号；补上不依赖插件管理页的入口。

## [4.10.0-dsh.6] - 2026-10-03

### Added

- 官方插件页通道 `plugins.item`，组件按视图分态。
- 宿侧设置命名空间注册，插件页据此提供配置表单。

### Fixed

- 桌面版设置界面无任何 UI 的根因修复：此前只挂插件卡片详情，而宿侧从未注册命名空间，整块面板静默消失。
- 设置表单与 `config.json` 真源对齐，避免界面上改了、运行却不生效。
- `ctx.inject` 缺失时的降级守卫。

## [4.10.0-dsh.5] - 2026-10-03

### Added

- 运行等级四级优先级诊断：新增 `src/ponytail-priority.ts` 纯函数模块产出诊断链，解决「界面点了等级却没反应」长期无诊断手段的问题。
- 客户端改用 DSH 原生组件族，不再手写内联视觉。
- 删除 `src/client.ts`：与构建脚本重复产出同一产物，必然漂移。
- 配置与 flag 统一归入 DSH 用户数据根。

### Changed

- 跨平台一致性修复：路径一律由 DSH 数据根解析，删除三条平台分支。
- 旧位置的 `config.json` 一次性兼容读取，写入只落新位置；升级后当前等级按默认档重写；旧的 `.ponytail-active` 不做兼容读取。

## [4.10.0-dsh.4] - 2026-10-02

### Added

- 状态存储切面：磁盘与内存两个适配器，消除测试对环境变量的强依赖。
- 提示词模块单一出口 `renderPromptSection`。

## [4.10.0-dsh.3] - 2026-10-02

### Changed

- 收窄为 DSH 单一宿主：删除 Copilot、Codex、Qoder 三路平台探针与外部宿主分支，flag 固定落在 DSH 配置目录。

### Fixed

- `config.json` 默认档被 Cordis 缺省填充 shadow：schema 去掉 `.default('full')` 后缺省才走 `getDefaultMode()`，否则 `/ponytail default <mode>` 持久化的值在下一会话被静默覆盖回 full。

## [4.10.0-dsh.2] - 2026-10-02

### Changed

- 命令调度深模块化，插件入口骨架瘦身。
- 发布载荷瘦身：删除与 logo 完全重复的 dark 版，发布包体积降到约五分之一。

### Fixed

- 配置写入补 `try/catch` 守卫，防止磁盘写保护与文件锁异常击穿上层。
- 技能解析补 BOM 与分隔行容错，frontmatter 示例行正则兼容中文引号。
- `AbortSignal` 已中止时立即抛 `AbortError`。

## [4.10.0-dsh.1] - 2026-10-01

### Changed

- 架构深化：等级状态收敛为深模块、指令渲染收敛为单一出口、SkillProvider 抽为独立子系统，插件入口由 533 行降至 272 行。

## [4.10.0-dsh.0] - 2026-10-01

### Added

- 完整移植上游 v4.9.0：6 个 Skill、常驻梯子注入并随档位动态裁剪、六个 hook 行为的中文复刻。
- 新增 `CLAUDE.md` 记忆库、`LICENSE`、`README`、`assets`、`AGENTS.md`。

### Fixed

- `agent/session-start` 是 DSH 不存在的事件，原监听永不被触发，迁为 `agent/created`。
- 未知参数语义对齐上游 else 兜底：静默切换到默认等级。

## [4.9.0-dsh.0] - 2026-08-21

### Added

- 首个 DSH 移植版本：单一插件包，`dsh.bundle.patch` 挂载，`PONYTAIL_DEFAULT_MODE` 三级回退且 `review` 不可作默认，全部文案中文化，触发词兼容中英文。

[Unreleased]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.9.0...HEAD
[5.9.0]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.8.1...v5.9.0
[5.8.1]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.8.0...v5.8.1
[5.8.0]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.7.0...v5.8.0
[5.7.0]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.14...v5.7.0
[5.6.14]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.13...v5.6.14
[5.6.13]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.12...v5.6.13
[5.6.12]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.11...v5.6.12
[5.6.11]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.10...v5.6.11
[5.6.10]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.9...v5.6.10
[5.6.9]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.8...v5.6.9
[5.6.8]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.7...v5.6.8
[5.6.7]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.6...v5.6.7
[5.6.6]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.5...v5.6.6
[5.6.5]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.4...v5.6.5
[5.6.4]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.3...v5.6.4
[5.6.3]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.2...v5.6.3
[5.6.2]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.1...v5.6.2
[5.6.1]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.6.0...v5.6.1
[5.6.0]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.5.0...v5.6.0
[5.5.0]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.4.0...v5.5.0
[5.4.0]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.3.2...v5.4.0
[5.3.2]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.3.1...v5.3.2
[5.3.1]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.3.0...v5.3.1
[5.3.0]: https://github.com/Wenaixi/dsh-ponytail/compare/v5.2.0...v5.3.0
[5.2.0]: https://github.com/Wenaixi/dsh-ponytail/releases/tag/v5.2.0
[5.1.0]: https://github.com/Wenaixi/dsh-ponytail/releases/tag/v5.1.0
[5.0.0]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.12...v5.0.0
[4.10.0-dsh.12]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.11...v4.10.0-dsh.12
[4.10.0-dsh.11]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.10...v4.10.0-dsh.11
[4.10.0-dsh.10]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.9...v4.10.0-dsh.10
[4.10.0-dsh.9]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.8...v4.10.0-dsh.9
[4.10.0-dsh.8]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.7...v4.10.0-dsh.8
[4.10.0-dsh.7]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.6...v4.10.0-dsh.7
[4.10.0-dsh.6]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.5...v4.10.0-dsh.6
[4.10.0-dsh.5]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.4...v4.10.0-dsh.5
[4.10.0-dsh.4]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.3...v4.10.0-dsh.4
[4.10.0-dsh.3]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.2...v4.10.0-dsh.3
[4.10.0-dsh.2]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.1...v4.10.0-dsh.2
[4.10.0-dsh.1]: https://github.com/Wenaixi/dsh-ponytail/compare/v4.10.0-dsh.0...v4.10.0-dsh.1
[4.10.0-dsh.0]: https://github.com/Wenaixi/dsh-ponytail/releases/tag/v4.10.0-dsh.0
[4.9.0-dsh.0]: https://github.com/Wenaixi/dsh-ponytail/releases/tag/v4.9.0-dsh.0
