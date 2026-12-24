---
name: ponytail-help
description: >
  Quick reference for ponytail levels, skills and commands. One-shot display.
  Use for /ponytail-help, "ponytail help", "how do I use ponytail".
---

# Ponytail Help

Display this reference card when invoked. One-shot, do NOT change mode,
write flag files, or persist anything.

## Levels

| Level | Trigger | What change |
|-------|---------|-------------|
| **Lite** | `/ponytail lite` | Build what was asked, and name the smaller option in one line. |
| **Full** | `/ponytail full` | The smallest complete change, a check where the logic needs one, and a reply that names what was skipped or any risk. Default. |
| **Ultra** | `/ponytail ultra` | Also questions the request and pushes back before building. |

Level sticks until changed or session end. Bare `/ponytail` only reports the
current level; switch with `/ponytail full|lite|ultra|off`.

## Skills

| Skill | Trigger | What it does |
|-------|---------|--------------|
| **ponytail** | `/ponytail full|lite|ultra|off` | Lazy mode itself: least new code, clear replies that name skipped work and risks. |
| **ponytail-review** | `/ponytail-review` | Quality review of a change: bugs, security, load, missing tests, speed, and what to cut. Each finding says what goes wrong and how to fix it. |
| **ponytail-audit** | `/ponytail-audit` | The same quality review for the whole repo, ranked. |
| **ponytail-debt** | `/ponytail-debt` | Harvest `shortcut:` comments into a tracked ledger. |
| **ponytail-gain** | `/ponytail-gain` | Measured-impact scoreboard: less code, less cost, more speed. |
| **ponytail-task-to-pr** | `/ponytail-task-to-pr` | A task in, a reviewed GitHub PR out: code, PR, then review rounds until nothing is left. Runs only when you call it. |
| **ponytail-help** | `/ponytail-help` | This card. |

DSH exposes the seven skills through the `/ponytail` slash-command family
above; this plugin supports DSH only.

## Deactivate

Say "stop ponytail" or "normal mode". Resume with `/ponytail full|lite|ultra`.
`/ponytail off` also works.

## Configure Default Mode

Default mode = `full`, auto-active every session. Change it:

**Environment variable** (highest priority):
```bash
export PONYTAIL_DEFAULT_MODE=ultra
```

**Profile patch** (`profiles/<name>/cordis.patch.yml`, entry `- id: ponytail`):

```yaml
config:
  defaultMode: lite  # off|lite|full|ultra
```

The plugin config card writes the patch for you once it renders;
`/ponytail default <mode>` does the same from a prompt. Set `"off"` to
disable auto-activation on session start, activate manually with
`/ponytail full|lite|ultra` when wanted.

Resolution: env var > profile patch > built-in `full`. The card shows all three
sources and which one wins, so a level that "looks" set but is shadowed is
visible instead of silently ignored.

## Update

```bash
dsh plugin --profile <name> add @wenaixi/dsh-ponytail
```

After a rebuild, the new artifact is loaded at the next profile recomposition
(a patch change or a `dsh plugin` operation). To apply it immediately, restart
the host or enable HMR source watching (`root` in the `hmr` entry). A fresh
install only needs a refresh.

## More

Full docs + examples: https://github.com/Wenaixi/dsh-ponytail#readme
