/**
 * ponytail-remote — 只读推导值的官方跨端通道
 *
 * 迁移到官方配置组合后，可持久化字段（defaultMode、disabledSkills、skillDescriptionLang）由
 * Cordis Config 的 volatile 字段承载，官方表单负责读写；但「优先级诊断链」与「当前生效等级」
 * 是**运行时推导值**，不是配置——它们由环境变量、profile 补丁与内置兜底三层按优先级合并得出，
 * 写进配置层等于让缓存永久盖住真值（env 只有进程重启才变，落盘反而会遮蔽新值）。
 *
 * 因此这两个值走 DSH 官方的 Typert 通道下发，而不是自制 HTTP：
 * - 宿主导出 `TypertRemoteService` 子类，命名空间 `ponytail`；
 * - 网关按服务上的 `typertRemote` 绑定自动发现端点（dsh-api-gateway/lib/index.js:706-719），
 *   无需在任何注册表里登记；
 * - 浏览器侧以 `ctx.remote.ponytail.snapshot()` 调用，走已有的 RPC 载体。
 *
 * 技能描述的语言也在这个通道上：模型目录与配置面板消费的是同一个字符串，
 * 由配置决定下哪一套，缓存的构建期常量会让切换停在旧语言。
 */
var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { readSkillMeta as loadSkillMeta, readSkillDescriptions as loadSkillDescriptions, } from './ponytail-skills.js';
/**
 * 从包内描述文件读取技能元数据；文件不可读或缺项时回退短描述。
 * 委托至领域深模块 ponytail-skills 统一实现，遵守单一真源。
 * readDescriptions 是测试注入点，生产调用不传。
 */
export function readSkillMeta(lang, readDescriptions) {
    return loadSkillMeta(lang, readDescriptions);
}
/**
 * 读 skills/descriptions.<lang>.json；不可读返回 null 由调用方回退。
 * 委托至领域深模块 ponytail-skills 统一实现。
 */
export function readSkillDescriptions(lang) {
    return loadSkillDescriptions(lang);
}
/**
 * 远程服务：只暴露 snapshot 一个只读端点。
 *
 * 写操作一律不在这里——它们走 settings（官方配置通道），由宿主负责校验、
 * revision 冲突检测与 loader 的 volatile 热提交。这里多开一个写端点等于绕过那套保护。
 *
 * `@Remote('snapshot')` 用字符串形式：仓库 tsconfig 的 experimentalDecorators 为 false
 * （标准装饰器），零参 `@Remote()` 在该语义下拿不到 class context，TS 会报 TS2554/TS1241。
 */
let PonytailRemote = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _snapshot_decorators;
    let _sessionMode_decorators;
    let _setSessionMode_decorators;
    return class PonytailRemote extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _snapshot_decorators = [Remote('snapshot')];
            _sessionMode_decorators = [Remote('sessionMode')];
            _setSessionMode_decorators = [Remote('setSessionMode')];
            __esDecorate(this, null, _snapshot_decorators, { kind: "method", name: "snapshot", static: false, private: false, access: { has: obj => "snapshot" in obj, get: obj => obj.snapshot }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _sessionMode_decorators, { kind: "method", name: "sessionMode", static: false, private: false, access: { has: obj => "sessionMode" in obj, get: obj => obj.sessionMode }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setSessionMode_decorators, { kind: "method", name: "setSessionMode", static: false, private: false, access: { has: obj => "setSessionMode" in obj, get: obj => obj.setSessionMode }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        deps = __runInitializers(this, _instanceExtraInitializers);
        constructor(ctx, deps) {
            super(ctx, 'ponytailRemote', { namespace: 'ponytail' });
            this.deps = deps;
        }
        snapshot() {
            return this.deps.snapshot();
        }
        sessionMode(sessionId) {
            return this.deps.sessionMode(sessionId);
        }
        setSessionMode(sessionId, mode) {
            return this.deps.setSessionMode(sessionId, mode);
        }
    };
})();
export { PonytailRemote };
//# sourceMappingURL=ponytail-remote.js.map