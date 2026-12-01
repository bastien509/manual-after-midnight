import { describe, it, expect } from 'vitest';
import { check } from '../src/check.js';
import { repair } from '../src/repair.js';
import type { CliManifest, Finding } from '../src/types.js';

const v1: CliManifest = {
  tool: 'lantern', version: '1.0.0',
  commands: { glow: { subcommands: { set: { flags: {
    '--illuminate': {}, '--glow-radius': { takesValue: true }, '--wane': {},
  } } } } },
};

const v2: CliManifest = {
  tool: 'lantern', version: '2.0.0',
  commands: { glow: { subcommands: { set: { flags: {
    '--light-up': {}, '--dim': {},
  } } } } },
  changes: {
    removed: [{ flag: '--glow-radius', command: 'lantern glow set' }],
    renamed: [{ from: '--illuminate', to: '--light-up', command: 'lantern glow set' }],
    deprecated: [{ flag: '--wane', replacement: '--dim', command: 'lantern glow set' }],
  },
};

function doc(cmd: string) {
  return `# Manual\n\nIntro.\n\n\`\`\`sh\n${cmd}\n\`\`\`\n\nOutro text.\n`;
}

describe('repair()', () => {
  it('replaces only the renamed span, nothing else', () => {
    const source = doc('lantern glow set --illuminate');
    const findings = check(source, v1, v2);
    const { doc: repaired } = repair(source, findings);
    expect(repaired).toContain('--light-up');
    expect(repaired).not.toContain('--illuminate');
    // Everything else identical
    expect(repaired.replace('--light-up', '--illuminate')).toBe(source);
  });

  it('leaves removed-without-replacement tokens untouched', () => {
    const source = doc('lantern glow set --glow-radius 40');
    const findings = check(source, v1, v2);
    const { doc: repaired, unresolved } = repair(source, findings);
    expect(repaired).toContain('--glow-radius'); // untouched
    expect(unresolved.some((f) => f.type === 'removed')).toBe(true);
  });

  it('applies deprecated replacements too (declared)', () => {
    const source = doc('lantern glow set --wane');
    const findings = check(source, v1, v2);
    const { doc: repaired } = repair(source, findings);
    expect(repaired).toContain('--dim');
    expect(repaired).not.toContain('--wane');
  });

  it('is idempotent', () => {
    const source = doc('lantern glow set --illuminate --wane');
    const findings = check(source, v1, v2);
    const first = repair(source, findings);
    // Simulate a second repair pass: check finds no renamed/deprecated
    // findings in the repaired doc (they're already the new tokens)
    const secondFindings = check(first.doc, v1, v2);
    const second = repair(first.doc, secondFindings);
    expect(second.doc).toBe(first.doc);
  });

  it('handles multiple findings with correct offsets', () => {
    const source = doc('lantern glow set --illuminate\nlantern glow set --wane --illuminate');
    const findings = check(source, v1, v2);
    const { doc: repaired, applied } = repair(source, findings);
    expect(applied.length).toBe(3);
    expect(repaired).not.toContain('--illuminate');
    expect(repaired).not.toContain('--wane');
  });

  it('returns empty applied when nothing is repairable', () => {
    const source = doc('lantern glow set --glow-radius 40');
    const findings = check(source, v1, v2);
    const { doc: repaired, applied } = repair(source, findings);
    expect(applied).toHaveLength(0);
    expect(repaired).toBe(source);
  });
});
