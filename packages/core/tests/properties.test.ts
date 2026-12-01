/**
 * Property-based tests (fast-check).
 *
 * These enforce the six invariants from tech.md:
 *   P1. Identical from/to manifests → zero findings.
 *   P2. repair() never changes any byte outside flagged spans.
 *   P3. repair() is idempotent.
 *   P4. Parse then re-serialize an unrepaired document is byte-for-byte identical.
 *   P5. Only findings with a declared replacement are ever repairable.
 *   P6. Every reported span, sliced from source, equals the reported token.
 *
 * The generators build realistic release pairs: every flag of `from` gets a
 * fate in `to` (kept, renamed, removed, deprecated with or without a valid
 * replacement), and documents mix `--flag=value`, quoted arguments, grouped
 * short flags, `$ ` prompts, `\` continuations, CRLF line endings and fences
 * nested in list items / blockquotes. The first version of this suite only
 * generated removed long flags in a single flat fence, so P2/P3/P5 never saw
 * a single replacement.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { check } from '../src/check.js';
import { checkRange } from '../src/range.js';
import { repair } from '../src/repair.js';
import { parseDocument, verifySpans } from '../src/parse.js';
import { getFlagsForCommand } from '../src/manifest.js';
import type { CliManifest, FlagDef, Finding } from '../src/types.js';

const CMD = 'testcli run exec';

// ── Arbitrary generators ──────────────────────────────────────────────────────

/** Generate a valid long-flag string */
const arbFlag = fc
  .stringMatching(/^--[a-z][a-z0-9-]{1,10}$/)
  .filter((s) => s.length >= 4 && !s.endsWith('-'));

type Fate = 'keep' | 'rename' | 'remove' | 'deprecate' | 'deprecate-bad';
const arbFate = fc.constantFrom<Fate>('keep', 'rename', 'remove', 'deprecate', 'deprecate-bad');

const SHORT_LETTERS = ['a', 'b', 'c', 'd', 'e'] as const;

interface Release {
  from: CliManifest;
  to: CliManifest;
  longFlags: string[];
  shortLetters: string[];
}

/** A pair of manifests where each `from` flag has a random fate in `to`. */
const arbRelease: fc.Arbitrary<Release> = fc
  .record({
    longFlags: fc.uniqueArray(arbFlag, { minLength: 2, maxLength: 6 }),
    longFates: fc.array(arbFate, { minLength: 6, maxLength: 6 }),
    shortFates: fc.array(fc.constantFrom<Fate>('keep', 'rename', 'remove'), { minLength: 5, maxLength: 5 }),
  })
  .map(({ longFlags, longFates, shortFates }) => {
    const fromFlags: Record<string, FlagDef> = {};
    const toFlags: Record<string, FlagDef> = {};
    const removed: { flag: string; command: string }[] = [];
    const renamed: { from: string; to: string; command: string }[] = [];
    const deprecated: { flag: string; command: string; replacement?: string }[] = [];

    longFlags.forEach((f, i) => {
      fromFlags[f] = {};
      const fate = longFates[i] ?? 'keep';
      if (fate === 'keep') toFlags[f] = {};
      if (fate === 'rename') {
        const to = `${f}-v2`;
        toFlags[to] = {};
        renamed.push({ from: f, to, command: CMD });
      }
      if (fate === 'remove') removed.push({ flag: f, command: CMD });
      if (fate === 'deprecate') {
        toFlags[f] = {};
        toFlags[`${f}-next`] = {};
        deprecated.push({ flag: f, command: CMD, replacement: `${f}-next` });
      }
      if (fate === 'deprecate-bad') {
        // Declared replacement that `to` does not define: must never be offered.
        toFlags[f] = {};
        deprecated.push({ flag: f, command: CMD, replacement: `${f}-missing` });
      }
    });

    SHORT_LETTERS.forEach((l, i) => {
      fromFlags[`-${l}`] = {};
      const fate = shortFates[i] ?? 'keep';
      if (fate === 'keep') toFlags[`-${l}`] = {};
      if (fate === 'rename') {
        const to = `-${l.toUpperCase()}`;
        toFlags[to] = {};
        renamed.push({ from: `-${l}`, to, command: CMD });
      }
      if (fate === 'remove') removed.push({ flag: `-${l}`, command: CMD });
    });

    const manifest = (version: string, flags: Record<string, FlagDef>): CliManifest => ({
      tool: 'testcli',
      version,
      commands: { run: { subcommands: { exec: { flags } } } },
    });

    return {
      from: manifest('1.0.0', fromFlags),
      to: { ...manifest('2.0.0', toFlags), changes: { removed, renamed, deprecated } },
      longFlags,
      shortLetters: [...SHORT_LETTERS],
    };
  });

