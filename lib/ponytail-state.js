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
import { createFileSink, safeAtomicWriteFile, backupCorruptedFile, repairJsonSyntax, } from './ponytail-settings.js';
// flag 物理存取（原 src/ponytail-runtime.ts，C6 内联）：profile 内 .ponytail-active
const STATE_FILE = '.ponytail-active';
export function createDiskStorage(profileDir) {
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
            try {
                const raw = readFileSync(sessionStatesPath(), 'utf8').trim();
                if (!raw)
                    return {};
                try {
                    return JSON.parse(raw);
                }
                catch {
                    // 标准解析失败，原文件遭遇损坏：先现场留样备份损坏原文（最多保留 3 份历史轮转）
                    backupCorruptedFile(sessionStatesPath(), raw);
                    // 启发式抢救会话状态：先调用统一语法修补纯函数
                    try {
                        const healed = repairJsonSyntax(raw);
                        const parsed = JSON.parse(healed);
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                            safeAtomicWriteFile(sessionStatesPath(), JSON.stringify(parsed, null, 2));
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
                            const base = normalizeMode(baseMatch[1]) ?? 'full';
                            salvagedSessions[key] = {
                                sessionId: key,
                                baselineMode: base,
                                effectiveMode: effMatch ? (effMatch[1] ? normalizeMode(effMatch[1]) : null) : base,
                                lastEmittedMode: lastMatch ? (lastMatch[1] ? normalizeMode(lastMatch[1]) : null) : base,
                                explicitlySet: explicitMatch ? explicitMatch[1] === 'true' : false,
                            };
                        }
                    }
                    if (Object.keys(salvagedSessions).length > 0) {
                        safeAtomicWriteFile(sessionStatesPath(), JSON.stringify(salvagedSessions, null, 2));
                        return salvagedSessions;
                    }
                    return {};
                }
            }
            catch {
                return {};
            }
        },
        writeSessions: (sessions) => {
            safeAtomicWriteFile(sessionStatesPath(), JSON.stringify(sessions, null, 2));
        },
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
        },
    };
}
const DEFAULT_SESSION_ID = '__default__';
export function createPonytailState(options) {
    const storage = options?.storage ?? createDiskStorage(options?.profileDir);
    const logger = options?.logger;
    let current = null;
    // 上一次 flag 写是否失败（S2-7）。存在它才能区分两个长得一模一样的现象：
    // 「用户真的关掉了」与「写失败了但内存还开着」。没有这个标记时，写失败后
    // 一次 render 就会读回 null 并把内存清空 —— set→render 后 get() 变 null。
    let writeFailed = false;
    const sink = options?.sink ?? createFileSink(options?.profileDir);
    let disabledSkills = new Set(sink.readDisabled());
    function loadPersistedSessions() {
        try {
            if (typeof storage.readSessions === 'function') {
                return storage.readSessions() ?? {};
            }
            return {};
        }
        catch {
            return {};
        }
    }
    function savePersistedSessions(map) {
        try {
            const obj = {};
            for (const [k, v] of map.entries()) {
                if (k !== DEFAULT_SESSION_ID)
                    obj[k] = v;
            }
            if (typeof storage.writeSessions === 'function') {
                storage.writeSessions(obj);
            }
        }
        catch {
            // best-effort：存储写失败不阻断内存与会话
        }
    }
    // 会话隔离状态表（带 LRU 上限防泄漏与持久化备份恢复）
    const sessions = new Map();
    const MAX_SESSIONS = 100;
    function normalizeSessionKey(id) {
        const trimmed = String(id ?? '').trim();
        return trimmed.length > 0 ? trimmed : DEFAULT_SESSION_ID;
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
            disabledSkills = new Set(sink.readDisabled());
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
            // 文件存在且与内存不同 → 文件赢；review 直通、off→null、垃圾值保留内存态（原样覆盖）
            if (fileMode !== null && fileMode !== current) {
                const nm = normalizeMode(fileMode) ?? (fileMode === 'review' ? 'review' : null);
                if (nm !== null || fileMode === 'review')
                    current = fileMode;
                else if (fileMode === 'off')
                    current = null;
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
                const persisted = loadPersistedSessions()[key];
                if (persisted) {
                    state = persisted;
                    sessions.set(key, state);
                    return state;
                }
            }
            if (sessions.size >= MAX_SESSIONS) {
                // 循环找到首个非 DEFAULT_SESSION_ID 的项淘汰（彻底消除首键死锁）
                for (const k of sessions.keys()) {
                    if (k !== DEFAULT_SESSION_ID) {
                        sessions.delete(k);
                        break;
                    }
                }
            }
            // 全新会话诞生：基线锁定为当前全局模式（或 full）
            const baseline = current ?? 'full';
            state = {
                sessionId: key,
                baselineMode: baseline,
                effectiveMode: baseline,
                lastEmittedMode: baseline,
                explicitlySet: false,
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
            session.lastEmittedMode = mode === 'off' ? null : mode;
            savePersistedSessions(sessions);
        },
        consumeSessionTransition(sessionId) {
            const key = normalizeSessionKey(sessionId);
            const session = this.getSession(key);
            const previous = session.lastEmittedMode;
            const effective = session.effectiveMode;
            if (effective !== previous) {
                session.lastEmittedMode = effective;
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
                    if (options?.rebaseBaseline && current)
                        session.baselineMode = current;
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