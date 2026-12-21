import type { PonytailState } from './ponytail-state.js';
import { resolveSessionId, type RuntimeMode } from './ponytail-config.js';
import type { PonytailConfigSink } from './ponytail-settings.js';
/**
 * 仅当整句为该命令时失活，避免 "add a normal mode toggle" 误触发
 * 中英文全句匹配：英文 stop ponytail / normal mode，中文 退出 ponytail / 正常模式
 * 清洗尾部中英文标点与空白符
 */
export declare function isDeactivationCommand(text: string): boolean;
/**
 * 指令解析结果（底层纯数据结构，供单元测试与内部调度使用）
 */
export interface CommandParseResult {
    handled: boolean;
    switched: boolean;
    mode?: RuntimeMode | 'review';
    deactivate?: boolean;
    reportOnly?: boolean;
    persistDefault?: {
        mode: string;
    } | null;
    /** 未知参数（既不是 off/lite/full/ultra，也不是 default）：调用方应告警而非静默兜底 */
    unknownArg?: string;
}
/**
 * 从单条消息 content 结构中提取纯文本
 */
export declare function extractTextFromContent(content: unknown): string;
/**
 * 从消息数组中提取并拼接纯文本
 */
export declare function extractText(messages: unknown): string;
/**
 * 解析用户输入的文本是否为 ponytail 命令
 * 移植自 hooks/ponytail-mode-tracker.js 的核心解析逻辑
 */
export declare function parsePonytailCommand(rawText: string, currentMode: string | null, getDefault: () => RuntimeMode): CommandParseResult;
export interface CommandDispatcherLogger {
    info: (msg: string) => void;
    warn?: (msg: string) => void;
    debug?: (msg: string) => void;
}
export interface CommandDispatcherEnv {
    state: PonytailState;
    logger: CommandDispatcherLogger;
    /** 官方配置持久化通道接缝（统一经此流转，遵守 profile 补丁与文件回退一致性） */
    sink?: PonytailConfigSink;
    getDefaultMode?: () => RuntimeMode;
    writeDefaultMode?: (mode: string) => RuntimeMode | null;
    /** 写盘成功后同步外部默认档判定源（如 apply 的 patchMode），使命令层/UI 即时反映用户意图 */
    updateDefaultMode?: (mode: RuntimeMode) => void;
    /**
     * 写入未生效时清除乐观值（S2-2）。
     * 两种触发：sink 回报非法值（返回 null），或宿主拒绝写入（sink 的拒绝回调）。
     * set 与 clear 必须是两条路径：只 set 不 clear 会让诊断链永久显示一个实盘不存在的档位。
     */
    clearDefaultMode?: () => void;
}
export interface CommandDispatchResult {
    handled: boolean;
    switched: boolean;
}
export interface CommandDispatcher {
    dispatchText: (rawText: string, sessionId?: string) => CommandDispatchResult;
    dispatchContent: (content: unknown, sessionId?: string) => CommandDispatchResult;
    dispatchMessages: (messages: unknown, sessionId?: string) => CommandDispatchResult;
}
/**
 * 创建高内聚的命令调度器深模块
 * 将文本提取、指令语法解析、状态机流转与副作用执行完整封装
 * 支持可选的 sessionId 会话作用域，实现多会话模式隔离与零缓存破坏调度
 */
export declare function createCommandDispatcher(env: CommandDispatcherEnv): CommandDispatcher;
/** 统一从多层级宿主上下文对象中安全提取会话 ID（向前兼容重导出，单一真源归 ponytail-config） */
export { resolveSessionId };
export interface TurnCoordinatorEnv extends CommandDispatcherEnv {
    skillDir: string;
    /**
     * 本实例是否仍挂载在宿主 fiber 上（可选，缺省视为始终活跃）。
     *
     * 热重载 / HMR 卸载只注销监听器，无法取消已经进入 handlePreStep 的调用：
     * 它在 await next() 期间被卸载后，若继续 consumeSessionTransition 并全量
     * 重写 session-states.json，就会用旧闭包的内存表覆盖新实例刚写入的数据。
     */
    isActive?: () => boolean;
}
export interface TurnCoordinator {
    handlePreStep(payload: unknown, next: () => Promise<unknown>): Promise<unknown>;
    handleSessionEvent(session: unknown, event: unknown): void;
}
/**
 * 轮次生命周期协作者深模块 (TurnCoordinator)
 *
 * 核心架构杠杆：
 * 将用户指令解析、会话状态机流转、宿主 waterfall 穿透、变动对比、
 * <system-reminder> 瞬态提醒构造、单轮原地替换与已发射标记回写完整内聚于此。
 *
 * 严守 6 大不变量：
 * 1. Waterfall 不断链（异常捕获并穿透）；
 * 2. KV Cache 保护（顶层基线不可变，所有动态变动收敛在当前轮次尾部）；
 * 3. 单通知幂等（同轮重试时原地替换，绝不重复 push）；
 * 4. 发射标记收敛时机（仅在宿主确认提醒入历史后提交已发射，未确认则重试/下轮补发）；
 * 5. 多会话隔离（基于 sessionId 独立闭环）；
 * 6. 纯命令只读安全（裸 /ponytail 无副作用）。
 */
export declare function createTurnCoordinator(env: TurnCoordinatorEnv): TurnCoordinator;
//# sourceMappingURL=ponytail-commands.d.ts.map