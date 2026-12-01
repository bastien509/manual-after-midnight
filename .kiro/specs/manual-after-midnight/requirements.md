# Manual After Midnight — Requirements

**Status: Awaiting user approval**
**Kiroween 2026 — Costume Contest — Submission deadline Dec 4, 2026, 2:00 pm PT**

## 1. Purpose

`manual-after-midnight` finds command-line flags in Markdown documentation that
no longer exist in a given release manifest, marks their exact character
positions, and applies only explicitly declared replacements. It never executes
user input.

## 2. Stakeholders

- Technical writers (publish and update manuals for versioned CLIs)
- Release maintainers (audit docs before shipping)
- CI pipelines (fail a release when docs are out of date)
- MCP-capable agents, including Kiro (review docs PRs)

## 3. Functional Requirements — Core Engine (`packages/core`)

### 3.1 Markdown Parsing

- **FR-1.1** The system shall parse Markdown input using a source-position-aware
  parser (remark/mdast), such that every fenced code block node carries exact
  byte offsets into the original document.
- **FR-1.2** The system shall extract only fenced code blocks whose info string
  begins with `sh`, `bash`, `shell`, `console`, or `zsh`.
- **FR-1.3** The system shall record, for every command token (command,
  subcommand, long flag, short flag, grouped short flags, flag value, alias),
  the exact character span (start/end offsets) in the original file.
