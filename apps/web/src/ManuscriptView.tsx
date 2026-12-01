/**
 * ManuscriptView — renders the document text with finding overlays.
 * The ORIGINAL text is shown as-is (white-space: pre-wrap); each finding
 * span is cut from the original via buildSegments (never re-serialised).
 */

import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { Finding, FindingType, Span } from '@mam/core';
import { buildSegments } from './docSegments.js';

export interface ManuscriptHandle {
  focusSpan: (findingId: string) => void;
}

export const TYPE_META: Record<FindingType, { icon: string; label: string }> = {
  removed: { icon: '†', label: 'removed' },
  renamed: { icon: '↝', label: 'renamed' },
  deprecated: { icon: '⚠', label: 'deprecated' },
  unknown: { icon: '?', label: 'unknown' },
};

/** Screen-reader text for one finding (tech.md AR-4). */
export function srText(f: Finding): string {
  const base = `${TYPE_META[f.type].label} flag ${f.token}, line ${f.line} column ${f.column}.`;
  if (f.replacement) return `${base} Replacement ${f.replacement} declared.`;
  if (f.type === 'removed') return `${base} No replacement declared.`;
  return base;
}

interface Props {
  doc: string;
  findings: Finding[];
  /** Spans written by the last repair; they glow once, then settle. */
  repaired?: Span[];
  /** Changes on every repair so the settle animation restarts. */
  repairCount?: number;
}

export const ManuscriptView = forwardRef<ManuscriptHandle, Props>(
  function ManuscriptView({ doc, findings, repaired = [], repairCount = 0 }, ref) {
    const containerRef = useRef<HTMLDivElement>(null);

    useImperativeHandle(ref, () => ({
      focusSpan(findingId: string) {
        const root = containerRef.current;
        const el = root?.querySelector(`[data-finding-id="${CSS.escape(findingId)}"]`);
        if (!(el instanceof HTMLElement)) return;
        // Show the afterimage that the findings list is on, but leave
        // keyboard focus in the list so arrow keys keep working (AR-3).
        root?.querySelectorAll('.finding-span.is-current')
          .forEach((n) => n.classList.remove('is-current'));
        el.classList.add('is-current');
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      },
    }));

    const segments = buildSegments(doc, findings, repaired);

    return (
      <div className="manuscript" ref={containerRef} tabIndex={-1}>
        <pre
          className="manuscript-text"
          aria-label="Document text"
          data-doc={doc}
        >
          {segments.map((seg, i) =>
            seg.finding ? (
              <FindingSpan key={i} text={seg.text} finding={seg.finding} />
            ) : seg.repaired ? (
              <span key={`repaired-${repairCount}-${i}`} className="just-repaired">
                {seg.text}
              </span>
            ) : (
              <span key={i}>{seg.text}</span>
            ),
          )}
        </pre>
      </div>
    );
  },
);

function FindingSpan({ text, finding }: { text: string; finding: Finding }) {
  const meta = TYPE_META[finding.type];
  const spanId = `span-${finding.id}`;

  return (
    <span
      className={`finding-span finding-${finding.type}`}
      data-finding-id={finding.id}
      data-finding-type={finding.type}
      id={spanId}
      tabIndex={-1}
      role="mark"
      aria-describedby={`sr-${finding.id}`}
    >
      {/* Visually hidden explanation for screen readers */}
      <span className="visually-hidden" id={`sr-${finding.id}`}>
        {srText(finding)}
      </span>

      {/* The original token text, styled as a ghost/afterimage */}
      <span className="finding-token">{text}</span>

      {/* Renamed: the replacement materialising next to the ghost */}
      {finding.type === 'renamed' && finding.replacement && (
        <span className="materialising" aria-hidden="true">
          {' '}
          {finding.replacement}
        </span>
      )}

      {/* Icon + text label — never colour alone (AR-1) */}
      <span className="finding-badge">
        <span aria-hidden="true">{meta.icon}</span>
        <span className="badge-label">{meta.label}</span>
      </span>
    </span>
  );
}