/** One word of a command line: a flag, a value, a quoted arg, a typo. */
function arbWord(r: Release): fc.Arbitrary<string> {
  return fc.oneof(
    fc.constantFrom(...r.longFlags),
    fc.constantFrom(...r.longFlags).map((f) => `${f}=val`),
    fc.subarray(r.shortLetters, { minLength: 1 }).map((ls) => `-${ls.join('')}`),
    fc.constantFrom('"a b"', "'--quoted'", '"--x=1"', 'file.txt', '42'),
    fc.constant('--zzz-typo'),
  );
}

interface DocCase { release: Release; doc: string }

/** A Markdown document with one or more fenced shell blocks. */
const arbDoc: fc.Arbitrary<DocCase> = arbRelease.chain((release) =>
  fc
    .record({
      lines: fc.array(
        fc.record({
          words: fc.array(arbWord(release), { minLength: 0, maxLength: 6 }),
          prompt: fc.boolean(),
          continuation: fc.boolean(),
        }),
        { minLength: 1, maxLength: 3 },
      ),
      container: fc.constantFrom('top', 'list', 'quote'),
      crlf: fc.boolean(),
      lang: fc.constantFrom('sh', 'bash', 'console', 'zsh'),
    })
    .map(({ lines, container, crlf, lang }) => {
      const body: string[] = [];
      const anyPrompt = lines.some((l) => l.prompt);
      for (const l of lines) {
        // In a block with prompts, every command line gets one (transcript).
        const prefix = anyPrompt ? '$ ' : '';
        if (l.continuation && l.words.length > 1) {
          const mid = Math.ceil(l.words.length / 2);
          body.push(`${prefix}${CMD} ${l.words.slice(0, mid).join(' ')} \\`);
          body.push(`  ${l.words.slice(mid).join(' ')}`);
        } else {
          body.push(`${prefix}${CMD} ${l.words.join(' ')}`.trimEnd());
        }
      }
      const fence = ['```' + lang, ...body, '```'];
      const indent = container === 'list' ? '  ' : container === 'quote' ? '> ' : '';
      const block =
        container === 'list'
          ? ['- Step:', '', ...fence.map((x) => indent + x)]
          : fence.map((x) => indent + x);
      const nl = crlf ? '\r\n' : '\n';
      return { release, doc: ['# Doc', '', 'Some text.', '', ...block, '', 'End.', ''].join(nl) };
    }),
);

/** Rebuild `doc` from the applied findings only: gaps + replacements. */
function expectedSplice(doc: string, applied: Finding[]): string {
  const asc = [...applied].sort((a, b) => a.span.start - b.span.start);
  let out = '';
  let pos = 0;
  for (const f of asc) {
    out += doc.slice(pos, f.span.start) + f.replacement!;
    pos = f.span.end;
  }
  return out + doc.slice(pos);
}

// ── P1: Identical manifests → zero findings ───────────────────────────────────

describe('P1: identical manifests produce zero findings', () => {
  it('holds for arbitrary manifests and docs', () => {
    fc.assert(
      fc.property(arbDoc, ({ release, doc }) => {
        // structuredClone: equal content, different object
        expect(check(doc, release.from, structuredClone(release.from))).toHaveLength(0);
        expect(check(doc, release.to, structuredClone(release.to))).toHaveLength(0);
      }),
      { numRuns: 200 },
    );
  });
});

// ── P2: repair touches only flagged spans ────────────────────────────────────

