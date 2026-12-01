/**
 * CLI integration tests.
 * We call the core functions directly (not via exec) since the binary
 * isn't on PATH in test; exec tests live in the CI workflow.
 */
import { describe, it, expect } from 'vitest';
import * as path from 'node:path';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { check, repair, parseManifest } from '@mam/core';

const DEMO_DIR = path.resolve(__dirname, '../../../demo');

function loadManifest(name: string) {
  const raw = fs.readFileSync(
    path.join(DEMO_DIR, 'manifests', name),
    'utf-8',
  );
  return parseManifest(raw);
}

function loadDoc(name: string) {
  return fs.readFileSync(path.join(DEMO_DIR, 'docs', name), 'utf-8');
}

describe('CLI integration via core', () => {
  it('finds the expected set of findings in the lantern manual v1→v2', () => {
    const v1 = loadManifest('lantern-v1.json');
    const v2 = loadManifest('lantern-v2.json');
    const doc = loadDoc('lantern-manual.md');

    const findings = check(doc, v1, v2);
    const types = findings.map((f) => `${f.type}:${f.token}`);

    // Should find --illuminate renamed, --glow-radius removed,
    // --wane deprecated, --glwo unknown
    expect(types).toContain('renamed:--illuminate');
    expect(types).toContain('removed:--glow-radius');
    expect(types).toContain('deprecated:--wane');
    expect(types).toContain('unknown:--glwo');
  });

  it('finds additional issues in v2→v3 (--wane fully removed, --flicker deprecated)', () => {
    const v2 = loadManifest('lantern-v2.json');
    const v3 = loadManifest('lantern-v3.json');
    const doc = loadDoc('lantern-manual.md');

    const findings = check(doc, v2, v3);
    const types = findings.map((f) => f.type);
    expect(types).toContain('removed');
    expect(types).toContain('deprecated');
  });

  it('identical manifest produces no findings', () => {
    const v1 = loadManifest('lantern-v1.json');
    const doc = loadDoc('lantern-manual.md');
    expect(check(doc, v1, v1)).toHaveLength(0);
  });

  it('repair applies renames and leaves unresolvable findings', () => {
    const v1 = loadManifest('lantern-v1.json');
    const v2 = loadManifest('lantern-v2.json');
    const doc = loadDoc('lantern-manual.md');

    const findings = check(doc, v1, v2);
    const { doc: repaired, applied, unresolved } = repair(doc, findings);

    expect(applied.some((f) => f.token === '--illuminate')).toBe(true);
    expect(repaired).toContain('--light-up');
    // Removed flag stays
    expect(unresolved.some((f) => f.token === '--glow-radius')).toBe(true);
    expect(repaired).toContain('--glow-radius');
  });

  it('repair is idempotent on the lantern manual', () => {
    const v1 = loadManifest('lantern-v1.json');
    const v2 = loadManifest('lantern-v2.json');
    const doc = loadDoc('lantern-manual.md');

    const f1 = check(doc, v1, v2);
    const { doc: once } = repair(doc, f1);
    const f2 = check(once, v1, v2);
    const { doc: twice } = repair(once, f2);
    expect(twice).toBe(once);
  });
});
