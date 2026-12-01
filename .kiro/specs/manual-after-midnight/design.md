# Manual After Midnight — Design

## 1. Architecture Overview

```
                 ┌──────────────────────────────┐
                 │  apps/web (React + Vite)      │
                 │  haunted editor + scrubber    │
                 └──────────┬───────────────────┘
                            │ imports
       ┌────────────────────┼────────────────────┐
       │                    │                    │
┌──────┴───────┐    ┌───────┴──────┐    ┌────────┴───────┐
│ packages/cli │    │ packages/core│    │ packages/mcp   │
│ mam check/   │───▶│ parse/diff/  │◀───│ MCP server     │
│ repair       │    │ repair       │    │ (stdio)        │
└──────────────┘    └──────────────┘    └────────────────┘
                            │
                    schemas/cli-manifest.schema.json
```

All logic lives in `@mam/core`. The CLI, MCP server, and web editor are thin
shells over the same engine, guaranteeing consistent behavior across surfaces.

## 2. Core Engine

### 2.1 Data model (`src/types.ts`)

```ts
interface Span { start: number; end: number }        // offsets in original text

type FindingType = 'removed' | 'renamed' | 'deprecated' | 'unknown';

interface Finding {
  type: FindingType;
  token: string;          // e.g. "--glow-radius"
  span: Span;
  line: number;           // 1-based
  column: number;         // 1-based
  command: string;        // e.g. "lantern glow"
  replacement?: string;   // only for renamed / deprecated-with-replacement
  note?: string;          // maintainer's note from manifest
  message: string;        // human-readable
  blocking: boolean;     // removed/renamed/unknown = true, deprecated = false
}
```

### 2.2 Parsing pipeline (`src/parse.ts`)

1. `remark().parse(doc)` → mdast with `position` (we pass `{ position: true }`).
2. Walk the tree; collect `code` nodes of type `fenced`-style with qualifying
   info strings. For each, use the node's start/end offsets to slice the raw
   fence content **from the original text** (never re-serialize — this is the
   key to byte-exact spans and the round-trip property).
