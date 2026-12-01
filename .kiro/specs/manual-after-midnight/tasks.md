# Manual After Midnight — Tasks

**Status:** spec approved; Milestones 0 to 3 done; Milestone 4 waiting on Kiro (MCP connection, agent run); Milestone 5 docs done, video and submission open.
Milestones map to the user's plan. Each milestone leaves the repo buildable
and demoable.

## Milestone 0 — Steering + Spec (this milestone)
- [x] Create project folder in the workspace root
- [x] `.kiro/steering/product.md`, `tech.md`, `structure.md`
- [x] `.kiro/specs/manual-after-midnight/{requirements,design,tasks}.md`
- [x] `docs/kiro-journal.md` opened
- [x] **User approval gate** — approved by the user before Milestone 1

## Milestone 1 — Core engine + property tests
- [x] Workspace scaffold: root `package.json` (npm workspaces), base tsconfig, LICENSE (MIT), .gitignore (must NOT ignore `.kiro/`)
- [x] `packages/core`: types, markdown parse with spans, tokenizer (prompts, continuations, pipes, `&&`, grouped short flags, `--flag=value`)
- [x] `schemas/cli-manifest.schema.json` + ajv validation in `manifest.ts`
- [x] `check()` with removed/renamed/deprecated/unknown classification
- [x] `repair()` with right-to-left splice
- [x] Unit tests: tokenizer, classification, repair, manifest validation
- [x] Property tests (fast-check): the six invariants (P1–P6, 34 tests total, all green)
- [x] Journal entry; bugs caught recorded honestly

## Milestone 2 — CLI + hooks
- [x] `packages/cli`: `mam check` (human + `--json`, exit codes) and `mam repair --write`
- [x] `.kiro/hooks/`: docs-check, core-property-tests, manifest-schema-test
- [x] GitHub Actions workflow (tests + demo docs check) and README Actions example
- [x] Demo content: lantern-v1/v2/v3 manifests + lantern-manual.md (all required cases)
- [x] `scripts/validate-manifests.mjs` — full schema validation + cross-version check
- [x] Journal entries for hook behavior + 3 bugs caught
- [x] Review pass: 14 engine/CLI bugs fixed with regression tests; property generators cover renames, deprecations, `=value`, quotes, grouped flags, CRLF, nested fences; P4 is the real round-trip (50 core tests)

## Milestone 3 — Web editor
- [x] `apps/web` scaffold (Vite + React, `@mam/web` workspace)
- [x] Demo set loading (Vite `?raw` at build time), paste/upload inputs
- [x] Release scrubber + haunted overlay rendering
- [x] Repair button logic (declared replacements only, AC-4)
- [x] Export: repaired Markdown, findings JSON + Markdown (`src/export.ts`)
- [x] Candlelit manuscript styling — sepia, system fonts, no third-party assets
- [x] Accessibility: icons + labels, AA contrast, roving tabindex, aria-describedby, reduced-motion
- [x] Tests: AC-3, AC-4, AC-6, AC-9, AR-1/AR-4 (5 tests, all green)
- [x] `.github/workflows/pages.yml` + `ci.yml` updated with web steps
- [x] Review pass: `checkRange` (v1→v2→v3 chains) in core, web + `mam check --via`; v3 demo manifest fixed; AC-9 and paste fixes (core 61, web 7)
- [x] Design pass: "Candlelit study" theme — dark room, candlelit page, midnight-clock scrubber, afterimage glows, repair settle glow (web 11 tests)
- [x] Deploy to GitHub Pages; public URL in README (re-run deployed 2026-12-01; https://bastien509.github.io/manual-after-midnight/)

## Milestone 4 — MCP server + custom agent
- [x] `packages/mcp`: stdio server with the three tools (11 tests; path safety, dry-run default, release chains via `via`)
- [x] Register in `.kiro/settings/mcp.json`
- [ ] Use the MCP tools from Kiro on our demo docs; journal the real output *(needs Kiro IDE)*
- [x] `.kiro/agents/release-docs-auditor.json` custom agent (Kiro JSON agent format)
- [ ] Run the auditor in the Kiro IDE and via Kiro CLI; journal the IDE vs CLI comparison *(kiro-cli not installed on this machine)*

## Milestone 5 — Accessibility + docs
- [x] Accessibility pass (icons + labels, AA contrast, keyboard nav, SR text, reduced motion) — design pass, lowest contrast measured 5.6:1
- [x] Demo content final: lantern manual (~3 pages, all required cases) + 3 manifests (v3 fixed in the Milestone 3 review pass)
- [x] `README.md` (problem, audience, features, screenshots, quick start, tests, architecture, category, disclosures, app URL, platform)
- [x] `docs/KIRO.md` (structured per required headings)
- [x] `docs/DEMO_SCRIPT.md` (~2:30 script matching the 0:00–2:30 outline; scene 7 needs a real Kiro auditor run)
- [x] `docs/DEVPOST.md` draft
- [x] Verify repo requirements: public repo, MIT detected, `/.kiro` committed (observed 2026-12-01)
- [x] Final journal entry
- [ ] Demo video (record from docs/DEMO_SCRIPT.md; add the link to the README once public)
- [ ] Devpost submission
