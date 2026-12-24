/**
 * dsh-ponytail — 面向 DSH 的 Ponytail 适配实现（上游参考版本记录于 CLAUDE.md 的「项目与版本」段）
 *
 * 能力全集：
 * - always-on 梯子注入（systemPrompt section，随 mode 动态裁剪）
 * - 7 个 skill：ponytail / ponytail-review / ponytail-audit / ponytail-debt / ponytail-gain / ponytail-help / ponytail-task-to-pr
 * - 对应 DSH 生命周期接线：activate / mode-tracker / subagent / config / instructions / runtime
 * - 不注册任何 tool，全部能力经 Skill 暴露
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Schema from '@deepseek-ai/schemastery';
import { isShellSafe, normalizeMode, readVolatile, resolveHostSkillLanguage, resolveSkillLang, } from './ponytail-config.js';
import { createFileSink, createSettingsSink, } from './ponytail-settings.js';
import { resolvePriority } from './ponytail-priority.js';
import { createTurnCoordinator } from './ponytail-commands.js';
import { renderPromptSection } from './ponytail-instructions.js';
import { createDiskStorage, createPonytailState } from './ponytail-state.js';
import { PonytailProvider, readSkillMeta } from './ponytail-skills.js';
import { PonytailRemote } from './ponytail-remote.js';
// Config 的类型标注交给 schemastery 推断：PonytailConfig 里可持久化字段已是
// VolatileRef 形状，手动标注反而会让 TS 在 meta.default 上做无意义的交叉比对。
export const Config = Schema.object({
    // 这两个字段同样用纯类型节点（第35轮 #14）：它们不是官方表单字段，只来自手写
    // profile 补丁。强类型 Schema 下一个脏值（null / 数字）就会在 cordis 启动期抛
    // ValidationError，整个插件 fiber 变 FAILED、apply 不执行，提示词注入、技能与
    // 面板全部消失。非法值的归一由 apply 组装 resolved 时完成（并对类型不对的值告警）。
    providerName: Schema.any().default('ponytail'),
    skillDir: Schema.any(),
    // 注意：不给 defaultMode 设 Schema 默认值——Cordis 校验会把缺省 fill 成显式配置，
    // 从而让补丁的缺省与显式写入不可区分（诊断面板会失去判别力）；缺省时由 apply 走
    // resolvePriority()（env > patch > full，见 ponytail-priority.ts）
    //
    // volatile 声明的含义是「改了不必重挂载」：宿主 loader 收到新值后就地提交到本进程的引用
    // 并派发 loader/volatile-update（cordis-plugin-loader/lib/index.js:393-425），
    // 写入经 settings 落到 profile 补丁，重启后由 Cordis 解析回同一组 volatile 引用。
    //
    // 三个字段刻意用纯类型节点 Schema.any() 而不是强校验 union / 数组
    // （dsh-plugin-dev references/config.md §10.3 铁律二）：profile 补丁是手写 YAML，
    // 只要其中出现一个非法值，强校验就会在 cordis 启动期抛 ValidationError，
    // 整个插件的 fiber 变成 FAILED、apply 根本不执行——单个坏值掀翻全部能力，
    // 与「容灾自愈」的产品承诺相反。any() 让非法值原样进来，由读侧纯函数
    // （normalizeMode / resolveSkillLang / 字符串数组过滤）归一，诊断链仍能
    // 如实展示「值无效，已忽略」。这里绝不能改回 Schema.transform：
    // 跨端序列化会丢掉函数闭包，客户端配置表单直接假死（同文件 §10.2）。
    //
    // 同样刻意不给任何字段设 Schema 默认值：默认值会把「未配置」填成显式配置，
    // 诊断链就分不清补丁是否说过话。
    defaultMode: Schema.any().volatile(),
    // 技能禁用列表由官方配置表单承载，获得 revision 冲突保护与跨页面同步。
    disabledSkills: Schema.any().volatile(),
    // 技能描述下发给模型目录与面板的语言。三态：显式 zh / 显式 en / 未配置。
    // 未配置时跟随宿主语言 locale.preference（见 resolveSkillLang），显式 zh 则锁定。
    // 字段仍 volatile：面板改完由 loader 就地提交，不必重启。
    skillDescriptionLang: Schema.any().volatile(),
});
// ---------------------------------------------------------------------------
// 插件元信息
// ---------------------------------------------------------------------------
export const name = 'ponytail';
export const inject = ['skills', 'systemPrompt'];
// ---------------------------------------------------------------------------
// 工具函数（与 superpowers 同款健壮版）
// ---------------------------------------------------------------------------
function resolveDefaultSkillDir(configSkillDir) {
    if (configSkillDir)
        return resolve(configSkillDir);
    try {
        return fileURLToPath(new URL('../skills', import.meta.url));
    }
    catch {
        return resolve('skills');
    }
}
/**
 * 读一个可能不存在、且未在 inject 里声明的服务。
 *
 * 为什么不能用属性读：cordis 的 ctx 是 Proxy，读未 inject 的属性会抛
 * cannot get property settings without inject（cordis/lib/index.js:676），而不是返回 undefined。
 * 所以服务在不在只能靠 try/catch 判断——这也正是无 profileContext 的组合
 * （headless / CLI，dsh-base 的 settings 行被 disabled 表达式关掉）需要文件回退通道的原因。
 *
 * 为什么不用 ctx.inject([settings], …)：inject 让 fiber 等这个服务，
 * 而 headless 组合里它永不出现，插件将永远不挂载（连提示词与技能都没有了）。
 */
