# Manual After Midnight

> *Find the command-line flags that died while their documentation lived on.*

A linter for Markdown manuals of versioned command-line tools. It checks every
shell example against explicit release manifests, without running anything,
and leaves a ghost at the exact characters a release broke.

| | |
|---|---|
| 🕯️ **Live app** (no login) | https://petiht.com/midnight/ |
| 🪞 **Mirror** (GitHub Pages) | https://bastien509.github.io/manual-after-midnight/ |
| ▶️ **Demo video** | https://www.youtube.com/watch?v=Rn4BkYISFgE |
| 💻 **Source code** | https://github.com/bastien509/manual-after-midnight |
| 🧭 **Kiro spec, steering, hooks, agent** | [`.kiro/`](.kiro) |
| 🤖 **How Kiro was used** | [`docs/KIRO.md`](docs/KIRO.md) |
| 📓 **Kiro journal** (day by day) | [`docs/kiro-journal.md`](docs/kiro-journal.md) |
| 🔌 **MCP server** | [`packages/mcp`](packages/mcp) |

**Category:** Costume Contest (Kiroween 2026) · **Platform:** desktop web browser (Chrome, Edge, Firefox); no login

[![Watch the Manual After Midnight demo video on YouTube](https://img.youtube.com/vi/Rn4BkYISFgE/maxresdefault.jpg)](https://www.youtube.com/watch?v=Rn4BkYISFgE)

| | |
|---|---|
| ![The lantern manual on a candlelit parchment page with the clock at 11:00 pm (v2). In the Quick Start command, --illuminate is a struck-through ghost with --light-up beside it and a "renamed" pill, and --glow-radius is a hollow red outline with a "removed" pill. The findings panel lists 19 findings: 9 renamed, 7 removed, 2 deprecated, 1 unknown.](docs/img/v2-afterimages.jpg) | ![The same manual with the clock at midnight (v3). In the multi-line -qvyn command, --flicker now has a dashed "deprecated" mark next to the renamed and removed ghosts. The panel lists 22 findings: 10 renamed, 9 removed, 2 deprecated, 1 unknown.](docs/img/v3-midnight.jpg) |
| **11:00 pm (v2).** Each ghost marks the exact characters to fix, in place, instead of in a separate report. | **Midnight (v3).** The clock is the release scrubber; the closer to midnight, the more of the manual has died. |
| ![At 11:00 pm, right after one repair: --light-up in the Quick Start command glows amber while --glow-radius beside it is still a removed afterimage. The panel now shows 18 findings.](docs/img/repair-glow.jpg) | ![The clock at 10:00 pm, the v1 baseline: the manual is plain dark ink with no afterimages, and the panel reads "The page is quiet. No findings."](docs/img/v1-quiet.jpg) |
| **Repair.** The amber glow marks the text a repair just wrote, then fades into ink; the removed flag beside it stays haunted. | **10:00 pm (v1).** The release the manual was written for: nothing haunts it. |

## The problem

After a CLI release, a manual can still read perfectly while a flag in a
copied example no longer exists. Readers find out when the command fails.
Maintainers then have to work out which release broke which instruction.

It is for **technical writers** who publish manuals for versioned
command-line tools, and **release maintainers** who need to audit those docs
before shipping or in CI.

## How it works

```mermaid
flowchart LR
  A["Markdown docs"] --> P["parse<br/>(exact spans)"]
  M["Release manifests<br/>v1 → v2 → v3"] --> C
  P --> C["check / checkRange"]
  C --> F["findings<br/>renamed · removed · deprecated · unknown"]
  F --> W["Haunted web editor<br/>scrubber, ghosts, repair"]
  F --> L["mam CLI<br/>CI exit codes"]
  F --> S["MCP server<br/>3 tools"]
  S --> G["release-docs-auditor agent<br/>PASS / BLOCK"]
```

A repair applies **only** a replacement the release declares, and only when
that replacement exists in the target release. Anything else stays
unresolved, with the reason shown.

## Features

1. **Exact spans.** Every fenced `sh`, `bash`, `shell`, `console` or `zsh`
   block is tokenized with character offsets into the original file. That
   covers prompts, `\` continuations, pipes, `&&`, quotes, `--flag=value` and
   grouped short flags. Nothing is executed.
2. **Four kinds of findings.**
   - **Renamed:** repairable.
   - **Removed:** blocking, with no repair.
   - **Deprecated:** a warning.
   - **Unknown:** in neither release; probably a typo.
3. **Release chains.** `checkRange` follows v1 → v2 → v3 release by release.
   A rename from v2 is still repairable at v3, and an undeclared removal is
   never silent.
4. **Afterimages.** A removed flag becomes a hollow afterimage at its exact
   span, so the old text is never hidden in a separate report. A renamed flag
   shows a ghost of the old name with the new one materializing beside it.
5. **The midnight clock.** The release scrubber is a clock: the newest
   release is midnight, and each earlier release an hour before. Moving it
   never changes the document text; only the haunting changes.
6. **One-click repair.** The amber glow marks what a repair just wrote. A
   "Repair all declared" button applies every declared repair at once.
7. **Export.** Repaired Markdown, plus findings as JSON (the same shape as
   `mam check --json`) and as a Markdown report.
8. **`mam` CLI.** Exit codes for CI: 0 clean, 1 blocking findings, 2 usage or
   manifest error.
9. **MCP server and Kiro agent.** Any MCP-capable agent can audit docs
   before a release.

## Measured results

| Result | Where it was measured |
|---|---|
| Tests: core 61, cli 5, mcp 11, web 11, all passing | `npm test`, Milestone 5 run (`docs/kiro-journal.md`) |
| 7 property invariants (P1–P7) with fast-check | `packages/core/tests/properties.test.ts` |
| v1 → v2: 19 findings, 17 blocking; 9 renames repaired; a second repair run changes nothing | Milestone 2 review pass entry |
| v1 → v2 → v3: 22 findings (20 blocking), 12 repairable; `mam check` exits 1 | Milestone 3 review pass entry; re-run with `mam check --via` in Milestone 5 |
| Lowest text contrast 5.6:1 (WCAG AA ≥ 4.5:1), on the ghost of a renamed flag | Design pass entry, measured in the browser |
| Property tests caught 2 bugs that no unit test had: a rename that extends its own name repaired twice (`--x` → `--x-v2-v2`), and a stale span that turned the `c` of `exec` into `exeC` | Milestone 2 review pass entry; both are regression tests |

## Quick start

Requires Node 20 or later.

```sh
npm ci
npm run build                      # builds @mam/core first, then every package
npm run dev -w @mam/web            # http://localhost:5173/manual-after-midnight/

node packages/cli/dist/index.js check demo/docs \
  --from demo/manifests/lantern-v1.json \
  --via  demo/manifests/lantern-v2.json \
  --to   demo/manifests/lantern-v3.json
```

### Tests

```sh
npm test                                   # every package
cd packages/core && npx vitest run         # unit, regression and property tests
cd packages/cli  && npx vitest run
cd packages/mcp  && npx vitest run         # real MCP client, in-memory transport
cd apps/web      && npx vitest run
node scripts/validate-manifests.mjs        # demo manifests against the JSON Schema
```

## GitHub Actions

Block a release when its docs still use dead flags:

```yaml
# .github/workflows/release-docs.yml
jobs:
  check-docs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npm run build
      # Exit 1 when any blocking finding exists. Add one --via per release
      # in between, oldest first.
      - name: Check docs against the release
        run: |
          node packages/cli/dist/index.js check docs/ \
            --from manifests/v1.json \
            --via  manifests/v2.json \
            --to   manifests/v3.json
```

## MCP server and the release-docs-auditor agent

`packages/mcp` is an MCP server (stdio) that any MCP-capable agent, including
Kiro, can use to check documentation before a release:

| Tool | What it does |
|---|---|
| `check_docs` | Findings for a .md file or folder, same JSON as `mam check --json` |
| `explain_finding` | One finding with its command line, the manifest change behind it, and whether it can be repaired |
| `apply_declared_repairs` | Declared repairs only; **dry run by default**, writes .md files only with `dryRun: false` |

Every tool takes `docsPath`, `from`, `to` and an optional `via` list of
releases in between. The server never runs a command. It refuses any path
outside the repository: it checks the path as written first, then again after
following symlinks. It reads only `.md` and `.json` files.

```sh
npm run build
node packages/mcp/dist/main.js        # stdio; normally started by your MCP client
```

**Kiro:** `.kiro/settings/mcp.json` registers the server as
`manual-after-midnight` (`node packages/mcp/dist/main.js`). `autoApprove` is
empty, so every call is shown for approval. Open this folder itself as the
Kiro workspace, so Kiro loads the config.

**Agent:** `.kiro/agents/release-docs-auditor.json` reviews a docs change
with these tools and answers `VERDICT: PASS` or `VERDICT: BLOCK`, with
file:line, token, reason and the declared repair. It is read-only: it may
show repairs only as a dry run.

<!--
Kiro CLI in CI. Unverified: Kiro CLI was not installed on the development
machine. It needs Kiro CLI on the runner and a Kiro login or token stored as
a repository secret. Check `kiro-cli --help` for the exact non-interactive
flags of your version.

  - name: Audit docs with Kiro
    run: kiro-cli chat --agent release-docs-auditor --no-interactive \
      "Audit demo/docs from v1 via v2 to v3"
-->

## Repo layout

```
packages/core   engine: parse, check, checkRange, repair (no UI dependencies)
packages/cli    mam CLI: check / repair, --via, --json
packages/mcp    MCP server: check_docs, explain_finding, apply_declared_repairs
apps/web        React + Vite haunted editor
demo/           fictional lantern CLI: manual + v1, v2, v3 manifests
schemas/        cli-manifest.schema.json
.kiro/          spec, steering, hooks, custom agent, MCP config
docs/           journal, Kiro write-up, Devpost draft, demo script, screenshots
```

## Accessibility

- **Never colour alone:** every afterimage carries an icon and a text label
  († removed, ↝ renamed, ⚠ deprecated, ? unknown).
- **Keyboard:** arrow keys move through the findings, and Enter repairs where
  a repair is declared. Each finding has screen-reader text through
  `aria-describedby`.
- **Reduced motion:** `prefers-reduced-motion: reduce` turns off every glow
  and animation.
- **Contrast:** every text colour is at least 4.5:1 on its own surface
  (lowest measured: 5.6:1).

## License

MIT, copyright (c) 2026 Petit Sebastien. See [LICENSE](LICENSE).

## Disclosure

All code was written during the Kiroween 2026 submission window. It uses
these open-source libraries:
- **Markdown:** `mdast-util-from-markdown`, `unified`
- **Validation and CLI:** `ajv`, `commander`
- **MCP:** `@modelcontextprotocol/sdk`, `zod`
- **Web app:** `react`, `react-dom`, `vite`
- **Testing:** `fast-check`, `vitest`, `@testing-library/react`, `jsdom`

Kiro IDE built the project from the spec in `.kiro/specs/`. Claude Code was
used for review and fix passes, the web design pass, finishing the MCP
milestone and deployment, as recorded entry by entry in
[`docs/kiro-journal.md`](docs/kiro-journal.md). All art (the candle and the
clock) is hand-made SVG; there are no third-party fonts, logos or music.
