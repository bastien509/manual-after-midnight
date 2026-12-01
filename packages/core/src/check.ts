/**
 * check(doc, fromManifest, toManifest) → Finding[]
 *
 * For every flag token in `doc` whose command is the manifest's tool,
 * classify it against the two manifests:
 *   - in `to.changes.deprecated`      → deprecated (warning)
 *   - still present in `to`           → no finding
 *   - in `to.changes.renamed.from`    → renamed (repairable)
 *   - in `to.changes.removed`         → removed (blocking, unresolvable)
 *   - in `from` but gone from `to`,
 *     with no declared change         → removed (blocking, undeclared)
 *   - known command, but flag in neither manifest → unknown (blocking)
 *
 * A replacement is only offered when it is itself a flag of the same command
 * in `to`. A declared replacement that `to` does not define would produce a
 * broken command, so it is reported in the message but never repaired.
 *
 * When fromManifest and toManifest are identical (deep equality, or same
 * tool + version), this returns [].
 */

import { parseDocument } from './parse.js';
import {
  getFlagsForCommand,
  commandExists,
  findRemoved,
  findRenamed,
  findDeprecated,
} from './manifest.js';
import type { CliManifest, Finding, FindingType, Span, Token } from './types.js';

function makeId(type: string, span: { start: number }, token: string): string {
  return `${type}:${span.start}:${token}`;
}

/** 1-based line and column of `offset` in `source`. */
function lineColumn(source: string, offset: number): { line: number; column: number } {
  const linesBefore = source.slice(0, offset).split('\n');
  return {
    line: linesBefore.length,
    column: (linesBefore[linesBefore.length - 1] ?? '').length + 1,
  };
}

/**
 * Resolve a token's command path against the manifests.
 *
 * The tokenizer cannot tell a subcommand from a positional argument
 * (`lantern dim 25`), so we keep the longest prefix of the path that a
 * manifest actually declares: "lantern dim 25" → "lantern dim".
 */
function resolveCommandPath(
  commandPath: string,
  fromManifest: CliManifest,
  toManifest: CliManifest,
): string {
  const parts = commandPath.trim().split(/\s+/);
  for (let n = Math.min(parts.length, 3); n >= 2; n--) {
    const candidate = parts.slice(0, n).join(' ');
    if (commandExists(toManifest, candidate) || commandExists(fromManifest, candidate)) {
      return candidate;
    }
  }
  return parts.slice(0, 2).join(' ');
}

/** Strip `=value` from a flag spelling: "--effect=flicker" → "--effect". */
function flagNameOf(flag: string): string {
  const eq = flag.indexOf('=');
  return eq === -1 ? flag : flag.slice(0, eq);
}

interface FlagTarget {
  /** Flag name used for manifest lookup, e.g. "--illuminate" or "-y". */
  flagName: string;
  /** Exact text at `span` in the document. */
  token: string;
  span: Span;
  /** Set when the flag is one letter inside a grouped token like -qvy. */
  group?: string;
}

/**
 * Turn a declared replacement into the text to splice over `target`.
 * Returns undefined when the replacement cannot be spliced safely.
 */
function spliceText(replacement: string, target: FlagTarget): string | undefined {
  if (!target.group) return replacement;
  // Inside -qvy only a single-letter short flag can take the letter's place.
  const m = replacement.match(/^-([A-Za-z0-9])$/);
  return m ? m[1] : undefined;
}

/** Classify one flag (a whole token, or one letter of a grouped token). */
function classifyFlag(
  target: FlagTarget,
  commandPath: string,
  fromManifest: CliManifest,
  toManifest: CliManifest,
  source: string,
): Finding | null {
  const { flagName } = target;
  const toFlags = getFlagsForCommand(toManifest, commandPath);
  const fromFlags = getFlagsForCommand(fromManifest, commandPath);
  const label = target.group ? `${flagName} (in ${target.group})` : flagName;

  const build = (
    type: FindingType,
    message: string,
    blocking: boolean,
    declared?: string,
    note?: string,
  ): Finding => {
    let replacement: string | undefined;
    let msg = message;
    if (declared !== undefined) {
      const text = spliceText(declared, target);
      if (toFlags.has(flagNameOf(declared)) && text !== undefined) {
        replacement = text;
      } else {
        msg += ` The declared replacement ${declared} is not a flag of \`${commandPath}\` in ${toManifest.version}, so no automatic repair is offered.`;
      }
    }
    return {
      id: makeId(type, target.span, target.token),
      type,
      token: target.token,
      span: target.span,
      ...lineColumn(source, target.span.start),
      commandPath,
      replacement,
      note,
      message: msg,
      blocking,
    };
  };

  // 1. Deprecated? (checked BEFORE presence: a deprecated flag is still
  // valid in `to`, so we must surface the warning even though it exists.)
  const deprecated = findDeprecated(toManifest, flagName, commandPath);
  if (deprecated) {
    return build(
      'deprecated',
      `Flag ${label} is deprecated.${deprecated.replacement ? ` Use ${deprecated.replacement}.` : ''}${deprecated.note ? ` Note: ${deprecated.note}` : ''}`,
      false,
      deprecated.replacement,
      deprecated.note,
    );
  }

  // 2. Is it present in the `to` manifest?
  if (toFlags.has(flagName)) return null;

  // 3. Renamed?
  const renamed = findRenamed(toManifest, flagName, commandPath);
  if (renamed) {
    return build('renamed', `Flag ${label} was renamed to ${renamed.to}.`, true, renamed.to);
  }

  // 4. Removed?
  if (findRemoved(toManifest, flagName, commandPath)) {
    return build('removed', `Flag ${label} was removed and has no replacement.`, true);
  }

  // 5. In `from` but silently gone from `to` (no declared change). This
  // happens when comparing non-adjacent releases (v1 → v3): the command still
  // fails for readers, so it must not pass quietly.
  if (fromFlags.has(flagName)) {
    return build(
      'removed',
      `Flag ${label} exists in ${fromManifest.version} but not in ${toManifest.version}, and ${toManifest.version} declares no change for it.`,
      true,
    );
  }

  // 6. Unknown — in neither manifest, but the command itself is known
  if (commandExists(fromManifest, commandPath) || commandExists(toManifest, commandPath)) {
    return build(
      'unknown',
      `Flag ${label} is not recognized in either manifest version. This may be a typo.`,
      true,
    );
  }

  return null;
}

