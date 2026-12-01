/**
 * FindingsPanel — roving-tabindex findings list on the right side.
 * Keyboard: arrow keys move between items, Enter repairs if possible.
 * Full keyboard navigation requirement from tech.md AR-3.
 */

import { useRef, useCallback, KeyboardEvent } from 'react';
import type { Finding } from '@mam/core';
import { TYPE_META, srText } from './ManuscriptView.js';

interface Props {
  findings: Finding[];
  onRepairOne: (finding: Finding) => void;
  onRepairAll: () => void;
  onFocusFinding: (findingId: string) => void;
  hasRepairableFindings: boolean;
}

export function FindingsPanel({
  findings,
  onRepairOne,
  onRepairAll,
  onFocusFinding,
  hasRepairableFindings,
}: Props) {
  const listRef = useRef<HTMLOListElement>(null);
  const focusedRef = useRef<number>(0);

  const focusItem = useCallback((index: number) => {
    const items = listRef.current?.querySelectorAll<HTMLLIElement>(
      '[role="listitem"][tabindex]',
    );
    if (!items) return;
    const clamped = Math.max(0, Math.min(items.length - 1, index));
    focusedRef.current = clamped;
    items[clamped]?.focus();
  }, []);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLOListElement>) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        focusItem(focusedRef.current + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusItem(focusedRef.current - 1);
      }
    },
    [focusItem],
  );

  if (findings.length === 0) {
    return (
      <aside className="findings-panel" aria-label="Findings">
        <div className="findings-empty">
          <strong><span aria-hidden="true">✓</span> The page is quiet</strong>
          No findings. Every flag in this manual still exists in this release.
        </div>
      </aside>
    );
  }

  return (
    <aside className="findings-panel" aria-label={`Findings (${findings.length})`}>
      <div className="findings-header">
        <span className="findings-count">{findings.length} finding{findings.length !== 1 ? 's' : ''}</span>
        {hasRepairableFindings && (
          <button
            className="btn-repair-all"
            onClick={onRepairAll}
            aria-label="Repair all findings that have declared replacements"
          >
            ↝ Repair all declared
          </button>
        )}
        <ul className="findings-tally" aria-label="Findings by type">
          {(['renamed', 'removed', 'deprecated', 'unknown'] as const).map((t) => {
            const n = findings.filter((f) => f.type === t).length;
            return n > 0 ? (
              <li key={t}>
                <span aria-hidden="true">{TYPE_META[t].icon}</span> {n} {TYPE_META[t].label}
              </li>
            ) : null;
          })}
        </ul>
      </div>

      <ol
        ref={listRef}
        className="findings-list"
        aria-label="Finding list"
        onKeyDown={handleKeyDown}
      >
        {findings.map((f, i) => (
          <FindingItem
            key={f.id}
            finding={f}
            index={i}
            onRepair={() => onRepairOne(f)}
            onFocus={() => {
              focusedRef.current = i;
              onFocusFinding(f.id);
            }}
          />
        ))}
      </ol>
    </aside>
  );
}

function FindingItem({
  finding: f,
  index,
  onRepair,
  onFocus,
}: {
  finding: Finding;
  index: number;
  onRepair: () => void;
  onFocus: () => void;
}) {
  const meta = TYPE_META[f.type];

  const handleKeyDown = (e: KeyboardEvent<HTMLLIElement>) => {
    if (e.key === 'Enter' && f.replacement !== undefined) {
      e.preventDefault();
      onRepair();
    }
  };

  const repairId = `repair-reason-${f.id}`;
  const hasReplacement = f.replacement !== undefined;

  return (
    <li
      className={`finding-item finding-item-${f.type}`}
      role="listitem"
      tabIndex={index === 0 ? 0 : -1}
      onFocus={onFocus}
      onKeyDown={handleKeyDown}
      aria-describedby={`sr-panel-${f.id}`}
    >
      {/* Visually hidden full description for SR */}
      <span className="visually-hidden" id={`sr-panel-${f.id}`}>
        {srText(f)}
      </span>

      <div className="finding-item-header">
        <span className="finding-type-badge" aria-hidden="true">
          {meta.icon} <span className="badge-label">{meta.label}</span>
        </span>
        <span className="finding-location">
          {f.line}:{f.column}
        </span>
        <code className="finding-token-code">{f.token}</code>
      </div>

      <p className="finding-message">{f.message}</p>

      {hasReplacement ? (
        <button
          className="btn-repair"
          onClick={onRepair}
          aria-label={`Repair: replace ${f.token} with ${f.replacement}`}
        >
          ↝ Repair → <code>{f.replacement}</code>
        </button>
      ) : (
        <div className="finding-no-repair" id={repairId} aria-live="polite">
          <span aria-hidden="true">✗</span> {noRepairReason(f)}
        </div>
      )}
    </li>
  );
}

function noRepairReason(f: Finding): string {
  if (f.type === 'removed') return 'Removed with no declared replacement.';
  if (f.type === 'unknown') return 'Not in any manifest — may be a typo.';
  if (f.type === 'deprecated') return 'No valid replacement declared for this command.';
  return 'No repair available.';
}