function readService(ctx, name) {
    // 官方无 inject 读取是 ctx.get(name, false)：直接查 store，不要求 inject（Service.get）。
    // 注意语义：未注入时返回的是 undefined，而不是 false——第二个实参 false 表示 strict=false
    // （cordis lib/index.js:1195 的 get(name, strict = true)，:1201 未注入时 ?.value 短路为 undefined）。
    // 因此下面判的是 !== undefined && !== null，不能写成 truthy 判断。
    // 属性读在 cordis 的 ctx get trap 里对未 inject 的兄弟 fiber 服务恒抛
    // （cannot get property "settings" without inject），只能作为最后兜底——
    // 只写属性读会让 settings 通道在真实宿主永远选不中（S1-1）。
    try {
        const c = ctx;
        if (typeof c.get === 'function') {
            const svc = c.get(name, false);
            if (svc !== undefined && svc !== null)
                return svc;
        }
    }
    catch {
        // get 不可用或抛错（裁剪宿主）：继续走属性读兜底
    }
    try {
        return ctx[name];
    }
    catch {
        return undefined;
    }
}
/**
 * 被拒写入是否需要重定跟随型会话的注入基线（ADR-0012）。
 *
 * 只有 unset（恢复默认）才允许重定基线：补丁层被撤回不是会话内切档，
 * 跟随型会话的注入基线必须回落到链上有效档（S2-3）。set 被拒只是这一次
 * 写入没落地，会话基线仍应锁定原值，否则一次失败的写入就会击穿前缀缓存。
 */
