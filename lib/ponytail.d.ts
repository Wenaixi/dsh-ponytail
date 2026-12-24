/**
 * dsh-ponytail — 面向 DSH 的 Ponytail 适配实现（上游参考版本记录于 CLAUDE.md 的「项目与版本」段）
 *
 * 能力全集：
 * - always-on 梯子注入（systemPrompt section，随 mode 动态裁剪）
 * - 7 个 skill：ponytail / ponytail-review / ponytail-audit / ponytail-debt / ponytail-gain / ponytail-help / ponytail-task-to-pr
 * - 对应 DSH 生命周期接线：activate / mode-tracker / subagent / config / instructions / runtime
 * - 不注册任何 tool，全部能力经 Skill 暴露
 */
import type { Context } from '@deepseek-ai/cordis';
import Schema from '@deepseek-ai/schemastery';
import { type PonytailConfig } from './ponytail-config.js';
import { type ConfigWriteOp } from './ponytail-settings.js';
export type Config = PonytailConfig;
export declare const Config: Schema<Schemastery.ObjectS<NoInfer<{
    providerName: Schema<any, any, "defined">;
    skillDir: Schema<any, any, "plain">;
    defaultMode: Schema<any, any, "volatile">;
    disabledSkills: Schema<any, any, "volatile">;
    skillDescriptionLang: Schema<any, any, "volatile">;
}>>, Schemastery.ObjectT<NoInfer<{
    providerName: Schema<any, any, "defined">;
    skillDir: Schema<any, any, "plain">;
    defaultMode: Schema<any, any, "volatile">;
    disabledSkills: Schema<any, any, "volatile">;
    skillDescriptionLang: Schema<any, any, "volatile">;
}>>, "plain">;
export declare const name = "ponytail";
export declare const inject: readonly ["skills", "systemPrompt"];
/**
 * 被拒写入是否需要重定跟随型会话的注入基线（ADR-0012）。
 *
 * 只有 unset（恢复默认）才允许重定基线：补丁层被撤回不是会话内切档，
 * 跟随型会话的注入基线必须回落到链上有效档（S2-3）。set 被拒只是这一次
 * 写入没落地，会话基线仍应锁定原值，否则一次失败的写入就会击穿前缀缓存。
 */
export declare function rebaseBaselineOnWriteReject(ops: readonly ConfigWriteOp[]): boolean;
export declare function apply(ctx: Context, config?: Config): void;
declare const _default: {
    name: string;
    inject: readonly ["skills", "systemPrompt"];
    Config: Schema<Schemastery.ObjectS<NoInfer<{
        providerName: Schema<any, any, "defined">;
        skillDir: Schema<any, any, "plain">;
        defaultMode: Schema<any, any, "volatile">;
        disabledSkills: Schema<any, any, "volatile">;
        skillDescriptionLang: Schema<any, any, "volatile">;
    }>>, Schemastery.ObjectT<NoInfer<{
        providerName: Schema<any, any, "defined">;
        skillDir: Schema<any, any, "plain">;
        defaultMode: Schema<any, any, "volatile">;
        disabledSkills: Schema<any, any, "volatile">;
        skillDescriptionLang: Schema<any, any, "volatile">;
    }>>, "plain">;
    apply: typeof apply;
};
export default _default;
//# sourceMappingURL=ponytail.d.ts.map