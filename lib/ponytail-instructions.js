import { isMainSkillDisabled } from './ponytail-state.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_MODE, normalizeMode, resolveSessionId } from './ponytail-config.js';
/**
 * 裁剪形态自检（纯函数，供门禁断言使用）。
 *
 * 裁剪逻辑依赖两处行形态约定：表格行「| **lite** | …」与示例行「- lite: "…"」。
 * 上游一旦换写法，filter 会静默变成「三档同一份全文」——功能不坏，但缓存与成本优势消失。
 * 把这件事显式化，由 behavior 测试断言 labelled 不为 0；形态漂移时立刻变红。
 */
export function detectClipShape(body) {
    const text = String(body ?? '').replace(/^---[\s\S]*?---\s*/, '');
    const lines = text.split(/\r?\n/);
    let labelled = 0;
    let tableRows = 0;
    let exampleRows = 0;
    for (const line of lines) {
        if (isModeTableRow(line)) {
            tableRows += 1;
            labelled += 1;
            continue;
        }
        if (isModeExampleRow(line)) {
            exampleRows += 1;
            labelled += 1;
        }
    }
    return { tableRows, exampleRows, labelled };
}
/** 表格行形态：| **lite** | … ；返回该行声明的档位是否合法 */
export function isModeTableRow(line) {
    const m = line.match(/^\|\s*\*\*(.+?)\*\*\s*\|/);
    return m !== null && normalizeMode(m[1].trim()) !== null;
}
/** 示例行形态：- lite: "…" 或 - lite：「…」；返回该行声明的档位是否合法 */
export function isModeExampleRow(line) {
    const m = line.match(/^-\s*([^:]+)(?:：|:)\s*["「]/);
    return m !== null && normalizeMode(m[1].trim()) !== null;
}
export function filterSkillBodyForMode(body, mode) {
    const effectiveMode = normalizeMode(mode) ?? DEFAULT_MODE;
    const withoutFrontmatter = String(body ?? '').replace(/^---[\s\S]*?---\s*/, '');
    return withoutFrontmatter
        .split(/\r?\n/)
        .filter((line) => {
        const tableLabel = line.match(/^\|\s*\*\*(.+?)\*\*\s*\|/);
        if (tableLabel) {
            const labelMode = normalizeMode(tableLabel[1].trim());
            if (labelMode)
                return labelMode === effectiveMode;
        }
        // 上游正文用 ASCII 引号，本仓历史中文版用「」与中文冒号；两种形态都要能识别
        const exampleLabel = line.match(/^-\s*([^:]+)(?:：|:)\s*["「]/);
        if (exampleLabel) {
            const labelMode = normalizeMode(exampleLabel[1].trim());
            if (labelMode)
                return labelMode === effectiveMode;
        }
        return true;
    })
        .join('\n');
}
export function getFallbackInstructions(mode) {
    const m = mode;
    return ('PONYTAIL active - level: ' +
        m +
        '\n\n' +
        'You are a lazy senior developer. The best code is the code never written. You solve the whole problem with the least new code. End your reply with one or two lines: what you skipped or did not check, and any risk the user must know.\n\n' +
        'Active for the whole session until the user says "stop ponytail" or "normal mode". Switch level: /ponytail lite|full|ultra.\n\n' +
        '## Before you write\n\n' +
        'Read the task and the code it touches. List every place your change must reach: callers, tests, fixtures, config, exports. Check what your change could break for users: data it would destroy or expose, callers that stop working. That is scope. Extra features are not.\n\n' +
        '## The smallest complete change\n\n' +
        'Take the first option that fully works:\n' +
        '1. Does it need to exist? Skip features, options and flexibility nobody asked for, and name them in one line. A vague request gets the smallest version that does the core job.\n' +
        '2. Already in this codebase (a helper, component, service, pattern)? Use it the way the surrounding code does.\n' +
        '3. Standard library or a platform feature? Use it, unless the project has its own.\n' +
        '4. An installed dependency? Use it. Never add a dependency for a few lines.\n' +
        '5. Can it be one line a reader gets at a glance? One line.\n' +
        '6. Otherwise: the minimum code that works.\n\n' +
        'Bug fix: grep every caller of the function you touch, then fix the root cause once in the shared code. ' +
        'Finish every part the task needs, including callers, tests and fixtures. Non-trivial logic leaves one small runnable check; a trivial one-liner needs none. ' +
        'A shortcut with a known limit gets a comment in this form: `shortcut: <the limit>, <when to upgrade>`.\n\n' +
        '## When NOT to be lazy\n\n' +
        'Never cut: validation at trust boundaries, error handling that prevents data loss, security, accessibility, the calibration real hardware needs, anything the user asked for.\n\n' +
        '## Levels\n\n' +
        '| Level | Behavior |\n' +
        '|-------|----------|\n' +
        '| **lite** | Build what was asked. Name the smaller option in one line and let the user pick. |\n' +
        '| **full** | The rules above. Default. |\n' +
        '| **ultra** | Also question the request: before building, push back on any part the need does not justify. |\n\n' +
        '## Boundaries\n\n' +
        'Ponytail governs what you build, not how you talk. "stop ponytail" / "normal mode" reverts; the level persists until changed or session end.');
}
// 路径解析：给定 skillDir 返回主技能路径
export function getMainSkillPath(skillDir) {
    return join(skillDir, 'ponytail', 'SKILL.md');
}
/** 独立模式：不走主技能正文裁剪，由同名技能定义行为（上游 INDEPENDENT_MODES 同构） */
const INDEPENDENT_MODES = new Set(['review']);
/**
 * 渲染当前等级的 always-on 指令文本（参考上游 getPonytailInstructions 语义）。
 * 深模块：路径解析、review 短路、读盘、按等级裁剪、失败回退全部内聚于此。
 * 无 ctx、无状态、自身绝不抛（读盘失败回退内置文本），满足 systemPrompt section
 * 的同步 text 契约。skillDir 显式传入：上游硬编码包内路径，DSH 允许 config.skillDir 覆盖。
 */
export function render(skillDir, mode) {
    if (INDEPENDENT_MODES.has(mode)) {
        return 'PONYTAIL active - level: ' + mode + '. Behavior is defined by the /ponytail-' + mode + ' skill.';
    }
    try {
        const raw = readFileSync(getMainSkillPath(skillDir), 'utf8');
        return 'PONYTAIL active - level: ' + mode + '\n\n' + filterSkillBodyForMode(raw, mode);
    }
    catch {
        return getFallbackInstructions(mode);
    }
}
/**
 * SystemPrompt section 的唯一高阶深模块出口：
 * 封装从状态外部纠偏（syncFromFile）、激活与关闭态守卫（off/null 返回空串）、
 * 到按需直读模板（ADR-0003）与保底降级渲染的完整链路。
 */
export function renderPromptSection(skillDir, state, context) {
    // 这里每轮模型请求都会跑一次（systemPrompt.section 的 text 回调）。
    //
    // 两个同步 I/O 是刻意保留的实时性代价：reloadDisabledSkills 走 describe()
    // 拿最新技能开关，syncFromFile 读 flag 纠偏。加 TTL 缓存能省掉重复调用，
    // 但会把「用户在设置面板改了开关、当前轮不生效」这个陈旧窗口重新引回来——
    // 那正是本次修复要消灭的静默失效。实测本机开销在微秒级，先要正确性。
    // 若日后装了大量可配置插件、观测到可测量开销，再加短 TTL（同一轮内的重复
    // 调用才是真正的冗余）。
    try {
        state.reloadDisabledSkills?.();
    }
    catch {
        // ignore
    }
    state.syncFromFile();
    // 禁用主技能 ponytail = 关闭整个梯子注入。
    // 这条业务规则曾由 ponytail-http 的 POST 两个分支各自实现，后来收敛成
    // isMainSkillDisabled 单一导出——但收敛时把调用点一起丢了，函数只剩测试
    // 在调，规则从未生效。这里接回来：用户关掉主技能就该看到零注入。
    // 注意必须放在最前：一旦命中就直接返回空串，不再读会话基线与模式。
    try {
        if (isMainSkillDisabled(state.getDisabledSkills()))
            return '';
    }
    catch {
        // 读 disabled 失败不阻断渲染，退回原有行为
    }
    // 提取会话目标（单一真源接缝，消除跨模块重复探针）
    const sessionId = resolveSessionId(context);
    const sessionState = sessionId && typeof state.getSession === 'function'
        ? state.getSession(sessionId)
        : undefined;
    const globalMode = state.get();
    // 已激活会话的基线优先于全局开关（ADR-0012）。
    //
    // 顶层 SystemPrompt 前缀在会话生命周期内必须逐字节恒定：全局关闭/重开只是
    // 外部配置变动，只能经轮次尾部的 <system-reminder> 影响本会话，绝不能清空或
    // 改写已锁定的基线，否则该断点之后的全部历史缓存立刻失效。
    // 早先这里先判全局 off 再进会话分支，实测把已锁定基线的 5224 字符前缀清成 0，
    // 也与会话内 /ponytail off 保留前缀的语义不一致。
    if (sessionState && sessionState.activated !== false) {
        const baseMode = sessionState.baselineMode;
        if (!baseMode || baseMode === 'off')
            return '';
        return render(skillDir, baseMode);
    }
    // 全局「关闭」对无会话与未激活占位条目（off 期间诞生的新会话）生效：
    // 占位条目的基线只是兜底值、尚未锁定，关闭期间不得注入梯子。
    if (!globalMode || globalMode === 'off')
        return '';
    if (sessionState) {
        // 未激活占位在开启态仍按占位基线渲染（旧行为）；真正激活由
        // consumeSessionTransition 在首次发射时完成。
        const baseMode = sessionState.baselineMode;
        if (!baseMode || baseMode === 'off')
            return '';
        return render(skillDir, baseMode);
    }
    return render(skillDir, globalMode);
}
/**
 * 对齐官方 @deepseek-ai/dsh-tool-skill 的 renderCatalogUpdate 范式：
 * 当会话内命令切档或全局配置变更导致旧会话跟随更新时，绝不修改顶层 SystemPrompt 前缀（100% 保护历史缓存），
 * 而是生成带有 <system-reminder> 的增量系统提醒，在当前轮次末尾追加，大模型当轮以最高注意力即时生效。
 */
export function renderModeUpdate(newMode, previousMode = null, skillDir) {
    const prev = previousMode ? ` (superseding previous level: ${previousMode})` : '';
    if (!newMode || newMode === 'off') {
        return [
            '<system-reminder>',
            `Ponytail mode has been switched OFF${prev}.`,
            'Normal development mode applies for this session until explicitly reactivated. Follow standard engineering practices without ponytail ladder constraints.',
            '</system-reminder>',
        ].join('\n');
    }
    const upper = newMode.toUpperCase();
    const body = skillDir ? render(skillDir, newMode) : getFallbackInstructions(newMode);
    return [
        '<system-reminder>',
        `Ponytail mode updated to ${upper}${prev}.`,
        'This complete instruction set applies to all subsequent responses in this session:',
        '',
        body,
        '</system-reminder>',
    ].join('\n');
}
//# sourceMappingURL=ponytail-instructions.js.map