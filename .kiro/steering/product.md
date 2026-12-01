# Product Steering — Manual After Midnight

## Problem

After a CLI release, a manual can still read perfectly even though a flag in a
copied example no longer exists. Readers discover the breakage only when the
command fails at runtime. Maintainers must then trace which release removed or
renamed which flag and decide whether to update the docs manually.

Manual After Midnight solves this without executing anything. It cross-references
every fenced shell example in a Markdown document against an explicit, versioned
release manifest, identifies removed and renamed flags, and renders them as ghostly
afterimages at their exact character positions in the document.

## Audience

- **Technical writers** who publish and update manuals for versioned CLI tools.
- **Release maintainers** who cut new versions and need to audit documentation before shipping or in CI.

Both audiences are comfortable with Markdown and JSON but may not write code.

## Tagline

> *Find the command-line flags that died while their documentation lived on.*

## Demo Story (for the video script)

**Opening hook (0:00–0:20):** A short, well-formatted `lantern` manual is on
screen. A user copies a command from it and runs it. The terminal prints
`unknown flag: --glow-radius`. The manual looks fine. The flag just … died.

**Core demo (0:20–1:10):** Open the web editor. Load the `lantern` manual and
drag the release scrubber from v1.0 → v2.0. At the exact positions of `--glow-radius`
and `--illuminate`, ghost outlines appear. The renamed flag (`--illuminate` →
`--light-up`) shows a repair button; one click replaces it. The removed flag
stays unresolved with a plain explanation. The unknown/typo flag (`--glwo`) is
flagged separately.

**CI demo (1:10–1:40):** `mam check docs/ --from v1.json --to v2.json` exits 1
in a terminal. The same MCP tool `check_docs` is called from inside Kiro and
returns a structured findings report.

**How Kiro built it (1:40–2:20):** Show the spec driving implementation, a save
hook firing and reporting findings, and a property-based test counterexample that
caught a real bug.

**Close (2:20–2:30):** One-sentence impact, call to action.

## Hackathon Category

Costume Contest — Kiroween 2026
