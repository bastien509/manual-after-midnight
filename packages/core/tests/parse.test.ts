import { describe, it, expect } from 'vitest';
import { parseDocument, verifySpans } from '../src/parse.js';
import type { CliManifest } from '../src/types.js';

const DOC = `# Manual

Intro text.

\`\`\`sh
$ lantern glow set --illuminate --glow-radius 40
\`\`\`

Done.

\`\`\`bash
lantern glow set -abc \\
  --glwo
\`\`\`
`;

describe('parseDocument', () => {
  it('extracts tokens from sh/bash fenced blocks only', () => {
    const doc = `${'```'}sh\nlantern glow\n${'```'}\n\n${'```'}python\nlantern = 1\n${'```'}\n`;
    const tokens = parseDocument(doc);
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.every((t) => !t.text.includes('lantern = 1'))).toBe(true);
  });

  it('handles $ prompts', () => {
    const doc = `${'```'}console\n$ lantern glow set --illuminate\n${'```'}\n`;
    const tokens = parseDocument(doc);
    const flag = tokens.find((t) => t.text.startsWith('--'));
    expect(flag?.text).toBe('--illuminate');
    expect(flag?.commandPath).toBe('lantern glow set');
  });

  it('preserves exact spans into the original document', () => {
    const doc = `${'```'}sh\nlantern glow set --illuminate\n${'```'}\n`;
    const tokens = parseDocument(doc);
    const flag = tokens.find((t) => t.kind === 'long-flag')!;
    expect(doc.slice(flag.span.start, flag.span.end)).toBe('--illuminate');
  });

  it('handles line continuations (backslash)', () => {
    const doc = `${'```'}sh\nlantern glow set -abc \\\n  --glwo 5\n${'```'}\n`;
    const tokens = parseDocument(doc);
    expect(tokens.some((t) => t.text === '--glwo')).toBe(true);
    expect(tokens.some((t) => t.kind === 'grouped-flags')).toBe(true);
    // Spans must still be exact after continuation merging
    const glwo = tokens.find((t) => t.text === '--glwo')!;
    expect(doc.slice(glwo.span.start, glwo.span.end)).toBe('--glwo');
  });

  it('splits pipes and && chains', () => {
    const doc = `${'```'}sh\nlantern glow set --illuminate && lantern dim --wane | cat\n${'```'}\n`;
    const tokens = parseDocument(doc);
    expect(tokens.some((t) => t.text === '--illuminate')).toBe(true);
    expect(tokens.some((t) => t.text === '--wane')).toBe(true);
    // The command after &&/| should have its own command path
    const wane = tokens.find((t) => t.text === '--wane')!;
    expect(wane.commandPath).toBe('lantern dim');
  });

  it('handles --flag=value', () => {
    const doc = `${'```'}sh\nlantern glow set --radius=40\n${'```'}\n`;
    const tokens = parseDocument(doc);
    const flag = tokens.find((t) => t.kind === 'long-flag')!;
    expect(flag.flagName).toBe('--radius');
    expect(flag.text).toBe('--radius=40');
  });

  it('verifySpans returns null for a correct parse', () => {
    const tokens = parseDocument(DOC);
    expect(verifySpans(DOC, tokens)).toBeNull();
  });
});