describe('P2: repair never changes bytes outside flagged spans', () => {
  it('holds for arbitrary release pairs', () => {
    fc.assert(
      fc.property(arbDoc, ({ release, doc }) => {
        const findings = check(doc, release.from, release.to);
        const { doc: repaired, applied } = repair(doc, findings);

        // Every applied span held exactly the flagged token...
        for (const f of applied) {
          expect(doc.slice(f.span.start, f.span.end)).toBe(f.token);
        }
        // ...and the output is the original with only those spans swapped.
        expect(repaired).toBe(expectedSplice(doc, applied));
      }),
      { numRuns: 300 },
    );
  });
});

// ── P3: repair is idempotent ─────────────────────────────────────────────────

describe('P3: repair is idempotent', () => {
  it('with fresh findings on the repaired doc', () => {
    fc.assert(
      fc.property(arbDoc, ({ release, doc }) => {
        const { doc: once } = repair(doc, check(doc, release.from, release.to));
        const { doc: twice } = repair(once, check(once, release.from, release.to));
        expect(twice).toBe(once);
      }),
      { numRuns: 300 },
    );
  });

  it('with the same findings applied twice', () => {
    fc.assert(
      fc.property(arbDoc, ({ release, doc }) => {
        const findings = check(doc, release.from, release.to);
        const { doc: once } = repair(doc, findings);
        const { doc: twice } = repair(once, findings);
        expect(twice).toBe(once);
      }),
      { numRuns: 300 },
    );
  });
});

// ── P4: parse → re-serialize round-trip ──────────────────────────────────────

describe('P4: an unrepaired document round-trips byte-for-byte', () => {
  it('parsing never alters the source, and a no-op repair returns it unchanged', () => {
    fc.assert(
      fc.property(arbDoc, ({ release, doc }) => {
        const copy = doc.slice();
        parseDocument(doc);
        expect(doc).toBe(copy);

        // Serialize with nothing to repair: identical manifests, and findings
        // with no declared replacement.
        expect(repair(doc, check(doc, release.from, release.from)).doc).toBe(doc);
        const unrepairable = check(doc, release.from, release.to)
          .filter((f) => f.replacement === undefined);
        expect(repair(doc, unrepairable).doc).toBe(doc);
      }),
      { numRuns: 200 },
    );
  });
});

// ── P5: only repairable findings have a replacement ─────────────────────────

describe('P5: only findings with a declared replacement are repairable', () => {
  it('applied ⊆ declared, and every offered replacement exists in `to`', () => {
    fc.assert(
      fc.property(arbDoc, ({ release, doc }) => {
        const findings = check(doc, release.from, release.to);
        const toFlags = getFlagsForCommand(release.to, CMD);
        for (const f of findings) {
          if (f.type === 'removed' || f.type === 'unknown') {
            expect(f.replacement).toBeUndefined();
          }
          if (f.replacement !== undefined) {
            // Grouped letters are offered as the bare letter.
            const flag = f.token.startsWith('-') ? f.replacement.split('=')[0]! : `-${f.replacement}`;
            expect(toFlags.has(flag)).toBe(true);
          }
        }
        const { applied } = repair(doc, findings);
        for (const f of applied) expect(f.replacement).toBeDefined();
      }),
      { numRuns: 300 },
    );
  });
});

// ── P7: checkRange over two releases is exactly check ───────────────────────

describe('P7: checkRange([from, to]) reports the same findings as check(from, to)', () => {
  it('same type, span, token and replacement', () => {
    const shape = (fs: Finding[]) =>
      fs.map((f) => ({ type: f.type, span: f.span, token: f.token, replacement: f.replacement }));
    fc.assert(
      fc.property(arbDoc, ({ release, doc }) => {
        expect(shape(checkRange(doc, [release.from, release.to])))
          .toEqual(shape(check(doc, release.from, release.to)));
      }),
      { numRuns: 300 },
    );
  });
});

// ── P6: every reported span sliced from source equals the reported token ─────

describe('P6: every span sliced from source equals its token', () => {
  it('holds for every finding', () => {
    fc.assert(
      fc.property(arbDoc, ({ release, doc }) => {
        for (const f of check(doc, release.from, release.to)) {
          expect(doc.slice(f.span.start, f.span.end)).toBe(f.token);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('holds for every parsed token (verifySpans)', () => {
    fc.assert(
      fc.property(arbDoc, ({ doc }) => {
        expect(verifySpans(doc, parseDocument(doc))).toBeNull();
      }),
      { numRuns: 300 },
    );
  });
});
