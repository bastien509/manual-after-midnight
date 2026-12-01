# How Kiro built Manual After Midnight

Built from [`kiro-journal.md`](kiro-journal.md), an append-only log in which
corrections are added as new entries. Work done by other tools is kept apart
and listed under [Other tooling](#8-other-tooling).

## 1. Kiro surfaces used (IDE / CLI / Web / Crew) and how they differed

- **Kiro IDE: used.** It wrote the steering, the spec, the core engine, the
  CLI, the hooks, the first web editor and most of the MCP server
  (Milestones 0 to 4).
- **Kiro CLI: not used.** It is not installed on the dev machine.
  `command -v kiro-cli` finds nothing. `kiro --help` reports `Kiro 1.5.44`,
  the IDE launcher, whose options (`--diff`, `--goto`, `--agents`) cannot run
  a custom agent headless. So there is no IDE vs CLI comparison to report.
- **Kiro Web and Kiro Crew:** not used.

**The workspace-root lesson.** The IDE was opened on the parent folder
(`project build with kiro/`), not on the repo. Kiro therefore never loaded
the repo's `.kiro/settings/mcp.json`, and `createHook` wrote hooks to the
parent's `.kiro/hooks/`. Most of the "not observed" lines below come from
this.

## 2. Custom agents

`.kiro/agents/release-docs-auditor.json` uses the JSON agent format:
`name`, `prompt`, `tools`, `allowedTools`, `mcpServers`, `resources`.
design.md had planned a `.md` file and was updated to name the `.json`.

What it may do:
- Call `check_docs` once.
- Call `explain_finding` for every blocking finding.
- Answer `VERDICT: PASS` or `VERDICT: BLOCK (<n> blocking)`, with
  `file:line:column token type reason → repair`.
- Show repairs, but only through `apply_declared_repairs` with `dryRun: true`.

Only `check_docs` and `explain_finding` are auto-approved, so
`apply_declared_repairs` always asks. Its only file tool is `fs_read`.

**Why read-only:** an auditor that can write would hide the very breakage it
exists to report.

**Result: not run, not observed.** The agent was not invocable from the IDE
session, its MCP tools were not connected, and Kiro CLI is not installed.

## 3. Agent hooks and the workflows they automated

All three hooks were created with `createHook` in Milestone 2:

| Hook | Trigger | Runs |
|---|---|---|
| `docs-check` | PostFileSave on `demo/docs/*.md`, `demo/manifests/*.json` | `mam check` on the demo docs |
| `core-property-tests` | PostFileSave on `packages/core/src/**` | core vitest suite, incl. fast-check |
| `manifest-schema-test` | PostFileCreate on `demo/manifests/*.json` | `scripts/validate-manifests.mjs` |

**Honest log:**
- `createHook` wrote the hooks to the opened root. Copies in the repo's
  `.kiro/hooks/` were made with `cp` and edited by hand to fix their paths.
- **Correction:** the Milestone 2 entry first claimed a hook had fired after
  a save to `check.ts`. A later review compared timestamps: the edit was at
  19:51:31 and the hooks were created at 19:57:45. The claim was struck
  through in the journal, with the correction beside it.
- **2026-12-01:** a blank line was added to the manual and removed again,
  with both saves done by the agent's file tool. No hook output appeared,
  and the md5 was the same before and after. The `--via` update to
  `docs-check` is not made yet.

**Result:** no hook firing has been observed so far.

## 4. Spec-driven development vs vibe coding

`.kiro/specs/manual-after-midnight/` has three files:
- `requirements.md`: EARS-style rules (FR, AR, DR, CR) and acceptance
  criteria AC-1 to AC-10.
- `design.md`: the data model, pipeline, check rules and risks.
- `tasks.md`: one checklist per milestone, each ending in a demoable state.

No code was written until the spec was approved.

Where the spec stopped a wrong implementation:
- **AC-6, the text buffer is immutable while scrubbing.** The easy version
  of the slider would have re-run repair on every move. Because of AC-6,
  `SET_SCRUBBER` is a pure re-check, and test 1 in `App.test.tsx` asserts
  the buffer stays byte-identical while the slider moves v2 → v1 → v2.
- **Repair is a splice, not an mdast rewrite (AC-3, AC-10).** Re-serializing
  the Markdown would change bytes outside the flagged spans. `repair.ts`
  splices right-to-left into the original string instead.
- **"A replacement must exist in the target."** This rule was not in the
  first spec; a review found it (bug 12 in section 8). v2 deprecated
  `--wane → --dim`, but `glow set` has no `--dim`, so the repair produced a
  broken command. The rule was then written into design.md §2.4. The
  Milestone 3 brief told Kiro to treat it as correct and not to "fix" it, so
  the web app shows that finding's message without a Repair button.

## 5. Steering docs, and what made the biggest difference

`.kiro/steering/` has three files:
- `product.md`: the problem, the audience and the demo story.
- `tech.md`: the stack, the testing rules, the accessibility rules and the
  security rules.
- `structure.md`: the repo layout.

- **The invariants in `tech.md` made the biggest difference.** They put a
  fast-check suite in the repo from day one. They also taught a lesson: the
  first generators only ever produced removed long flags, so three of the
  properties could not fail. Naming a property is not the same as testing it.
- **The binding accessibility rules.** They are why every afterimage has an
  icon and a text label, why findings work by keyboard with
  `aria-describedby` text, and why `prefers-reduced-motion` turns off every
  glow.
- **"Do not touch" lists.** They lived in each milestone brief, not in
  steering. They kept Kiro out of `packages/core` while it built the web app
  and the MCP server. In hindsight they belong in `tech.md`.

## 6. MCP

`packages/mcp` (`@modelcontextprotocol/sdk`, stdio) has three tools:
- `check_docs`: findings in the same JSON shape as `mam check --json`.
- `explain_finding`: the finding's command line, the manifest change behind
  it, and whether it can be repaired.
- `apply_declared_repairs`: a dry run by default.

Every tool takes `docsPath`, `from`, `to` and an optional `via` list.

Security model (now in `tech.md`):
- The server never spawns a process.
- Paths are checked lexically, then again after `realpathSync`.
- It reads only `.md` and `.json`, and writes only `.md`.
- Manifest errors come back as tool errors.

Kiro wrote the first version and its in-memory-client tests. On their first
run, those tests caught a real security bug: `"../../etc"` answered
`Path not found` instead of refusing, so a client could probe which files
exist outside the workspace.

**Kiro config:** `.kiro/settings/mcp.json` runs
`node packages/mcp/dist/main.js`, with `autoApprove: []`.

**Real outputs, from a non-Kiro stdio client (not Kiro):**

```
TOOLS: check_docs, explain_finding, apply_declared_repairs
CHECK (v1 via v2 to v3): totalFindings=22 blocking=20
BY TYPE: {"renamed":10,"removed":9,"deprecated":2,"unknown":1}
explain renamed:489:--illuminate → "$ lantern glow set --illuminate --glow-radius 80"
  manifestChange {"kind":"renamed","from":"--illuminate","to":"--light-up"}
apply_declared_repairs (default): dryRun=true wouldChange=12 unresolved=10
```

**Kiro calling these tools: not observed** (see section 1). What the server
makes possible is that any MCP-capable agent can audit a manual against a
release before it ships.

## 7. Property-based testing, and what it caught that unit tests missed

`packages/core/tests/properties.test.ts` (fast-check):

| | Property |
|---|---|
| P1 | identical manifests → zero findings |
| P2 | repair changes no byte outside flagged spans |
| P3 | repair is idempotent (fresh findings, and the same findings twice) |
| P4 | round-trip: parsing never alters the source; a no-op repair returns it byte-for-byte |
| P5 | only findings with a declared replacement are repaired |
| P6 | every span sliced from the source equals its token |
| P7 | `checkRange([from, to])` equals `check(from, to)` |

**Generators (rebuilt in a review pass).** Every flag in `from` gets a fate
in `to`: kept, renamed, removed, or deprecated with a valid or a missing
replacement. The generated docs mix `--flag=value`, quoted arguments,
grouped short flags, prompts, continuations, CRLF and nested fences.

**What it caught.** The first fix for a stale-offset bug compared the text
at each span with its token. P3 shrank two counterexamples against it:
- `--x` renamed to `--x-v2`: the old span still reads `--x` inside the
  repaired text, so a second run produced `--x-v2-v2`.
- `--ab → --ab-next` shifted the line by 5 bytes, so the stale span of `c`
  in `-abc` landed on the `c` of `exec`, giving `exeC`.

No hand-written test had a rename that extends its own name. The fix:
`repair` re-parses the doc and splices only where the exact flag token still
sits. Both cases are now regression tests.

**Run against the Milestone 2 code,** the strengthened suite fails 4 of its
8 property tests (P3, P5, P6 ×2) and all 14 regression tests.

## 8. Other tooling

- **Claude Code (not a Kiro surface)** did the following passes, each
  recorded in the journal:
  - Milestone 2 review: 14 engine and CLI bugs, the property-suite rebuild.
  - Milestone 3 review: release chains (`checkRange`), web state fixes, the
    v3 demo manifest.
  - Design pass: the "Candlelit study" theme, with the lowest contrast
    measured at 5.6:1.
  - Finishing Milestone 4 after Kiro hit its credit limit: build, fixes,
    agent config.
  - Pre-push audit: caught a lockfile and zod 3 vs 4 mismatch that would
    have failed CI.
  - Repo creation and the GitHub Pages deploy.
- **GitHub Actions:**
  - `ci.yml` builds and tests every package and passed on the first push.
  - `pages.yml`'s first run failed at `Setup Pages`, because it started
    before Pages was enabled. A re-run deployed it.
- **Playwright** for the screenshots in `docs/img/`, and **Hostinger**
  hosting https://petiht.com/midnight/: both reported by the project owner.
  Neither is recorded in the journal.
