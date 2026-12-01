# Lantern User Manual

## Overview

`lantern` is a command-line tool for controlling configurable light sources.
It manages glow intensity, flicker patterns, and scheduled dimming sequences
across connected lantern devices.

This manual covers **lantern v1.0.0**.

---

## Installation

```sh
npm install -g lantern
```

Verify your installation:

```sh
lantern --version
```

---

## Quick Start

Light up a lantern at full intensity, then step down gracefully:

```sh
$ lantern glow set --illuminate --glow-radius 80
```

To add a flicker effect to an already-glowing lantern, combine short flags and
set a custom radius at the same time:

```sh
$ lantern glow set -qvyn \
  --illuminate \
  --glow-radius 60 \
  --flicker
```

---

## Commands

### `lantern glow set`

Configure the active glow of a lantern.

| Flag | Type | Description |
|---|---|---|
| `--illuminate` | boolean | Switch the glow on. |
| `--glow-radius <mm>` | integer | Radius of the glow, in millimetres. |
| `--wane` | boolean | Gradually reduce glow to zero. |
| `--flicker` | boolean | Enable the flicker animation. |
| `-q` | boolean | Suppress informational output. |
| `-v` | boolean | Verbose output. |
| `-y` | boolean | Skip confirmation prompts. |
| `-n` | boolean | Dry run; print what would happen without doing it. |

**Example — set a soft reading glow:**

```bash
lantern glow set --illuminate --glow-radius 40
```

**Example — scheduled wane at midnight:**

```console
$ lantern glow set --wane --illuminate
```

**Example — combined short flags with radius:**

```sh
lantern glow set -qy --illuminate --glow-radius 20
```

**Example — multi-line invocation for clarity:**

```bash
lantern glow set \
  --illuminate \
  --glow-radius 100 \
  --flicker
```

### `lantern dim`

Reduce glow to a target level.

| Flag | Type | Description |
|---|---|---|
| `--level <n>` | integer 0–100 | Target brightness level. |
| `--wane` | boolean | Use the gradual wane algorithm. |

```sh
lantern dim --level 25 --wane
```

### `lantern snuff`

Extinguish all glow immediately.

```sh
lantern snuff --force
```

### `lantern list`

List all known lanterns and their current state.

```sh
lantern list --all
```

---

## Advanced Usage

### Scripting with pipes and conditionals

Activate the lantern only if the previous step succeeded, then stream status to
a log file:

```sh
systemctl start lantern-daemon && lantern glow set --illuminate --glow-radius 50 | tee lantern.log
```

### Unknown flag example (typo)

The following invocation contains a typo. Manual After Midnight will flag
`--glwo` as `unknown`:

```sh
lantern glow set --glwo --illuminate
```

### Automation example

```bash
#!/usr/bin/env bash
# Nightly cycle: glow up at 20:00, wane at 23:00, snuff at midnight

# 20:00 — full brightness
lantern glow set \
  --illuminate \
  --glow-radius 80

# 23:00 — wane flag: fade slowly
lantern glow set --wane

# 00:00 — extinguish
lantern snuff --force
```

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `unknown flag: --illuminate` | Upgraded to v2.0 | Use `--light-up` instead |
| `unknown flag: --glow-radius` | Removed in v2.0 | No replacement; hardcoded in device firmware |
| `unknown flag: --wane` | Removed in v3.0 | Use `lantern dim --level 0` |

---

## Appendix: Flag History

| Flag | Introduced | Status in v2.0 | Status in v3.0 |
|---|---|---|---|
| `--illuminate` | v1.0 | renamed → `--light-up` | — |
| `--glow-radius` | v1.0 | removed | — |
| `--wane` | v1.0 | deprecated | removed |
| `--light-up` | v2.0 | ✓ | ✓ |
| `--flicker` | v1.0 | ✓ | deprecated |

---

*Manual After Midnight — documentation that haunts its own gaps.*
