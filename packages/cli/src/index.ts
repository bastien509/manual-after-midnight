#!/usr/bin/env node
/**
 * mam — Manual After Midnight CLI
 *
 *   mam check <docs-path> --from <v1.json> --to <v2.json> [--json]
 *   mam repair <docs-path> --from <v1.json> --to <v2.json> [--write]
 *
 * Exit codes:
 *   0 — clean (no blocking findings)
 *   1 — blocking findings found
 *   2 — usage / manifest validation error
 */

import { Command } from 'commander';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseManifest, ManifestValidationError, check, checkRange, repair } from '@mam/core';
import type { Finding, CliManifest } from '@mam/core';

// ── File discovery ────────────────────────────────────────────────────────────

/** A usage problem (bad path, wrong file type): exit code 2, no stack trace. */
class UsageError extends Error {}

function collectMarkdownFiles(target: string): string[] {
  if (!fs.existsSync(target)) {
    throw new UsageError(`Path not found: ${target}`);
  }
  const stat = fs.statSync(target);
  if (stat.isFile()) {
    if (!target.endsWith('.md')) {
      throw new UsageError(`Not a Markdown file: ${target}`);
    }
    return [target];
  }
  if (stat.isDirectory()) {
    const out: string[] = [];
    walk(target, out);
    return out.sort();
  }
  throw new UsageError(`Not a file or directory: ${target}`);
}

function walk(dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      out.push(full);
    }
  }
}

function loadManifest(file: string): CliManifest {
  if (!fs.existsSync(file)) {
    throw new UsageError(`Manifest not found: ${file}`);
  }
  const raw = fs.readFileSync(file, 'utf-8');
  try {
    return parseManifest(raw);
  } catch (e) {
    if (e instanceof ManifestValidationError) {
      console.error(`✗ Manifest ${file} failed validation:`);
      for (const err of e.errors) console.error(`    ${err}`);
      process.exit(2);
    }
    throw e;
  }
}

// ── Output formatting ─────────────────────────────────────────────────────────

const TYPE_SYMBOL: Record<string, string> = {
  removed:    '†',  // removed/ghost
  renamed:    '↝',  // renamed
  deprecated: '⚠',  // warning
  unknown:    '?',  // unknown
};

const TYPE_LABEL: Record<string, string> = {
  removed:    'REMOVED',
  renamed:    'RENAMED',
  deprecated: 'DEPRECATED',
  unknown:    'UNKNOWN',
};

function formatFindingHuman(f: Finding, file: string): string {
  const sym = TYPE_SYMBOL[f.type] ?? '·';
  const label = TYPE_LABEL[f.type] ?? f.type.toUpperCase();
  const loc = `${file}:${f.line}:${f.column}`;
  const rep = f.replacement ? ` → ${f.replacement}` : '';
  const note = f.note ? ` (${f.note})` : '';
  return `  ${sym} [${label}] ${loc}: ${f.token}${rep}${note}\n      ${f.message}`;
}

function findingsToJson(files: { file: string; findings: Finding[] }[]): string {
  return JSON.stringify(
    {
      checkedFiles: files.length,
      totalFindings: files.reduce((n, x) => n + x.findings.length, 0),
      blocking: files.reduce(
        (n, x) => n + x.findings.filter((f) => f.blocking).length,
        0,
      ),
      files: files.map(({ file, findings }) => ({
        file,
        findings: findings.map((f) => ({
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
        })),
      })),
    },
    null,
    2,
  );
}

