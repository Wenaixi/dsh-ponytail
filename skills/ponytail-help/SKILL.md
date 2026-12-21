---
name: ponytail-help
description: >
  Quick-reference card for all ponytail modes, skills, and commands.
  One-shot display, not a persistent mode. Trigger: /ponytail-help,
  "ponytail help", "what ponytail commands", "how do I use ponytail".
---

# Ponytail Help

Display this reference card when invoked. One-shot, do NOT change mode,
write flag files, or persist anything.

## Levels

| Level | Trigger | What change |
|-------|---------|-------------|
| **Lite** | `/ponytail lite` | Build what's asked, name the lazier alternative in one line. |
| **Full** | `/ponytail full` | The ladder enforced: YAGNI → stdlib → native → one line → minimum. Default. |
| **Ultra** | `/ponytail ultra` | YAGNI extremist. Deletion before addition. Challenges requirements before building. |

Level sticks until changed or session end. Bare `/ponytail` only reports the
current level; switch with `/ponytail full|lite|ultra|off`.

## Skills

| Skill | Trigger | What it does |
|-------|---------|--------------|
| **ponytail** | `/ponytail full|lite|ultra` | Lazy mode itself. Simplest solution that works. |
| **ponytail-review** | `/ponytail-review` | Over-engineering review: `L42: yagni: factory, one product. Inline.` |
| **ponytail-audit** | `/ponytail-audit` | Whole-repo over-engineering audit: ranked list of what to delete. |
| **ponytail-debt** | `/ponytail-debt` | Harvest `ponytail:` shortcut comments into a tracked ledger. |
| **ponytail-gain** | `/ponytail-gain` | Measured-impact scoreboard: less code, less cost, more speed. |
| **ponytail-help** | `/ponytail-help` | This card. |

DSH exposes the six skills through the `/ponytail` slash-command family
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
