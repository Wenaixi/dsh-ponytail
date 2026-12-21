/**
 * ponytail-state — 运行时等级状态的唯一归属模块
 *
 * 收敛原先散落在 apply() 闭包与三处入口的等级状态读写：
 * - 内存态（currentMode）与 flag 文件的同步
 * - 「文件优先」与「内存赢」两种纠偏方向（由调用方选方法表达，不写死一处）
 * - off / review / 非法值的归一
 * - 扩展支持多会话隔离：每个会话锁定基线模式（baselineMode），当切换模式时通过追加通知生效，保护前缀缓存
 *
 * 与 config 的关系：flag（.ponytail-active）物理存取内联于此（原 ponytail-runtime.ts 已并入，
 * C6 收敛：46 行薄壳 + 一层间接委托不如直接内联）；也可由 options.storage 注入内存适配器隔离测试。
 * 与 ponytail-config.ts 的关系：默认值解析仍归 config（默认值源 != 运行时状态）。
 *
 * 实例必须是 apply() 内的闭包变量：DSH 常驻进程下 HMR 重载会重建 apply，
 * 模块级单例会让旧状态跨实例存活，与 flag 文件双写竞争。
 */
import { readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeMode, getConfigDir } from './ponytail-config.js';
import { createFileSink, safeAtomicWriteFile, backupCorruptedFile, isRegularFile, repairJsonSyntax, } from './ponytail-settings.js';
// flag 物理存取（原 src/ponytail-runtime.ts，C6 内联）：profile 内 .ponytail-active
const STATE_FILE = '.ponytail-active';
export function createDiskStorage(profileDir, logger) {
    const statePath = () => join(getConfigDir(profileDir), STATE_FILE);
    const sessionStatesPath = () => join(getConfigDir(profileDir), 'session-states.json');
    return {
        read: () => {
            try {
                return readFileSync(statePath(), 'utf8').trim() || null;
            }
            catch {
                return null;
            }
        },
        write: (mode) => safeAtomicWriteFile(statePath(), mode),
        clear: () => {
            try {
                unlinkSync(statePath());
                return true;
            }
            catch (error) {
                // 文件本来就不存在（ENOENT）等价于「已经清干净了」；
                // 其余错误（EPERM/EBUSY）是真失败，必须如实回报。
                if (error?.code === 'ENOENT')
                    return true;
                return false;
            }
        },
        readSessions: () => {
            const filePath = sessionStatesPath();
            try {
                const raw = readFileSync(filePath, 'utf8').trim();
                if (!raw)
                    return {};
                try {
                    const parsed = JSON.parse(raw);
                    // 根必须是普通对象（键 -> 会话条目）。数组 / 字符串 / 数字虽然也是合法
                    // JSON，却不是会话表：直接当映射用会让数组下标变成会话键，与条目里的
                    // sessionId 错位，下一次整表重写还会把这批错位数据永久固化。
                    // 按损坏处理，走下面的留样 + 抢救 + 重写路径。
                    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
                        throw new Error('session states root is not a plain object');
                    }
                    return parsed;
                }
                catch {
                    // 标准解析失败，原文件遭遇损坏：先现场留样备份损坏原文（最多保留 3 份历史轮转）。
                    // 留样与自愈重写只对普通文件做：路径若被预置成指向他人文件的链接，
                    // 留样会把受害文件内容复制出来、重写会写穿链接。非普通文件时
                    // 只保留内存抢救结果并告警，磁盘保持原样。
                    const regularFile = isRegularFile(filePath);
                    if (!regularFile) {
                        logger?.warn(`[ponytail] 会话状态路径不是普通文件，跳过留样与自愈重写：${filePath}`);
                    }
                    const backupPath = regularFile ? backupCorruptedFile(filePath, raw) : null;
                    // 备份失败（磁盘满、权限不足）时原文件是唯一现场：绝不能覆盖它。
                    // 与 config.json 的读写路径同一处置——内存里照常返回抢救结果，磁盘保持原样。
                    const canRewrite = backupPath !== null;
                    // 启发式抢救会话状态：先调用统一语法修补纯函数
                    try {
                        const healed = repairJsonSyntax(raw);
                        const parsed = JSON.parse(healed);
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                            // 重写失败时磁盘仍是损坏文件，下一次读取会重复抢救与留样：必须留下
                            // 告警线索（第35轮 #16），但内存里照常返回抢救结果。
                            if (canRewrite && !safeAtomicWriteFile(filePath, JSON.stringify(parsed, null, 2))) {
                                logger?.warn(`[ponytail] 会话状态自愈重写失败，已保留损坏现场：${filePath}`);
                            }
                            return parsed;
                        }
                    }
                    catch {
                        // 语法修补未果，进入正则深度抢救
                    }
                    const salvagedSessions = Object.create(null);
                    const sessionBlockRegex = /"([^"]+)"\s*:\s*\{([^}]*(?:\}|$))/g;
                    let match;
                    while ((match = sessionBlockRegex.exec(raw)) !== null) {
                        const key = match[1];
                        const block = match[2];
                        const baseMatch = block.match(/"baselineMode"\s*:\s*"([a-zA-Z]+)"/i);
                        const effMatch = block.match(/"effectiveMode"\s*:\s*(?:"([a-zA-Z]+)"|null)/i);
                        const lastMatch = block.match(/"lastEmittedMode"\s*:\s*(?:"([a-zA-Z]+)"|null)/i);
                        const explicitMatch = block.match(/"explicitlySet"\s*:\s*(true|false)/i);
                        if (key && baseMatch && baseMatch[1]) {
                            // 与 normalizePersistedSession 同一取值域：off 不是合法基线，落回 full
                            const baseNormalized = normalizeMode(baseMatch[1]);
                            const base = baseNormalized && baseNormalized !== 'off' ? baseNormalized : 'full';
                            salvagedSessions[key] = {
                                sessionId: key,
                                baselineMode: base,
                                // 与形状守卫共用 normalizePersistedSubMode：非法文本回退基线，
                                // 绝不用 normalizeMode 的 null 冒充「关闭」。
                                effectiveMode: effMatch ? (effMatch[1] ? normalizePersistedSubMode(effMatch[1], base) : null) : base,
                                lastEmittedMode: lastMatch ? (lastMatch[1] ? normalizePersistedSubMode(lastMatch[1], base) : null) : base,
                                explicitlySet: explicitMatch ? explicitMatch[1] === 'true' : false,
                            };
                        }
                    }
                    if (Object.keys(salvagedSessions).length > 0) {
                        // 与语法修补分支同一契约：重写失败必须告警，内存结果照常返回。
                        if (canRewrite && !safeAtomicWriteFile(filePath, JSON.stringify(salvagedSessions, null, 2))) {
                            logger?.warn(`[ponytail] 会话状态自愈重写失败，已保留损坏现场：${filePath}`);
                        }
                        return salvagedSessions;
                    }
                    return {};
                }
            }
            catch (error) {
                // 仅文件不存在等价于空表；目录/权限/占用/IO 错误必须如实抛出，
                // 否则会被上层缓存成空基线，在后续保存时整表覆盖历史。
                if (error?.code === 'ENOENT')
                    return {};
                logger?.warn(`[ponytail] 会话状态读取失败：${String(error)}`);
                throw error;
            }
        },
        writeSessions: (sessions) => safeAtomicWriteFile(sessionStatesPath(), JSON.stringify(sessions, null, 2)),
    };
}
/** 纯内存存储适配器（用于单测与沙箱隔离，物理零磁盘触碰） */
export function createMemoryStorage(initialMode = null) {
    let mode = initialMode;
    const sessions = {};
    return {
        read: () => mode,
        write: (m) => { mode = m; },
        clear: () => { mode = null; },
        readSessions: () => JSON.parse(JSON.stringify(sessions)),
        writeSessions: (data) => {
            for (const k of Object.keys(sessions))
                delete sessions[k];
            Object.assign(sessions, JSON.parse(JSON.stringify(data)));
            return true;
        },
    };
}
const DEFAULT_SESSION_ID = '__default__';
/**
 * 持久化会话条目的形状守卫与取值域归一（纯函数）。
 *
 * 磁盘上的 session-states.json 可能被外部改坏或来自旧版本，恢复前必须逐字段核对：
 * - sessionId / baselineMode：非空字符串，且 baselineMode 必须落在 normalizeMode 的取值域内
 *   （review 由独立技能定义行为，只作 effectiveMode，不作基线）
 * - effectiveMode / lastEmittedMode：合法档位（含 off）、显式 review、或 null（关闭态）；
 *   非法文本一律回退 baseline，绝不原样进入状态表（它们会被拼进系统提示词）
 * - explicitlySet：布尔值保留，其余丢弃
 *
 * 返回 null 表示坏数据（调用方删除并回写）。changed 为真表示磁盘原值与归一结果不同，
 * 调用方应 best-effort 写回归一结果。
 */
