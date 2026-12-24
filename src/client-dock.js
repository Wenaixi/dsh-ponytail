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
    const costUsage = props.useProjection("costUsage") || null;
    const nodes = props.useChat(function (snapshot) {
      return snapshot && snapshot.legacy && snapshot.legacy.nodes ? snapshot.legacy.nodes : EMPTY_LIST;
    }) || EMPTY_LIST;
    const running = typeof props.useSession === "function"
      ? props.useSession(function (snapshot) { return snapshot && snapshot.running === true; })
      : session.running === true;

    const [mode, setMode] = useState(null);
    const [modeBusy, setModeBusy] = useState(false);
    const [modeError, setModeError] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const [compactView, setCompactView] = useState(true);
    const [costHistory, setCostHistory] = useState(EMPTY_LIST);
    const modeGen = useRef(0);
    const loadGen = useRef(0);
    const modeBusyRef = useRef(false);
    const modeSession = useRef(null);
    const costTrack = useRef({ sessionId: null, ready: false, turns: 0, cost: null, pending: 0 });

    const turns = stats && Number.isFinite(stats.turns) ? Math.max(0, Math.round(stats.turns)) : 0;
    const agentMs = stats ? Math.max(0, number(stats.llmMs) + number(stats.toolMs)) : 0;
    const tokenTotal = usage
      ? Math.max(0, number(usage.uncachedInputTokens) + number(usage.cacheReadTokens) + number(usage.cacheWriteTokens) + number(usage.outputTokens))
      : 0;
    const totalCost = costUsage && Number.isFinite(costUsage.cost) ? Math.max(0, costUsage.cost) : null;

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
        modeBusyRef.current = false;
        setModeBusy(false);
        setMode(null);
        setModeError(false);
      }
      if (!sessionId || !props.remoteReady || typeof props.loadSessionMode !== "function") {
        if (changed && !props.remoteReady) setModeError(true);
        return undefined;
      }
      if (modeBusyRef.current) return undefined;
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
    }, [sessionId, running, turns]);

    useEffect(function () {
      let track = costTrack.current;
      if (track.sessionId !== sessionId) {
        track = costTrack.current = { sessionId: sessionId, ready: false, turns: 0, cost: null, pending: 0 };
        setCostHistory(EMPTY_LIST);
      }
      if (stats === null || totalCost === null) return;
      if (!track.ready) {
        track.ready = true;
        track.turns = turns;
        track.cost = totalCost;
        track.pending = 0;
        return;
      }
      if (turns < track.turns || totalCost < track.cost - 1e-9) {
        costTrack.current = { sessionId: sessionId, ready: true, turns: turns, cost: totalCost, pending: 0 };
        setCostHistory(EMPTY_LIST);
        return;
      }
      const delta = totalCost - track.cost;
      if (turns > track.turns) {
        const bar = track.pending + delta;
        track.turns = turns;
        track.cost = totalCost;
        track.pending = 0;
        setCostHistory(function (previous) { return previous.concat([bar]).slice(-HISTORY_LIMIT); });
      } else if (delta > 0) {
        track.cost = totalCost;
        track.pending += delta;
      }
    }, [sessionId, stats, turns, totalCost]);

    function chooseMode(next) {
      if (modeBusyRef.current || !sessionId || !props.remoteReady || next === mode) return;
      modeGen.current += 1;
      loadGen.current += 1;
      const gen = modeGen.current;
      modeBusyRef.current = true;
      setModeBusy(true);
      setModeError(false);
      Promise.resolve(props.setSessionMode(sessionId, next)).then(function (applied) {
        if (gen !== modeGen.current) return;
        setMode(normalizeMode(applied) || next);
      }, function () {
        if (gen === modeGen.current) flash(T("dock.modeFailed"));
      }).then(function () {
        if (gen === modeGen.current) {
          modeBusyRef.current = false;
          setModeBusy(false);
        }
      });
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
    const lastCost = costHistory.length > 0 ? costHistory[costHistory.length - 1] : null;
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
    const modeDisabled = modeBusy || !props.remoteReady;
    const disabledModeTitle = !props.remoteReady || modeError
      ? T("dock.modeUnavailable")
      : modeBusy ? T("dock.modeBusy") : "";
    let testValue = "—";
    let testSub = T("dock.testsNone");
    let testDisplay = "none";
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
        blockedReason !== null ? e("p", { className: "pt-dock-hint" }, blockedReason) : null,
        compactView ? null : e("div", { className: "pt-dock-stats" }, statNodes),
        e("div", {
          className: "pt-dock-feedback" + (feedback !== null ? " is-visible" : ""),
          role: "status",
          "aria-live": "polite",
        }, feedback !== null ? feedback.text : ""),
      ));
  };
}
