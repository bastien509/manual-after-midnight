/**
 * Cut the ORIGINAL document text into plain-text, finding and
 * just-repaired segments. Findings never overlap (guaranteed by @mam/core),
 * so a single ordered walk is enough. The original text is never modified
 * here.
 */

import type { Finding, Span } from '@mam/core';

export interface DocSegment {
  text: string;
  /** Present when this segment is covered by a finding's span. */
  finding?: Finding;
  /** true when this segment was written by the last repair. */
  repaired?: boolean;
}

type Mark = { span: Span; finding?: Finding };

export function buildSegments(
  doc: string,
  findings: Finding[],
  repaired: Span[] = [],
): DocSegment[] {
  const marks: Mark[] = [
    ...findings.map((f) => ({ span: f.span, finding: f })),
    ...repaired.map((span) => ({ span })),
  ].sort((a, b) => a.span.start - b.span.start);

  const segments: DocSegment[] = [];
  let cursor = 0;

  for (const m of marks) {
    // Defensive: clamp to doc length, skip anything overlapping a previous mark
    const start = Math.max(cursor, m.span.start);
    const end = Math.min(doc.length, m.span.end);
    if (end <= start) continue;
    if (start > cursor) {
      segments.push({ text: doc.slice(cursor, start) });
    }
    segments.push(
      m.finding
        ? { text: doc.slice(start, end), finding: m.finding }
        : { text: doc.slice(start, end), repaired: true },
    );
    cursor = end;
  }

  if (cursor < doc.length) {
    segments.push({ text: doc.slice(cursor) });
  }

  return segments;
}

/**
 * Where the replacements of `applied` findings sit in the repaired doc.
 * Spans are in the ORIGINAL doc; each earlier replacement shifts later ones.
 */
export function repairedSpans(applied: Finding[]): Span[] {
  const asc = [...applied].sort((a, b) => a.span.start - b.span.start);
  const out: Span[] = [];
  let shift = 0;
  for (const f of asc) {
    const replacement = f.replacement ?? f.token;
    const start = f.span.start + shift;
    out.push({ start, end: start + replacement.length });
    shift += replacement.length - (f.span.end - f.span.start);
  }
  return out;
}

/** Compare two manifest version strings (major.minor.patch). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