3. Line-split the fence content. For each line:
   - Strip a leading `$` or `%` prompt (record offset shift).
   - Handle `\` continuations by joining lines but keeping per-segment offsets.
   - Split on `&&` and `|` (top-level, not inside quotes).
   - Tokenize each command segment: first token = command, subsequent known
     subcommands, then flags via a small hand-written tokenizer that
     understands `--flag`, `--flag=value`, `--flag value`, `-f`, grouped
     `-abc`, and `--` end-of-flags. Quoted strings are one token.
4. Emit `Token[] { text, span, kind, command }`.

**Why hand-written tokenizer:** the token grammar for shell-ish examples is
small and we need exact spans; a full shell parser (tree-sitter) is heavy and
its spans don't align to raw file offsets after our prompt/continuation
preprocessing. The tokenizer is pure and returns spans relative to the
original document.

### 2.3 Manifest model (`src/manifest.ts`)

```jsonc
{
  "tool": "lantern",
  "version": "2.0.0",
  "commands": {
    "glow": {
      "subcommands": {
        "set": { "flags": { "--illuminate": { "aliases": ["--light"] } } }
      }
    }
  },
  "changes": {
    "removed":   [{ "flag": "--glow-radius", "command": "glow set" }],
    "renamed":   [{ "from": "--illuminate", "to": "--light-up", "command": "glow set" }],
    "deprecated": [{ "flag": "--wane", "replacement": "--dim",
                     "note": "wane is soft-deprecated", "command": "glow set" }]
  }
}
```

- Validated with `ajv` against `schemas/cli-manifest.schema.json`.
- `toManifest.changes` is the source of truth for finding classification.
  `check` also consults both manifests' flag tables for `unknown` detection.

### 2.4 Diff logic (`src/check.ts`)

For each token that is a flag (long/short/grouped) of a command whose first
word is the manifest's `tool` (other tools are ignored):

1. If in `to.changes.deprecated` → `deprecated` (warning), replacement if
   declared. (Checked first: a deprecated flag is still present in `to`.)
2. Else if in `to` → OK.
3. Else if in `to.changes.renamed.from` → `renamed`, replacement = `to`.
4. Else if in `to.changes.removed` → `removed`.
5. Else if in `from` but not in `to`, with no declared change → `removed`
   ("declares no change for it"). Comparing non-adjacent releases (v1 → v3)
   must never pass silently.
6. Else if the command itself is known in either manifest → `unknown`.
7. Grouped short flags `-abc` are decomposed; each finding targets the single
   dead letter's span (the smallest actionable edit). A group with no known
   letter is one `unknown` finding over the whole group.

**Replacement rule:** a declared replacement is only offered (and repaired)
when it is itself a flag of the same command in `to`. Otherwise the message
says why and the finding stays unresolved. For `--flag=value` the finding
targets the flag name only, so a repair keeps the value.

**Command path:** a bare word after the first flag is a value, not a
subcommand; the path is resolved to the longest prefix a manifest declares.

**Blocking:** removed, renamed, unknown. Deprecated = warning only.

### 2.5 Repair (`src/repair.ts`)

- Input: original doc + findings. Filter to `replacement != null`.
- Sort by span start descending; splice replacements into a copy of the
  original string. Working right-to-left keeps earlier offsets valid.
- Nothing else is touched. Idempotence: after replacement, the new token is
  valid in `to`, so a re-check yields no finding for that span; already-repaired
  spans contain the new token, which is not in the diff set.
- Output: `{ doc, applied: Finding[], unresolved: Finding[] }`.

### 2.6 Round-trip guarantee

We never re-serialize the document from mdast. The "re-serialize" the property
tests check is: `parse → extract tokens → render doc by slicing original by
token spans` must reconstruct the original bytes. In practice the property is:
any transformation `repair` performs is a pure splice on the original string.
We implement `serialize(doc, tokens)` as identity over the original input
because parse never mutates; the property test asserts this with fast-check.

## 3. Web Editor

- Vite + React, no state library needed; `useReducer` over a `DocSession`
  state machine: `loading → clean → haunted`.
- Layout: manuscript page center, findings margin list right, scrubber top.
- Rendering: the document is displayed as a token-interleaved React tree.
  Each token is a `<span>` with `data-finding-type`; ghosts are CSS
  (outline, faint glow via `box-shadow`/`text-shadow`) driven by a CSS custom
  property per finding type. The "materializing" renamed token is an
  overlay of old (ghost) + new (faded → solid on repair).
- Scrubber = `<input type="range">` over the manifest version list. Changing
  it re-runs `check` against adjacent manifest pairs; the text buffer is never
  rewritten (only the repair action writes, and it produces a new buffer).
- Exports: Blob downloads (`.md`, `.json`, findings `.md` report).
- Styling: hand-rolled CSS, sepia palette, system fonts (no font downloads).
- Keyboard: findings list is a roving-tabindex list; arrow keys move, Enter
  triggers repair where available. Each item has `aria-describedby` pointing
  at a visually-hidden explanation block.

## 4. CLI

`commander`-based, thin: resolve docs path (file or dir glob of `**/*.md`),
load + validate manifests, run core, format. Human output uses symbols +
type labels (not color-only). `--json` emits the findings array. Exit codes:
0 clean, 1 blocking findings, 2 usage/schema error.

## 5. MCP Server

- Uses `@modelcontextprotocol/sdk` over stdio.
- Tools (all take `docsPath`, `from`, `to` and optional `via[]`; with `via`
  they follow the release chain through `checkRange`):
  `check_docs` (same JSON as `mam check --json`),
  `explain_finding({ …, file, findingId })` (finding + its command line +
  the manifest change that caused it + whether it can be repaired),
  `apply_declared_repairs({ …, dryRun = true })`.
- Security: no process is ever spawned; every path must stay inside the
  workspace root (lexical check first, then realpath); reads only .md/.json,
  writes only .md and only with `dryRun: false`; tool output uses
  workspace-relative paths.
- Entry point `packages/mcp/dist/main.js`; registered in
  `.kiro/settings/mcp.json` for this repo, used by Kiro during development on
  our own demo docs.

## 6. Custom Agent — `release-docs-auditor`

`.kiro/agents/release-docs-auditor.json` (Kiro's JSON agent format): a
read-only review agent. It calls `check_docs`, then `explain_finding` for
every blocking finding, shows declared repairs with
`apply_declared_repairs` (dry run only), and answers `VERDICT: PASS` or
`VERDICT: BLOCK (n blocking)` with one line per finding. Only the two
read-only tools are auto-approved; the repair tool always asks. Meant to run
from the Kiro IDE and from Kiro CLI in CI.

## 7. Testing Strategy

- Unit: tokenizer edge cases (prompt, continuation, grouped flags, pipes, `&&`,
  quotes), manifest validation failures, diff classification, repair splice.
- Property (fast-check): the six invariants from tech.md. Arbitrary docs are
  generated from a generator that composes valid/invalid flags into fenced
  blocks; arbitrary manifests are generated from the schema.
- The save hook (below) runs property tests on `packages/core/src/**` saves.

## 8. Agent Hooks (`.kiro/hooks/`)

| Hook | Trigger | Action |
|---|---|---|
| `docs-check` | PostFileSave, `docs/**/*.md` or `manifests/*.json` | run `mam check demo/docs --from … --to …`, report |
| `core-property-tests` | PostFileSave, `packages/core/src/**` | `npx vitest run --property` on core |
| `manifest-schema-test` | PostFileCreate, `manifests/*.json` | revalidate all manifests + update demo set |

## 9. Deployment

`apps/web` → `vite build` → GitHub Pages via Actions (a workflow that also
runs tests, satisfying the "app behaves as in video" gate). Public URL, no
login. Desktop browser target stated in README.

## 10. Key Design Decisions

| Decision | Alternatives | Rationale |
|---|---|---|
| Hand-written tokenizer | tree-sitter-bash, shell-quote | exact spans relative to original file, no native deps, deterministic |
| String-splice repair | mdast rewrite | mdast re-serialization loses formatting; splice guarantees byte-exact untouched regions |
| `to` manifest's `changes` as truth | diffing two flag tables | explicit maintainer intent; enables `renamed` vs `removed` distinction and declared replacements |
| findings in overlay, never text | inline squiggles | old text stays visible (core product idea); text buffer only changes on repair |
| No execution, ever | shelling out to `--help` | safety + reproducibility; also a hard hackathon requirement |

## 11. Risks

- **R1** mdast offsets vs raw slicing mismatch (CRLF on Windows) → mitigate:
  normalize line endings only in-memory for tokenization, keep original string
  for splices; property test AC-1 catches regressions.
- **R2** Tokenizer ambiguity (e.g. `--flag=value` with `=` in value) →
  explicit grammar + unit tests; values are not diffed, only flags.
- **R3** Scrubber across 3 versions needs pairwise manifests → demo set
  defines adjacent pairs; arbitrary user uploads get a 2-version comparison.