export function rebaseBaselineOnWriteReject(ops) {
    return ops.some((op) => op.path[0] === 'defaultMode' && op.op === 'unset');
}
// ---------------------------------------------------------------------------
// 插件入口
// ---------------------------------------------------------------------------
export function apply(ctx, config = {}) {
    let providerInstance = null;
    const rawConfig = config;
    // Schema 是宽松的 any()（见 Config 注释）：手写补丁里的脏值必须在这里归一，
    // 不能让它流进 path.resolve / provider 构造。providerName 只接受非空字符串；
    // skillDir 只接受字符串（空串由 resolveDefaultSkillDir 自己回退包内目录）。
    // 「存在但类型不对」要留下告警：静默丢弃会让用户以为补丁生效了。
    const rawProviderName = rawConfig['providerName'];
    const rawSkillDir = rawConfig['skillDir'];
    if (rawProviderName !== undefined && (typeof rawProviderName !== 'string' || rawProviderName.trim().length === 0)) {
        ctx.logger.warn(`[ponytail] providerName 配置值无效（需要非空字符串），已回退默认值：${String(rawProviderName)}`);
    }
    if (rawSkillDir !== undefined && typeof rawSkillDir !== 'string') {
        ctx.logger.warn(`[ponytail] skillDir 配置值无效（需要字符串），已回退包内 skills 目录：${String(rawSkillDir)}`);
    }
    const resolved = {
        providerName: typeof rawProviderName === 'string' && rawProviderName.trim().length > 0 ? rawProviderName : 'ponytail',
        ...(typeof rawSkillDir === 'string' ? { skillDir: rawSkillDir } : {}),
        // 两个 volatile 字段原样透传：真实运行时它们是引用，读侧经 readVolatile 取值；
        // 测试与 mock 宿主可能传裸值，readVolatile 两种都认。
        ...(rawConfig['defaultMode'] !== undefined
            ? { defaultMode: rawConfig['defaultMode'] }
            : {}),
        ...(rawConfig['disabledSkills'] !== undefined
            ? { disabledSkills: rawConfig['disabledSkills'] }
            : {}),
        ...(rawConfig['skillDescriptionLang'] !== undefined
            ? { skillDescriptionLang: rawConfig['skillDescriptionLang'] }
            : {}),
    };
    // 配置通道：有 settings 服务走官方路径（写入落 profile 补丁，由官方表单承载）；
    // 无 settings 服务的组合（headless / CLI —— dsh-base 的 settings 行在无 profileContext 时禁用）
    // 静默回退 config.json 文件通道，不能因迁移而让这些组合失去配置能力。
    // 通道选择由 createSinkFor 内部完成（它自己 readService），此处不重复探测。
    // 宿主语言偏好：locale 命名空间的 volatile 字段 preference（dsh-client-locale）。
    // 只在用户于宿主设置里显式选过语言时落盘（浏览器 navigator.language 探测不落盘、
    // 宿主侧读不到，因此不作为对齐源）。describe() 在 dsh-settings 返回 descriptors 数组
    // （含 ns/value），createSettingsSink 的 SettingsLike 形状兼容数组与 { namespaces } 两种。
    // 注意：settings 不在本插件 inject 列表（headless/CLI 组合没有该服务，不能 PENDING），
    // 而属性读未 inject 的兄弟 fiber 服务在 cordis get trap 里走 isolate 隔离会抛错
    // （cannot get property "settings" without inject，readService 吞掉变 undefined）。
    // 官方无 inject 读取是 ctx.get(name)（Service.get：直接查 store，不要求 inject），
    // 因此这里用 ctx.get('settings') 优先，属性读仅作兜底。每次求值现读不缓存。
    const hostLocalePreference = () => {
        const svc = (() => {
            try {
                const c = ctx;
                if (typeof c.get === 'function') {
                    const s = c.get('settings', false);
                    if (s !== undefined && s !== null)
                        return s;
                }
            }
            catch {
                // 继续走属性读兜底
            }
            return readService(ctx, 'settings');
        })();
        if (!svc || typeof svc.describe !== 'function') {
            ctx.logger.debug('[ponytail] 宿主语言读取：settings 服务不可用（跳过跟随）');
            return undefined;
        }
        try {
            // 只读 locale 一个字段，却会拿到全体命名空间的投影：必须显式请求脱敏
            // （第35轮 #17）。宿主 describe() 默认返回原值，其它插件的密钥明文会因此
            // 被物化进本进程内存。redactSecrets 只影响 secret role 的字段，不影响本插件读的值。
            const described = svc.describe({ redactSecrets: true });
            const rows = Array.isArray(described) ? described : described?.namespaces;
            if (!Array.isArray(rows)) {
                ctx.logger.debug('[ponytail] 宿主语言读取：describe 返回非数组，改用系统 locale');
                return undefined;
            }
            const locale = rows.find((row) => row !== null && typeof row === 'object' && row.ns === 'locale');
            const pref = locale?.value?.preference;
            ctx.logger.debug('[ponytail] 宿主语言读取：locale=' + String(locale?.ns ?? '缺失') + ' preference=' + String(pref));
            return typeof pref === 'string' ? pref : undefined;
        }
        catch (err) {
            ctx.logger.debug('[ponytail] 宿主语言读取失败（改用系统 locale）：' + String(err));
            return undefined;
        }
    };
    // 技能描述语言的有效值：显式 zh/en 原样；未配置（auto）→ 宿主 locale.preference，
    // 缺失时改用系统/ICU locale；只有 zh 主语言子标签选中文，其他语言按 DSH 的英文兜底。
    // 每次求值现读不缓存：
    // 宿主语言切换后（settings 文档变更 → app-boot/config-reload → invalidate）自然读到新值。
    const effectiveSkillLang = () => {
        const setting = resolveSkillLang(readVolatile(resolved.skillDescriptionLang));
        if (setting !== 'auto')
            return setting;
        const pref = hostLocalePreference();
        let systemLocale;
        try {
            systemLocale = Intl.DateTimeFormat().resolvedOptions().locale;
        }
        catch {
            systemLocale = undefined;
        }
        return resolveHostSkillLanguage(pref, systemLocale);
    };
    // profile 目录来自宿主的 profileContext 服务（runProfile 在整棵插件树挂载前 provide，
    // 见 dsh/lib/profile-boot 的 hostCtx.provide('profileContext', ...)）。
    // 它把配置与 flag 的作用域收回单个实例：resolveDshHome() 结构上不含 profile 维度，
    // 落在 $DSH_HOME/ponytail 下的文件被所有实例共享，多实例并存时互相覆盖。
    // 读不到时（mock 宿主 / 裁剪宿主）退回全局路径，行为与旧版一致。
    const profileContext = readService(ctx, 'profileContext');
    const profileDir = typeof profileContext?.dir === 'string' ? profileContext.dir : undefined;
    // 命令层的乐观默认值：写入发起后暂存，收到 loader/volatile-update 或被宿主拒绝时清除。
    // 声明在 sink 之前——settings sink 的拒绝回调要直接清它（S2-2：不回收就等于永久
    // 显示「补丁=ultra 生效中」而实盘仍是 lite）。
    let patchOverride;
    const clearPatchOverride = () => {
        patchOverride = undefined;
    };
    // 写入被宿主拒绝后的收敛：命令层按「发起即生效」已经把 patchOverride、current、
    // flag 与跟随型会话的 effectiveMode 推到乐观档位；只清 patchOverride 是不够的
    //（S2-2 / R-13）——运行态与 flag 仍停在未落盘的档位，注入文本与
    // priority.effective 继续自相矛盾。这里按与 loader/volatile-update 相同的路径
    // 重算真实有效档位并同步回写。回调在 apply 完成后才可能触发（构造期零写入），
    // 因此闭包引用后声明的 state / readPatchMode 是安全的。
    // settings sink 的存活标记（第22轮 #6）：卸载只注销监听器，无法取消已挂在
    // mutate Promise 上的回执链。回执在卸载后若继续回调，会用旧实例的闭包重写
    // flag 与会话状态，覆盖新实例（HMR 重挂）的状态。effect 的清理函数在 fiber
    // 卸载时把标记置 false，sink 据此放弃外部副作用。
    // 不复用下方 active：它在 sink 之后声明，构造期求值会有 TDZ 风险。
    let sinkAlive = true;
    ctx.effect(() => () => {
        sinkAlive = false;
    }, 'ponytail: settings sink lifetime');
    // 稳定委托 sink：状态机与命令协调器只持有这个门面，底层随 settings 生命周期切换。
    const fileSink = createFileSink(profileDir, { warn: (msg) => ctx.logger.warn(msg) });
    let activeSink = fileSink;
    let activeChannel = 'file';
    let boundService;
    let activeBinding = null;
    let stateReady = false;
    const syncEffectiveFromActive = () => {
        if (!stateReady)
            return;
        const effective = resolvePriority({ envRaw, patchMode: readPatchMode() }).effective;
        state.syncGlobalModeToSessions(effective);
    };
    const onSettingsWriteRejected = (ops) => {
        clearPatchOverride();
        const effective = resolvePriority({ envRaw, patchMode: readPatchMode() }).effective;
        // set 被拒只是写入没落地，不得重定会话基线（ADR-0012 承诺前缀恒定）：
        // 只有 unset 才等价于「补丁层撤回」，需要让跟随型会话回落到链上有效档。
        state.syncGlobalModeToSessions(effective, { rebaseBaseline: rebaseBaselineOnWriteReject(ops) });
    };
    const attachSettings = (svc) => {
        const binding = { service: svc, alive: true };
        try {
            const instanceSink = createSettingsSink({ settings: svc }, 'ponytail', {
                logger: { warn: (msg) => ctx.logger.warn(msg) },
                onWriteRejected: onSettingsWriteRejected,
                isAlive: () => sinkAlive && binding.alive,
            });
            activeBinding = binding;
            boundService = svc;
            activeSink = instanceSink;
            activeChannel = 'settings';
            clearPatchOverride();
            syncEffectiveFromActive();
            return binding;
        }
        catch {
            return null;
        }
    };
    const configSink = {
        readDefaultMode: () => activeSink.readDefaultMode(),
        peekDefaultMode: () => activeSink.peekDefaultMode?.(),
        writeDefaultMode: (mode) => activeSink.writeDefaultMode(mode),
        readDisabled: () => activeSink.readDisabled(),
        writeDisabled: (skills) => activeSink.writeDisabled(skills),
        reset: () => activeSink.reset(),
    };
    // 保留 apply 同步初始探测：settings 先到的冷启动直接选中官方通道。
    const initialSettings = readService(ctx, 'settings');
    if (initialSettings !== undefined && initialSettings !== null) {
        attachSettings(initialSettings);
    }
    // 禁用名单统一读源：sink（settings 投影 / config.json）与配置引用（profile 补丁里的
    // volatile 字段）取并集。
    //
    // 为什么不能只读 sink：文件回退通道（headless / CLI，无 settings 服务）下，
    // 用户先前在 web 端写进 cordis.patch.yml 的禁用项只存在于配置引用里，
    // 只读 sink 会让被禁用的技能照常加载，而且没有任何告警。
    //
    // 为什么不能写 `ref ?? sink`：schemastery 对数组 volatile 无条件造引用，
    // 未配置时读出的是 [] 而不是 undefined（空数组也是真值），回退分支永远不命中。
    // 取并集的代价：引用里仍残留某技能时，从文件通道重新启用它要等补丁层被清掉；
    // 反过来的代价是禁用失效，更严重，所以选并集。
    const readDisabledMerged = () => {
        const merged = new Set(configSink.readDisabled());
        // Schema 是宽松的 any()（见 Config 注释）：手写补丁里 disabledSkills 可能是
        // 字符串、数字或混合数组，只接受字符串项，其余忽略，绝不让非字符串进入
        // Set（字符串会被逐字符展开，数字会让 isSkillEnabled 永远为真）。
        const declared = readVolatile(resolved.disabledSkills);
        if (Array.isArray(declared)) {
            for (const name of declared) {
                if (typeof name === 'string')
                    merged.add(name);
            }
        }
        return Array.from(merged);
    };
    // 优先级唯一真源（ADR-0006）：apply 启动判定与 UI 诊断链共用 resolvePriority，
    // env > patch（cordis 显式声明）> full，逐级 normalizeMode 归一。
    // 旧判定把未归一的 patch 值直接 state.set()（大小写/非法值注入垃圾态），此处一并修复。
    const envRaw = process.env['PONYTAIL_DEFAULT_MODE'];
    if (envRaw && !normalizeMode(envRaw)) {
        // ponytail: env 非法值静默回退与上游一致，此处 warn 为 DSH 差分（不改变回退语义），便于定位配置错误
        ctx.logger.warn(`[ponytail] PONYTAIL_DEFAULT_MODE 值无效（回退后续来源）：${envRaw}`);
    }
    // profile 补丁里的 defaultMode 是 volatile 引用：启动时读一次，之后每次求值都重读，
    // 因此官方表单改动后立刻反映到优先级链，无需重启。命令层写入的乐观值暂存 patchOverride，
    // 收到 loader/volatile-update 的 defaultMode 后清掉。
    // 读源统一（S2-1）：命令层乐观值 > 补丁 volatile 引用 > 落盘通道里的持久值。
    // 第三级只在文件通道上有意义：settings 通道下 volatile 引用就是落盘值本身；
    // 文件通道下它恒为 undefined，旧实现因此让重启后的落盘值被完全忽略。
    // peek 而非 readDefaultMode：后者在「用户从未配置」时就回落 full，
    // 会把 patch 级伪装成命中并压掉兜底级，诊断链失去判别力。
    const readPatchMode = () => {
        const peekFile = () => {
            try {
                return configSink.peekDefaultMode?.();
            }
            catch {
                return undefined;
            }
        };
        if (patchOverride !== undefined) {
            // 文件通道：落盘文件才是真值。乐观值只在它与文件一致时有效；一旦文件被
            // 外部改写（手改 config.json / 别的工具），必须让文件赢，否则乐观镜像会
            // 永久遮蔽外部修改（与台账 R-13 同型）。
            if (activeChannel === 'file') {
                const fromFile = peekFile();
                if (fromFile !== patchOverride) {
                    patchOverride = undefined;
                    return fromFile;
                }
            }
            return patchOverride;
        }
        // Schema 是宽松的 any()：引用里的值可能是 null（YAML 空值）、非法字符串或
        // 其它脏类型。null / undefined 一律视为「补丁没说话」，继续走文件回退；
        // 字符串原样返回（哪怕非法），让 resolvePriority 在诊断链里如实标注
        // 「值无效，已忽略」，而不是静默伪装成未配置。
        const fromConfig = readVolatile(resolved.defaultMode);
        if (fromConfig !== undefined && fromConfig !== null) {
            if (typeof fromConfig === 'string')
                return fromConfig;
            // 非字符串绝不 String() 强转：String(['lite']) === 'lite' 会让手误的
            // YAML 数组静默变成合法档位，而客户端只接受字符串、对同一配置判为非法，
            // 两端结论相反，也掩盖了输入错误。转成可辨识的非法文本交给诊断链标注。
            try {
                return JSON.stringify(fromConfig) ?? String(fromConfig);
            }
            catch {
                // 循环引用 / BigInt 等 JSON.stringify 抛错的类型：退回 String 保证不掀翻插件
                return String(fromConfig);
            }
        }
        return peekFile();
    };
    const skillDir = resolveDefaultSkillDir(resolved.skillDir);
    // 等级状态唯一归属：get()/set()/syncFromFile() 三方法，闭包态随 HMR 重建
    const state = createPonytailState({
        sink: configSink,
        storage: createDiskStorage(profileDir, { warn: (msg) => ctx.logger.warn(msg) }),
        profileDir,
        logger: { warn: (msg) => ctx.logger.warn(msg) },
        readDisabled: readDisabledMerged,
    });
    // 启动判定必须在 state 构造之后：构造里的 readDisabled() 会触发磁盘配置自愈
    //（readDiskConfig → salvageConfig → 原子重写）。自愈前文件通道的
    // peekDefaultMode() 对破损 JSON 只能返回 undefined，会把可抢救的档位误判成
    // 兜底 full；而快照里的 priority.effective 是自愈后现读的，同一快照于是
    // currentMode=full 与 effective=lite 自相矛盾（R-14）。此处重算保证两者同源。
    const initialMode = resolvePriority({
        envRaw,
        patchMode: readPatchMode(),
    }).effective;
    // 会话启动对齐（对齐上游 ponytail-activate.js SessionStart 语义）：
    // 每次会话启动都按 resolvePriority()（env > patch > full）重写 flag，
    // 因此 /ponytail <档> 只在本会话生效，跨会话持久化必须用 /ponytail default <档>。
    state.set(initialMode === 'off' ? null : initialMode);
    if (state.get()) {
        ctx.logger.info(`[ponytail] 已激活 — 等级：${state.get()}（skillDir: ${skillDir}）`);
    }
    else {
        ctx.logger.info('[ponytail] 已关闭 — 切档用 /ponytail full|lite|ultra|off（裸 /ponytail 只报告当前等级）');
    }
    if (skillDir && !isShellSafe(skillDir)) {
        // 诊断提示：仅白名单路径字符，不构成 shell 注入防护
        ctx.logger.warn(`[ponytail] skillDir 含白名单之外的路径字符（诊断提示：仅白名单路径字符，不构成 shell 注入防护）：${skillDir}`);
    }
    stateReady = true;
    // 自带配置页面的插件必须显式声明不自动生成页面，否则宿主会在插件管理页再造一份
    // 自动表单，配置入口出现两份。settings 服务在 headless / CLI 组合里不存在，因此放进
    // 注入作用域：服务出现时才登记，主插件本身照常挂载（不会因缺服务而 PENDING）。
    // effect 必须挂在注入子级 sctx 上：settings 每次重载都会重跑本回调，挂外层会让
    // configure 层层叠加、旧服务实例被保留到插件卸载。但 owner 必须是外层 ctx.fiber：
    // 宿主 describe() 按条目根 fiber 查 presentation 策略，注入子 fiber 永远命中不到条目。
    // ctx.inject 在裁剪宿主 / mock 上可能缺失，缺失时只是没有自动页需要抑制。
    if (typeof ctx.inject === 'function') {
        ctx.inject(['settings'], (sctx) => {
            const settings = sctx.settings;
            // 旧宿主 / 精简桩可能没有 presentation 策略接口：没有自动页需要抑制，平滑跳过。
            if (typeof settings?.configure === 'function') {
                sctx.effect(() => settings.configure({ auto: false }, ctx.fiber), 'ponytail: settings presentation');
            }
            // 只有具备写入面的真实服务才接管配置通道；精简桩也绑定生命周期清理。
            if (settings && typeof settings.mutate === 'function') {
                const existing = activeBinding && boundService === settings ? activeBinding : null;
                const binding = existing ?? attachSettings(settings);
                if (binding) {
                    sctx.effect(() => () => {
                        binding.alive = false;
                        if (activeBinding !== binding)
                            return;
                        activeBinding = null;
                        boundService = undefined;
                        activeSink = fileSink;
                        activeChannel = 'file';
                        clearPatchOverride();
                        syncEffectiveFromActive();
                    }, 'ponytail: settings config channel');
                }
            }
        });
    }
    // SkillProvider 注册：深模块构造函数接收已解析的 providerName 与 skillDir（优先级归 entry）
    const skills = ctx.skills;
    // 持有 disposer 并在 effect 卸载时注销：否则 HMR / 热重载后旧 provider 会一直挂到
    // fiber 销毁，同一技能目录可能被多份快照重复服务。
    ctx.effect(() => {
        const disposeProvider = skills.registerProvider((control) => {
            providerInstance = new PonytailProvider(ctx, control, {
                providerName: resolved.providerName ?? 'ponytail',
                skillDir,
                // 物理隐藏接线（评审 Important #1 修复）：UI 禁用技能 → state 内存集 → provider.list/get
                // 同步过滤。此前从未传入，UI 改开关对模型侧目录无效（静默失效，跨会话仍放行）。
                // 失效闭环：POST 变更点直调 invalidateSkills() → providerInstance.invalidate() → 宿主重扫。
                isSkillEnabled: (name) => state.isSkillEnabled(name),
                // 描述语言每次现读：显式值原样；未配置跟随宿主 locale.preference（effectiveSkillLang）。
                // 闭包化读取让下一次 list/get 立刻拿到新语言（配合下方监听里的 invalidate 生效）。
                getDescriptionLang: () => effectiveSkillLang(),
            });
            return providerInstance;
        });
        return () => {
            providerInstance = null;
            disposeProvider();
        };
    });
    // 类型不安全的事件监听通过 any 绕过，运行时由 cordis 校验
    const anyCtx = ctx;
    // ponytail: skills/change 只保留 debug——官方语义是给消费方（host UI/agent-loop）的
    // 通知缝，提供者不应在其内反向调 control.invalidate()（invalidateCache→notifyChange
    // 会再次 emit 同事件，同步广播无防重入守卫，直接栈溢出）。本插件技能目录变更由
    // UI 变更点直调 invalidateSkills() 收敛（C1 修活 providerInstance 后生效）。
    anyCtx.on('skills/change', (..._args) => {
        ctx.logger.debug('[ponytail] 技能目录已变更');
    });
    // 官方 volatile 提交的通知：宿主 loader 把 profile 补丁里的新值就地写进本进程引用后
    // 派发本事件（cordis-plugin-loader/lib/index.js:420，事件只在插件自己的 fiber 上广播）。
    // 两件事必须在这里收敛，否则都是静默失效：
    // - disabledSkills 变了但技能目录不失效 → 模型侧目录仍列着已禁用的技能；
    // - 命令层的乐观默认值不清理 → 面板写的新值被陈旧缓存压住，永远不生效。
    anyCtx.on('loader/volatile-update', (...args) => {
        const [paths] = args;
        if (!Array.isArray(paths))
            return;
        const touched = new Set(paths.map((segment) => String(segment)));
        if (touched.has('disabledSkills')) {
            state.reloadDisabledSkills();
            try {
                providerInstance?.invalidate();
            }
            catch {
                // 失效失败不阻断：宿主会保留旧缓存到下次自然失效，用户看得见 UI 与模型侧不一致
            }
            ctx.logger.debug('[ponytail] 技能启用状态已变更，技能目录已失效');
        }
        if (touched.has('defaultMode')) {
            patchOverride = undefined;
            // 必须显式区分 set 与 unset：面板「恢复默认配置」发的是 unset，
            // 补丁引用随即变 undefined。旧实现 if (newMode) 把 unset 当成「没有事件」，
            // 于是 currentMode 停在 ultra 而 priority.effective 已是 full，同一快照自相矛盾（S2-3）。
            // 恒重算：unset 的语义就是回到优先级链的下一级。
            // 且 unset 必须让跟随型会话的注入基线一起回落，否则 currentMode 对了、
            // 注入文本仍停在旧档，同一快照照样自相矛盾。
            const patchMode = readVolatile(resolved.defaultMode);
            const effective = resolvePriority({ envRaw, patchMode: readPatchMode() }).effective;
            state.syncGlobalModeToSessions(effective, { rebaseBaseline: patchMode === undefined });
            ctx.logger.debug('[ponytail] 默认档已由 profile 补丁提交，乐观缓存已清除并同步活跃会话生效状态');
        }
        // 描述语言变了但目录不失效，模型侧仍读旧语言的描述（面板经 remote 能看到新值，
        // 两侧因此不一致）：与 disabledSkills 同一条失效路径。
        if (touched.has('skillDescriptionLang')) {
            try {
                providerInstance?.invalidate();
            }
            catch {
                // 同上：失效失败不阻断，宿主会保留旧缓存到下次自然失效
            }
            ctx.logger.debug('[ponytail] 技能描述语言已变更，技能目录已失效');
        }
    });
    // 宿主语言变更的收敛点：locale.preference 属另一个 profile 条目，它的 loader/volatile-update
    // 只在那条插件自己的 fiber 上广播，本插件收不到。宿主每次应用补丁后广播
    // app-boot/config-reload（dsh-app-boot/lib/index.js:3494，dsh-settings 自己也靠它重算快照），
    // 在此让技能目录失效：未配置语言的用户切换宿主语言后，模型侧目录与斜杠菜单才跟着换语言。
    // 语言显式配置过的用户不受影响——失效只是重扫，读到的仍是显式值。
    anyCtx.on('app-boot/config-reload', () => {
        try {
            providerInstance?.invalidate();
        }
        catch {
            // 失效失败不阻断：宿主保留旧缓存到下次自然失效，下次会话启动仍会读到新语言
        }
        ctx.logger.debug('[ponytail] 宿主配置已重载，技能目录已失效（宿主语言可能已变更）');
    });
    // 只读推导值走官方 Typert 通道（命名空间 ponytail）：优先级诊断链与当前生效等级
    // 不是配置——它们由 env / profile 补丁 / 兜底三层合并得出，写进配置层
    // 会让落盘值永久盖住真值。浏览器侧经 ctx.remote.ponytail.snapshot() 读取。
    // 直接挂载：服务随插件 fiber 失效自动注销，不需要额外 disposer。
    // 守卫与 settings 同款：精简宿主或 mock 上 ctx.plugin 可能不存在，
    // 缺失时快照通道不可用（客户端降级为不显示优先级段），但不得掀翻其余能力。
    if (typeof ctx.plugin === 'function') {
        ctx.plugin(PonytailRemote, {
            snapshot: () => {
                // 快照只下发有效语言（显式值或按宿主解析后的值）；「显式 vs 跟随」由面板
                // 从 configForms 快照里 skillDescriptionLang 字段的有无判断，不经此通道。
                const skillLang = effectiveSkillLang();
                return {
                    currentMode: state.get() ?? 'off',
                    priority: resolvePriority({
                        envRaw,
                        patchMode: readPatchMode(),
                    }),
                    skillLang,
                    skills: readSkillMeta(skillLang),
                };
            },
            sessionMode: (sessionId) => state.getSession(sessionId).effectiveMode ?? 'off',
            setSessionMode: (sessionId, mode) => {
                if (typeof sessionId !== 'string' || sessionId.trim().length === 0) {
                    throw new Error('sessionId must be a non-empty string');
                }
                const normalized = normalizeMode(mode);
                if (normalized === null) {
                    throw new Error(`invalid mode: ${String(mode)}`);
                }
                state.setSessionMode(sessionId, normalized === 'off' ? null : normalized);
                return state.getSession(sessionId).effectiveMode ?? 'off';
            },
        });
    }
    else {
        ctx.logger.debug('[ponytail] 宿主无 ctx.plugin，远程快照通道未挂载（优先级面板将降级）');
    }
    // Always-on 注入：systemPrompt section（order: 50 位于 persona 前缀（0）与第一个工具段 TOOL_BASH（1000）之间）
    // 经高阶出口 renderPromptSection 统一处理会话基线锁定（ADR-0012）与无状态直读（ADR-0003）
    //
    // section() 返回 disposer，必须绑到 fiber 上：直接丢弃时，热重载或同进程二次
    // apply 会累积同名 ponytail 段（重复注入），卸载也无法还原 prompt 段。
    const systemPrompt = ctx.systemPrompt;
    ctx.effect(() => systemPrompt.section({
        name: 'ponytail',
        order: 50,
        // 本段拼的是磁盘上的 SKILL.md 原文（skillDir 可配置、正文来自上游），必须按字面量注入。
        // 宿主的 renderPrompt 对未声明 interpolate:false 的段落做严格 {{...}} 插值，
        // 未注册变量直接 throw（deepseek-harness/packages/core/system-prompt/src/index.ts
        // 的 renderPrompt -> interpolate）：正文里出现任何 {{name}} 都会让整轮模型请求
        // 装配失败。当前正文恰好零处 {{ 只是当下事实，不是契约。
        interpolate: false,
        text: (context) => renderPromptSection(skillDir, state, context),
    }));
    // 轮次协作者深模块：完整封装指令路由、waterfall 穿透、变动对比、原地通知替换与发射标记
    //
    // 实例存活标记（热重载安全）：卸载只注销监听器，无法取消已进入 handlePreStep 的调用。
    // 该调用在 await next() 之后若继续消费跃迁并写盘，会用旧闭包覆盖新实例的会话状态。
    // 本 effect 的清理函数把标记置 false，TurnCoordinator 在穿透之后、消费之前检查它。
    let active = true;
    ctx.effect(() => {
        active = true;
        return () => {
            active = false;
        };
    });
    const coordinator = createTurnCoordinator({
        state,
        skillDir,
        logger: ctx.logger,
        isActive: () => active,
        getDefaultMode: () => resolvePriority({
            envRaw,
            patchMode: readPatchMode(),
        }).effective,
        sink: configSink,
        // set / clear 两条路径（S2-2）：写入成功才暂存乐观值；被拒或非法值走 clear，
        // 否则诊断链会永久显示一个实盘不存在的档位。
        updateDefaultMode: (mode) => {
            // 乐观值在两个通道都暂存：settings 通道靠 loader/volatile-update 回收；
            // 文件通道没有那个事件，由 readPatchMode 在文件真值不一致时立即丢弃它
            // （自愈），因此不会永久遮蔽外部对 config.json 的修改（与台账 R-13 同型）。
            patchOverride = mode;
        },
        clearDefaultMode: clearPatchOverride,
        writeDefaultMode: (mode) => configSink.writeDefaultMode(mode),
    });
    // 监听 agent/pre-step waterfall（模型请求前拦截）与 session/event（直接投递消息兜底）
    anyCtx.on('agent/pre-step', (...args) => {
        const [payload, next] = args;
        return coordinator.handlePreStep(payload, next);
    });
    anyCtx.on('session/event', (...args) => {
        const [session, event] = args;
        coordinator.handleSessionEvent(session, event);
    });
    // 子 agent 诊断：对齐 ponytail-subagent.js 的 PONYTAIL_SUBAGENT_MATCHER。
    // 注意：本插件对子 agent 与主 agent 一视同仁，不做差异化注入；这个环境变量
    // 只用于在日志里标记「这次创建的是子 agent」，便于排查「为什么子 agent 也
    // 拿到了完整梯子」。取值是逗号分隔的字面量子串（不区分大小写），不是正则：
    // 该变量可由调用目录的 .env 注入，编译成正则等于让仓库输入驱动正则引擎
    // （如 (.*)*X 的灾难性回溯会卡死串行监听器），而它只服务一条 debug 日志。
    const subagentMatchers = (process.env['PONYTAIL_SUBAGENT_MATCHER'] ?? '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    // agent/created 双职责：子智能体日志 + 会话启动对齐（补位已下线的事件）
    // 官方 payload 签名 { agent: Agent; source: SessionStartSource; signal?: AbortSignal }（dsh-agent runtime-types 已核实），
    // source 仅 startup|resume 触发对齐，clear|compact 不动作；本监听整体包 try/catch（agent/created 为 serial 模式，坏监听器会失败整个 agent 创建）
    anyCtx.on('agent/created', (...args) => {
        try {
            const [payload] = args;
            // agent/created 是 serial 监听：取消后仍被调度时，接下来的写盘/快照都是
            // 无用功，入口处直接放行即可（不影响 agent 创建本身）。
            if (payload.signal?.aborted === true)
                return;
            const sessId = payload.agent?.session?.id;
            if (sessId) {
                state.getSession(sessId); // 首次调用即完成基线快照锁定
            }
            const agentId = String(payload.agent.id);
            if (subagentMatchers.some((m) => agentId.toLowerCase().includes(m))) {
                ctx.logger.debug(`[ponytail] 子智能体已创建：${agentId} — ` +
                    `ponytail 对子/主 agent 一视同仁，不做差异化注入`);
            }
            if (payload.source === 'startup' || payload.source === 'resume') {
                // 会话启动镜像 flag：set() 已归一 off→null，无需再镜像
                state.syncToFile();
                ctx.logger.debug(`[ponytail] 会话启动（${payload.source}）— 镜像 flag 等级：${state.get()}`);
            }
        }
        catch (err) {
            ctx.logger.warn(`[ponytail] agent/created 处理失败：${String(err)}`);
        }
    });
    // 清理：HMR 卸载时自动通过 ctx 逆序清理所有注册；额外标记
    ctx.effect(() => {
        return () => {
            ctx.logger.info('[ponytail] 已卸载 — provider 与 prompt 段已移除');
        };
    });
}
export default { name, inject, Config, apply };
//# sourceMappingURL=ponytail.js.map