/**
 * checkRange / composeRelease — following a doc across several releases.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { check } from '../src/check.js';
import { checkRange, composeRelease } from '../src/range.js';
import { repair } from '../src/repair.js';
import { parseManifest } from '../src/manifest.js';
import type { CliManifest } from '../src/types.js';

const m = (version: string, flags: string[], changes?: CliManifest['changes']): CliManifest => ({
  tool: 't',
  version,
  commands: { run: { flags: Object.fromEntries(flags.map((f) => [f, {}])) } },
  changes,
});

const fence = (body: string) => `# T\n\n\`\`\`sh\n${body}\n\`\`\`\n`;
const kinds = (doc: string, ms: CliManifest[]) =>
  checkRange(doc, ms).map((f) => `${f.type}:${f.token}${f.replacement ? `→${f.replacement}` : ''}`);

describe('composeRelease / checkRange', () => {
  const v1 = m('1.0.0', ['--a', '--b', '--c']);
  const v2 = m('2.0.0', ['--a2', '--b', '--c'], {
    renamed: [{ from: '--a', to: '--a2', command: 't run' }],
  });
  const v3 = m('3.0.0', ['--a3', '--c'], {
    renamed: [{ from: '--a2', to: '--a3', command: 't run' }],
    removed: [{ flag: '--b', command: 't run' }],
  });

  it('a rename declared in an earlier release survives to the last one', () => {
    // check(v1, v3) alone cannot know --a became --a2 in v2.
    expect(check(fence('t run --a'), v1, v3).map((f) => f.type)).toEqual(['removed']);
    expect(kinds(fence('t run --a'), [v1, v2, v3])).toEqual(['renamed:--a→--a3']);
  });

  it('a removal at any step ends the chain', () => {
    expect(kinds(fence('t run --b --c'), [v1, v2, v3])).toEqual(['removed:--b']);
  });

  it('a flag that vanishes without a declaration is removed', () => {
    const v2b = m('2.0.0', ['--a']);
    expect(kinds(fence('t run --b'), [v1, v2b])).toEqual(['removed:--b']);
  });

  it('a rename to a flag that later disappears is removed, not offered', () => {
    const v3b = m('3.0.0', ['--b', '--c']);
    expect(kinds(fence('t run --a'), [v1, v2, v3b])).toEqual(['removed:--a']);
  });

  it('fewer than two manifests means no findings', () => {
    expect(checkRange(fence('t run --zzz'), [v1])).toEqual([]);
    expect(checkRange(fence('t run --zzz'), [])).toEqual([]);
  });

  it('composeRelease keeps the last release, with whole-jump changes', () => {
    const c = composeRelease([v1, v2, v3]);
    expect(c.version).toBe('3.0.0');
    expect(c.commands).toEqual(v3.commands);
    expect(c.changes?.renamed).toEqual([{ from: '--a', to: '--a3', command: 't run' }]);
  });
});

describe('checkRange on the lantern demo (v1 → v2 → v3)', () => {
  const root = resolve(__dirname, '../../../demo');
  const load = (n: string) => parseManifest(readFileSync(resolve(root, 'manifests', n), 'utf-8'));
  const doc = readFileSync(resolve(root, 'docs/lantern-manual.md'), 'utf-8');
  const chain = [load('lantern-v1.json'), load('lantern-v2.json'), load('lantern-v3.json')];

  it('--illuminate is still a repairable rename at v3', () => {
    const f = checkRange(doc, chain).filter((x) => x.token === '--illuminate');
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((x) => x.type === 'renamed' && x.replacement === '--light-up')).toBe(true);
  });

  it('dim --wane is renamed to --fade in v3, glow set --wane is removed', () => {
    const f = checkRange(doc, chain).filter((x) => x.token === '--wane');
    expect(f.some((x) => x.commandPath === 'lantern dim' && x.replacement === '--fade')).toBe(true);
    expect(f.some((x) => x.commandPath === 'lantern glow set' && x.type === 'removed')).toBe(true);
  });

  it('--flicker is deprecated with a valid repair to --effect=flicker', () => {
    const f = checkRange(doc, chain).find((x) => x.token === '--flicker');
    expect(f?.type).toBe('deprecated');
    expect(f?.replacement).toBe('--effect=flicker');
  });

  it('repairing everything leaves only findings that have no repair', () => {
    const { doc: fixed } = repair(doc, checkRange(doc, chain));
    expect(checkRange(fixed, chain).every((x) => x.replacement === undefined)).toBe(true);
  });
});
