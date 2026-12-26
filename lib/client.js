window.__ModuleLoader__.load({
  id: "@wenaixi/dsh-ponytail",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    let React = require("react");
    let P = require("@deepseek-ai/dsh-client-ui-primitives");
    let e = React.createElement;

    // 官方 locale 接入：注册 ponytail 命名空间双语字典（真源 locale/*.json，构建期内嵌）
    // 技能描述不翻译（用户边界）：由 configForms 快照与快照通道下发，字典不含技能描述键
    var NS = "ponytail";
    var ZH = {"button.reset":"恢复默认配置","chain.hit":"生效中","chain.shadowed":"被覆盖","chain.unset":"未设置","chain.valueUnset":"(未设置)","confirm.reset":"确定恢复默认配置吗？等级回到部署默认（{level}），并重新启用全部 7 个技能。","confirm.resetLocked":"确定恢复默认配置吗？将清除 profile 补丁里的运行等级与技能开关，并重新启用全部 7 个技能。技能描述语言偏好会保留。运行等级由环境变量决定，不会因此改变。","dock.action.audit":"审计","dock.action.board":"看板","dock.action.compact":"压缩","dock.action.copy":"复制","dock.action.details":"详情","dock.action.review":"审查","dock.actionsGroup":"Ponytail 快捷操作","dock.agentTime":"Agent 用时","dock.avgTurn":"均 {time} / 轮","dock.clearDraft":"请先发送或清空草稿与附件，再用快捷操作","dock.compactTests":"✓ {n} 项测试","dock.compactTestsFailed":"✗ {n} 项失败","dock.compactTitle":"收紧为紧凑视图","dock.copied":"已复制最后一条回复","dock.copyFailed":"复制最后一条回复失败","dock.copyTitle":"复制最后一条回复","dock.cost":"费用","dock.costAvg":"均 {avg} / 轮","dock.costLastAvg":"上次 {last} · 均 {avg}","dock.detailsTitle":"展开完整详情与档位切换","dock.label":"Ponytail","dock.lastCost":"上次 {last}","dock.mode.full":"标准","dock.mode.lite":"轻量","dock.mode.off":"关闭","dock.mode.ultra":"激进","dock.modeFailed":"切换会话等级失败","dock.modeGroup":"当前会话的 Ponytail 等级","dock.modeTitle":"为当前会话运行 /ponytail {mode}","dock.modeUnavailable":"当前无法切换会话等级","dock.noTurns":"暂无轮次","dock.nothingToCopy":"暂无可复制的回复","dock.oneTurn":"1 轮","dock.runCommand":"运行 {command}","dock.tests":"测试","dock.testsAfterChange":"最近改动后","dock.testsFailed":"{n} 项失败","dock.testsPassed":"{n} 项通过","dock.testsStale":"改动后待重跑","dock.tokens":"Token","dock.turns":"{n} 轮","dock.wait":"当前回合结束后再使用快捷操作","error.rejected":"本部署没有接受这次修改，已恢复为当前生效值。","lang.auto":"跟随宿主（自动）","lang.baseHint":"当前使用部署默认（{lang}）","lang.changed":"技能描述语言已切为「{name}」","lang.en":"English","lang.followHost":"已切为跟随宿主语言","lang.note":"仅控制输入「/」唤出时展示的技能介绍（用户与模型可见）以及本设置卡里的技能描述，技能正文保持英文原版。","lang.title":"技能介绍语言（「/」唤出菜单、模型及本设置卡可见）","lang.unsetHint":"未配置：当前跟随宿主语言（{lang}），可在上方显式切换。仅控制「/」唤出时展示的技能介绍（用户与模型可见）以及本设置卡里的技能描述，技能正文保持英文原版。","lang.unsetHintUnknown":"未配置：当前跟随宿主界面语言，可在上方显式切换。仅控制「/」唤出时展示的技能介绍（用户与模型可见）以及本设置卡里的技能描述，技能正文保持英文原版。","lang.zh":"中文","level.env":"环境变量","level.fallback":"内置兜底","level.patch":"Profile 补丁","location.env":"PONYTAIL_DEFAULT_MODE","location.fallback":"代码常量","location.patch":"cordis.patch.yml","meta":{"title":"懒人模式","description":"DietrichGebert/ponytail 懒人 senior 模式移植，7 个技能描述双语自由切换，各个技能自由开关，零 tool 注册，全场景零缓存破坏。"},"mode.full":"标准","mode.hint":"控制梯子提示词的注入强度，改动即时生效并写入配置文件，对所有会话生效。","mode.invalidHint":"补丁值无效，已忽略","mode.lite":"轻量","mode.lockedHint":"当前有更高优先级的配置在生效，此处的修改不会改变实际运行等级。","mode.off":"关闭","mode.title":"运行强度等级","mode.ultra":"激进","mode.unset":"未设置","mode.unsetHint":"本 profile 未显式配置运行等级；点上方任一档位即写入补丁。","panel.title":"懒人模式配置","priority.intro":"运行等级按下列顺序取第一个有效值；被更高优先级压制的项，在界面上修改不会生效。当前生效：","priority.retry":"重试","priority.title":"配置优先级","priority.unavailable":"诊断信息不可用，请确认宿主版本已包含优先级诊断接口。","priority.unavailableTransient":"诊断信息暂时读取失败，可重试。","problem.env":"值无效，已忽略","problem.patch":"值无效，已忽略","skills.enabledToast":"技能 {name} 已启用","skills.hiddenToast":"技能 {name} 已隐藏","skills.hint":"关闭后该技能不会出现在斜杠菜单，也不会被模型加载。关闭主技能 ponytail 会同时停掉整个梯子注入与档位提醒。","skills.title":"原生技能开关","skills.toggleOn":"启用 {name}","state.loading":"读取中…","state.readOnly":"本部署的设置为只读。","state.saved":"设置已保存","state.saving":"保存中…","state.unavailable":"设置状态暂不可用（未能读取当前配置）","toast.modeChanged":"运行等级已切为「{name}」","toast.resetDone":"已恢复默认配置"};
    var EN = {"button.reset":"Restore defaults","chain.hit":"In effect","chain.shadowed":"Shadowed","chain.unset":"Unset","chain.valueUnset":"(unset)","confirm.reset":"Restore default config? Level returns to the deployment default ({level}) and all 7 skills are re-enabled.","confirm.resetLocked":"Restore default config? This clears the intensity level and skill toggles from the profile patch and re-enables all 7 skills. Your skill description language preference is kept. The runtime level is decided by the environment variable and will not change.","dock.action.audit":"Audit","dock.action.board":"Board","dock.action.compact":"Compact","dock.action.copy":"Copy","dock.action.details":"Details","dock.action.review":"Review","dock.actionsGroup":"Ponytail quick actions","dock.agentTime":"agent time","dock.avgTurn":"ø {time} / turn","dock.clearDraft":"Send or clear your draft and attachments before running a quick action","dock.compactTests":"✓ {n} tests","dock.compactTestsFailed":"✗ {n} failed","dock.compactTitle":"Compact the view","dock.copied":"Copied the last reply","dock.copyFailed":"Couldn't copy the last reply","dock.copyTitle":"Copy the last reply","dock.cost":"cost","dock.costAvg":"ø {avg} / turn","dock.costLastAvg":"last {last} · ø {avg}","dock.detailsTitle":"Show full details and mode switches","dock.label":"Ponytail","dock.lastCost":"last {last}","dock.mode.full":"full","dock.mode.lite":"lite","dock.mode.off":"off","dock.mode.ultra":"ultra","dock.modeFailed":"Couldn't switch the session level","dock.modeGroup":"Ponytail level for this session","dock.modeTitle":"Run /ponytail {mode} for this session","dock.modeUnavailable":"Session level switching is unavailable","dock.noTurns":"no turns yet","dock.nothingToCopy":"Nothing to copy yet","dock.oneTurn":"1 turn","dock.runCommand":"Run {command}","dock.tests":"tests","dock.testsAfterChange":"after last change","dock.testsFailed":"{n} failed","dock.testsPassed":"{n} passed","dock.testsStale":"rerun after changes","dock.tokens":"tokens","dock.turns":"{n} turns","dock.wait":"Wait for the current turn to finish before running a quick action","error.rejected":"The change was not accepted; the form now shows the currently effective value.","lang.auto":"Follow host (auto)","lang.baseHint":"Using the deployment default ({lang})","lang.changed":"Skill description language switched to {name}","lang.en":"English","lang.followHost":"Now following the host language","lang.note":"Controls skill descriptions in the '/' slash menu, to the model, and in this settings card; skill bodies stay the English originals.","lang.title":"Skill introduction language ('/' slash menu, model & this settings card)","lang.unsetHint":"Not set: follows the host language ({lang}); switch explicitly above. Controls skill descriptions in '/' slash menu, to the model, and in this settings card; skill bodies stay the English originals.","lang.unsetHintUnknown":"Not set: follows the host interface language; switch explicitly above. Controls skill descriptions in '/' slash menu, to the model, and in this settings card; skill bodies stay the English originals.","lang.zh":"中文","level.env":"Environment variable","level.fallback":"Built-in fallback","level.patch":"Profile patch","location.env":"PONYTAIL_DEFAULT_MODE","location.fallback":"Code constant","location.patch":"cordis.patch.yml","meta":{"title":"Lazy Senior Dev Mode","description":"DietrichGebert/ponytail lazy senior mode port, 7 skills with bilingual descriptions & per-skill toggles, zero tools, zero-cache-miss."},"mode.full":"Standard","mode.hint":"Controls how strongly the ladder prompt is injected. Changes apply immediately and are written to the config file for all sessions.","mode.invalidHint":"Invalid value in the patch, ignored","mode.lite":"Lite","mode.lockedHint":"A higher-priority configuration is in effect; changes here will not affect the actual runtime level.","mode.off":"Off","mode.title":"Intensity Level","mode.ultra":"Ultra","mode.unset":"Unset","mode.unsetHint":"This profile has no explicit intensity level; picking a level above writes it to the patch.","panel.title":"Lazy Senior Dev Mode settings","priority.intro":"The runtime level takes the first valid value in the following order; items shadowed by a higher-priority source cannot be changed from the UI. Current: ","priority.retry":"Retry","priority.title":"Config Priority","priority.unavailable":"Diagnostics unavailable. Please confirm the host version ships the priority diagnostics endpoint.","priority.unavailableTransient":"Diagnostics could not be read right now; you can retry.","problem.env":"Invalid value, ignored","problem.patch":"Invalid value, ignored","skills.enabledToast":"Skill {name} enabled","skills.hiddenToast":"Skill {name} hidden","skills.hint":"Disabled skills disappear from the slash menu and are not loaded by the model. Disabling the main ponytail skill also turns off ladder injection and mode reminders.","skills.title":"Native Skills","skills.toggleOn":"Enable {name}","state.loading":"Loading…","state.readOnly":"This deployment stores settings read-only.","state.saved":"Settings saved","state.saving":"Saving…","state.unavailable":"Settings status unavailable (could not read the current config)","toast.modeChanged":"Level switched to {name}","toast.resetDone":"Defaults restored"};
    // t 在 apply 时经 ctx.locale.bind 赋值；组件读取 factory 级变量（不接收 ctx，铁律）
    var t = function (key, params) {
      var s = ZH[key];
      if (typeof s === "string" && params) {
        return s.replace(/{([^}]+)}/g, function (_, n) { return params[n] != null ? String(params[n]) : ""; });
      }
      return typeof s === "string" ? s : key;
    };

    // Composer dock strip: Session mode + quick actions + Session readings.
// Inlined into the generated lib/client.js factory by scripts/build-client.mjs.
function createPonytailDock(React, e, getT, DOCK_CSS) {
  const MODES = [
    { id: "off", key: "dock.mode.off" },
    { id: "lite", key: "dock.mode.lite" },
    { id: "full", key: "dock.mode.full" },
    { id: "ultra", key: "dock.mode.ultra" },
  ];
  const COMMANDS = [
    { id: "review", key: "dock.action.review", command: "/ponytail-review" },
    { id: "audit", key: "dock.action.audit", command: "/ponytail-audit" },
    { id: "board", key: "dock.action.board", command: "/ponytail-gain" },
  ];
  const HISTORY_LIMIT = 24;
  const EMPTY_LIST = [];

  function number(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  }

  function normalizeMode(mode) {
    return MODES.some(function (item) { return item.id === mode; }) ? mode : null;
  }

  function compactTokens(value) {
    const n = number(value);
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
    if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k";
    return String(Math.round(n));
  }

  function compactDuration(ms) {
    const totalSeconds = Math.max(0, Math.round(number(ms) / 1000));
    if (totalSeconds < 60) return totalSeconds + "s";
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (minutes < 60) return minutes + "m " + (seconds < 10 ? "0" : "") + seconds + "s";
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return hours + "h " + (rest < 10 ? "0" : "") + rest + "m";
  }

  function compactCost(value) {
    const n = Math.max(0, number(value));
    return "$" + (n >= 100 ? n.toFixed(0) : n.toFixed(2));
  }

  // Published standard rates in USD per 1M tokens; the primary pricing path
  // for every provider. A provider-native per-turn cost projection is only a
  // last resort for models missing from these tables. Peak/off-peak variants
  // use their standard base rate.
  const DEEPSEEK_DIRECT_RATES = {
    "deepseek-flash": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "deepseek-v4.1-flash": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "deepseek-v4-flash": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "deepseek-chat": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "deepseek-v4-pro": { input: 0.66, cacheRead: 0.022, output: 1.98 },
    "deepseek-reasoner": { input: 0.66, cacheRead: 0.022, output: 1.98 },
  };
  const OPENCODE_GO_RATES = {
    "deepseek-v4.1-flash": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "deepseek-v4-pro": { input: 0.66, cacheRead: 0.022, output: 1.98 },
    "deepseek-v4-flash": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "deepseek-v4-flash-vision-exp": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "glm-5.3": { input: 1.4, cacheRead: 0.26, output: 4.4 },
    "glm-5.3-flash": { input: 0.15, cacheRead: 0.03, output: 0.5 },
    "glm-5.4": { input: 1.4, cacheRead: 0.26, output: 4.4 },
    "kimi-k3": { input: 3.0, cacheRead: 0.3, output: 15.0 },
    "kimi-k2.7-code": { input: 0.95, cacheRead: 0.19, output: 4.0 },
    "minimax-m3": { input: 0.3, cacheRead: 0.06, output: 1.2 },
    "minimax-m4": { input: 0.8, cacheRead: 0.05, output: 3.1 },
    "gemini-4-argon": { input: 4.0, cacheRead: 0.2, output: 20.0 },
    "gemini-4-argon-contributor": { input: 4.0, cacheRead: 0.2, output: 20.0 },
    "qwen3.8-max": { input: 2.0, cacheRead: 0.25, cacheWrite: 2.5, output: 6.0 },
    "qwen3.8-flash": { input: 0.15, cacheRead: 0.016, cacheWrite: 0.2, output: 0.47 },
    "hy4": { input: 0.834, cacheRead: 0.042, output: 2.501 },
    "hy4-flash": { input: 0.07, cacheRead: 0.003, output: 0.281 },
  };
  const OPENCODE_ZEN_RATES = {
    "deepseek-v4.1-flash": { input: 0.12, cacheRead: 0.0024, output: 0.48 },
    "deepseek-v4-pro": { input: 1.74, cacheRead: 0.145, output: 3.48 },
    "deepseek-v4-flash": { input: 0.14, cacheRead: 0.028, output: 0.28 },
    "deepseek-v4-flash-vision-exp": { input: 0.14, cacheRead: 0.028, output: 0.28 },
    "glm-5.3": { input: 0.56, cacheRead: 0.104, output: 1.76 },
    "glm-5.3-flash": { input: 0.15, cacheRead: 0.03, output: 0.5 },
    "kimi-k3": { input: 3.0, cacheRead: 0.3, output: 15.0 },
    "minimax-m3": { input: 0.3, cacheRead: 0.06, output: 1.2 },
    "claude-sonnet-5-5": { input: 2.0, cacheRead: 0.1, cacheWrite: 2.5, output: 10.0 },
  };
  const COMMANDCODE_RATES = {
    "deepseek-v4-flash": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "deepseek-v4-flash-fast": { input: 0.28, cacheRead: 0.07, output: 0.56 },
    "deepseek-v4-flash-vision-exp": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "deepseek-v4-pro": { input: 0.66, cacheRead: 0.022, output: 1.98 },
    "deepseek-v4.1-flash": { input: 0.15, cacheRead: 0.003, output: 0.6 },
    "deepseek-v4.1-flash-fast": { input: 0.16, cacheRead: 0.016, output: 0.58 },
    "deepseek-v4.1-flash-ultrafast": { input: 2.4, cacheRead: 0.048, output: 9.6 },
  };
  const FALLBACK_RATE_TABLES = {
    "deepseek-official": DEEPSEEK_DIRECT_RATES,
    "deepseek-account": DEEPSEEK_DIRECT_RATES,
    "deepseek": DEEPSEEK_DIRECT_RATES,
    "opencode-go": OPENCODE_GO_RATES,
    "opencode-zen": OPENCODE_ZEN_RATES,
    "commandcode": COMMANDCODE_RATES,
  };

  function normalizedModelId(model) {
    const lower = String(model || "").trim().toLowerCase();
    const bare = lower.includes("/") ? lower.slice(lower.lastIndexOf("/") + 1) : lower;
    return bare.replace(/:.*$/, "");
  }

  function fallbackRateFor(selection) {
    if (!selection || typeof selection !== "object") return null;
    const provider = String(selection.provider || "").trim().toLowerCase();
    if (!provider) return null;
    let table = FALLBACK_RATE_TABLES[provider];
    if (!table && provider.includes("deepseek")) table = DEEPSEEK_DIRECT_RATES;
    else if (!table && provider.includes("opencode-zen")) table = OPENCODE_ZEN_RATES;
    else if (!table && provider.includes("opencode")) table = OPENCODE_GO_RATES;
    else if (!table && provider.includes("commandcode")) table = COMMANDCODE_RATES;
    if (!table) return null;
    const model = normalizedModelId(selection.model);
    return table[model] || (provider.includes("opencode") && !provider.includes("go") ? OPENCODE_GO_RATES[model] : null) || null;
  }

  function priceUsageTokens(tokens, rate) {
    const uncached = number(tokens && tokens.uncachedInputTokens);
    const cacheRead = number(tokens && tokens.cacheReadTokens);
    const cacheWrite = number(tokens && tokens.cacheWriteTokens);
    const output = number(tokens && tokens.outputTokens);
    const writeRate = typeof rate.cacheWrite === "number" ? rate.cacheWrite : rate.input;
    return (uncached * rate.input + cacheRead * rate.cacheRead + cacheWrite * writeRate + output * rate.output) / 1000000;
  }

  function collectAssistantTurnCosts(nodes, rate) {
    const byTurn = new Map();
    if (!Array.isArray(nodes)) return [];
    for (const node of nodes) {
      if (!node || node.kind !== "assistant" || !node.usage || typeof node.usage !== "object") continue;
      if (typeof node.turn !== "number" || !Number.isFinite(node.turn)) continue;
      const usage = node.usage;
      const row = byTurn.get(node.turn) || { uncachedInputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };
      row.uncachedInputTokens += number(usage.inputTokens !== undefined ? usage.inputTokens : usage.uncachedInputTokens);
      row.cacheReadTokens += number(usage.cacheReadTokens);
      row.cacheWriteTokens += number(usage.cacheWriteTokens);
      row.outputTokens += number(usage.outputTokens);
      byTurn.set(node.turn, row);
    }
    return Array.from(byTurn.keys()).sort(function (a, b) { return a - b; }).map(function (turn) {
      return { turn: turn, amount: priceUsageTokens(byTurn.get(turn), rate) };
    });
  }

  const ANSI_PATTERN = /\u001b\[[0-?]*[ -/]*[@-~]/g;
  const TEST_COMMAND = /(?:^|[\s;&|])(?:(?:pnpm|npm|yarn|bun|npx)\s+(?:run\s+)?(?:test|tests|verify|spec|check)\b|\b(?:vitest|jest|pytest|mocha|ava|tap)\b|(?:cargo|go|dotnet|mvn|gradle|make)\s+(?:test|verify|check)\b|node\s+--test\b|node\s+\S*(?:test|spec)\S*)/i;
  const CHANGE_TOOLS = new Set(["apply_patch", "write", "edit", "delete", "move", "create_file", "str_replace_editor"]);
  const SHELL_TOOLS = new Set(["bash", "shell", "exec", "run_command", "terminal"]);

  function testCounts(line) {
    const passed = /\b(\d+)\s+(?:passed|passing)\b/.exec(line);
    const failed = /\b(\d+)\s+(?:failed|failing)\b/.exec(line);
    return [passed ? Number(passed[1]) : 0, failed ? Number(failed[1]) : 0, passed !== null || failed !== null];
  }

  function parseTestSummary(text) {
    const clean = String(text || "").replace(ANSI_PATTERN, "");
    const nodeLines = clean.match(/^[ \t]*(?:ℹ|#)[ \t]+(?:pass|fail)[ \t]+\d+\b/gm) || [];
    if (nodeLines.length > 0) {
      let passed = 0;
      let failed = 0;
      for (const line of nodeLines) {
        const match = /(pass|fail)[ \t]+(\d+)\b/.exec(line);
        if (match[1] === "pass") passed += Number(match[2]);
        else failed += Number(match[2]);
      }
      return { passed: passed, failed: failed };
    }

    let passed = 0;
    let failed = 0;
    let found = false;
    const testLines = clean.match(/^[ \t]*Tests?:?[ \t]+(.+)$/gm) || [];
    for (const line of testLines) {
      const counts = testCounts(line);
      if (counts[2]) {
        passed += counts[0];
        failed += counts[1];
        found = true;
      }
    }
    if (found) return { passed: passed, failed: failed };

    const cargoLines = clean.match(/test result: (?:ok|FAILED)\.\s+\d+ passed;\s+\d+ failed/g) || [];
    for (const line of cargoLines) {
      const match = /test result: (?:ok|FAILED)\.\s+(\d+) passed;\s+(\d+) failed/.exec(line);
      passed += Number(match[1]);
      failed += Number(match[2]);
      found = true;
    }
    if (found) return { passed: passed, failed: failed };

    const pytestLines = clean.match(/^=+ .* in [\d.]+s =+$/gm) || [];
    for (const line of pytestLines) {
      const counts = testCounts(line);
      if (counts[2]) {
        passed += counts[0];
        failed += counts[1];
        found = true;
      }
    }
    if (found) return { passed: passed, failed: failed };

    const dotnet = /(?:Passed|Failed)!\s+-\s+Failed:\s+(\d+),\s+Passed:\s+(\d+)/.exec(clean);
    if (dotnet) return { passed: Number(dotnet[2]), failed: Number(dotnet[1]) };

    const goPassed = clean.match(/^--- PASS: /gm);
    const goFailed = clean.match(/^--- FAIL: /gm);
    if (goPassed || goFailed) return { passed: goPassed ? goPassed.length : 0, failed: goFailed ? goFailed.length : 0 };

    for (const match of clean.matchAll(/^[ \t]*(\d+)\s+(passing|failing)\b/gm)) {
      if (match[2] === "passing") passed += Number(match[1]);
      else failed += Number(match[1]);
      found = true;
    }
    return found ? { passed: passed, failed: failed } : null;
  }

  function parseExitCode(text) {
    const matches = String(text || "").match(/\[exit code:\s*(\d+)\]/gi);
    return matches ? Number(matches[matches.length - 1].replace(/\D/g, "")) : null;
  }

  function parseToolCommand(root) {
    const raw = root && root.call && typeof root.call.argsRaw === "string" ? root.call.argsRaw : "";
    if (!raw) return "";
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const key of ["command", "cmd", "script", "code"]) {
          if (typeof parsed[key] === "string") return parsed[key];
        }
      }
    } catch {
      return raw;
    }
    return "";
  }

  function toolResultText(root) {
    if (!root || !Array.isArray(root.content)) return "";
    const parts = [];
    for (const block of root.content) {
      if (block && typeof block.text === "string") parts.push(block.text);
    }
    return parts.join("\n");
  }

  function collectTestStats(nodes) {
    let latest = null;
    let lastChangeSeq = -1;

    function visit(block) {
      if (!block || typeof block !== "object") return;
      if (block.kind === "tool-result") {
        const seq = number(block.seq);
        const name = String(block.name || (block.call && block.call.name) || "");
        if (CHANGE_TOOLS.has(name)) lastChangeSeq = Math.max(lastChangeSeq, seq);
        if (SHELL_TOOLS.has(name)) {
          const command = parseToolCommand(block);
          if (TEST_COMMAND.test(command)) {
            const output = toolResultText(block);
            const summary = parseTestSummary(output);
            const exit = parseExitCode(output);
            if (summary !== null || (exit !== null && exit !== 0)) {
              const failed = Math.max(summary ? summary.failed : 0, exit !== null && exit !== 0 ? 1 : 0);
              const passed = summary ? summary.passed : 0;
              if (latest === null || seq >= latest.seq) latest = { seq: seq, passed: passed, failed: failed };
            }
          }
        }
        if (Array.isArray(block.subCalls)) {
          for (const child of block.subCalls) visit(child);
        }
      }
    }

    if (Array.isArray(nodes)) {
      for (const node of nodes) {
        if (node && node.kind === "tool-call" && node.data && node.data.root) visit(node.data.root);
      }
    }
    if (latest === null) return { state: "none", passed: 0, failed: 0, stale: false };
    return {
      state: latest.failed > 0 ? "fail" : "pass",
      passed: latest.passed,
      failed: latest.failed,
      stale: lastChangeSeq > latest.seq,
    };
  }

  function lastAssistantText(nodes) {
    if (!Array.isArray(nodes)) return "";
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      const node = nodes[i];
      if (!node || node.kind !== "assistant" || !Array.isArray(node.blocks)) continue;
      const parts = [];
      for (const block of node.blocks) {
        if (block && block.kind === "text" && typeof block.text === "string" && block.text.trim() !== "") {
          parts.push(block.text);
        }
      }
      if (parts.length > 0) return parts.join("\n\n");
    }
    return "";
  }

  function Sparkline(props) {
    const values = Array.isArray(props.values) ? props.values : EMPTY_LIST;
    if (values.length === 0) {
      return e("div", { className: "pt-dock-spark is-empty", "aria-hidden": "true" },
        e("span", { className: "pt-dock-spark-idle" }));
    }
    let max = 1e-9;
    for (const value of values) {
      if (number(value) > max) max = value;
    }
    return e("div", { className: "pt-dock-spark", "aria-hidden": "true" },
      values.map(function (value, index) {
        const ratio = Math.max(0, Math.min(1, number(value) / max));
        return e("span", {
          key: index,
          className: index === values.length - 1 ? "is-last" : undefined,
          style: { height: (4 + ratio * 30).toFixed(1) + "px" },
        });
      }));
  }

  return function PonytailDock(props) {
    const T = getT();
    const { useState, useEffect, useMemo, useRef } = React;
    const sessionId = props.sessionId;
    const input = props.input || {};
    const session = props.session || {};
    const inputActions = props.inputActions;

    const stats = props.useProjection("sessionStats") || null;
    const usage = props.useProjection("tokenUsage") || null;
    const turnCosts = props.useProjection("commandCodeTurnCost") || null;
    const modelSelection = props.useProjection("modelSelection") || null;
    const nodes = props.useChat(function (snapshot) {
      return snapshot && snapshot.legacy && snapshot.legacy.nodes ? snapshot.legacy.nodes : EMPTY_LIST;
    }) || EMPTY_LIST;
    const running = typeof props.useSession === "function"
      ? props.useSession(function (snapshot) { return snapshot && snapshot.running === true; })
      : session.running === true;

    const [mode, setMode] = useState(null);
    const [modeError, setModeError] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const [compactView, setCompactView] = useState(true);
    const modeGen = useRef(0);
    const loadGen = useRef(0);
    const modeSession = useRef(null);

    const turns = stats && Number.isFinite(stats.turns) ? Math.max(0, Math.round(stats.turns)) : 0;
    const agentMs = stats ? Math.max(0, number(stats.llmMs) + number(stats.toolMs)) : 0;
    const tokenTotal = usage
      ? Math.max(0, number(usage.uncachedInputTokens) + number(usage.cacheReadTokens) + number(usage.cacheWriteTokens) + number(usage.outputTokens))
      : 0;
    const nativeCostEntries = [];
    if (turnCosts && typeof turnCosts === "object" && !Array.isArray(turnCosts)) {
      for (const key of Object.keys(turnCosts)) {
        const turn = Number(key);
        const amount = turnCosts[key];
        if (Number.isFinite(turn) && typeof amount === "number" && Number.isFinite(amount) && amount >= 0) {
          nativeCostEntries.push({ turn: turn, amount: amount });
        }
      }
    }
    nativeCostEntries.sort(function (left, right) { return left.turn - right.turn; });
    const nativeTotalCost = nativeCostEntries.length > 0
      ? nativeCostEntries.reduce(function (sum, item) { return sum + item.amount; }, 0)
      : null;
    const selection = modelSelection && typeof modelSelection === "object"
      ? (modelSelection.lastUsed || modelSelection.pending)
      : null;
    const fallbackRate = fallbackRateFor(selection);
    const pricedTotalCost = usage && fallbackRate ? priceUsageTokens(usage, fallbackRate) : null;
    const usePricedCost = pricedTotalCost !== null;
    const costEntries = usePricedCost ? collectAssistantTurnCosts(nodes, fallbackRate) : nativeCostEntries;
    const totalCost = usePricedCost ? pricedTotalCost : nativeTotalCost;
    const lastCost = costEntries.length > 0 ? costEntries[costEntries.length - 1].amount : null;
    const costHistory = costEntries.slice(-HISTORY_LIMIT).map(function (item) { return item.amount; });

    const lastReply = useMemo(function () { return lastAssistantText(nodes); }, [nodes]);
    const testStats = useMemo(function () { return collectTestStats(nodes); }, [nodes]);

    function flash(message) {
      setFeedback({ text: message, token: Date.now() });
    }

    useEffect(function () {
      if (feedback === null) return undefined;
      const timer = setTimeout(function () { setFeedback(null); }, 2200);
      return function () { clearTimeout(timer); };
    }, [feedback]);

    useEffect(function () {
      const changed = modeSession.current !== sessionId;
      if (changed) {
        modeSession.current = sessionId;
        modeGen.current += 1;
        setMode(null);
        setModeError(false);
      }
      if (!sessionId || !props.remoteReady || typeof props.loadSessionMode !== "function") {
        if (changed && !props.remoteReady) setModeError(true);
        return undefined;
      }
      const token = ++loadGen.current;
      const gen = modeGen.current;
      Promise.resolve(props.loadSessionMode(sessionId)).then(function (next) {
        if (token === loadGen.current && gen === modeGen.current) {
          setMode(normalizeMode(next));
          setModeError(false);
        }
      }, function () {
        if (token === loadGen.current && gen === modeGen.current) {
          if (changed) setMode(null);
          setModeError(true);
          flash(T("dock.modeFailed"));
        }
      });
      return function () {
        if (token === loadGen.current) loadGen.current += 1;
      };
    }, [sessionId, running, turns, input.phase]);

    function chooseMode(next) {
      if (!sessionId || !inputActions || next === mode || blockedReason !== null) return;
      loadGen.current += 1;
      setModeError(false);
      runCommand("/ponytail " + next);
    }

    function runCommand(command) {
      if (!inputActions || blockedReason !== null) return;
      inputActions.setDraft(command);
      inputActions.submit();
    }

    function copyReply() {
      if (!lastReply) return;
      if (typeof navigator === "undefined" || !navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
        flash(T("dock.copyFailed"));
        return;
      }
      Promise.resolve(navigator.clipboard.writeText(lastReply)).then(function () {
        flash(T("dock.copied"));
      }, function () {
        flash(T("dock.copyFailed"));
      });
    }

    const busy = running || (input.phase !== undefined && input.phase !== "plain");
    const hasAttachments = Array.isArray(input.attachmentIds) && input.attachmentIds.length > 0;
    const hasDraft = String(input.draft || "").trim().length > 0 || hasAttachments;
    const blockedReason = busy ? T("dock.wait") : hasDraft ? T("dock.clearDraft") : null;
    const avgCost = totalCost !== null && turns > 0 ? totalCost / turns : null;
    const turnText = turns > 0 ? (turns === 1 ? T("dock.oneTurn") : T("dock.turns", { n: turns })) : T("dock.noTurns");
    const lastSpent = lastCost !== null && lastCost > 0 ? lastCost : null;
    const compactCostSub = lastSpent !== null
      ? T("dock.lastCost", { last: compactCost(lastSpent) })
      : avgCost !== null ? T("dock.costAvg", { avg: compactCost(avgCost) }) : "";
    const compactModeLabel = mode !== null ? T("dock.mode." + mode) : "…";
    let costCaption = T("dock.noTurns");
    if (avgCost !== null) {
      costCaption = lastCost !== null && lastCost > 0
        ? T("dock.costLastAvg", { last: compactCost(lastCost), avg: compactCost(avgCost) })
        : T("dock.costAvg", { avg: compactCost(avgCost) });
    }
    const timeCaption = turns > 0 ? T("dock.avgTurn", { time: compactDuration(agentMs / turns) }) : T("dock.noTurns");
    const compactTimeTitle = turns > 0 ? T("dock.agentTime") + " · " + timeCaption : T("dock.agentTime");
    const modeDisabled = !props.remoteReady || !inputActions || blockedReason !== null;
    const disabledModeTitle = !props.remoteReady || !inputActions || modeError
      ? T("dock.modeUnavailable")
      : blockedReason !== null ? blockedReason : "";
    let testValue = "";
    let testSub = "";
    let testDisplay = "pass";
    if (testStats.state === "pass") {
      testValue = T("dock.testsPassed", { n: testStats.passed });
      testSub = testStats.stale ? T("dock.testsStale") : T("dock.testsAfterChange");
      testDisplay = testStats.stale ? "stale" : "pass";
    } else if (testStats.state === "fail") {
      testValue = T("dock.testsFailed", { n: testStats.failed });
      testSub = testStats.stale ? T("dock.testsStale") : T("dock.testsAfterChange");
      testDisplay = "fail";
    }
    const compactTestValue = testStats.state === "fail"
      ? T("dock.compactTestsFailed", { n: testStats.failed })
      : T("dock.compactTests", { n: testStats.passed });
    const compactTestDisplay = testStats.state === "fail" ? "fail" : testStats.stale ? "stale" : "pass";

    const statNodes = [];
    if (totalCost !== null) {
      statNodes.push(
        e("div", { key: "cost", className: "pt-dock-stat pt-dock-cost", "data-stat": "cost" },
          e("span", { className: "pt-dock-label" }, T("dock.cost")),
          e("span", { className: "pt-dock-value" }, compactCost(totalCost)),
          e("span", { className: "pt-dock-sub", title: costCaption }, costCaption)),
        e("div", { key: "spark", className: "pt-dock-spark-wrap" }, e(Sparkline, { values: costHistory })),
        e("span", { key: "rule-1", className: "pt-dock-rule", "aria-hidden": "true" }),
      );
    }
    statNodes.push(
      e("div", { key: "tokens", className: "pt-dock-stat pt-dock-tokens", "data-stat": "tokens" },
        e("span", { className: "pt-dock-label" }, T("dock.tokens")),
        e("span", { className: "pt-dock-value" }, compactTokens(tokenTotal)),
        e("span", { className: "pt-dock-sub", title: turnText }, turnText)),
    );
    if (statNodes.length > 0) statNodes.push(e("span", { key: "rule-2", className: "pt-dock-rule", "aria-hidden": "true" }));
    statNodes.push(
      e("div", { key: "time", className: "pt-dock-stat pt-dock-time", "data-stat": "time" },
        e("span", { className: "pt-dock-label" }, T("dock.agentTime")),
        e("span", { className: "pt-dock-value" }, compactDuration(agentMs)),
        e("span", { className: "pt-dock-sub", title: timeCaption }, timeCaption)),
    );
    if (testStats.state !== "none") {
      statNodes.push(
        e("span", { key: "rule-3", className: "pt-dock-rule", "aria-hidden": "true" }),
        e("div", {
          key: "tests",
          className: "pt-dock-stat pt-dock-tests",
          "data-stat": "tests",
          "data-test-state": testStats.state,
          "data-test-stale": testStats.stale ? "true" : "false",
          "data-test-passed": String(testStats.passed),
          "data-test-failed": String(testStats.failed),
        },
          e("span", { className: "pt-dock-label" }, T("dock.tests")),
          e("span", { className: "pt-dock-value is-" + testDisplay, "data-test-value": testDisplay }, testValue),
          e("span", { className: "pt-dock-sub", title: testSub }, testSub)),
      );
    }

    const commandButtons = COMMANDS.map(function (item) {
      return e("button", {
        key: item.id,
        type: "button",
        className: "pt-dock-action",
        "data-action": item.id,
        disabled: blockedReason !== null,
        title: blockedReason !== null ? blockedReason : T("dock.runCommand", { command: item.command }),
        onClick: function () { runCommand(item.command); },
      }, T(item.key));
    });

    return e(React.Fragment, null,
      e("style", { key: "style" }, DOCK_CSS),
      e("section", {
        className: "pt-dock" + (compactView ? " is-compact" : ""),
        "data-ponytail-dock": "",
        "data-view": compactView ? "compact" : "expanded",
        "data-session-mode": mode || "",
        "aria-label": T("dock.label"),
      },
        compactView
          ? e("div", { className: "pt-dock-compact-bar" },
            e("div", { className: "pt-dock-compact-mode" },
              e("span", { className: "pt-dock-dot", "aria-hidden": "true" }),
              e("span", null, compactModeLabel)),
            e("div", { className: "pt-dock-compact-metrics" },
              totalCost !== null
                ? e(React.Fragment, { key: "cost" },
                  e("span", { className: "pt-dock-compact-cost", title: T("dock.cost") }, compactCost(totalCost)),
                  compactCostSub !== ""
                    ? e("span", { className: "pt-dock-compact-last", title: costCaption }, compactCostSub)
                    : null)
                : null,
              e("span", { key: "time", className: "pt-dock-compact-time", title: compactTimeTitle }, compactDuration(agentMs)),
              testStats.state !== "none"
                ? e("span", {
                  key: "tests",
                  className: "pt-dock-compact-turns pt-dock-compact-tests is-" + compactTestDisplay,
                  "data-compact-tests": compactTestDisplay,
                  title: testSub,
                }, compactTestValue)
                : turns > 0
                ? e("span", { key: "turns", className: "pt-dock-compact-turns", title: timeCaption }, turnText)
                : null),
            e("div", { className: "pt-dock-compact-actions", role: "group", "aria-label": T("dock.actionsGroup") },
              commandButtons,
              e("button", {
                key: "details",
                type: "button",
                className: "pt-dock-action",
                "data-action": "details",
                title: T("dock.detailsTitle"),
                onClick: function () { setCompactView(false); },
              }, T("dock.action.details"))))
          : e("div", { className: "pt-dock-top" },
            e("div", { className: "pt-dock-modes", role: "group", "aria-label": T("dock.modeGroup") },
              MODES.map(function (item) {
                const id = item.id;
                const label = T(item.key);
                return e("button", {
                  key: id,
                  type: "button",
                  className: "pt-dock-mode",
                  "data-mode": id,
                  "aria-pressed": mode === id,
                  disabled: modeDisabled,
                  title: disabledModeTitle || T("dock.modeTitle", { mode: label }),
                  onClick: function () { chooseMode(id); },
                }, label);
              })),
            e("div", { className: "pt-dock-actions", role: "group", "aria-label": T("dock.actionsGroup") },
              e("button", {
                key: "copy",
                type: "button",
                className: "pt-dock-action",
                "data-action": "copy",
                disabled: lastReply.length === 0,
                title: lastReply.length > 0 ? T("dock.copyTitle") : T("dock.nothingToCopy"),
                onClick: copyReply,
              }, T("dock.action.copy")),
              commandButtons,
              e("button", {
                key: "compact",
                type: "button",
                className: "pt-dock-action",
                "data-action": "compact",
                title: T("dock.compactTitle"),
                onClick: function () { setCompactView(true); },
              }, T("dock.action.compact")))),
        compactView ? null : e("div", { className: "pt-dock-stats" }, statNodes),
        e("div", {
          className: "pt-dock-feedback" + (feedback !== null ? " is-visible" : ""),
          role: "status",
          "aria-live": "polite",
        }, feedback !== null ? feedback.text : ""),
      ));
  };
}

    var PonytailDock = createPonytailDock(React, e, function () { return t; }, "/* Ponytail composer dock strip. Every color comes from a host theme token. */\n.pt-dock {\n  box-sizing: border-box;\n  position: relative;\n  container-type: inline-size;\n  width: calc(100% - var(--dsh-composer-side-clearance, 16px) - var(--dsh-composer-side-clearance, 16px));\n  max-width: var(--dsh-composer-card-max-width, 760px);\n  margin: 0 auto;\n  padding: 12px 22px 14px;\n  border: 0.5px solid var(--dsw-alias-border-l1);\n  border-radius: var(--dsw-radius-panel);\n  background: var(--dsw-specific-menu, var(--dsw-alias-bg-layer-1));\n  box-shadow: var(--dsw-elevation-panel);\n  color: var(--dsw-alias-label-primary);\n  font-family: var(--dsw-font-family, Inter, system-ui, sans-serif);\n  font-size: 13px;\n  line-height: 1.4;\n}\n\n.pt-dock-top {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px 18px;\n  padding-bottom: 12px;\n  border-bottom: 1px solid var(--dsw-alias-border-l1);\n}\n\n.pt-dock.is-compact {\n  padding: 8px 14px 8px 18px;\n}\n\n.pt-dock-compact-bar {\n  display: flex;\n  align-items: center;\n  gap: 16px;\n  min-width: 0;\n}\n\n.pt-dock-compact-mode {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 8px;\n  color: var(--dsw-alias-label-primary);\n  font-weight: 500;\n  line-height: 20px;\n  white-space: nowrap;\n}\n\n.pt-dock-dot {\n  flex: none;\n  width: 10px;\n  height: 10px;\n  border-radius: 50%;\n  background: var(--dsw-alias-state-idle-primary);\n}\n\n.pt-dock[data-session-mode=\"lite\"] .pt-dock-dot,\n.pt-dock[data-session-mode=\"full\"] .pt-dock-dot,\n.pt-dock[data-session-mode=\"ultra\"] .pt-dock-dot {\n  background: var(--dsw-alias-brand-primary);\n}\n\n.pt-dock-compact-metrics {\n  display: flex;\n  align-items: center;\n  gap: 18px;\n  min-width: 0;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n\n.pt-dock-compact-cost {\n  color: var(--dsw-alias-label-primary);\n}\n\n.pt-dock-compact-last,\n.pt-dock-compact-time,\n.pt-dock-compact-turns {\n  color: var(--dsw-alias-label-secondary);\n}\n\n.pt-dock-compact-tests.is-pass {\n  color: var(--dsw-alias-state-success-primary);\n}\n\n.pt-dock-compact-tests.is-fail {\n  color: var(--dsw-alias-state-error-primary);\n}\n\n.pt-dock-compact-tests.is-stale {\n  color: var(--dsw-alias-state-warn-primary);\n}\n\n.pt-dock-compact-actions {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 2px;\n  margin-left: auto;\n}\n\n.pt-dock.is-compact .pt-dock-feedback {\n  top: 8px;\n}\n\n.pt-dock-modes {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 2px;\n}\n\n.pt-dock-mode {\n  appearance: none;\n  min-width: 50px;\n  height: 32px;\n  padding: 0 14px;\n  border: 0;\n  border-radius: var(--dsw-radius-md);\n  background: transparent;\n  color: var(--dsw-alias-label-secondary);\n  font: inherit;\n  font-weight: 500;\n  line-height: 1;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: background-color 0.15s ease, color 0.15s ease, opacity 0.15s ease;\n}\n\n.pt-dock-mode[aria-pressed=\"true\"] {\n  background: var(--dsw-alias-label-primary);\n  color: var(--dsw-alias-bg-base);\n  font-weight: 600;\n}\n\n.pt-dock-mode:disabled {\n  opacity: 0.55;\n  cursor: default;\n}\n\n.pt-dock-mode:active:not(:disabled):not([aria-pressed=\"true\"]) {\n  opacity: 0.78;\n}\n\n.pt-dock-actions {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 2px;\n  margin-left: auto;\n}\n\n.pt-dock-action {\n  appearance: none;\n  height: 32px;\n  padding: 0 11px;\n  border: 0;\n  border-radius: var(--dsw-radius-md);\n  background: transparent;\n  color: var(--dsw-alias-label-primary);\n  font: inherit;\n  font-weight: 500;\n  line-height: 1;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: background-color 0.15s ease, color 0.15s ease, opacity 0.15s ease;\n}\n\n.pt-dock-action:disabled {\n  color: var(--dsw-alias-label-secondary);\n  opacity: 0.45;\n  cursor: default;\n}\n\n.pt-dock-action:active:not(:disabled) {\n  opacity: 0.78;\n}\n\n@media (hover: hover) {\n  .pt-dock-mode:hover:not(:disabled):not([aria-pressed=\"true\"]) {\n    background: var(--dsw-alias-interactive-bg-hover);\n    color: var(--dsw-alias-label-primary);\n  }\n\n  .pt-dock-action:hover:not(:disabled) {\n    background: var(--dsw-alias-interactive-bg-hover);\n  }\n}\n\n.pt-dock-mode:focus-visible,\n.pt-dock-action:focus-visible {\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: 2px;\n}\n\n.pt-dock-stats {\n  display: flex;\n  align-items: center;\n  min-height: 62px;\n  padding-top: 12px;\n}\n\n.pt-dock-stat {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  min-width: 0;\n}\n\n.pt-dock-cost {\n  flex: 1 1 140px;\n  padding-right: 18px;\n}\n\n.pt-dock-tokens,\n.pt-dock-time {\n  flex: 1.1 1 150px;\n}\n\n.pt-dock-tests {\n  flex: 1.05 1 140px;\n}\n\n.pt-dock-label,\n.pt-dock-sub {\n  overflow: hidden;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 12px;\n  line-height: 16px;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pt-dock-value {\n  color: var(--dsw-alias-label-primary);\n  font-size: 21px;\n  font-weight: 650;\n  line-height: 27px;\n  letter-spacing: -0.02em;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n\n.pt-dock-tests .pt-dock-value.is-pass {\n  color: var(--dsw-alias-state-success-primary);\n}\n\n.pt-dock-tests .pt-dock-value.is-fail {\n  color: var(--dsw-alias-state-error-primary);\n}\n\n.pt-dock-tests .pt-dock-value.is-stale {\n  color: var(--dsw-alias-state-warn-primary);\n}\n\n.pt-dock-sub {\n  font-variant-numeric: tabular-nums;\n}\n\n.pt-dock-spark-wrap {\n  display: flex;\n  flex: none;\n  align-items: center;\n  justify-content: center;\n  width: 96px;\n  margin-right: 22px;\n}\n\n.pt-dock-spark {\n  display: flex;\n  align-items: flex-end;\n  justify-content: flex-end;\n  gap: 4px;\n  width: 96px;\n  height: 38px;\n}\n\n.pt-dock-spark span {\n  flex: 1 1 0;\n  max-width: 4px;\n  min-height: 3px;\n  border-radius: 2px;\n  background: var(--dsw-alias-label-secondary);\n  opacity: 0.48;\n}\n\n.pt-dock-spark span.is-last {\n  background: var(--dsw-alias-brand-primary);\n  opacity: 1;\n}\n\n.pt-dock-spark.is-empty {\n  align-items: center;\n}\n\n.pt-dock-spark .pt-dock-spark-idle {\n  flex: 1 1 auto;\n  max-width: none;\n  height: 1px;\n  min-height: 1px;\n  border-radius: 0;\n  background: var(--dsw-alias-border-l2);\n  opacity: 0.75;\n}\n\n.pt-dock-rule {\n  flex: none;\n  align-self: center;\n  width: 1px;\n  height: 44px;\n  margin-right: 22px;\n  background: var(--dsw-alias-border-l1);\n}\n\n.pt-dock-feedback {\n  position: absolute;\n  top: 12px;\n  left: 50%;\n  max-width: calc(100% - 32px);\n  overflow: hidden;\n  padding: 6px 12px;\n  border-radius: 999px;\n  background: var(--dsw-alias-label-primary);\n  color: var(--dsw-alias-bg-base);\n  font-size: 12px;\n  font-weight: 500;\n  line-height: 16px;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  pointer-events: none;\n  opacity: 0;\n  transform: translate(-50%, -4px);\n  transition: opacity 0.16s ease, transform 0.16s ease;\n}\n\n.pt-dock-feedback.is-visible {\n  opacity: 1;\n  transform: translate(-50%, 0);\n}\n\n@container (max-width: 620px) {\n  .pt-dock-spark-wrap {\n    display: none;\n  }\n}\n\n@container (max-width: 580px) {\n  .pt-dock-rule {\n    display: none;\n  }\n\n  .pt-dock-stats {\n    gap: 10px;\n    min-height: 0;\n    padding-top: 10px;\n  }\n\n  .pt-dock-stat {\n    flex: 1 1 0;\n  }\n\n  .pt-dock-cost {\n    padding-right: 0;\n  }\n\n  .pt-dock-value {\n    font-size: 18px;\n    line-height: 24px;\n  }\n\n  .pt-dock-label,\n  .pt-dock-sub {\n    font-size: 11px;\n    line-height: 15px;\n  }\n\n  .pt-dock-cost .pt-dock-sub,\n  .pt-dock-time .pt-dock-sub {\n    display: none;\n  }\n}\n\n@container (max-width: 480px) {\n  .pt-dock-top {\n    gap: 6px 10px;\n  }\n\n  .pt-dock-mode {\n    min-width: 0;\n    padding: 0 12px;\n  }\n\n  .pt-dock-actions {\n    justify-content: flex-start;\n    margin-left: 0;\n  }\n\n  .pt-dock-action {\n    padding: 0 9px;\n  }\n}\n\n@container (max-width: 660px) {\n  .pt-dock-compact-turns {\n    display: none;\n  }\n}\n\n@container (max-width: 600px) {\n  .pt-dock-compact-last {\n    display: none;\n  }\n}\n\n@container (max-width: 470px) {\n  .pt-dock-compact-time {\n    display: none;\n  }\n}\n\n@container (max-width: 400px) {\n  .pt-dock-compact-bar {\n    gap: 8px;\n  }\n\n  .pt-dock-compact-actions .pt-dock-action {\n    padding: 0 6px;\n  }\n}\n\n@container (max-width: 330px) {\n  .pt-dock-compact-metrics {\n    display: none;\n  }\n}\n\n@media (max-width: 560px) {\n  .pt-dock {\n    padding: 12px 16px 14px;\n  }\n\n  .pt-dock.is-compact {\n    padding: 8px 12px;\n  }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .pt-dock-mode,\n  .pt-dock-action,\n  .pt-dock-feedback {\n    transition: none;\n  }\n}\n");

    // 只做布局，不定义视觉：颜色与形状一律交给 DSH 官方组件与 CSS 变量
    const L = {
      section: {
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        paddingBottom: "16px",
        borderBottom: "1px solid var(--dsw-alias-border-l2)",
      },
      last: {
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        paddingTop: "4px",
      },
      title: {
        fontSize: "13px",
        fontWeight: "600",
        color: "var(--dsw-alias-label-primary)",
        margin: 0,
      },
      hint: {
        fontSize: "12px",
        color: "var(--dsw-alias-label-tertiary)",
        margin: 0,
        lineHeight: 1.5,
      },
      chainRow: {
        display: "flex",
        alignItems: "center",
        gap: "10px",
        padding: "8px 10px",
        borderRadius: "var(--dsw-radius-sm)",
        backgroundColor: "var(--dsw-alias-bg-layer-1)",
      },
      chainMain: {
        display: "flex",
        flexDirection: "column",
        gap: "2px",
        minWidth: 0,
        flex: 1,
      },
      chainName: {
        fontSize: "13px",
        color: "var(--dsw-alias-label-primary)",
      },
      chainLoc: {
        fontSize: "11px",
        color: "var(--dsw-alias-label-tertiary)",
        // 等宽字体走宿主 token：主题自定义代码字体时这一行跟随，不硬编码字体栈
        fontFamily: "var(--ds-font-family-code, var(--dsw-font-family, ui-monospace, SFMono-Regular, Menlo, monospace))",
      },
      row: {
        display: "flex",
        alignItems: "center",
        gap: "12px",
        padding: "8px 10px",
        borderRadius: "var(--dsw-radius-sm)",
        backgroundColor: "var(--dsw-alias-bg-layer-1)",
      },
      rowText: {
        display: "flex",
        flexDirection: "column",
        gap: "2px",
        minWidth: 0,
        flex: 1,
      },
      rowName: {
        fontSize: "13px",
        color: "var(--dsw-alias-label-primary)",
      },
      rowDesc: {
        fontSize: "12px",
        color: "var(--dsw-alias-label-tertiary)",
        lineHeight: 1.4,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
      },
      footer: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
      },
    };

    /**
     * CardController — 客户端领域控制器深模块
     * 封装所有档位选项计算、诊断灯状态推导、以及原子 ops 拍平逻辑。
     * 无 DOM 依赖，可在纯 Node 环境下脱机单测（The interface is the test surface）。
     */
    var CardController = {
      getModeOptions: function (configured, tFn) {
        var tr = tFn || t;
        var options = [
          { value: "off", label: tr("mode.off") },
          { value: "lite", label: tr("mode.lite") },
          { value: "full", label: tr("mode.full") },
          { value: "ultra", label: tr("mode.ultra") },
        ];
        if (!configured) options.push({ value: "unset", label: tr("mode.unset") });
        return options;
      },
      getChainRowState: function (source, tFn) {
        var tr = tFn || t;
        if (!source || typeof source !== "object") {
          return { dot: "idle", tone: "quiet", text: tr("chain.unset") };
        }
        if (source.problem) {
          return { dot: "error", tone: "danger", text: tr("problem." + source.level) };
        }
        if (source.hit) {
          return { dot: "done", tone: "success", text: tr("chain.hit") };
        }
        if (source.shadowed) {
          return { dot: "warning", tone: "warning", text: tr("chain.shadowed") };
        }
        return { dot: "idle", tone: "quiet", text: tr("chain.unset") };
      },
      isLevelLocked: function (priorityReport) {
        if (!priorityReport || !Array.isArray(priorityReport.chain)) return false;
        return priorityReport.chain.some(function (s) {
          return s && s.level === "env" && s.hit;
        });
      },
      // 等级分段面板该显示哪些提示行。未配置与 env 锁定同时成立时只留 lockedHint：
      // 锁定意味着真正生效的是更高优先级的环境变量，此时再说「由内置兜底决定」
      // 就是同一快照里的自相矛盾（与 unset 把 currentMode 停在旧档同类）。
      // 补丁里是非法值时同样不能说「补丁没有等级」：优先级链的 patch 行已经报
      // problem.patch，两句话在同一面板里互相打架。此时改用 invalidHint。
      getModeHintKeys: function (flags) {
        var f = flags || {};
        var keys = [];
        if (f.ready && !f.modeConfigured && !f.levelLocked) keys.push(f.patchProblem ? "mode.invalidHint" : "mode.unsetHint");
        if (f.levelLocked) keys.push("mode.lockedHint");
        if (!f.writable && f.ready) keys.push("state.readOnly");
        return keys;
      },
      // 模式值的显示名：优先走字典（mode.<value>），字典没有该键时原样返回。
      // 未知值（手写补丁里的脏值）必须仍然可见，不能被吞成空串。
      getModeLabel: function (value, tFn) {
        var tr = tFn || t;
        var key = "mode." + value;
        var label = tr(key);
        return label === key ? String(value) : label;
      },
      // 宿主 Config 是宽松的 any()（手写补丁可能塞进任意值），跨端快照里的
      // defaultMode 必须在这里归一成四档之一或 null。非法值 / null 一律 null，
      // 由面板当作「未设置」处理——直接把它交给 SegmentedControl 会得到
      // selectedIndex=-1，整组 tab 的 tabIndex 全为 -1，键盘彻底不可达。
      normalizeModeValue: function (raw) {
        var allowed = ["off", "lite", "full", "ultra"];
        if (typeof raw !== "string") return null;
        var normalized = raw.trim().toLowerCase();
        return allowed.indexOf(normalized) >= 0 ? normalized : null;
      },
      // 描述语言同理：只认 zh / en，其余（含 null、'fr' 这类手写脏值）都按
      // 「跟随宿主」处理，保证三段控件永远有合法选中项。
      normalizeDescLang: function (raw) {
        return raw === "zh" || raw === "en" ? raw : "auto";
      },
      buildSetModeOps: function (mode) {
        return [{ op: "set", path: ["defaultMode"], value: mode }];
      },
      buildToggleSkillOps: function (disabledSkills, name, enabled) {
        var current = Array.isArray(disabledSkills) ? disabledSkills : [];
        var next = enabled
          ? current.filter(function (item) { return item !== name; })
          : current.concat([name]);
        return [{ op: "set", path: ["disabledSkills"], value: next }];
      },
      // 批量重置只动「等级 + 技能开关」两项。技能描述语言是独立标量：
      // 语言控件自带常驻的「跟随宿主」段负责把它 unset，重置顺手清掉等于
      // 无预警抹掉用户锁定的偏好，也与确认框只承诺等级与技能的文案不符。
      buildResetOps: function () {
        return [
          { op: "unset", path: ["defaultMode"] },
          { op: "unset", path: ["disabledSkills"] },
        ];
      },
      buildSetDescLangOps: function (lang) {
        if (lang === "auto") {
          return [{ op: "unset", path: ["skillDescriptionLang"] }];
        }
        return [{ op: "set", path: ["skillDescriptionLang"], value: lang }];
      },
      // 重置后等级的实际去处：user 层被 unset 后生效值回到基座（部署默认），
      // 基座没有合法档位时回到内置兜底 full。确认框据此动态承诺，不能写死 full。
      getResetLevel: function (baseMode) {
        return this.normalizeModeValue(baseMode) || "full";
      },
    };
    exports.CardController = CardController;

    function modeOptions(configured) {
      return CardController.getModeOptions(configured);
    }

    // 技能 id 列表是构建期常量；描述与语言来自 remote 快照（与模型目录同源）。
    const SKILL_IDS = ["ponytail","ponytail-audit","ponytail-debt","ponytail-gain","ponytail-help","ponytail-review","ponytail-task-to-pr"];

    function chainRowState(source) {
      return CardController.getChainRowState(source);
    }

    function modeLabel(value) {
      return CardController.getModeLabel(value);
    }

    /**
     * 分段控件的配套面板。
     *
     * 宿主 SegmentedControl 把每个分段渲染成 role="tab"，id 为 <id>-<value>，
     * 并用 aria-controls 指向 <id>-<value>-panel（ui-primitives 契约）。
     * 使用方必须真的渲染这些面板，否则读屏器按 tabs 模式导航时目标不存在。
     * 两个分段控件共享同一块内容、没有独立视图：只为当前选中值放入内容，
     * 其余面板保留空容器并 hidden，保证每个 aria-controls 都能解析到元素。
     */
    function segmentPanels(id, value, options, content) {
      return options.map(function (option) {
        var active = option.value === value;
        return e("div", {
          key: "panel-" + option.value,
          id: id + "-" + option.value + "-panel",
          role: "tabpanel",
          "aria-labelledby": id + "-" + option.value,
          hidden: !active,
          style: active ? { display: "flex", flexDirection: "column", gap: "12px" } : undefined,
        }, ...(active ? content : []));
      });
    }

    function ChainRow(props) {
      const source = props.source;
      if (!source || typeof source !== "object") return null;
      const visual = chainRowState(source);
      // location 由宿主下发，其中 fallback 是中文「代码常量」：按 level 查本地字典，
      // 未知 level（未来新增来源）才回退原值，英文界面不得残留宿主中文。
      const locKey = "location." + source.level;
      const localized = t(locKey);
      const location = localized === locKey ? source.location : localized;
      return e(
        "div",
        { style: L.chainRow },
        e(P.StateDot, { state: visual.dot, size: 10, appearance: "dot" }),
        e(
          "div",
          { style: L.chainMain },
          e("span", { style: L.chainName }, t("level." + source.level)),
          e("span", { style: L.chainLoc }, location + " = " + (source.value === null ? t("chain.valueUnset") : source.value))
        ),
        e(P.Tag, { tone: visual.tone }, visual.text)
      );
    }

    function PrioritySection(props) {
      const report = props.priority;
      const status = props.status;
      if (!report || !Array.isArray(report.chain) || report.chain.length === 0) {
        // 加载中与不可用是两回事：status 为 loading 时诊断接口还没答复，
        // 不能误报「诊断信息不可用，请确认宿主版本」。
        // 不可用再按根因分两种：命名空间/方法不存在（多半是宿主版本太旧）
        // 与调用失败（网络中断、宿主重启等瞬时问题）。后者必须给出重试入口，
        // 否则一次瞬时失败会让整个诊断段在本页生命周期内永久不可用。
        const unavailable = status === "unavailable";
        const transient = unavailable && props.reason === "error";
        return e(
          "div",
          { style: L.section },
          e("h4", { style: L.title }, t("priority.title")),
          e("p", { style: L.hint }, status === "loading"
            ? t("state.loading")
            : transient
              ? t("priority.unavailableTransient")
              : t("priority.unavailable")),
          unavailable
            ? e(P.Button, {
                variant: "outline",
                size: "sm",
                onClick: function () { if (props.reloadRemote) props.reloadRemote(); },
              }, t("priority.retry"))
            : null
        );
      }
      return e(
        "div",
        { style: L.section },
        e("h4", { style: L.title }, t("priority.title")),
        e(
          "p",
          { style: L.hint },
          t("priority.intro"),
          e("strong", { style: { color: "var(--dsw-alias-label-primary)" } }, modeLabel(report.effective))
        ),
        e(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "6px" } },
          report.chain.map(function (source) {
            return source && typeof source === "object"
              ? e(ChainRow, { key: source.level, source: source })
              : null;
          })
        )
      );
    }

    /**
     * 只读快照的最小 store：{ status, value }，够 React 的 useSyncExternalStore 订阅。
     * 不引第三方 store 库——快照就一个对象，一个 Set 监听者 + 一个 getSnapshot 足够。
     */
    function createStore(initial) {
      var listeners = new Set();
      var current = initial;
      return {
        getSnapshot: function () { return current; },
        subscribe: function (listener) {
          listeners.add(listener);
          return function () { listeners.delete(listener); };
        },
        set: function (next) {
          current = next;
          listeners.forEach(function (listener) { listener(); });
        },
      };
    }

    /**
     * 本插件在浏览器侧向官方网关声明的 Remote 贡献。
     *
     * 为什么必须显式声明：网关的命名空间不是按需自动开通的。浏览器侧装配时
     * dsh-api-remotes 只遍历一份编译期写死的官方贡献清单并逐个 ctx.remote.$mount()
     *（dsh-api-remotes/lib/client.js:13512-13538，25 项，不含本插件）。
     * 宿主侧 TypertRemoteService 只负责把端点暴露出去；客户端不 $mount，
     * remote.ponytail 就永远不会出现——面板因此永久停在「诊断信息不可用」，
     * 而宿主完全正常。写法参照官方第三方插件 dsh-experimental-client-ui-voice-input。
     *
     * result.create 是 TypertRemoteValue 的解析器工厂（deepseek-harness/packages/
     * typert/protocol/src/types.ts:535-537）：零参调用，返回一个 TypertSchema，
     * 而 TypertSchema 只要求 parse（同文件 :326-333）。网关眼下不校验它
     *（requireStrictCodec 只看 mode === "strict"，见 dsh-api-gateway/lib/client.js:2073），
     * 解码走 result.decode，缺省即原样透传（同文件 1801 行）——但契约不能因此写错，
     * 旧写法 create: function (value) { return value } 是值恒等函数，形状不符。
     */
    // rc.4 契约：create 是零参工厂，返回只要求 parse 的 TypertSchema。
    function remoteCodec(typeSymbol) {
      return {
        mode: "strict",
        typeSymbol: typeSymbol,
        create: function () {
          return { parse: function (value) { return value; } };
        },
      };
    }
    function remoteParameter(name) {
      return { name: name, wire: name, source: "json", codec: remoteCodec("string") };
    }
    function remoteDescriptor(method, parameters, typeSymbol) {
      return {
        id: "@wenaixi/dsh-ponytail#ponytailRemote/" + method,
        service: "ponytailRemote",
        namespace: "ponytail",
        method: method,
        invocation: { kind: "direct" },
        parameters: parameters,
        result: remoteCodec(typeSymbol),
        sourceLocation: { file: "src/ponytail-remote.ts", line: 1, column: 1 },
      };
    }
    var PONYTAIL_REMOTE = {
      package: "@wenaixi/dsh-ponytail",
      descriptors: [
        remoteDescriptor("snapshot", [], "@wenaixi/dsh-ponytail/types#PonytailSnapshot"),
        remoteDescriptor("sessionMode", [remoteParameter("sessionId")], "string"),
        remoteDescriptor("setSessionMode", [remoteParameter("sessionId"), remoteParameter("mode")], "string"),
      ],
    };
    /** 挂载失败时的快照 store：面板按 status 降级为不显示该段。 */
    function createUnavailableStore() {
      // reason=missing：远程服务本身不存在，重试也不会变好，提示宿主版本。
      var store = createStore({ status: "unavailable", value: null, reason: "missing" });
      store.reload = function () {};
      store.dispose = function () {};
      return store;
    }

    /**
     * 读取本插件已 $mount 的命名空间 snapshot，作为只读推导值的来源。
     *
     * 不再有轮询：命名空间由本文件下方的 PONYTAIL_REMOTE 经 ctx.remote.$mount() 挂载，
     * $mount 返回的 disposer 之前挂载一定已经完成（它内部 await fiber，
     * dsh-api-gateway/lib/client.js:1636-1646），因此同步问一次即可。
     * 挂载失败（精简宿主没有 remote 服务）时立即降级为不显示，不再空转——
     * 上一版的 40×50ms 轮询掩盖的是「压根没挂载」这个事实，而不只是时序。
     */
    function createRemoteStore(ctx, namespace) {
      var store = createStore({ status: "loading", value: null });
      var method = "snapshot";
      // 代际序号：初始加载与写入后的 reload 可能乱序返回，只有最后一次请求
      // 有权提交快照；先发后到的旧响应必须丢弃，否则诊断段会短暂说谎。
      var generation = 0;

      var fail = function (reason) {
        // reason 区分「命名空间/方法不存在」（missing，提示宿主版本）
        // 与「调用失败」（error，可重试），面板据此决定文案与是否给重试按钮。
        store.set({ status: "unavailable", value: null, reason: reason });
      };

      var load = function () {
        var token = ++generation;
        var ns = ctx.get("remote." + namespace);
        if (ns === undefined || ns === null || typeof ns[method] !== "function") {
          fail("missing");
          return;
        }
        Promise.resolve(ns[method]()).then(function (response) {
          if (token !== generation) return;
          if (response && response.ok === true) store.set({ status: "ready", value: response.value });
          else fail("error");
        }).catch(function () {
          if (token === generation) fail("error");
        });
      };
      load();
      // 面板写入成功后、configForms 快照变化时调用：重新拉一次服务端真值（当前等级可能已变）
      store.reload = load;
      store.dispose = function () {};
      return store;
    }

    function callRemote(ctx, method, args) {
      var namespace = ctx.get("remote.ponytail");
      if (namespace === undefined || namespace === null || typeof namespace[method] !== "function") {
        return Promise.reject(new Error("remote.ponytail." + method + " unavailable"));
      }
      return Promise.resolve(namespace[method].apply(namespace, args)).then(function (response) {
        if (response && response.ok === true) return response.value;
        var message = response && response.error && response.error.message
          ? response.error.message
          : method + " failed";
        throw new Error(message);
      });
    }

    function PonytailConfigPanel(props) {
      // 官方配置表单的快照：status / value / base / user / revision / writable
      // （dsh-client-ui-settings 的 ConfigFormController，lib/client.js:1117-1131）。
      const snapshot = props.usePonytailConfig(function (s) { return s; });
      const [busy, setBusy] = React.useState(false);
      const [note, setNote] = React.useState(null);

      // 只读推导值来自远程命名空间；服务端不可用时降级为 null（不显示该段）
      const snapshotRemote = props.usePonytailSnapshot(function (s) { return s; });
      const remote = snapshotRemote.value;

      const writable = snapshot.writable === true && snapshot.status === "ready";

      // 写入：全部经官方 settings 通道，携带 revision 做冲突检测。
      // 服务端拒绝时 mutate 返回 false，此时以服务端读回的下一份快照为准，
      // 不做本地乐观改值——面板显示的必须是真值。
      const applyOps = React.useCallback(function (ops, message) {
        setBusy(true);
        setNote(null);
        // 写入经 face 注入的官方表单控制器（renderable 的 inject 面会把 hooks 绑成
        // use<Name>，其余键原样作为 props）。此前这里读 props.scope，而 scope 是 apply
        // 闭包里的变量、从未放进 face——点击即 TypeError，界面表现为「改了没反应且卡住」。
        props.mutate(ops, snapshot.revision).then(function (landed) {
          setBusy(false);
          setNote(landed ? message : t("error.rejected"));
          // 档位写入后重新拉一次服务端真值：当前生效等级可能随之改变，
          // 而它不在 configForms 快照里（那是持久化配置，不是运行时推导值）。
          if (landed && props.reloadRemote) props.reloadRemote();
        }).catch(function (err) {
          // RPC 抛错（宿主重启、连接断开）时必须解锁 UI：否则 busy 永不复位，
          // 开关从此点不动。
          setBusy(false);
          setNote(t("error.rejected") + (err && err.message ? " (" + err.message + ")" : ""));
        });
      }, [props.mutate, snapshot.revision]);

      const setMode = React.useCallback(function (mode) {
        applyOps(CardController.buildSetModeOps(mode), t("toast.modeChanged", { name: modeLabel(mode) }));
      }, [applyOps]);

      // 技能开关：disabledSkills 是覆盖式数组，每次写入都带上「目标技能的最终启用态」
      const disabled = snapshot.value && Array.isArray(snapshot.value.disabledSkills)
        ? snapshot.value.disabledSkills
        : [];
      const toggleSkill = React.useCallback(function (name, enabled) {
        applyOps(CardController.buildToggleSkillOps(disabled, name, enabled),
          enabled ? t("skills.enabledToast", { name: name }) : t("skills.hiddenToast", { name: name }));
      }, [applyOps, disabled]);

      const resetAll = React.useCallback(function () {
        applyOps(CardController.buildResetOps(), t("toast.resetDone"));
      }, [applyOps]);

      const config = snapshot.value || {};
      // 三态判定只认 user 层：value 是 schema 解析后的段落（defaults → composition base → user），
      // 基座值也会出现在 value 里；user 字段出现才代表用户显式覆盖过。
      // 展示值仍取 value（生效值），技能开关的 disabled 也读 value（生效集合）。
      const user = snapshot.user !== null && typeof snapshot.user === 'object' ? snapshot.user : {};
      // 基座层（部署默认）同样是解析结果的一部分：它出现在 value 里，却不在 user 层。
      // 展示值取 value，提示语则要区分「本层没显式配」与「压根没配」。
      const base = snapshot.base !== null && typeof snapshot.base === 'object' ? snapshot.base : {};
      // 快照值可能是 null（YAML 空值）或任意手写脏值：先经纯函数归一，
      // 只有合法档位且 user 层显式写过才算「已配置」。null 必须当未配置，
      // 否则控件 value=null 会让宿主求下标 -1、整组 tab 失去键盘可达性。
      const defaultMode = CardController.normalizeModeValue(config.defaultMode);
      const modeConfigured = defaultMode !== null && Object.hasOwn(user, 'defaultMode');
      const hasLocalDefault = config.defaultMode !== undefined && config.defaultMode !== null
        && String(config.defaultMode).trim().length > 0;
      const invalidLocalMode = snapshot.status === "ready" && hasLocalDefault && defaultMode === null;
      const levelLocked = CardController.isLevelLocked(remote ? remote.priority : null);
      // 补丁值非法时服务端优先级链会把 patch 行标成 problem：提示行必须与它一致，
      // 不能一边说「值无效」、一边又说「补丁没有等级」。
      const patchProblem = !!(remote && remote.priority && Array.isArray(remote.priority.chain)
        && remote.priority.chain.some(function (source) {
          return source && source.level === "patch" && source.problem;
        }));

      // 描述语言：三态（src/ponytail.ts 已去 Schema 默认值）。user 层读得到字段 = 显式配置
      // （zh/en，锁定）；读不到 = 未配置（跟随宿主）。
      // remote.skillLang 是服务端解析后的实际语言（显式值或按宿主对齐值），
      // 未配置时用它提示「当前跟随到 zh/en」。
      var descLang = CardController.normalizeDescLang(config.skillDescriptionLang);
      var descLangConfigured = descLang !== "auto" && Object.hasOwn(user, 'skillDescriptionLang');
      // 基座层显式给了合法语言时，实际生效的是部署默认，而不是「跟随宿主」：
      // 跟随宿主的说法只对 auto 成立。非法/auto 的基座值不参与该提示。
      var rawBaseLang = Object.hasOwn(base, 'skillDescriptionLang')
        ? CardController.normalizeDescLang(base.skillDescriptionLang)
        : undefined;
      var langBase = rawBaseLang === "auto" ? undefined : rawBaseLang;
      // 「跟随宿主」是三态之一，不是一次性选项：用户配过一次 zh/en 后仍必须能切回来。
      // 因此第三段常驻，不按是否配置追加（等级控件的「未设置」段是「没配过」的状态标记，
      // 那里随配置收走合理，这里不行）。auto 固定排在末尾，zh/en 继续占 0、1 段。
      var descLangOptions = [
        { value: "zh", label: t("lang.zh") },
        { value: "en", label: t("lang.en") },
        { value: "auto", label: t("lang.auto") },
      ];
      var setDescLang = React.useCallback(function (lang) {
        var msg = lang === "auto" ? t("lang.followHost") : t("lang.changed", { name: t("lang." + lang) });
        applyOps(CardController.buildSetDescLangOps(lang), msg);
      }, [applyOps]);

      return e(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "16px", maxWidth: "720px" } },
        e("h3", { style: { fontSize: "15px", fontWeight: "600", margin: "0", color: "var(--dsw-alias-label-primary)" } },
          t("panel.title")),
        e(PrioritySection, {
          priority: remote ? remote.priority : null,
          status: snapshotRemote.status,
          reason: snapshotRemote.reason,
          reloadRemote: props.reloadRemote,
        }),
        e(
          "div",
          { style: L.section },
          e("h4", { style: L.title }, t("mode.title")),
          e("p", { style: L.hint }, t("mode.hint")),
          e(P.SegmentedControl, {
            id: "ponytail-mode",
            label: t("mode.title"),
            // 控件只显示配置值，绝不回退到 priority.effective：那是运行时推导档
            // （env / 补丁 / 兜底合并的结果），回退会让刚安装的用户看到「标准」被高亮，
            // 像亲手选过一样。未配置就如实显示「未设置」段。
            // 「当前生效」由上方优先级链表独占呈现，这里不重复。
            value: modeConfigured ? defaultMode : "unset",
            options: modeOptions(modeConfigured),
            disabled: busy || !writable || levelLocked,
            onChange: setMode,
          }),
          ...segmentPanels("ponytail-mode", modeConfigured ? defaultMode : "unset", modeOptions(modeConfigured),
            CardController.getModeHintKeys({
              modeConfigured: modeConfigured,
              levelLocked: levelLocked,
              patchProblem: patchProblem || invalidLocalMode,
              writable: writable,
              ready: snapshot.status === "ready",
            }).map(function (key) {
              // unsetHint 是中性说明；锁定与只读是警告态，用颜色区分。
              var warn = key !== "mode.unsetHint";
              return e("p", {
                key: key,
                style: warn ? Object.assign({}, L.hint, { color: "var(--dsw-alias-state-warn-primary)" }) : L.hint,
              }, t(key));
            }))
        ),
        e(
          "div",
          { style: L.section },
          e("h4", { style: L.title }, t("skills.title")),
          e("p", { style: L.hint }, t("skills.hint")),
          // 子分段标题用 h5：与同一面板的 h4 分段标题构成可导航的层级，读屏器按标题跳转能到达。
          e("h5", { style: Object.assign({}, L.title, { fontSize: "12px", marginTop: "4px" }) }, t("lang.title")),
          e(P.SegmentedControl, {
            id: "ponytail-desc-lang",
            label: t("lang.title"),
            value: descLang,
            options: descLangOptions,
            disabled: busy || !writable,
            onChange: setDescLang,
          }),
          ...segmentPanels("ponytail-desc-lang", descLang, descLangOptions, [
            !descLangConfigured
              ? e("p", { style: L.hint },
                  langBase !== undefined
                    // 基座已锁定具体语言：说「使用部署默认」，不能说「跟随宿主」。
                    ? t("lang.baseHint", { lang: t("lang." + langBase) })
                    : remote && (remote.skillLang === "en" || remote.skillLang === "zh")
                      // 只有拿到服务端解析后的语言才敢说具体是哪种；否则只说「跟随宿主界面语言」，
                      // 不能硬编码中文（宿主完全可能是英文界面）。
                      ? t("lang.unsetHint", { lang: t("lang." + remote.skillLang) })
                      : t("lang.unsetHintUnknown"))
              : e("p", { style: L.hint }, t("lang.note")),
          ]),
          e(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "6px" } },
            SKILL_IDS.map(function (id) {
              // 快照未就绪（loading / unavailable）时 value 不可信：不能把「没读到」
              // 当成「没禁用」而全部显示为开启，保持中性未选中并禁用。
              const enabled = snapshot.status === "ready" && disabled.indexOf(id) < 0;
              var meta = (remote && Array.isArray(remote.skills)
                ? remote.skills.find(function (s) { return s.id === id; })
                : null);
              return e(
                "div",
                { key: id, style: L.row },
                e(
                  "div",
                  { style: L.rowText },
                  e("span", { style: L.rowName }, "/" + id),
                  e("span", { style: L.rowDesc }, meta ? meta.description : id)
                ),
                e(P.Switch, {
                  checked: enabled,
                  disabled: busy || !writable,
                  label: t("skills.toggleOn", { name: id }),
                  onChange: function (next) { toggleSkill(id, next); },
                })
              );
            })
          )
        ),
        e(
          "div",
          { style: Object.assign({}, L.footer, L.last) },
          // 写入进行中优先播报「保存中」：慢写入期间不能继续显示上一次的「已保存」。
          // role=status + aria-live=polite 让读屏器在结果落地时也能听到。
          e("span", { style: L.hint, role: "status", "aria-live": "polite" },
            busy
              ? t("state.saving")
              : note !== null
                ? note
                : snapshot.status === "loading"
                  ? t("state.loading")
                  : snapshot.status === "unavailable"
                    ? t("state.unavailable")
                    // 只读部署（没有写入权限）里控件全禁用，页脚不能宣称「已保存」
                    : snapshot.writable === false
                      ? t("state.readOnly")
                      : t("state.saved")),
          e(P.Button, {
            variant: "outline",
            size: "sm",
            disabled: busy || !writable,
            onClick: function () {
              // 等级被 env 锁定时，unset 补丁不会改变 env 决定的等级：
              // 确认文案必须如实说明，不能承诺「等级回到 full」。
              // 未被锁定时，unset 后的等级是基座（部署默认）值；基座没配才是 full。
              if (!confirm(t(levelLocked ? "confirm.resetLocked" : "confirm.reset", {
                level: modeLabel(CardController.getResetLevel(base.defaultMode)),
              }))) return;
              resetAll();
            },
          }, t("button.reset"))
        )
      );
    }

    async function apply(ctx) {
      // 先把只读推导值的端点挂到官方网关上：命名空间不会自动出现，
      // 必须由客户端显式声明并 $mount。$mount 是异步的（内部 await fiber），
      // 而 ctx.effect 不能登记到已销毁的 fiber 上（cordis 抛 INACTIVE_EFFECT）。
      // 因此先登记清理 effect 再 await：卸载发生在挂载窗口内时，cleanup 记下 disposed，
      // $mount 落地后立即释放，而不是往死 fiber 上补登记。
      var mounted = null;
      var disposed = false;
      ctx.effect(function () {
        return function () {
          disposed = true;
          if (mounted) {
            var release = mounted;
            mounted = null;
            void release();
          }
        };
      }, "ponytail: remote contribution");
      try {
        mounted = await ctx.remote.$mount(PONYTAIL_REMOTE);
      } catch (error) {
        if (ctx.logger) ctx.logger.warn("[ponytail] remote 贡献挂载失败（优先级诊断段将不显示）: " + String(error));
      }
      if (disposed) {
        // fiber 在挂载窗口内被销毁：释放刚拿到的贡献并停止后续登记，
        // 否则 locale / configForms 的 effect 同样会撞 INACTIVE_EFFECT。
        if (mounted) {
          var late = mounted;
          mounted = null;
          void late();
        }
        return;
      }

      // 官方 locale：注册 ponytail 命名空间双语字典并绑定 t（真源 locale/*.json 构建期内嵌）
      ctx.effect(function () {
        return ctx.locale.register(NS, { zh: ZH, en: EN });
      }, "ponytail: dictionaries");
      t = ctx.locale.bind(NS);

      // 官方配置表单：宿主 settings 服务投影出的 ponytail 命名空间
      var scope = ctx.configForms.get("ponytail");

      // 只读推导值：官方 Typert 通道（ctx.remote.ponytail.snapshot()）。
      // 远程方法返回的是 { ok, value } / { ok:false, error } 信封（网关 client 侧 lib/client.js:1795-1802），
      // 这里自己拆包并折成一个最小快照 store：命名空间不可用或调用失败时停在 unavailable，
      // 优先级段降级为不显示，不影响其余控件。此处已在上面的 $mount 完成后才读；
      // 之后由 configForms 订阅与诊断段的重试按钮重新拉取。
      var remoteStore = mounted === null
      ? createUnavailableStore()
      : createRemoteStore(ctx, "ponytail");

      // configForms 快照变化后重新拉一次远程真值：语言切换、外部写入或补丁变化
      // 都会让优先级诊断过期，而 remoteStore 只在 apply 时读过一次。没有这条订阅，
      // 一次瞬时失败或宿主语言变化后，本面板在本页生命周期内永远不会再刷新。
      ctx.effect(function () {
        return scope.subscribe(function () { remoteStore.reload(); });
      }, "ponytail: remote snapshot follows config");

      // 插槽注册沿用 whileServed：命名空间没被宿主服务时卡片整体不出现，
      // 部署若从未组合 settings 服务，页面上不留本插件的痕迹
      // （与官方 dsh-client-ui-settings-shell 同一生命周期协议，ui-settings-shell/lib/client.js:182）。
      //
      // 数据面经 inject 提供：组件只从 props 消费，不触碰 ctx（渲染器铁律）。
      // usePonytailConfig 读官方配置表单快照；usePonytailSnapshot 读远程快照；
      // reloadRemote 在写入后让面板重新拉服务端真值。
      var formStore = {
        getSnapshot: function () { return scope.getSnapshot(); },
        subscribe: function (listener) { return scope.subscribe(listener); },
      };
      var face = function () {
        return {
          hooks: {
            ponytailConfig: formStore,
            ponytailSnapshot: remoteStore,
          },
          // 直接透传官方表单控制器的方法：它自带写队列串行化、revision 冲突恢复
          // 与镜像折入（dsh-client-ui-settings 的 ConfigFormController.mutate，lib/client.js:1177-1194）
          mutate: function (ops, revision) { return scope.mutate(ops, revision); },
          reloadRemote: function () { remoteStore.reload(); },
        };
      };

      ctx.effect(function () {
        return ctx.configForms.whileServed(["ponytail"], function () {
          return ctx.slots.inject("plugins.bundle.config", function () {
            return ctx.slots.register(
              { name: "plugins.bundle.config", key: "@wenaixi/dsh-ponytail", locale: NS, inject: face },
              PonytailConfigPanel
            );
          });
        });
      }, "ponytail: config card");

      // 会话输入区上方的常驻工作条：档位切换走同一 ponytail 远端（按会话生效），
      // 快捷动作复用输入区的官方提交通道，统计读会话投影。
      var dockFace = function () {
        return {
          remoteReady: mounted !== null,
          loadSessionMode: function (sessionId) { return callRemote(ctx, "sessionMode", [sessionId]); },
          setSessionMode: function (sessionId, mode) { return callRemote(ctx, "setSessionMode", [sessionId, mode]); },
        };
      };
      ctx.effect(function () {
        return ctx.slots.inject("conversation.input.dock", function () {
          return ctx.slots.register(
            { name: "conversation.input.dock", id: "ponytail-qstrip", order: 1000, locale: NS, inject: dockFace },
            PonytailDock
          );
        });
      }, "ponytail: composer dock");
    }

    exports.apply = apply;
    exports.inject = ["slots", "locale", "configForms", "remote"];
    return module.exports;
  }
});