- **FR-1.4** The system shall handle `$` prompts, multi-line commands with `\`
  continuations, pipes (`|`), and `&&` chains by treating each segment as a
  distinct command for tokenization, while preserving original spans.
- **FR-1.5** The system shall parse and re-serialize an unrepaired document
  byte-for-byte identically (identity round-trip).

### 3.2 Manifests

- **FR-3.1** The system shall load a `cli-manifest.json` conforming to the
  JSON Schema in `schemas/cli-manifest.schema.json`.
- **FR-3.2** The manifest shall declare: tool name, version, commands →
  subcommands → flags, each flag with aliases, plus a `changes` section listing
  `removed`, `renamed` (from → to), and `deprecated` (with `replacement` and
  optional `note`) entries.
- **FR-3.3** The system shall reject a manifest that violates the schema with a
  validation error listing the failing paths.

### 3.3 Checking

- **FR-3.4** `check(doc, fromManifest, toManifest)` shall return findings for
  each token present in the *from* manifest but not the *to* manifest.
- **FR-3.5** Each finding shall carry: finding type (`removed`, `renamed`,
  `deprecated`, `unknown`), file, line, column, span, token, and message.
- **FR-3.6** A `renamed` finding shall reference the declared replacement.
- **FR-3.7** A `deprecated` finding shall be a warning (non-blocking) and shall
  reference the replacement if one is declared.
- **FR-3.8** An `unknown` finding is a token present in neither manifest, when
  the surrounding command is otherwise known.
- **FR-3.9** When `fromManifest` and `toManifest` are equivalent, `check` shall
  return zero findings.

### 3.4 Repair

- **FR-3.10** `repair(doc, findings)` shall apply only findings that have a
  declared replacement.
- **FR-3.11** `repair` shall not modify any byte outside the flagged spans of
  repaired findings.
- **FR-3.12** `repair` shall be idempotent: applying it twice yields the same
  output as applying it once.
- **FR-3.13** Removed-without-replacement and unknown findings shall be left
  unmodified and reported as unresolved.

## 4. Functional Requirements — Web Editor (`apps/web`)

- **FR-4.1** The app shall load a built-in demo set (the `lantern` manual and
  three manifests) and accept pasted or uploaded Markdown plus two manifests.
- **FR-4.2** A release scrubber (slider) shall switch the active comparison
  between manifest versions; the document text itself shall never change while
  scrubbing — only the haunting overlay changes.
- **FR-4.3** A removed token shall render as a hollow, faintly glowing
  afterimage at its exact span; a renamed token shall render a ghost of the old
  token with the new one materializing; unchanged tokens remain solid ink.
- **FR-4.4** A repair button shall appear only for findings with a declared
  replacement, and applying it shall change only the flagged span.
- **FR-4.5** The app shall export the repaired Markdown and a findings report
  in JSON and Markdown formats.
- **FR-4.6** The app shall require no login and be deployed at a public URL.
- **FR-4.7** The visual theme shall be a candlelit manuscript page (sepia ink,
  glowing afterimages) with no third-party logos, fonts, or music.

## 5. Functional Requirements — CLI (`packages/cli`)

- **FR-5.1** `mam check <docs-path> --from <v1.json> --to <v2.json>` shall
  print human-readable findings; `--json` shall print machine-readable JSON.
- **FR-5.2** The exit code shall be non-zero when blocking findings (removed,
  renamed, unknown — not deprecated) exist.
- **FR-5.3** `mam repair <docs-path> --from … --to … --write` shall apply
  declared replacements and write the result in place.
- **FR-5.4** The README shall include a ready-to-copy GitHub Actions example.

## 6. Functional Requirements — MCP Server (`packages/mcp`)

- **FR-6.1** The server shall expose tools `check_docs`, `explain_finding`, and
  `apply_declared_repairs` over stdio.
- **FR-6.2** The server shall be registered in this repository's Kiro MCP
  config and used during development on the repo's own demo docs.
- **FR-6.3** `check_docs` shall return structured findings (JSON); the server
  shall never execute user-provided commands.

## 7. Accessibility Requirements

- **AR-1** Findings shall never be distinguishable by color alone; each gets
  an icon and a text label.
- **AR-2** Text contrast shall meet WCAG AA.
- **AR-3** All findings shall be keyboard-navigable in a logical order.
- **AR-4** Each finding shall have screen-reader-accessible text.
- **AR-5** `prefers-reduced-motion` shall disable glow animations.

## 8. Demo Content Requirements

- **DR-1** A fictional CLI, `lantern`, with three manifest versions (v1.0,
  v2.0, v3.0) covering removed, renamed, and deprecated flags.
- **DR-2** A sample manual (~3 pages) containing at minimum: one removed flag,
  one renamed flag, one deprecated flag, a grouped short flag, a multi-line
  command, and one unknown/typo flag.

## 9. Hackathon Compliance Requirements

- **CR-1** Public GitHub repo, MIT license, complete run/test instructions.
- **CR-2** `/.kiro` committed at repo root, not gitignored.
- **CR-3** Public, no-login app URL (desktop web browser, stated in README).
- **CR-4** `docs/KIRO.md`, `docs/DEMO_SCRIPT.md`, `docs/DEVPOST.md` as specified.
- **CR-5** All code written from scratch during the submission window;
  standard libraries allowed; anything else disclosed in README.

## 10. Out of Scope (MVP)

- No execution of user commands.
- No semantic HTML/doc parsing beyond fenced code blocks.
- No multi-file workspace/project model (single doc per check).
- No plugin system or custom parser configuration.
- No server-side persistence (state is per-session in the browser).
- No mobile-specific UI.

## 11. Acceptance Criteria (EARS-style)

- **AC-1** When a doc contains `--glow-radius` and v2 removes it, the system
  shall return a `removed` finding whose span, sliced from the original text,
  equals `--glow-radius`.
- **AC-2** When v2 renames `--illuminate` to `--light-up`, the system shall
  return a `renamed` finding with `replacement: "--light-up"`.
- **AC-3** When the user clicks repair on a renamed finding, the system shall
  replace exactly the old flag's span with the new flag, and no other byte
  shall differ.
- **AC-4** When a token is absent from both manifests, the system shall return
  an `unknown` finding, and no repair button shall be offered for it.
- **AC-5** When identical manifests are checked, the system shall report zero
  findings (exit code 0 for `mam check`).
- **AC-6** When the scrubber moves from v1→v2→v3, the document text buffer
  shall remain byte-identical; only findings/overlay change.
- **AC-7** When `mam check` runs on docs with blocking findings, exit code
  shall be 1; with only deprecated findings, exit code shall be 0.
- **AC-8** When `prefers-reduced-motion` is active, no glow animation shall run.
- **AC-9** When a manifest fails schema validation, the system shall refuse
  to run the check and list the failing schema paths.
- **AC-10** When `repair` runs twice, the second run shall produce the same
  document as the first.
