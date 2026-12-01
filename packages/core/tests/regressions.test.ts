/**
 * Regression unit tests — one per bug found in the Milestone 2 review pass.
 * Each test is the minimized case (tech.md testing rule 2).
 */

import { describe, it, expect } from 'vitest';
import { check } from '../src/check.js';
import { repair } from '../src/repair.js';
import { parseDocument, verifySpans } from '../src/parse.js';
import type { CliManifest } from '../src/types.js';

const v1: CliManifest = {
  tool: 'lantern', version: '1.0.0',
  commands: {
    glow: { subcommands: { set: { flags: {
      '--illuminate': {}, '--glow-radius': {}, '--wane': {}, '-q': {}, '-v': {}, '-y': {},
    } } } },
    dim: { flags: { '--level': { takesValue: true }, '--wane': {} } },
  },
};

const v2: CliManifest = {
  tool: 'lantern', version: '2.0.0',
  commands: {
    glow: { subcommands: { set: { flags: {
      '--light-up': {}, '--wane': {}, '-q': {}, '-v': {},
    } } } },
    dim: { flags: { '--level': { takesValue: true }, '--wane': {} } },
  },
  changes: {
    removed: [
      { flag: '--glow-radius', command: 'lantern glow set' },
      { flag: '-y', command: 'lantern glow set' },
    ],
    renamed: [{ from: '--illuminate', to: '--light-up', command: 'lantern glow set' }],
    deprecated: [{ flag: '--wane', replacement: '--dim', command: 'lantern glow set' }],
  },
};

const fence = (body: string, nl = '\n') => ['# T', '', '```sh', body, '```', ''].join(nl);
const kinds = (doc: string) => check(doc, v1, v2).map((f) => `${f.type}:${f.token}`);

describe('regressions', () => {
  it('repair with the same findings twice does not corrupt the doc', () => {
    const doc = fence('lantern glow set --illuminate --glow-radius 5');
    const findings = check(doc, v1, v2);
    const once = repair(doc, findings).doc;
    expect(repair(once, findings).doc).toBe(once); // was "--light-up-glow-radius"
  });

  it('--flag=value repair keeps the value', () => {
    const doc = fence('lantern glow set --illuminate=bright');
    expect(repair(doc, check(doc, v1, v2)).doc).toContain('--light-up=bright');
  });

  it('quoted words keep exact spans and are never flags', () => {
    const doc = fence('lantern glow set "a b" "--illuminate" --illuminate');
    expect(verifySpans(doc, parseDocument(doc))).toBeNull();
    const out = repair(doc, check(doc, v1, v2)).doc;
    expect(out).toContain('"a b" "--illuminate" --light-up');
  });

  it('CRLF files: continuations still join', () => {
    const doc = fence('lantern glow set \\\r\n  --illuminate', '\r\n');
    expect(kinds(doc)).toEqual(['renamed:--illuminate']);
  });

  it('fences inside list items and blockquotes are checked', () => {
    const list = '# T\n\n- Step:\n\n  ```sh\n  lantern glow set --illuminate\n  ```\n';
    const quote = '# T\n\n> ```sh\n> lantern glow set --illuminate\n> ```\n';
    for (const doc of [list, quote]) {
      const findings = check(doc, v1, v2);
      expect(findings.map((f) => f.type)).toEqual(['renamed']);
      expect(doc.slice(findings[0]!.span.start, findings[0]!.span.end)).toBe('--illuminate');
    }
  });

  it('a removed letter inside a grouped short flag is reported at its own span', () => {
    const doc = fence('lantern glow set -qvy');
    const findings = check(doc, v1, v2);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.type).toBe('removed');
    expect(doc.slice(findings[0]!.span.start, findings[0]!.span.end)).toBe('y');
  });

  it('a flag value is not taken for a subcommand (typo after --level 25)', () => {
    expect(kinds(fence('lantern dim --level 25 --wnae'))).toEqual(['unknown:--wnae']);
  });

  it('other tools with the same subcommand names are ignored', () => {
    expect(kinds(fence('mytool glow set --illuminate --typo'))).toEqual([]);
  });

  it('comments, `;`, env prefixes and sudo are handled', () => {
    expect(kinds(fence('# lantern glow set --illuminate'))).toEqual([]);
    expect(kinds(fence('echo hi; lantern glow set --illuminate'))).toEqual(['renamed:--illuminate']);
    expect(kinds(fence('DEBUG=1 sudo lantern glow set --illuminate'))).toEqual(['renamed:--illuminate']);
  });

  it('console output lines are not commands', () => {
    const doc = '# T\n\n```console\n$ lantern glow set --light-up\nlantern glow set --illuminate (old)\n```\n';
    expect(kinds(doc)).toEqual([]);
  });

  it('a flag missing from `to` with no declared change is still reported', () => {
    const v3: CliManifest = { ...v2, version: '3.0.0', changes: {} };
    const f = check(fence('lantern glow set --illuminate'), v1, v3);
    expect(f.map((x) => x.type)).toEqual(['removed']);
    expect(f[0]!.message).toContain('declares no change');
  });

  it('fast-check P3: a rename that extends the old name is not applied twice', () => {
    const m1: CliManifest = { tool: 't', version: '1', commands: { run: { flags: { '--x': {} } } } };
    const m2: CliManifest = {
      tool: 't', version: '2', commands: { run: { flags: { '--x-v2': {} } } },
      changes: { renamed: [{ from: '--x', to: '--x-v2', command: 't run' }] },
    };
    const doc = fence('t run --x');
    const findings = check(doc, m1, m2);
    const once = repair(doc, findings).doc;
    expect(repair(once, findings).doc).toBe(once); // was "--x-v2-v2"
  });

  it('fast-check P3: a stale letter span never lands inside a word', () => {
    const m1: CliManifest = { tool: 't', version: '1', commands: { run: { flags: {
      '--ab': {}, '-a': {}, '-b': {}, '-c': {},
    } } } };
    const m2: CliManifest = {
      tool: 't', version: '2', commands: { run: { flags: {
        '--ab': {}, '--ab-next': {}, '-a': {}, '-b': {}, '-C': {},
      } } },
      changes: {
        renamed: [{ from: '-c', to: '-C', command: 't run' }],
        deprecated: [{ flag: '--ab', replacement: '--ab-next', command: 't run' }],
      },
    };
    const doc = fence('t run --ab\nt run exec -abc');
    const findings = check(doc, m1, m2);
    const once = repair(doc, findings).doc;
    expect(once).toContain('--ab-next\nt run exec -abC');
    expect(repair(once, findings).doc).toBe(once); // was "t run exeC -abC"
  });

  it('a declared replacement that `to` does not define is never offered', () => {
    // v2 deprecates --wane → --dim, but `lantern glow set` has no --dim in v2.
    const doc = fence('lantern glow set --wane');
    const f = check(doc, v1, v2);
    expect(f[0]!.type).toBe('deprecated');
    expect(f[0]!.replacement).toBeUndefined();
    expect(repair(doc, f).doc).toBe(doc);
  });
});
