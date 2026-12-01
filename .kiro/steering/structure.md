# Structure Steering — Manual After Midnight

## Repo Layout

```
manual-after-midnight/
├── .github/workflows/
│   ├── ci.yml                  # build + test every package, lint demo docs
│   └── pages.yml               # build core + web, deploy to GitHub Pages
├── .kiro/
│   ├── agents/
│   │   └── release-docs-auditor.json   # Kiro custom agent (JSON config)
│   ├── hooks/                  # Agent hook JSON files (created with createHook)
│   │   ├── docs-check.json
│   │   ├── core-property-tests.json
│   │   └── manifest-schema-test.json
│   ├── settings/
│   │   └── mcp.json            # registers the manual-after-midnight MCP server
│   ├── specs/
│   │   └── manual-after-midnight/
│   │       ├── requirements.md
│   │       ├── design.md
│   │       └── tasks.md
│   └── steering/
│       ├── product.md
│       ├── tech.md
│       └── structure.md
├── apps/
│   └── web/                    # @mam/web — React + Vite haunted editor
│       ├── src/
│       │   ├── App.tsx
│       │   ├── Midnight.tsx    # midnight-clock scrubber + SVG candle
│       │   ├── ManuscriptView.tsx
│       │   ├── FindingsPanel.tsx
│       │   ├── useDocSession.ts
│       │   ├── docSegments.ts
│       │   ├── export.ts
│       │   ├── demoData.ts
│       │   └── styles.css
│       └── tests/              # App, chain, midnight
├── packages/
│   ├── core/                   # @mam/core — engine, no UI deps
│   │   ├── schemas/cli-manifest.schema.json   # copy of /schemas
│   │   ├── src/
│   │   │   ├── parse.ts        # Markdown parser → tokens with spans
│   │   │   ├── manifest.ts     # manifest load + validate
│   │   │   ├── check.ts        # check(): findings for one release step
│   │   │   ├── range.ts        # checkRange() / composeRelease(): v1 → v2 → v3 chains
│   │   │   ├── repair.ts       # repair(): declared replacements only
│   │   │   └── types.ts
│   │   └── tests/
│   │       ├── check.test.ts, parse.test.ts, manifest.test.ts, repair.test.ts
│   │       ├── properties.test.ts    # fast-check P1–P7
│   │       ├── regressions.test.ts   # one test per bug found in review
│   │       └── range.test.ts
│   ├── cli/                    # @mam/cli — the `mam` binary
│   │   ├── src/index.ts
│   │   └── tests/cli.test.ts
│   └── mcp/                    # @mam/mcp — MCP server
│       ├── src/
│       │   ├── server.ts       # createServer(root): the 3 tools
│       │   └── main.ts         # stdio entry point (dist/main.js)
│       └── tests/mcp.test.ts   # real MCP Client over in-memory transport
├── demo/
│   ├── docs/lantern-manual.md  # fictional lantern manual (tests depend on it)
│   └── manifests/lantern-v1.json, lantern-v2.json, lantern-v3.json
├── schemas/cli-manifest.schema.json
├── scripts/validate-manifests.mjs
├── docs/
│   ├── img/                    # README screenshots
│   ├── kiro-journal.md         # append-only development journal
│   ├── KIRO.md                 # Kiro write-up (built from the journal)
│   ├── DEVPOST.md              # Devpost text draft
│   └── DEMO_SCRIPT.md          # video script
├── package.json                # npm workspaces root (builds core first)
├── tsconfig.json
├── README.md
└── LICENSE                     # MIT
```

## Conventions

- Imports are package-relative (`@mam/core`, `@mam/cli`), not path hacks.
- No circular dependencies: `core` depends on no other package; `cli`, `mcp`
  and `web` import `core`, and never copy its logic.
- Manifests in `demo/manifests/` are the canonical demo data, and the tests
  depend on them. Property tests generate their own in-memory fixtures.
- `docs/kiro-journal.md` is append-only: corrections are new entries.
- Steering file `tech.md` governs all testing decisions. When in doubt, check
  it before adding a dependency.
