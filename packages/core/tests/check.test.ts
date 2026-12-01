import { describe, it, expect } from 'vitest';
import { check } from '../src/check.js';
import type { CliManifest } from '../src/types.js';

// ── Shared fixtures ──────────────────────────────────────────────────────────

const v1: CliManifest = {
  tool: 'lantern',
  version: '1.0.0',
  commands: {
    glow: {
      subcommands: {
        set: {
          flags: {
            '--illuminate': { aliases: ['--light'] },
            '--glow-radius': { takesValue: true },
            '--wane': {},
            '-q': {},
          },
        },
      },
    },
  },
};

const v2: CliManifest = {
  tool: 'lantern',
  version: '2.0.0',
  commands: {
    glow: {
      subcommands: {
        set: {
          flags: {
            '--light-up': {},
            '--wane': {},
            '--dim': {}, // the declared replacement must exist to be offered
            '-q': {},
          },
        },
      },
    },
  },
  changes: {
    removed: [{ flag: '--glow-radius', command: 'lantern glow set' }],
    renamed: [{ from: '--illuminate', to: '--light-up', command: 'lantern glow set' }],
    deprecated: [{ flag: '--wane', replacement: '--dim', note: 'wane is soft-deprecated', command: 'lantern glow set' }],
  },
};

function doc(cmd: string) {
  return `# Test\n\n\`\`\`sh\n${cmd}\n\`\`\`\n`;
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('check()', () => {
  it('returns empty for identical manifests', () => {
    expect(check(doc('lantern glow set --illuminate'), v1, v1)).toHaveLength(0);
  });

  it('returns "renamed" finding for --illuminate → --light-up', () => {
    const findings = check(doc('lantern glow set --illuminate'), v1, v2);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.type).toBe('renamed');
    expect(findings[0]!.token).toBe('--illuminate');
    expect(findings[0]!.replacement).toBe('--light-up');
    expect(findings[0]!.blocking).toBe(true);
  });

  it('returns "removed" finding for --glow-radius', () => {
    const findings = check(doc('lantern glow set --glow-radius 40'), v1, v2);
    const removed = findings.find((f) => f.type === 'removed');
    expect(removed).toBeDefined();
    expect(removed!.token).toBe('--glow-radius');
    expect(removed!.replacement).toBeUndefined();
    expect(removed!.blocking).toBe(true);
  });

  it('returns "deprecated" (non-blocking) finding for --wane', () => {
    const findings = check(doc('lantern glow set --wane'), v1, v2);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.type).toBe('deprecated');
    expect(findings[0]!.blocking).toBe(false);
    expect(findings[0]!.replacement).toBe('--dim');
  });

  it('returns "unknown" finding for a typo flag', () => {
    const findings = check(doc('lantern glow set --glwo'), v1, v2);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.type).toBe('unknown');
    expect(findings[0]!.token).toBe('--glwo');
    expect(findings[0]!.blocking).toBe(true);
  });

  it('finding span slices back to the token text (AC-1 style)', () => {
    const source = doc('lantern glow set --glow-radius 40');
    const findings = check(source, v1, v2);
    const removed = findings.find((f) => f.token === '--glow-radius')!;
    expect(source.slice(removed.span.start, removed.span.end)).toBe('--glow-radius');
  });

  it('finding span for renamed token is exact', () => {
    const source = doc('lantern glow set --illuminate');
    const findings = check(source, v1, v2);
    const renamed = findings.find((f) => f.type === 'renamed')!;
    expect(source.slice(renamed.span.start, renamed.span.end)).toBe('--illuminate');
  });

  it('no finding for a flag that remains valid in v2', () => {
    const findings = check(doc('lantern glow set --light-up'), v2, v2);
    expect(findings).toHaveLength(0);
  });

  it('reports line and column numbers', () => {
    const source = doc('lantern glow set --glow-radius');
    const findings = check(source, v1, v2);
    const f = findings[0]!;
    expect(f.line).toBeGreaterThan(0);
    expect(f.column).toBeGreaterThan(0);
  });
});
