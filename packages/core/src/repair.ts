/**
 * repair(source, findings) → RepairResult
 *
 * Applies only findings that have a declared replacement, working
 * right-to-left on the original string so earlier offsets stay valid.
 *
 * Guarantees (enforced by the implementation):
 *   - No byte outside a repaired span is touched.
 *   - Idempotent: running twice gives the same result as once, whether the
 *     second run uses fresh findings (the new token is valid in `to`) or
 *     the same findings again (their spans no longer hold a flag token).
 *   - Only repairable findings (replacement != null) are applied.
 *   - A finding is applied only if `source` still has that exact flag token
 *     at that exact span. Stale findings (from an older version of the doc)
 *     are skipped instead of splicing into shifted offsets.
 */

import { parseDocument } from './parse.js';
import type { Finding, RepairResult } from './types.js';

/**
 * Every place in `source` where a finding may legally point, as
 * `${start}:${token}` keys: a long flag's name, a short flag, a whole
 * grouped token, or one letter inside a grouped token.
 */
function flagTargets(source: string): Set<string> {
  const keys = new Set<string>();
  for (const tok of parseDocument(source)) {
    const { start } = tok.span;
    if (tok.kind === 'long-flag') keys.add(`${start}:${tok.flagName ?? tok.text}`);
    if (tok.kind === 'short-flag') keys.add(`${start}:${tok.text}`);
    if (tok.kind === 'grouped-flags') {
      keys.add(`${start}:${tok.text}`);
      [...tok.text.slice(1)].forEach((l, i) => keys.add(`${start + 1 + i}:${l}`));
    }
  }
  return keys;
}

/**
 * Applies declared replacements to `source`.
 *
 * @param source   The original document text.
 * @param findings Findings from check(). Only those with `replacement`
 *                 are applied.
 * @returns        RepairResult with the new doc + applied/unresolved lists.
 */
export function repair(source: string, findings: Finding[]): RepairResult {
  const repairable = findings.filter((f) => f.replacement !== undefined);
  const unresolved = findings.filter((f) => f.replacement === undefined);

  if (repairable.length === 0) {
    return { doc: source, applied: [], unresolved };
  }

  // Sort descending by span.start so we can splice right-to-left
  // without invalidating earlier offsets.
  const sorted = [...repairable].sort((a, b) => b.span.start - a.span.start);
  const targets = flagTargets(source);

  let doc = source;
  const applied: Finding[] = [];

  // Lowest start offset applied so far; spans reaching past it would overlap.
  let lowestApplied = Infinity;

  for (const finding of sorted) {
    const { start, end } = finding.span;
    const replacement = finding.replacement!; // guarded by filter above

    // Staleness guard: the exact flag token must still sit at this span.
    // A plain text comparison is not enough — after a length-changing repair,
    // an old span can land on `--x` inside `--x-v2`, or on the `c` of `exec`
    // (both found by fast-check P3 with the same findings applied twice).
    if (source.slice(start, end) !== finding.token) continue;
    if (!targets.has(`${start}:${finding.token}`)) continue;

    // Never apply two findings whose spans overlap.
    if (end > lowestApplied) continue;

    // Splice: everything before start + replacement + everything after end
    doc = doc.slice(0, start) + replacement + doc.slice(end);
    applied.push(finding);
    lowestApplied = start;
  }

  return { doc, applied, unresolved };
}
