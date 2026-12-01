# Manual After Midnight (Devpost draft)

> *Find the command-line flags that died while their documentation lived on.*

## Inspiration

A reader copies a command from a manual that looks perfect:

```
lantern glow set --illuminate --glow-radius 80
```

The terminal answers "unknown flag". Nothing on the page warned them. The
manual still reads perfectly, because prose does not break when a release
renames one flag and removes another. Only the commands do. The maintainer
then has to dig through release notes to find which release killed which
instruction.

That is a ghost story: the flag is dead, but its documentation still walks
around. So we made the ghosts visible.

## What it does

Manual After Midnight checks every fenced shell example in Markdown docs
against explicit release manifests. It never runs a command. It returns four
kinds of findings, each with an exact line, column and character span:

- **Renamed:** blocking, and repairable when the release declares the new
  name.
- **Removed:** blocking, with no repair.
- **Deprecated:** a warning.
- **Unknown:** in no release at all; probably a typo.

It follows whole release chains (v1 → v2 → v3), so a rename from v2 is still
repairable at v3, and an undeclared removal is never silent.

The same engine powers four surfaces:

1. **A haunted web editor.**
   - A candlelit manuscript page, and a release scrubber shaped as a
     midnight clock.
   - Dead flags stay in place as hollow afterimages. A renamed flag shows a
     ghost of the old name with the new one materializing beside it.
   - One click repairs a declared rename, and the new text glows amber
     before settling into ink.
   - Exports: repaired Markdown, findings as JSON, and findings as a
     Markdown report.
2. **`mam`, a CLI for CI.** `mam check docs/ --from v1.json --via v2.json
   --to v3.json` exits 1 on blocking findings.
3. **An MCP server** with `check_docs`, `explain_finding` and
   `apply_declared_repairs` (dry run by default), so any MCP-capable agent
   can audit docs before a release.
4. **`release-docs-auditor`, a Kiro custom agent** that uses those tools to
   answer `VERDICT: PASS` or `VERDICT: BLOCK`, and never writes files.

On the demo manual, comparing v1 → v2 gives 19 findings, 17 of them
blocking; 9 renames repair in one click, and a second repair run changes
nothing. Following the chain v1 → v2 → v3 gives 22 findings, 12 of them
repairable.

## How we built it

- **Spec first, with Kiro.** We wrote `requirements.md` (EARS-style
  acceptance criteria), `design.md` and `tasks.md`, and approved them before
  any code. Steering docs held the rules that never change: the property
  invariants, binding accessibility rules, and the MCP security model.
- **Engine.** A TypeScript monorepo:
  - `@mam/core` parses Markdown with mdast source positions.
  - A small hand-written tokenizer keeps exact spans through prompts,
    continuations, pipes and grouped short flags.
  - `repair` is a splice on the original string, so no byte outside a
    flagged span can change.
- **Tests:** 88 in total, all passing. Core has 61, including seven
  fast-check properties; the CLI, the MCP server (a real MCP client over an
  in-memory transport) and the React web app have 11, 5 and 11.
- **Hooks and journal.** Three Kiro hooks are set up to run the checker,
  the property tests and the manifest validation on save. We have not yet
  seen one fire. A development journal records every decision, including
  the ones that went wrong.

## Challenges we ran into

- **Tests that could not fail.** Our first property tests all passed because
  their generators never produced a single rename. Once rebuilt, the
  property tests found two bugs no unit test had. A rename that extends its
  own name was repaired twice (`--x` → `--x-v2-v2`). A stale span turned the
  `c` of `exec` into `exeC`.
- **Release chains.** A manifest only describes the step from the release
  before it. Comparing v1 directly with v3 called every v2 rename "removed",
  which left zero repair buttons at midnight. We fixed it by composing the
  releases in between.
- **A repair that breaks the command.** v2 deprecated `--wane` in favour of
  `--dim`, but `glow set` has no `--dim` flag. Now a replacement is offered
  only if it exists in the target release.
- **Honesty about tooling.** Some Kiro features did not run in our setup.
  The MCP connection, the custom agent run and a hook firing on save are all
  still unobserved, because the IDE was opened on the parent folder. The
  journal says so instead of pretending.

## Accomplishments we're proud of

- The spooky design does a job. The ghost is the smallest edit to make, and
  it sits at the exact characters, never in a separate report.
- Accessible by rule:
  - an icon and a text label on every afterimage;
  - full keyboard navigation;
  - screen-reader text for every finding;
  - every glow switched off under reduced motion;
  - a lowest measured text contrast of 5.6:1.
- Repair can only ever apply what a release declares, and property tests
  check that guarantee on every run.
- An append-only journal, including the entries that correct earlier claims.

## What we learned

- Naming an invariant is not the same as testing it. A property is only as
  strong as its generator.
- A spec is most useful when it says what must *not* happen: the text never
  changes while scrubbing, and repair never touches a byte outside its span.
- Which folder Kiro opens decides whether it loads your hooks and MCP
  config.

## What's next

- Generate manifests from real CLIs' `--help` output, so maintainers don't
  write them by hand.
- Annotate pull requests with findings inline (GitHub Checks), instead of a
  failing CI log.
- More shells and syntaxes: PowerShell, fish, Windows `cmd` examples.

## Built with

- Kiro
- TypeScript
- React
- Vite
- remark / mdast (`mdast-util-from-markdown`, `unified`)
- ajv
- fast-check
- vitest
- commander
- Model Context Protocol SDK
- zod
- GitHub Actions
- GitHub Pages

## Try it

- **Live app:** https://petiht.com/midnight/
- **Mirror:** https://bastien509.github.io/manual-after-midnight/
- **Repo:** https://github.com/bastien509/manual-after-midnight
- **Category:** Costume Contest (Kiroween 2026)
- **Platform:** desktop web browser, no login