function findingsReportMarkdown(
  files: { file: string; findings: Finding[] }[],
): string {
  const lines: string[] = ['# Findings Report', ''];
  for (const { file, findings } of files) {
    lines.push(`## ${file}`, '');
    if (findings.length === 0) {
      lines.push('No findings.', '');
      continue;
    }
    lines.push('| Type | Line | Col | Token | Replacement |', '|---|---|---|---|---|');
    for (const f of findings) {
      const rep = f.replacement ?? '—';
      lines.push(`| ${f.type} | ${f.line} | ${f.column} | \`${f.token}\` | ${rep} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

// ── Command: check ────────────────────────────────────────────────────────────

interface CheckOptions {
  from: string;
  to: string;
  /** Releases between --from and --to, oldest first (repeatable --via). */
  via?: string[];
  json?: boolean;
}

/**
 * The checker for this run. With --via, renames and removals are followed
 * release by release (checkRange); otherwise a plain two-manifest check.
 */
function makeChecker(opts: CheckOptions): (doc: string) => Finding[] {
  const fromM = loadManifest(opts.from);
  const viaM = (opts.via ?? []).map(loadManifest);
  const toM = loadManifest(opts.to);
  if (viaM.length === 0) return (doc) => check(doc, fromM, toM);
  const chain = [fromM, ...viaM, toM];
  return (doc) => checkRange(doc, chain);
}

/** Commander collector for a repeatable option. */
function collect(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

function runCheck(target: string, opts: CheckOptions): number {
  const checkDoc = makeChecker(opts);

  const mdFiles = collectMarkdownFiles(target);
  if (mdFiles.length === 0) {
    console.log('No Markdown files found.');
    return 0;
  }

  const perFile: { file: string; findings: Finding[] }[] = [];
  for (const file of mdFiles) {
    const doc = fs.readFileSync(file, 'utf-8');
    // check works on the raw text; line/col come from the finding itself,
    // file is reported here.
    const findings = checkDoc(doc);
    perFile.push({ file, findings });
  }

  const blocking = perFile.reduce(
    (n, x) => n + x.findings.filter((f) => f.blocking).length,
    0,
  );
  const total = perFile.reduce((n, x) => n + x.findings.length, 0);

  if (opts.json) {
    console.log(findingsToJson(perFile));
  } else {
    console.log(`mam check — ${mdFiles.length} file(s) checked`);
    for (const { file, findings } of perFile) {
      for (const f of findings) {
        console.log(formatFindingHuman(f, file));
      }
    }
    console.log('');
    console.log(
      `${total} finding(s), ${blocking} blocking. ${blocking > 0 ? '✗ docs need repair' : '✓ clean'}`,
    );
  }

  return blocking > 0 ? 1 : 0;
}

// ── Command: repair ───────────────────────────────────────────────────────────

interface RepairOptions extends CheckOptions {
  write?: boolean;
  report?: string;
}

function runRepair(target: string, opts: RepairOptions): number {
  const checkDoc = makeChecker(opts);

  const mdFiles = collectMarkdownFiles(target);
  let appliedTotal = 0;
  let unresolvedTotal = 0;
  let unresolvedBlocking = 0;

  for (const file of mdFiles) {
    const doc = fs.readFileSync(file, 'utf-8');
    const findings = checkDoc(doc);
    const result = repair(doc, findings);

    appliedTotal += result.applied.length;
    unresolvedTotal += result.unresolved.length;
    unresolvedBlocking += result.unresolved.filter((f) => f.blocking).length;

    if (result.applied.length > 0 && opts.write) {
      fs.writeFileSync(file, result.doc, 'utf-8');
      if (!opts.json) {
        for (const f of result.applied) {
          console.log(
            `  ↝ repaired ${file}:${f.line}: ${f.token} → ${f.replacement}`,
          );
        }
      }
    } else if (result.applied.length > 0 && !opts.write) {
      // Dry-run: show what would change
      for (const f of result.applied) {
        console.log(
          `  ~ would repair ${file}:${f.line}: ${f.token} → ${f.replacement} (use --write to apply)`,
        );
      }
    }

    if (result.unresolved.length > 0) {
      for (const f of result.unresolved) {
        const mark = f.blocking ? '✗' : '⚠';
        console.log(
          `  ${mark} unresolved ${file}:${f.line}:${f.column}: ${f.token} (${f.type}, no repair offered)`,
        );
      }
    }
  }

  console.log('');
  console.log(`${appliedTotal} repaired, ${unresolvedTotal} unresolved.`);

  if (opts.report) {
    // regenerate findings for the report
    const perFile: { file: string; findings: Finding[] }[] = [];
    for (const file of mdFiles) {
      const doc = fs.readFileSync(file, 'utf-8');
      perFile.push({ file, findings: checkDoc(doc) });
    }
    fs.writeFileSync(opts.report, findingsReportMarkdown(perFile), 'utf-8');
    console.log(`Report written to ${opts.report}`);
  }

  // Blocking = findings that remain after repair (unresolved blocking ones).
  // Deprecated warnings without a repair stay exit 0, same as `mam check`.
  return unresolvedBlocking > 0 ? 1 : 0;
}

// ── Main ──────────────────────────────────────────────────────────────────────

/** Run a command; usage errors print one line and exit 2 (see header). */
function runSafely(fn: () => number): void {
  let code: number;
  try {
    code = fn();
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    console.error(`✗ ${e.message}`);
    code = 2;
  }
  setImmediate(() => process.exit(code));
}

const program = new Command();
program
  .name('mam')
  .description('Manual After Midnight — find the flags that died while their documentation lived on')
  .version('0.0.1');

program
  .command('check')
  .description('Check Markdown docs against two release manifests')
  .argument('<docs-path>', 'Markdown file or directory of .md files')
  .requiredOption('--from <manifest>', 'The "before" manifest JSON file')
  .requiredOption('--to <manifest>', 'The "after" (target) manifest JSON file')
  .option('--via <manifest>', 'A release between --from and --to, oldest first (repeatable)', collect)
  .option('--json', 'Output machine-readable JSON instead of human text')
  .action((target: string, opts: CheckOptions) => {
    runSafely(() => runCheck(target, opts));
  });

program
  .command('repair')
  .description('Apply declared replacements to Markdown docs')
  .argument('<docs-path>', 'Markdown file or directory of .md files')
  .requiredOption('--from <manifest>', 'The "before" manifest JSON file')
  .requiredOption('--to <manifest>', 'The "after" (target) manifest JSON file')
  .option('--via <manifest>', 'A release between --from and --to, oldest first (repeatable)', collect)
  .option('--write', 'Write repairs in place (default: dry-run)')
  .option('--report <file>', 'Also write a Markdown findings report')
  .action((target: string, opts: RepairOptions) => {
    runSafely(() => runRepair(target, opts));
  });

program.parse();
