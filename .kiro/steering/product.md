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

## Live app

- Live: https://petiht.com/midnight/
- Mirror (GitHub Pages): https://bastien509.github.io/manual-after-midnight/
- Desktop web browser, no login.

## Demo Story: "Mara at midnight" (for the video script)

Mara is a technical writer. It is 11:58 pm and lantern v3 ships at midnight.

**Hook (0:00 to 0:20):** a reader copies
`lantern glow set --illuminate --glow-radius 80` from a manual that looks
perfect, and the terminal answers "unknown flag".

**Haunted editor (0:20 to 1:10):** Mara drags the midnight clock from
10:00 pm (v1) to 11:00 pm (v2). Ghosts rise at the exact characters that
died. She repairs `--illuminate` in one click, and the new text glows amber,
then settles into ink. `--glow-radius` stays haunted and says why (removed,
no replacement). `--glwo` is flagged as unknown. At midnight (v3) the v2
rename is still repairable thanks to the release chain, and `--flicker` shows
as deprecated with a valid repair (`--effect=flicker`).

**Same truth in CI (1:10 to 1:40):** `mam check ... --via ...` exits 1 and
blocks the release. Kiro's release-docs-auditor answers `VERDICT: BLOCK`
through the MCP tools. (This needs Kiro connected to the MCP server; it is
not yet recorded in the journal.)

**How Kiro built it (1:40 to 2:20):** the spec (requirements, design,
tasks), steering, the hooks, the property-test counterexample, and honest
journal entries.

**Close (2:20 to 2:30):** Mara ships on time. Tagline, then both URLs.

## Hackathon Category

Costume Contest — Kiroween 2026
