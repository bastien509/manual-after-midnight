# Tech Steering — Manual After Midnight

## Stack

- **Language:** TypeScript throughout. Node >= 20.
- **Monorepo:** npm workspaces.
  - `packages/core` — engine, zero UI dependencies, no DOM APIs.
  - `packages/cli` — the `mam` command (Node, no heavy deps; consider `commander`).
  - `packages/mcp` — MCP server over stdio exposing `check_docs`,
    `explain_finding`, `apply_declared_repairs`.
  - `apps/web` — React + Vite haunted editor.
- **Markdown parsing:** `remark`/`unified` with `mdast` source position
  (`position.start/end` offsets). No regex-only parsing of fenced blocks.
- **Manifests:** JSON with a JSON Schema (`schemas/cli-manifest.schema.json`)
  in-repo; validation via `ajv` in tests and the CLI.
- **Testing:** `vitest` + `fast-check` (property-based, required). Unit tests
  cover parsing, diffing, repair. Property tests cover the seven invariants below.
- **Deploy:** static build (`vite build`), no login, desktop web browser only.
  Live at https://petiht.com/midnight/, mirrored on GitHub Pages
  (https://bastien509.github.io/manual-after-midnight/, `pages.yml`).

## Testing rules

1. Property-based tests with `fast-check` are mandatory, not optional:
   - Identical from/to manifests → zero findings.
   - `repair` never changes any byte outside flagged spans.
   - `repair` is idempotent (twice === once).
   - Parse then re-serialize an unrepaired document is byte-for-byte identical.
   - Only findings with a declared replacement are ever repairable.
   - Every reported span, sliced from the original text, equals the reported token.
   - P7. `checkRange([from, to])` reports the same findings (type, span, token,
     replacement) as `check(from, to)`.
2. Every property test that finds a counterexample gets a regression unit test
   with the minimized case, and a journal entry.
3. No test may execute shell commands. Nothing in this product executes user input.
4. CI runs: `npm test`, `mam check` on our own demo docs (must pass), and schema
   validation of every committed manifest.

## Accessibility rules (binding for apps/web)

- Never rely on color alone: every afterimage also gets an icon and a text label
  (e.g. "removed", "renamed", "unknown").
- WCAG AA contrast for text, including status labels; ghost overlays must not
  reduce the underlying text below AA when focused.
- Full keyboard navigation through findings (arrow keys / tab), each focusable
  and announced.
- Each finding exposes screen-reader text via `aria-describedby`.
- `prefers-reduced-motion` disables all glow/animation effects.
- The repair button is reachable and operable by keyboard only.

## Security & licensing

- No execution of user-provided commands, ever. The product is a linter, not a runner.
- MCP server (`packages/mcp`), binding:
  - Never spawns a process or runs a command.
  - Workspace-only paths. Every path is checked lexically first (`..`,
    absolute paths), before touching the disk, then again after
    `fs.realpathSync` (symlinks). Anything outside is refused.
  - Reads only `.md` and `.json`. Writes only `.md`.
  - `apply_declared_repairs` is a dry run by default; it writes only with
    `dryRun: false`.
  - Manifest errors return as tool errors listing the schema paths, never a
    stack trace.
- No third-party logos, fonts, or music without a permissive license. Prefer
  system font stacks and self-made assets.
- MIT license. Disclose any pre-existing code in the README; anything we didn't
  write during the submission window gets listed.
