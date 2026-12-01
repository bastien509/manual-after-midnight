# Manual After Midnight

> *Find the command-line flags that died while their documentation lived on.*

**Hackathon:** Kiroween 2026 — Costume Contest  
**Status:** Work in progress — Milestone 2 of 5

---

## Problem

After a CLI release, a manual can still read perfectly even though a flag in a
copied example no longer exists. Readers discover the breakage only when the
command fails. Manual After Midnight cross-references every fenced shell example
in Markdown docs against an explicit release manifest, marks removed and renamed
flags as ghostly afterimages at their exact character positions, and applies only
explicitly declared replacements.

## Audience

- Technical writers publishing manuals for versioned CLI tools
- Release maintainers who need to audit docs before shipping or in CI

## Quick Start

```sh
npm install
npm run build
node packages/cli/dist/index.js check demo/docs \
  --from demo/manifests/lantern-v1.json \
  --to demo/manifests/lantern-v2.json
```

## Test Commands

```sh
# All tests (unit + property-based; builds @mam/core first)
npm test

# Core engine only (6 property-based invariants + regression tests)
cd packages/core && npx vitest run

# CLI integration
cd packages/cli && npx vitest run

# Demo manifest schema validation
node scripts/validate-manifests.mjs
```

## GitHub Actions Example

Add this to your workflow to gate releases on documentation health:

```yaml
# .github/workflows/release.yml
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
      # Fails (exit 1) when any blocking finding exists
      - name: Check docs are up to date
        run: |
          node packages/cli/dist/index.js check docs/ \
            --from manifests/previous.json \
            --to manifests/current.json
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
releases in between. The server never runs a command and refuses any path
outside the repository.

```sh
npm run build
node packages/mcp/dist/main.js        # stdio; normally started by your MCP client
```

It is registered for Kiro in `.kiro/settings/mcp.json`. The custom agent
`.kiro/agents/release-docs-auditor.json` uses it to review a docs change and
answer `VERDICT: PASS` or `VERDICT: BLOCK`; it may only show repairs as a dry
run.

<!--
Kiro CLI in CI (needs Kiro CLI installed on the runner and a Kiro login or
token provided as a repository secret; check `kiro-cli --help` for the exact
non-interactive flags of your version):

  - name: Audit docs with Kiro
    run: kiro-cli chat --agent release-docs-auditor --no-interactive \
      "Audit demo/docs from v1 via v2 to v3"
-->

## Architecture

```
packages/core   — engine (parse, check, repair) — no UI deps
packages/cli    — mam CLI (check / repair commands)
packages/mcp    — MCP server (check_docs, explain_finding, apply_declared_repairs)
apps/web        — React + Vite haunted editor
demo/           — fictional lantern CLI manifests + manual
schemas/        — cli-manifest.schema.json
```

## Category

Costume Contest — Kiroween 2026

## Third-Party Code Disclosure

All code was written from scratch during the Kiroween 2026 submission window
(Nov–Dec 2026). Standard open-source libraries used:
- `mdast-util-from-markdown` — Markdown AST with source positions
- `unified` — plugin pipeline
- `ajv` — JSON Schema validation
- `commander` — CLI argument parsing
- `@modelcontextprotocol/sdk` + `zod` — MCP server and tool input schemas
- `fast-check` — property-based testing
- `vitest` — test runner

No pre-existing code beyond these libraries has been used.

---

*Full README (screenshots, features, app URL) will be completed in Milestone 5.*
