/**
 * Manual After Midnight — MCP server (stdio entry point: src/main.ts).
 *
 * Tools:
 *   check_docs             — check Markdown docs between two manifests
 *   explain_finding        — full context for one finding by id
 *   apply_declared_repairs — apply declared replacements (dry-run by default)
 *
 * Security rules (binding, from tech.md):
 *   - This server NEVER executes a command and never spawns a process.
 *   - Every path is resolved against the workspace root (process.cwd() at
 *     startup) and must stay inside it (realpath check, `..` and symlinks
 *     included). Anything outside is rejected with a clear error.
 *   - Reads only .md and .json files. Writes only .md files, and only when
 *     dryRun is false.
 *   - Manifest validation errors are returned as tool errors listing the
 *     schema paths — never a stack trace.
 *
 * All logic comes from @mam/core: parseManifest, check, checkRange, repair.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  parseManifest,
  ManifestValidationError,
  check,
  checkRange,
  composeRelease,
  repair,
} from '@mam/core';
import type { CliManifest, Finding } from '@mam/core';

// ── Path safety ───────────────────────────────────────────────────────────────

export function createServer(workspaceRoot: string): McpServer {
  const ROOT = fs.realpathSync(workspaceRoot);

  /** Resolve a user path inside ROOT, or throw a clear error. */
  function isInside(p: string): boolean {
    return p === ROOT || p.startsWith(ROOT + path.sep);
  }

  function safeResolve(userPath: string, what: string): string {
    const refuse = () =>
      new Error(`Refusing to ${what} outside the workspace: ${userPath} (workspace root is ${ROOT})`);
    // 1. Lexical check FIRST (`..`, absolute paths), before touching the
    //    disk, so the server never reveals whether a file outside the
    //    workspace exists.
    const resolved = path.resolve(ROOT, userPath);
    if (!isInside(resolved)) throw refuse();
    // 2. Then follow symlinks and check again.
    let real: string;
    try {
      real = fs.realpathSync(resolved);
    } catch {
      throw new Error(`Path not found: ${userPath}`);
    }
    if (!isInside(real)) throw refuse();
    return real;
  }

  /** Workspace-relative, forward-slash path for tool output (no local paths leak). */
  function rel(p: string): string {
    return path.relative(ROOT, p).split(path.sep).join('/');
  }

  function assertExtension(p: string, exts: string[], what: string): void {
    if (!exts.includes(path.extname(p))) {
      throw new Error(
        `Refusing to ${what} a ${path.extname(p) || 'extensionless'} file: only ${exts.join(' / ')} allowed (got ${p})`,
      );
    }
  }

  // ── File discovery ─────────────────────────────────────────────────────────

  function collectMarkdownFiles(target: string): string[] {
    const stat = fs.statSync(target);
    if (stat.isFile()) {
      assertExtension(target, ['.md'], 'read');
      return [target];
    }
    if (stat.isDirectory()) {
      const out: string[] = [];
      walk(target, out);
      return out.sort();
    }
    throw new Error(`Path is neither a file nor a directory: ${target}`);
  }

  function walk(dir: string, out: string[]): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
        walk(full, out);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        out.push(full);
      }
    }
  }

  // ── Manifest loading ───────────────────────────────────────────────────────

  function loadManifest(file: string): CliManifest {
    const real = safeResolve(file, 'read a manifest from');
    assertExtension(real, ['.json'], 'read');
    const raw = fs.readFileSync(real, 'utf-8');
    try {
      return parseManifest(raw);
    } catch (e) {
      if (e instanceof ManifestValidationError) {
        throw new Error(
          `Manifest ${file} failed schema validation: ${e.errors.join('; ')}`,
        );
      }
      throw e;
    }
  }

  // ── Check logic ─────────────────────────────────────────────────────────────

  interface CheckInputs {
    docsPath: string;
    from: string;
    to: string;
    via?: string[];
  }

  /** Load all manifests for a chain and return the (composed) target + from. */
  function loadChain(inputs: CheckInputs): {
    from: CliManifest;
    to: CliManifest;
    chain: CliManifest[];
  } {
    const chain: CliManifest[] = [loadManifest(inputs.from)];
    for (const v of inputs.via ?? []) chain.push(loadManifest(v));
    chain.push(loadManifest(inputs.to));
    return { from: chain[0]!, to: chain[chain.length - 1]!, chain };
  }

  function runCheckOnDoc(doc: string, from: CliManifest, chain: CliManifest[]): Finding[] {
    if (chain.length > 2) {
      return checkRange(doc, chain);
    }
    return check(doc, from, chain[chain.length - 1]!);
  }

  // ── Shared JSON shape (matches `mam check --json`) ─────────────────────────

  function serialize(f: Finding) {
    return {
      id: f.id,
      type: f.type,
      token: f.token,
      line: f.line,
      column: f.column,
      span: f.span,
      commandPath: f.commandPath,
      replacement: f.replacement ?? null,
      note: f.note ?? null,
      message: f.message,
      blocking: f.blocking,
    };
  }

  function findingsForFiles(inputs: CheckInputs): { file: string; findings: Finding[] }[] {
    const { from, chain } = loadChain(inputs);
    const target = safeResolve(inputs.docsPath, 'read docs from');
    const files = collectMarkdownFiles(target);
    const perFile: { file: string; findings: Finding[] }[] = [];
    for (const file of files) {
      const doc = fs.readFileSync(file, 'utf-8');
      perFile.push({ file: rel(file), findings: runCheckOnDoc(doc, from, chain) });
    }
    return perFile;
  }

  function reportJson(perFile: { file: string; findings: Finding[] }[]) {
    return {
      checkedFiles: perFile.length,
      totalFindings: perFile.reduce((n, x) => n + x.findings.length, 0),
      blocking: perFile.reduce((n, x) => n + x.findings.filter((f) => f.blocking).length, 0),
      files: perFile.map(({ file, findings }) => ({
        file,
        findings: findings.map(serialize),
      })),
    };
  }

  // ── Tool: check_docs ───────────────────────────────────────────────────────

  const checkInputs = {
    docsPath: z.string().describe('Path to a .md file or a folder of .md files, relative to the workspace root'),
    from: z.string().describe('Path to the "before" manifest JSON (the version the docs were written for)'),
    to: z.string().describe('Path to the "after" (target) manifest JSON'),
    via: z.array(z.string()).optional().describe('Release manifests between from and to, oldest first'),
  };

  const server = new McpServer(
    { name: 'manual-after-midnight', version: '0.0.1' },
    { capabilities: { tools: {} } },
  );

  server.registerTool(
    'check_docs',
    {
      description:
        'Check every fenced shell example in Markdown docs against two release manifests. ' +
        'Returns findings (removed / renamed / deprecated / unknown) with exact line, column and span. ' +
        'Give intermediate releases via `via` (oldest first) to follow the whole release chain.',
      inputSchema: checkInputs,
    },
    async (inputs) => {
      try {
        const perFile = findingsForFiles(inputs as CheckInputs);
        return {
          content: [
            { type: 'text', text: JSON.stringify(reportJson(perFile), null, 2) },
          ],
        };
      } catch (e) {
        return { content: [{ type: 'text', text: `ERROR: ${(e as Error).message}` }], isError: true };
      }
    },
  );

  // ── Tool: explain_finding ──────────────────────────────────────────────────

  server.registerTool(
    'explain_finding',
    {
      description:
        'Explain one finding in full: the finding itself, the whole command line it sits on, ' +
        'why it was flagged (message + the manifest change that caused it), and whether it can be repaired.',
      inputSchema: {
        ...checkInputs,
        file: z.string().describe('The file the finding is in (as reported by check_docs)'),
        findingId: z.string().describe('The finding id from check_docs, e.g. "renamed:612:--illuminate"'),
      },
    },
    async (inputsRaw) => {
      const inputs = inputsRaw as CheckInputs & { file: string; findingId: string };
      try {
        const { from, chain } = loadChain(inputs);
        const to = chain[chain.length - 1]!;

        const fileReal = safeResolve(inputs.file, 'read the finding file from');
        const doc = fs.readFileSync(fileReal, 'utf-8');
        const findings = runCheckOnDoc(doc, from, chain);

        const finding = findings.find((f) => f.id === inputs.findingId);
        if (!finding) {
          return {
            content: [
              {
                type: 'text',
                text: `Finding ${inputs.findingId} was not found in ${inputs.file}. Run check_docs again; the document may have changed.`,
              },
            ],
            isError: true,
          };
        }

        // The full command line the finding sits on
        const lines = doc.split('\n');
        const commandLine = lines[finding.line - 1] ?? '';

        // The manifest change that caused it. With a release chain, look it
        // up in the composed target (whole-jump changes), not the last
        // release alone, or a v2 rename seen at v3 has no cause.
        const target = chain.length > 2 ? composeRelease(chain) : to;
        const cause = findCause(target, finding, chain);

        // Repairability
        let repairability: string;
        if (finding.replacement !== undefined) {
          repairability = `Yes — replace \`${finding.token}\` with \`${finding.replacement}\` (declared replacement that exists in ${to.version}).`;
        } else if (finding.type === 'renamed' || finding.type === 'deprecated') {
          repairability = `No — the declared replacement is not a flag of \`${finding.commandPath}\` in ${to.version}, so no automatic repair is offered.`;
        } else if (finding.type === 'removed') {
          repairability = 'No — the flag was removed with no declared replacement.';
        } else {
          repairability = 'No — the token is not in any manifest (may be a typo).';
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  finding: serialize(finding),
                  commandLine: commandLine.trim(),
                  why: {
                    message: finding.message,
                    manifestChange: cause,
                  },
                  repair: repairability,
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (e) {
        return { content: [{ type: 'text', text: `ERROR: ${(e as Error).message}` }], isError: true };
      }
    },
  );

  // ── Tool: apply_declared_repairs ───────────────────────────────────────────

  server.registerTool(
    'apply_declared_repairs',
    {
      description:
        'Apply declared replacements to Markdown docs. Only findings whose replacement is declared ' +
        'and exists in the target manifest are ever repaired. dryRun defaults to TRUE: nothing is written, ' +
        'the tool reports what WOULD change. With dryRun false the .md files are rewritten.',
      inputSchema: {
        ...checkInputs,
        dryRun: z.boolean().optional().default(true).describe('When false, write the repaired files (default: true = dry run)'),
      },
    },
    async (inputsRaw) => {
      const inputs = inputsRaw as CheckInputs & { dryRun?: boolean };
      const dryRun = inputs.dryRun !== false; // DEFAULT TRUE
      try {
        const { from, chain } = loadChain(inputs);
        const target = safeResolve(inputs.docsPath, 'read docs from');
        const files = collectMarkdownFiles(target);

        const wouldChange: {
          file: string;
          line: number;
          token: string;
          replacement: string;
        }[] = [];
        const applied: { file: string; line: number; token: string; replacement: string }[] = [];
        const remainingUnresolved: {
          file: string;
          line: number;
          token: string;
          type: string;
          message: string;
        }[] = [];

        for (const file of files) {
          const doc = fs.readFileSync(file, 'utf-8');
          const findings = runCheckOnDoc(doc, from, chain);
          const result = repair(doc, findings);

          for (const f of result.applied) {
            wouldChange.push({
              file: rel(file),
              line: f.line,
              token: f.token,
              replacement: f.replacement!,
            });
          }
          for (const f of result.unresolved) {
            remainingUnresolved.push({
              file: rel(file),
              line: f.line,
              token: f.token,
              type: f.type,
              message: f.message,
            });
          }

          if (!dryRun && result.applied.length > 0) {
            fs.writeFileSync(file, result.doc, 'utf-8');
            for (const f of result.applied) {
              applied.push({
                file: rel(file),
                line: f.line,
                token: f.token,
                replacement: f.replacement!,
              });
            }
          }
        }

        // Report in reading order (repair() works right-to-left).
        const byPosition = (a: { file: string; line: number }, b: { file: string; line: number }) =>
          a.file.localeCompare(b.file) || a.line - b.line;
        wouldChange.sort(byPosition);
        applied.sort(byPosition);
        remainingUnresolved.sort(byPosition);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  dryRun,
                  ...(dryRun
                    ? { wouldChange }
                    : { applied, wouldHaveChanged: wouldChange }),
                  unresolved: remainingUnresolved,
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (e) {
        return { content: [{ type: 'text', text: `ERROR: ${(e as Error).message}` }], isError: true };
      }
    },
  );

  return server;
}

/** The manifest change entry that caused a finding, from the composed target. */
function findCause(
  to: CliManifest,
  f: Finding,
  chain: CliManifest[],
): Record<string, unknown> | string {
  const changes = to.changes;
  if (!changes) return `No declared change in ${to.version} (undeclared removal).`;

  // A letter inside a grouped flag (-qvy) is reported as "y"; the
  // manifest knows it as "-y".
  const flag = f.token.startsWith('-') ? f.token : `-${f.token}`;

  const renamed = changes.renamed?.find(
    (r) => r.from === flag && matchesCommand(r.command, f.commandPath),
  );
  if (renamed) return { kind: 'renamed', ...renamed };

  const removed = changes.removed?.find(
    (r) => r.flag === flag && matchesCommand(r.command, f.commandPath),
  );
  if (removed) return { kind: 'removed', ...removed };

  const deprecated = changes.deprecated?.find(
    (d) => d.flag === flag && matchesCommand(d.command, f.commandPath),
  );
  if (deprecated) return { kind: 'deprecated', ...deprecated };

  return `No matching change entry in ${to.version} (chain length ${chain.length}); the flag is simply absent from the target.`;
}

function matchesCommand(declared: string | undefined, actual: string): boolean {
  if (!declared) return true; // no command = any command
  return declared === actual;
}

// ── Exported for tests: createServer() above. Stdio entry point is
// src/main.ts (kept separate so importing the server in tests never
// starts the transport).
