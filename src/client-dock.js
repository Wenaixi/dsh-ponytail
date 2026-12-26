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