/** Classify a single token. Returns zero or more findings. */
function classifyToken(
  tok: Token,
  fromManifest: CliManifest,
  toManifest: CliManifest,
  source: string,
): Finding[] {
  // Only flag tokens participate
  if (!['long-flag', 'short-flag', 'grouped-flags'].includes(tok.kind)) return [];

  // Only commands of the manifest's tool: `npm install -g` is not ours.
  const tool = tok.commandPath.split(/\s+/)[0];
  if (tool !== toManifest.tool && tool !== fromManifest.tool) return [];

  const cp = resolveCommandPath(tok.commandPath, fromManifest, toManifest);

  // Grouped short flags (-abc): each letter is its own flag. A finding
  // targets the single dead letter, the smallest actionable edit.
  if (tok.kind === 'grouped-flags') {
    const letters = [...tok.text.slice(1)];
    const toFlags = getFlagsForCommand(toManifest, cp);
    const fromFlags = getFlagsForCommand(fromManifest, cp);
    const knownLetters = letters.filter(
      (l) => toFlags.has(`-${l}`) || fromFlags.has(`-${l}`),
    );

    // None of the letters is known → report the whole group once as an
    // unknown (it is probably not a group of short flags at all).
    if (knownLetters.length === 0) {
      const whole = classifyFlag(
        { flagName: tok.text, token: tok.text, span: tok.span },
        cp, fromManifest, toManifest, source,
      );
      return whole ? [whole] : [];
    }

    // Otherwise report known letters whose status changed. Unknown letters in
    // a mostly-known group are skipped (conservative: avoids false positives
    // on exotic grouped flags).
    const out: Finding[] = [];
    letters.forEach((l, i) => {
      if (!toFlags.has(`-${l}`) && !fromFlags.has(`-${l}`)) return;
      const start = tok.span.start + 1 + i;
      const f = classifyFlag(
        { flagName: `-${l}`, token: l, span: { start, end: start + 1 }, group: tok.text },
        cp, fromManifest, toManifest, source,
      );
      if (f) out.push(f);
    });
    return out;
  }

  // `--flag=value`: the finding targets the flag name only, so a repair
  // keeps the value (`--illuminate=bright` → `--light-up=bright`).
  const flagName = tok.flagName ?? tok.text;
  const f = classifyFlag(
    {
      flagName,
      token: flagName,
      span: { start: tok.span.start, end: tok.span.start + flagName.length },
    },
    cp, fromManifest, toManifest, source,
  );
  return f ? [f] : [];
}

/**
 * Run the checker.
 *
 * @param source       Raw Markdown document text.
 * @param fromManifest The "before" manifest (from which the doc was written).
 * @param toManifest   The "after" manifest (the target release).
 * @returns            Array of findings (empty when no issues found).
 */
export function check(
  source: string,
  fromManifest: CliManifest,
  toManifest: CliManifest,
): Finding[] {
  // Fast path: same release
  if (
    fromManifest === toManifest ||
    (fromManifest.version === toManifest.version && fromManifest.tool === toManifest.tool) ||
    JSON.stringify(fromManifest) === JSON.stringify(toManifest)
  ) {
    return [];
  }

  const tokens = parseDocument(source);
  const findings: Finding[] = [];

  for (const tok of tokens) {
    findings.push(...classifyToken(tok, fromManifest, toManifest, source));
  }

  // Deduplicate by id (defensive — keep first)
  const seen = new Set<string>();
  return findings.filter((f) => {
    if (seen.has(f.id)) return false;
    seen.add(f.id);
    return true;
  });
}
