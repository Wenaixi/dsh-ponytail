import type { PonytailState } from './ponytail-state.js';
export interface ClipShape {
    /** 形如「竖线 **lite** 竖线 …」的表格行数量 */
    tableRows: number;
    /** 形如「- lite: "…"」的示例行数量 */
    exampleRows: number;
    /** 被裁剪逻辑真正识别的档位标记总数；为 0 说明三档会注入同一份全文 */
    labelled: number;
}
/**
 * 裁剪形态自检（纯函数，供门禁断言使用）。
 *
 * 裁剪逻辑依赖两处行形态约定：表格行「| **lite** | …」与示例行「- lite: "…"」。
 * 上游一旦换写法，filter 会静默变成「三档同一份全文」——功能不坏，但缓存与成本优势消失。
 * 把这件事显式化，由 behavior 测试断言 labelled 不为 0；形态漂移时立刻变红。
 */
export declare function detectClipShape(body: string): ClipShape;
/** 表格行形态：| **lite** | … ；返回该行声明的档位是否合法 */
export declare function isModeTableRow(line: string): boolean;
/** 示例行形态：- lite: "…" 或 - lite：「…」；返回该行声明的档位是否合法 */
export declare function isModeExampleRow(line: string): boolean;
export declare function filterSkillBodyForMode(body: string, mode: string): string;
export declare function getFallbackInstructions(mode: string): string;
export declare function getMainSkillPath(skillDir: string): string;
/**
 * 渲染当前等级的 always-on 指令文本（参考上游 getPonytailInstructions 语义）。
 * 深模块：路径解析、review 短路、读盘、按等级裁剪、失败回退全部内聚于此。
 * 无 ctx、无状态、自身绝不抛（读盘失败回退内置文本），满足 systemPrompt section
 * 的同步 text 契约。skillDir 显式传入：上游硬编码包内路径，DSH 允许 config.skillDir 覆盖。
 */
export declare function render(skillDir: string, mode: string): string;
/**
 * SystemPrompt section 的唯一高阶深模块出口：
 * 封装从状态外部纠偏（syncFromFile）、激活与关闭态守卫（off/null 返回空串）、
 * 到按需直读模板（ADR-0003）与保底降级渲染的完整链路。
 */
export declare function renderPromptSection(skillDir: string, state: PonytailState, context?: unknown): string;
/**
 * 对齐官方 @deepseek-ai/dsh-tool-skill 的 renderCatalogUpdate 范式：
 * 当会话内命令切档或全局配置变更导致旧会话跟随更新时，绝不修改顶层 SystemPrompt 前缀（100% 保护历史缓存），
 * 而是生成带有 <system-reminder> 的增量系统提醒，在当前轮次末尾追加，大模型当轮以最高注意力即时生效。
 */
export declare function renderModeUpdate(newMode: string | null, previousMode?: string | null, skillDir?: string): string;
//# sourceMappingURL=ponytail-instructions.d.ts.map