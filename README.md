# dsh-ponytail

[English](./README.md) | [简体中文](./README.zh-CN.md)

[![npm](https://img.shields.io/npm/v/@wenaixi%2Fdsh-ponytail?label=npm&color=CB3837)](https://www.npmjs.com/package/@wenaixi/dsh-ponytail)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.4.x-7c3aed)](https://github.com/deepseek-ai/deepseek-harness)
[![Node](https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-5FA04E)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-%3E%3D10-F69220)](https://pnpm.io)

<p align="center">
  <img src="./assets/logo.png" alt="@wenaixi/dsh-ponytail" width="128" height="128"><br/>
  <em>The best code is the code you never wrote.</em>
</p>

A DeepSeek Harness (DSH) port of [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail), maintained independently (ADR-0010). Injects the smallest-complete-change prompt directly into system prompts, provides 7 specialized skills, and registers zero tools.

## What it is

A counter-weight to LLM boilerplate and over-engineering: deletion over addition, boring over clever, and fewest files possible. Challenge requirements before writing code (YAGNI), prioritize existing functions and standard libraries, and solve in one line when possible.

Features a **Zero Cache Miss Architecture** (ADR-0012): once a session is activated, its SystemPrompt baseline stays locked, and in-session level switches take effect through reminders appended to the current user message, leaving the historical prompt / KV cache prefix byte-identical across long conversations. Ships as a pure `dsh.bundle`, registers no HTTP endpoints, and stores state only under the active profile directory (`profiles/<name>/ponytail/`) or `$DSH_HOME/ponytail` when no profile directory is available. Its Cordis effects are disposed on unload. Rebuilt artifacts load at the next profile recomposition (a patch change or a `dsh plugin` operation); enable HMR source watching or restart the host to apply a rebuild immediately.

## Install

Needs the DSH runtime (`>=0.4.0-alpha.1 <=0.4.99`, `npm i -g @deepseek-ai/dsh`); the old 0.3.x line is no longer supported. Node and pnpm floors are in the badges above. Examples use the `web` profile; substitute your own profile name.

```bash
# Install
dsh plugin --profile <profile> add @wenaixi/dsh-ponytail

# Remove
dsh plugin --profile <profile> remove @wenaixi/dsh-ponytail

# Inspect composed patch tree
dsh --profile <profile> --dump-config | grep -A2 ponytail
```

## Usage

```
/ponytail            Report the current level (does not switch)
/ponytail full       Switch to full mode (default complete rules)
/ponytail lite       Do the bare minimum
/ponytail ultra      Challenge the requirement itself first
/ponytail off        Disable injection
/ponytail default lite   Persist default across sessions
stop ponytail        Equivalent to off (exact match)
```

Persisted defaults accept `off`, `lite`, `full`, and `ultra`. `review` is a temporary pointer mode triggered by `/ponytail-review` and is not stored as a default or session baseline. Bare `/ponytail` only reports the current level; `stop ponytail` and `/ponytail off` switch the current session off.

Intensity levels reset on each new session according to `env > Profile patch > fallback full`. Therefore, `/ponytail <level>` is session-scoped. To persist across restarts and new sessions, use `/ponytail default <level>`. `PONYTAIL_DEFAULT_MODE` is captured once when the plugin is applied; changing or removing it at runtime takes effect after the profile is reloaded or the host restarted. Profile patch values are read live when the settings service reports changes.

### Composer dock strip

The plugin adds a strip above the composer (`conversation.input.dock`, id `ponytail-qstrip`). It starts in the one-row compact view and expands on demand:

- **Compact** is the default view: the current session level, cost total with last-turn (or average) cost, agent time, turn count, and **Review / Audit / Board / Details** on one row. **Details** expands the strip.
- The expanded view exposes **off / lite / full / ultra**. Clicking one submits `/ponytail <mode>` as a normal user command in the current session, matching Ponytail's Claude Code band: the switch stays visible in the conversation and Ponytail's own command handler remains the single source of logic. `ctx.remote.ponytail.sessionMode` is only used to read the active level; the profile-wide default stays under the settings panel. **Copy** copies the last assistant reply. **Review**, **Audit**, and **Board** run `/ponytail-review`, `/ponytail-audit`, and `/ponytail-gain` when the composer is empty and idle. Mode and quick-action buttons are disabled while a draft or attachments exist or a turn is running, so a click never discards input; the reason remains available as each button's tooltip, with no extra hint line to shift the layout. **Compact** collapses the strip and never sends `/compact` or changes composer input.
- **tokens** and **agent time** come from the `tokenUsage` and `sessionStats` session projections; agent time is model plus tool wall time, averaged per completed turn. **cost**, its sparkline, and the compact cost readings price provider-reported token buckets using built-in published USD rates as the primary path for all providers (direct DeepSeek API, OpenCode, CommandCode, and other listed models). A provider-native `commandCodeTurnCost` projection is used only when a model is missing from the rate table. The sparkline uses per-turn assistant usage for the latest 24 priced turns. Cost stays hidden when neither a known rate nor a native projection exists. No separate cost plugin is required.
- **tests** reads the latest completed shell test run in the conversation (Node's test runner, Vitest, Jest, pytest, Cargo, Go, dotnet, and Mocha summaries). Passing counts are green, failures or non-zero exits are red, and a later file-editing tool call marks the result stale until tests are run again. The column is hidden until a test run exists; once one does, the compact strip shows its pass/fail chip in place of the turn count.

### Zero Cache Miss Architecture

For an activated session with the main `ponytail` skill enabled, switching intensity levels within the session or updating global default configurations keeps the top-level SystemPrompt baseline **strictly byte-identical and static**.

Mode transitions take effect dynamically by appending an incremental system notification (`<system-reminder>`) at the end of the current user message (aligned with the official `dsh-tool-skill` catalog update pattern, ADR-0012). This protects the historical KV Cache / Prompt Cache prefix across multi-turn conversation history, eliminating prefill recalculations and latency spikes.

Mode reminders are committed only after the host writes them into session history (`session/event` with `source.kind: 'ponytail-mode-update'` and the matching id). If a request is aborted, cancelled, or the reminder is not persisted, it is regenerated on retry or on the next turn.

Exceptions and boundaries: explicitly resetting to the default (`unset` in the panel) is not an in-session switch but a withdrawal of the persisted patch value; follow-type sessions then fall back to the next level in the priority chain and rebase their prompt baseline. Disabling the main `ponytail` skill suppresses all ladder injection and mode reminders until it is re-enabled. New sessions created while the global mode is off store an inactive placeholder and render no prompt; when first activated, their baseline locks to the effective level (including when restored from disk in another process), not a stale full baseline.

## Skills

| Skill | Description |
|---|---|
| `/ponytail` | Core mode: smallest complete change, lazy senior dev mindset |
| `/ponytail-review` | Quality review of a change: bugs, security, load, tests, speed, and code to cut |
| `/ponytail-audit` | Whole-repo quality audit, ranked with concrete fixes |
| `/ponytail-debt` | Harvest `shortcut:` (and older `ponytail:`) comments into a debt ledger |
| `/ponytail-gain` | Measured-impact scoreboard from the agentic benchmark |
| `/ponytail-task-to-pr` | Turn a task into a reviewed GitHub PR, up to 10 review rounds; runs only when called |
| `/ponytail-help` | Quick reference card for modes, commands, and skills |

## Skill Bodies and Description Languages

Skill bodies are based on the upstream DietrichGebert/ponytail English originals and carry registered local rewrites (DSH host adaptations and measured corrections). The per-skill rewrite list lives in [`docs/upstream-rewrites.md`](https://github.com/Wenaixi/dsh-ponytail/blob/main/docs/upstream-rewrites.md) and is asserted by `scripts/verify.mjs`, so an upstream sync cannot silently overwrite a local fix.

Model catalog views and configuration forms share the exact same description string, governed by `skillDescriptionLang` (three-state: explicit Chinese `zh` / explicit English `en` / unconfigured `auto`). When unconfigured, it follows the host's explicit `locale.preference`; if that is unset, it reads the OS/ICU locale used by the desktop process, selecting Chinese only for a `zh` primary language subtag and falling back to English otherwise, matching DSH's own English fallback. Explicit selection locks the language. Canonical descriptions reside in `skills/descriptions.zh.json` and `skills/descriptions.en.json`, served live via `ctx.remote.ponytail.snapshot()`. When a description entry is missing or its file cannot be read, that item falls back to the built-in short description for the current language, then to the skill's `SKILL.md` frontmatter, and finally to its id; the panel and model catalog share this path.

## Configuration Panel

The card detail view provides an embedded settings panel: intensity level control, toggle switches for all 7 skills (disabling the main `ponytail` skill turns off the entire prompt injection and mode reminders), a one-click reset button, and a 3-tier priority diagnostic chain displaying environment variables, profile patches, and built-in fallbacks with their active hit states. The reset confirmation names the deployment-default level that will apply after reset, or explains that an environment lock keeps the runtime level unchanged.

The level segmented control reflects only the actual persisted configuration. When `defaultMode` is not configured in the patch, the control highlights the appended `unset` segment. The currently active runtime level is displayed distinctly in the diagnostic header text.

Configuration reads and writes use two official DSH channels:

| Channel | Scope | Target |
|---|---|---|
| `ctx.configForms.get('ponytail')` | Level, skill toggles & description language with revision conflict checking | `profiles/<name>/cordis.patch.yml` |
| `ctx.remote.ponytail.snapshot()` | Active runtime level & 3-tier diagnostic chain (read-only) | In-memory RPC |

Profiles lacking a full UI service bundle (headless, CLI) fall back gracefully to `profiles/<name>/ponytail/config.json`, fully aligned with the latest DSH pure profile architecture. If the host's settings service starts after the plugin or is replaced during a profile reload, configuration reads and writes follow the new service instance; late write rejections from an old instance are ignored. Without a settings service, non-normalizable string `defaultMode` values remain visible in the diagnostic chain instead of being silently normalized to a valid level.

## Upstream Mapping

The six hooks from upstream `hooks/` are consolidated into a single DSH Cordis plugin:

| Upstream | DSH Implementation |
|---|---|
| `ponytail-config.js` | `src/ponytail-config.ts` |
| `ponytail-instructions.js` | `src/ponytail-instructions.ts` (single entrypoint `renderPromptSection`) |
| `ponytail-state.js` | `src/ponytail-state.ts` (flag file I/O, session baseline manager, reload) |
| `ponytail-activate.js` | `src/ponytail.ts` (`agent/created` hook) |
| `ponytail-mode-tracker.js` | `src/ponytail-commands.ts` (`createCommandDispatcher`) |
| `ponytail-subagent.js` | `src/ponytail.ts` (`agent/created`, `PONYTAIL_SUBAGENT_MATCHER`: comma-separated case-insensitive literals) |

Prompts are injected via `systemPrompt.section('ponytail')` at `order: 50`, positioned neatly between the `persona` prefix (0) and the first tool section `TOOL_BASH` (1000). When switched to `off`, no prompt text is produced (zero tokens), but each turn still performs a lightweight state sync (reading the settings and the flag file). Flags and configurations are scoped per profile directory, ensuring full multi-instance isolation.

## Development

```bash
pnpm typecheck              # tsc --noEmit
pnpm build                  # tsc into lib/, scripts/build-client.mjs generates lib/client.js
node scripts/verify.mjs     # Static contract gates: artifacts, skills, zero tools, slots, locales
node scripts/docs-verify.mjs # Documentation and version consistency gates
pnpm test                   # Behavior suite plus the Node suites listed in package.json test
node scripts/behavior.test.mjs  # Fast loop: behavior suite only
node scripts/update-badges.mjs --check     # README badges match engines.dsh
node scripts/pack-variant.mjs dsh-ponytail  # Variant pack smoke in a temp dir (no publish)

dsh --profile <profile> --patch ./cordis.patch.yml --dump-config  # Verify patch parsing
dsh web --patch ./cordis.patch.yml   # Hot reload dev runner
```

Platform-dependent tests declare their prerequisite through `node:test` and skip instead of failing (for example symlink-permission cases on Windows and POSIX permission-bit cases). A skip means the current environment did not exercise that case; it is not a pass.

## License

MIT. Full text in [LICENSE](./LICENSE).

## Credits

- Upstream [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail)
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) for the plugin architecture and runtime
- [dsh-plugin-dev](https://github.com/Wenaixi/dsh-plugin-dev) for DSH plugin development patterns and architectural guidelines
