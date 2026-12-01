# Structure Steering — Manual After Midnight

## Repo Layout

```
manual-after-midnight/
├── .kiro/
│   ├── hooks/                  # Agent hook JSON files (committed)
│   ├── specs/
│   │   └── manual-after-midnight/
│   │       ├── requirements.md
│   │       ├── design.md
│   │       └── tasks.md
│   ├── steering/
│   │   ├── product.md
│   │   ├── tech.md
│   │   └── structure.md
│   ├── agents/
│   │   └── release-docs-auditor.json   # Kiro custom agent (JSON config)
│   └── settings/
│       └── mcp.json
├── apps/
│   └── web/                    # React + Vite (Vite config, index.html, src/)
├── packages/
│   ├── core/                   # Engine — no UI deps
│   │   ├── src/
│   │   │   ├── parse.ts        # Markdown parser → tokens with spans
│   │   │   ├── manifest.ts     # Manifest load + validate
│   │   │   ├── check.ts        # check() — produces findings
│   │   │   ├── repair.ts       # repair() — applies declared replacements
│   │   │   └── types.ts        # Shared TypeScript interfaces
│   │   └── tests/
│   │       ├── unit/
│   │       └── property/
│   ├── cli/                    # `mam` binary
│   │   └── src/
│   │       └── index.ts
│   └── mcp/                    # MCP server
│       ├── src/
│       │   ├── server.ts       # createServer(root): the 3 tools
│       │   └── main.ts         # stdio entry point (dist/main.js)
│       └── tests/
├── demo/
│   ├── docs/
│   │   └── lantern-manual.md   # ~3-page fictional lantern manual
│   └── manifests/
│       ├── lantern-v1.json
│       ├── lantern-v2.json
│       └── lantern-v3.json
├── schemas/
│   └── cli-manifest.schema.json
├── docs/
│   ├── kiro-journal.md
│   ├── KIRO.md
│   ├── DEMO_SCRIPT.md
│   └── DEVPOST.md
├── package.json                # Workspace root (npm workspaces)
├── tsconfig.json               # Base tsconfig
├── README.md
└── LICENSE                     # MIT
```

## Conventions

- Imports are package-relative (`@mam/core`, `@mam/cli`), not path hacks.
- Each package exposes a clean `src/index.ts` barrel.
- No circular dependencies across packages: `core` has no peer deps; `cli` and
  `mcp` import `core`; `web` imports `core` as a module.
- Manifests in `demo/manifests/` are the canonical demo data; tests that need
  manifests should generate minimal in-memory fixtures, not read from disk.
- Steering file `tech.md` governs all testing decisions. When in doubt, check
  it before adding a dependency.
