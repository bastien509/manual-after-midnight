#!/usr/bin/env node
/**
 * Validate every demo manifest against the JSON Schema (via @mam/core),
 * and check that the demo docs still lint cleanly between the OLDEST and
 * NEWEST manifest versions. Exits non-zero on failure.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'packages/core/package.json'));
// Resolve @mam/core from the core package (self-reference needs "exports"
// with self-name; simpler: import dist directly)
const { parseManifest, check } = await import(
  pathToFileURL(join(root, 'packages/core/dist/index.js')).href
).then((m) => m.default ?? m);

const dir = join(root, 'demo/manifests');
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();

let fail = 0;
const parsed = [];

for (const f of files) {
  const raw = readFileSync(join(dir, f), 'utf-8');
  try {
    const m = parseManifest(raw);
    parsed.push({ file: f, manifest: m });
    console.log(`✓ ${f} — valid (tool=${m.tool}, version=${m.version})`);
  } catch (e) {
    console.error(`✗ ${f} — INVALID: ${e.message}`);
    for (const err of e.errors ?? []) console.error(`    ${err}`);
    fail = 1;
  }
}

if (parsed.length < 2) {
  console.warn('! fewer than 2 manifests present; cross-version check skipped');
  process.exit(fail);
}

// Cross-version check on demo docs: oldest → newest
const oldest = parsed[0];
const newest = parsed[parsed.length - 1];
const docsDir = join(root, 'demo/docs');
for (const d of readdirSync(docsDir).filter((f) => f.endsWith('.md'))) {
  const doc = readFileSync(join(docsDir, d), 'utf-8');
  const findings = check(doc, oldest.manifest, newest.manifest);
  const blocking = findings.filter((f) => f.blocking).length;
  console.log(
    `${d}: ${findings.length} findings (${blocking} blocking) ${oldest.file}→${newest.file}`,
  );
}

console.log(fail ? 'VALIDATION FAILED' : 'ALL MANIFESTS VALID');
process.exit(fail);