/**
 * 持久化子模式（effectiveMode / lastEmittedMode）的取值域归一（纯函数）。
 *
 * 合法档位（含 off）与显式 review 原样保留；null 表示关闭态；其余非法文本
 * 一律回退 baseline。形状守卫与正则抢救两条恢复路径共用它，同一个坏值
 * 才不会在一条路径上被当成「关闭」、在另一条路径上被当成「基线」。
 */
function normalizePersistedSubMode(raw, baseline) {
    if (raw === null)
        return null;
    if (typeof raw !== 'string')
        return baseline;
    const normalized = normalizeMode(raw);
    if (normalized)
        return normalized;
    return raw.trim().toLowerCase() === 'review' ? 'review' : baseline;
}
function normalizePersistedSession(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return null;
    const s = value;
    const nonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
    if (!nonEmptyString(s.sessionId))
        return null;
    const baseline = typeof s.baselineMode === 'string' ? normalizeMode(s.baselineMode) : null;
    // off 是合法的全局关闭态，却不是合法基线：renderPromptSection 对基线 off 直接
    // 返回空串，该会话会永久零注入，用户只能手删 session-states.json 才能恢复。
    if (!baseline || baseline === 'off')
        return null;
    const effectiveMode = normalizePersistedSubMode(s.effectiveMode, baseline);
    const lastEmittedMode = normalizePersistedSubMode(s.lastEmittedMode, baseline);
    const explicitlySet = typeof s.explicitlySet === 'boolean' ? s.explicitlySet : undefined;
    const rawActivated = s.activated;
    // 历史条目没有该字段：视为已激活，绝不能把老用户的锁定基线重新 rebase。
    // 只有全局关闭期间诞生的占位条目会显式持久化 false。
    const activated = rawActivated === false ? false : true;
    const state = {
        sessionId: s.sessionId,
        baselineMode: baseline,
        effectiveMode,
        lastEmittedMode,
    };
    if (explicitlySet !== undefined)
        state.explicitlySet = explicitlySet;
    if (!activated)
        state.activated = false;
    const changed = s.baselineMode !== baseline ||
        s.effectiveMode !== effectiveMode ||
        s.lastEmittedMode !== lastEmittedMode ||
        s.explicitlySet !== explicitlySet ||
        (rawActivated !== undefined && rawActivated !== activated);
    return { state, changed };
}
export function createPonytailState(options) {
    const storage = options?.storage ?? createDiskStorage(options?.profileDir, options?.logger);
    const logger = options?.logger;
    let current = null;
    // 上一次 flag 写是否失败（S2-7）。存在它才能区分两个长得一模一样的现象：
    // 「用户真的关掉了」与「写失败了但内存还开着」。没有这个标记时，写失败后
    // 一次 render 就会读回 null 并把内存清空 —— set→render 后 get() 变 null。
    let writeFailed = false;
    const sink = options?.sink ?? createFileSink(options?.profileDir, options?.logger);
    // 名单统一从一个读源进入本模块：缺省是 sink，apply 会传入 sink 与配置引用的合并结果
    const readDisabled = options?.readDisabled ?? (() => sink.readDisabled());
    let disabledSkills = new Set(readDisabled());
    // 最近一次从磁盘读到 / 写回的会话状态基线（不含本进程内存里尚未合并的部分）。
    //
    // 为什么必须有它：savePersistedSessions 只序列化内存 Map，而内存 Map 里通常只有
    // 本进程唤醒过的那几条会话。新建一个会话就整表覆盖写盘，会把本进程尚未加载的
    // 历史会话状态全部静默删除，「跨进程重启恢复」的设计目标因此形同虚设。
    // 维护一份磁盘基线、写盘时以它打底再覆盖内存值，才能只更新本进程知道的那几条；
    // 淘汰会话时同步从基线删除，又保证文件不会因合并而无限膨胀。
    let persistedBase = null;
    function loadPersistedSessions() {
        if (persistedBase !== null)
            return { ...persistedBase };
        if (typeof storage.readSessions !== 'function') {
            persistedBase = {};
            return {};
        }
        try {
            const data = storage.readSessions();
            // 读取失败/返回 non-object 属于「未知」，不能缓存为空表。
            if (!data || typeof data !== 'object' || Array.isArray(data))
                return null;
            persistedBase = data;
            return { ...persistedBase };
        }
        catch (error) {
            logger?.warn(`[ponytail] 会话状态读取失败（保留磁盘旧表，下次重试）：${String(error)}`);
            return null;
        }
    }
    function savePersistedSessions(map) {
        try {
            if (typeof storage.writeSessions !== 'function')
                return;
            // 以磁盘基线打底：本进程没加载过的历史会话原样保留，内存里有的键覆盖基线。
            const base = persistedBase ?? loadPersistedSessions();
            if (base === null) {
                logger?.warn('[ponytail] 会话状态基线未知（读取失败），暂缓写回以保留磁盘旧表');
                return;
            }
            // 空原型承接磁盘键：__proto__ 必须作为普通条目保留。普通对象上的
            // obj['__proto__'] = v 会命中原型 setter，条目随后被 JSON.stringify 静默丢弃。
            const obj = Object.create(null);
            for (const [k, v] of Object.entries(base)) {
                if (k !== DEFAULT_SESSION_ID)
                    obj[k] = v;
            }
            for (const [k, v] of map.entries()) {
                if (k !== DEFAULT_SESSION_ID)
                    obj[k] = v;
            }
            const written = storage.writeSessions(obj);
            // 写盘失败（磁盘满 / 权限 / 占用）不能静默：基线一旦推进，内存就以为
            // 磁盘已经是最新值，重启后这批会话状态永久丢失。保留未推进的脏状态，
            // 下一次保存会以真实磁盘基线重新合并并重试。
            if (written === false) {
                logger?.warn('[ponytail] 会话状态写入失败（保留内存状态，下次保存重试）');
                return;
            }
            // 写盘成功后基线与磁盘一致：后续合并必须从这次结果出发，
            // 而不是拿一份已经被淘汰/恢复改过的旧基线反复覆盖。
            persistedBase = obj;
        }
        catch (error) {
            logger?.warn(`[ponytail] 会话状态写入失败（保留内存状态，下次保存重试）：${String(error)}`);
        }
    }
    /**
     * 恢复路径的写回（归一结果或坏数据清理）：以淘汰后的磁盘基线为准重建映射，
     * 并遵守与 savePersistedSessions 相同的失败契约。
     *
     * 不能直接写回 loadPersistedSessions() 的拷贝：那份拷贝早于 evictIfOverLimit，
     * 仍含有刚被淘汰的键，写回会让 LRU 上限对持久化文件形同虚设。写盘失败时
     * 也不得假装已落盘（否则基线推进后脏状态永久丢失），保留旧基线并告警。
     */
    function writeBackPersistedSessions(mutate) {
        const loaded = persistedBase ?? loadPersistedSessions();
        if (loaded === null) {
            logger?.warn('[ponytail] 会话状态基线未知（读取失败），暂缓恢复写回以保留磁盘旧表');
            return;
        }
        // 同 savePersistedSessions：空原型保证 __proto__ 键作为普通条目参与合并与写回。
        const next = Object.assign(Object.create(null), loaded);
        mutate(next);
        if (typeof storage.writeSessions !== 'function')
            return;
        try {
            if (storage.writeSessions(next) === false) {
                logger?.warn('[ponytail] 会话状态写回失败（保留旧基线，下次保存重试）');
                return;
            }
            persistedBase = next;
        }
        catch (error) {
            logger?.warn(`[ponytail] 会话状态写回失败（保留旧基线，下次保存重试）：${String(error)}`);
        }
    }
    // 会话隔离状态表（带 LRU 上限防泄漏与持久化备份恢复）
    const sessions = new Map();
    const MAX_SESSIONS = 100;
    function normalizeSessionKey(id) {
        const trimmed = String(id ?? '').trim();
        return trimmed.length > 0 ? trimmed : DEFAULT_SESSION_ID;
    }
    // 超过上限时淘汰首个非默认会话（保留 __default__，避免首键死锁）
    function evictIfOverLimit() {
        if (sessions.size < MAX_SESSIONS)
            return;
        for (const k of sessions.keys()) {
            if (k !== DEFAULT_SESSION_ID) {
                sessions.delete(k);
                // 被淘汰的会话不再驻留内存：同步退出磁盘基线，否则下一次写盘
                // 又会把它从基线带回文件，LRU 上限对持久化文件就形同虚设。
                if (persistedBase !== null)
                    delete persistedBase[k];
                break;
            }
        }
    }
    return {
        get: () => current,
        getDisabledSkills() {
            return Array.from(disabledSkills);
        },
        setDisabledSkills(skills) {
            disabledSkills = new Set(skills);
            sink.writeDisabled(Array.from(disabledSkills));
        },
        isSkillEnabled(name) {
            return !disabledSkills.has(name);
        },
        reloadDisabledSkills() {
            disabledSkills = new Set(readDisabled());
        },
        syncToFile() {
            try {
                // 适配器以返回值回报成败（磁盘实现直接用 safeAtomicWriteFile 的布尔结果），
                // 这里必须两边都看：返回值 false 与抛出异常都算写失败。
                const ok = current === null ? storage.clear() : storage.write(current);
                if (ok === false) {
                    writeFailed = true;
                    logger?.warn('[ponytail] 运行等级 flag 写入失败（内存保持当前档）：存储适配器回报失败');
                    return;
                }
                writeFailed = false;
            }
            catch (error) {
                // best-effort：flag 写失败只影响跨进程可见性，不阻断当前会话。
                // 但必须记下来：否则 syncFromFile 会把「读不到」当成「用户关闭」。
                writeFailed = true;
                logger?.warn(`[ponytail] 运行等级 flag 写入失败（内存保持当前档）：${String(error)}`);
            }
        },
        set(mode) {
            // 单一关闭契约：'off' 与 null 都是关闭，统一为 null（删 flag）。
            current = mode === 'off' ? null : mode;
            this.syncToFile();
            const defState = sessions.get(DEFAULT_SESSION_ID);
            if (defState) {
                defState.effectiveMode = current;
            }
        },
        syncFromFile() {
            let fileMode;
            try {
                fileMode = storage.read();
            }
            catch {
                return;
            }
            // 文件存在且与内存不同 → 文件赢；review 直通、off→null、垃圾值保留内存态
            if (fileMode !== null && fileMode !== current) {
                // 上一次 flag 写失败时，文件里还是旧值：它不能赢过内存里的新档位。
                // 否则用户刚切的档位在下一次渲染就被旧文件值静默回滚（与缺失分支同语义）。
                if (writeFailed)
                    return;
                const nm = normalizeMode(fileMode) ?? (fileMode === 'review' ? 'review' : null);
                // 先归一后落内存，绝不回写原始串：normalizeMode 已折平大小写与空白，
                // 'OFF' 与 'off' 同义。旧实现回写原始串，'OFF' 会绕过关闭判定（关闭判定只认小写
                // 'off'），'off' 又会让会话基线锁成 'off'，导致该会话永久零注入。
                if (nm !== null)
                    current = nm === 'off' ? null : nm;
            }
            else if (fileMode === null && current !== null) {
                // DSH 单一宿主：flag 缺失即关闭（fail-closed），这是 ADR-0004 明写的刻意设计。
                //
                // 但「上一步刚把 flag 写失败」是另一回事：文件读不到不等于用户关掉了。
                // 若无条件清空，写失败会被静默升级成「用户关闭」，而且再也打不开——
                // 内存档位一丢，连下一次写都失去来源（S2-7）。
                if (writeFailed)
                    return;
                current = null;
            }
        },
        getSession(sessionId) {
            const key = normalizeSessionKey(sessionId);
            let state = sessions.get(key);
            if (state) {
                // 访问序 LRU：命中时移动至 Map 末尾，维持最新活跃度
                sessions.delete(key);
                sessions.set(key, state);
                return state;
            }
            // 跨进程重启 / LRU 淘汰唤醒保护：优先从 Profile 磁盘恢复历史基线！
            if (key !== DEFAULT_SESSION_ID) {
                const persistedMap = loadPersistedSessions();
                const persisted = persistedMap ? persistedMap[key] : undefined;
                if (persisted) {
                    const normalized = normalizePersistedSession(persisted);
                    // 键必须与条目自己的 sessionId 一致：错位的条目（文件被外部工具改坏、
                    // 或数组根时代留下的数字下标）一旦按外键恢复，会让 A 会话用上 B 的基线。
                    if (normalized && normalized.state.sessionId === key) {
                        const restored = normalized.state;
                        let changed = normalized.changed;
                        // off 出生占位可能由另一个 state 实例在磁盘上创建：本实例重启后已经
                        // 把全局档重开为 lite/ultra，sync 只扫内存看不到尚未加载的占位。
                        // 在唯一恢复出口按同一首次激活规则校正，并立即回写避免占位长期陈旧。
                        if (restored.activated === false && current !== null) {
                            const currentBaseline = current === 'review' ? 'full' : current;
                            if (!restored.explicitlySet) {
                                restored.baselineMode = currentBaseline;
                                restored.effectiveMode = currentBaseline;
                            }
                            else {
                                const explicit = restored.effectiveMode;
                                restored.baselineMode = explicit && explicit !== 'off' && explicit !== 'review'
                                    ? explicit
                                    : currentBaseline;
                            }
                            restored.activated = true;
                            changed = true;
                        }
                        // 恢复同样受 LRU 上限约束：磁盘里堆积的历史记录不能把内存表撑爆
                        evictIfOverLimit();
                        sessions.set(key, restored);
                        if (changed) {
                            // 归一结果与磁盘原值不同：best-effort 写回，避免每次唤醒都重复归一。
                            // 写回以淘汰后的基线为准，失败时不推进基线（见 writeBackPersistedSessions）。
                            writeBackPersistedSessions((map) => { map[key] = restored; });
                        }
                        return restored;
                    }
                    // 坏数据（形状非法、基线不在取值域、或键与 sessionId 错位）：删除并回写，
                    // 避免每次唤醒都反复命中同一条，也避免把任意文本塞进状态表流进系统提示词。
                    // 同归一分支：写回以淘汰后的基线为准，失败时不推进基线。
                    writeBackPersistedSessions((map) => { delete map[key]; });
                }
            }
            evictIfOverLimit();
            // 全新会话诞生：开启态直接以当前全局模式激活并锁定基线；全局关闭时
            // 只落未激活占位，effective/lastEmitted 保持 null，等重新开启后按首次
            // 真正生效的档位校正基线，避免把占位 full 误当成已锁定基线。
            // review 是独立技能的临时模式，不是合法基线：normalizePersistedSession 在恢复侧
            // 会把它当坏数据删掉，若这里照抄成基线，重启后条目被静默清除、基线重置为 full，
            // 违背「基线永久锁定、跨进程恢复」的契约。捕获时先归一。
            const off = current === null;
            const baseline = current === 'review' ? 'full' : current ?? 'full';
            state = {
                sessionId: key,
                baselineMode: baseline,
                effectiveMode: off ? null : baseline,
                lastEmittedMode: off ? null : baseline,
                explicitlySet: false,
                ...(off ? { activated: false } : {}),
            };
            sessions.set(key, state);
            savePersistedSessions(sessions);
            return state;
        },
        setSessionMode(sessionId, mode) {
            const key = normalizeSessionKey(sessionId);
            const session = this.getSession(key);
            const normalized = mode === 'off' ? null : normalizeMode(mode ?? '') ?? mode;
            session.effectiveMode = normalized;
            session.explicitlySet = true; // 用户在该会话内显式输入过命令，标记保护
            savePersistedSessions(sessions);
            if (key === DEFAULT_SESSION_ID) {
                current = normalized;
                this.syncToFile();
            }
        },
        markSessionEmitted(sessionId, mode) {
            const key = normalizeSessionKey(sessionId);
            const session = this.getSession(key);
            const normalized = mode === 'off' ? null : mode;
            // 宿主已确认提醒入历史：这是唯一推进已发射标记的提交出口。
            if (session.activated === false && normalized && normalized !== 'off') {
                const base = normalized === 'review' ? 'full' : normalizeMode(normalized) ?? session.baselineMode;
                session.baselineMode = base;
                session.activated = true;
            }
            session.lastEmittedMode = normalized;
            savePersistedSessions(sessions);
        },
        consumeSessionTransition(sessionId) {
            const key = normalizeSessionKey(sessionId);
            const session = this.getSession(key);
            const previous = session.lastEmittedMode;
            const effective = session.effectiveMode;
            if (effective !== previous) {
                // 未激活占位首次真正进入模型发射路径时，把基线锁到真实档位。
                let activatedChanged = false;
                if (session.activated === false && effective && effective !== 'off') {
                    const base = effective === 'review' ? 'full' : normalizeMode(effective) ?? session.baselineMode;
                    session.baselineMode = base;
                    session.activated = true;
                    activatedChanged = true;
                }
                // 只读比对，不在这里提交 lastEmittedMode：宿主确认提醒入历史后由
                // markSessionEmitted 推进，避免取消/重试窗口永久吞掉提醒。
                if (activatedChanged)
                    savePersistedSessions(sessions);
                return {
                    changed: true,
                    effectiveMode: effective,
                    previousMode: previous,
                };
            }
            return {
                changed: false,
                effectiveMode: effective,
                previousMode: previous,
            };
        },
        syncGlobalModeToSessions(newDefaultMode, options) {
            const normalized = normalizeMode(newDefaultMode);
            if (!normalized)
                return;
            current = normalized === 'off' ? null : normalized;
            this.syncToFile();
            // 对已有会话：保持 baselineMode 绝对不变（保护前缀缓存）；
            // 仅同步那些从未显式设置过的跟随型会话，保护用户的明确意图。
            // 例外是 unset（恢复默认，options.rebaseBaseline）：补丁层被撤回不是会话内切档，
            // 跟随型会话的注入基线不回落到 current，注入文本就停在旧档（S2-3）。
            for (const session of sessions.values()) {
                if (!session.explicitlySet) {
                    session.effectiveMode = current;
                    if (current && (session.activated === false || options?.rebaseBaseline)) {
                        session.baselineMode = current;
                    }
                    if (current && session.activated === false)
                        session.activated = true;
                }
                else if (current && session.activated === false) {
                    // off 期间用户显式切过的会话：重开时以显式档锁定基线，不被占位 full 污染。
                    const explicit = session.effectiveMode;
                    session.baselineMode = explicit && explicit !== 'off' && explicit !== 'review'
                        ? explicit
                        : current;
                    session.activated = true;
                }
            }
            savePersistedSessions(sessions);
        },
    };
}
/**
 * 纯函数守卫：「禁用主技能 ponytail → 关闭运行等级」业务规则的唯一实现。
 * 此前该规则散落在 ponytail-http.ts POST 两分支（disabledSkills 数组与 toggleSkill），
 * 现收敛为单一导出，调用方共享一个守卫（根因修复，防两分支不一致）。
 */
export function isMainSkillDisabled(disabled) {
    return disabled.includes('ponytail');
}
//# sourceMappingURL=ponytail-state.js.map