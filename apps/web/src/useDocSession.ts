/**
 * useDocSession — React reducer that owns all document state.
 *
 * State machine: loading → clean → haunted
 * Text buffer is immutable while the scrubber moves; only repair creates
 * a new buffer. This satisfies AC-6.
 */

import { useReducer, useCallback } from 'react';
import {
  parseManifest,
  checkRange,
  repair as coreRepair,
  ManifestValidationError,
} from '@mam/core';
import type { CliManifest, Finding, Span } from '@mam/core';
import { compareVersions, repairedSpans } from './docSegments.js';
import { DEMO_DOC, DEMO_MANIFEST_RAWS } from './demoData.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface LoadedManifest {
  name: string;
  manifest: CliManifest;
  version: string;
}

export interface DocState {
  /** The original (or most-recently repaired) document text. Never mutated by scrub. */
  doc: string;
  docName: string;
  manifests: LoadedManifest[];
  /** Index into manifests[] for the "to" scrubber position. 0 = no findings. */
  scrubberIndex: number;
  findings: Finding[];
  /** Schema validation errors from the last manifest load attempt. */
  manifestErrors: string[];
  /** Where the last repair wrote its replacements (glow once, then ink). */
  repaired: Span[];
  /** Increments on every repair, so the settle animation restarts. */
  repairCount: number;
  phase: 'loading' | 'clean' | 'haunted';
}

type Action =
  | { type: 'LOAD_DEMO' }
  | { type: 'SET_DOC'; doc: string; name: string }
  | { type: 'SET_MANIFESTS'; raws: { name: string; raw: string }[] }
  | { type: 'SET_SCRUBBER'; index: number }
  | { type: 'REPAIR_ONE'; finding: Finding }
  | { type: 'REPAIR_ALL' };

// ── Helpers ───────────────────────────────────────────────────────────────────

function loadManifests(
  raws: { name: string; raw: string }[],
): { loaded: LoadedManifest[]; errors: string[] } {
  const loaded: LoadedManifest[] = [];
  const errors: string[] = [];
  for (const { name, raw } of raws) {
    try {
      const manifest = parseManifest(raw);
      loaded.push({ name, manifest, version: manifest.version });
    } catch (e) {
      if (e instanceof ManifestValidationError) {
        errors.push(`${name}: ${e.errors.join('; ')}`);
      } else {
        errors.push(`${name}: ${(e as Error).message}`);
      }
    }
  }
  // Sort by version so scrubber is chronological
  loaded.sort((a, b) => compareVersions(a.version, b.version));
  // All manifests must describe the same tool, or the chain is meaningless.
  const tools = new Set(loaded.map((m) => m.manifest.tool));
  if (tools.size > 1) {
    errors.push(`Manifests describe different tools (${[...tools].join(', ')}); upload releases of one tool.`);
  }
  return { loaded, errors };
}

/**
 * Findings for the doc (written for manifests[0]) at the scrubber's release.
 * checkRange follows every release in between, so a rename declared in v2
 * is still a repairable rename when the scrubber sits on v3.
 */
function runCheck(
  doc: string,
  manifests: LoadedManifest[],
  scrubberIndex: number,
): Finding[] {
  if (manifests.length === 0 || scrubberIndex === 0) return [];
  return checkRange(doc, manifests.slice(0, scrubberIndex + 1).map((m) => m.manifest));
}

// ── Reducer ───────────────────────────────────────────────────────────────────

function reducer(state: DocState, action: Action): DocState {
  switch (action.type) {
    case 'LOAD_DEMO': {
      const { loaded, errors } = loadManifests(DEMO_MANIFEST_RAWS);
      const doc = DEMO_DOC;
      const scrubberIndex = Math.min(1, loaded.length - 1);
      const findings = runCheck(doc, loaded, scrubberIndex);
      return {
        doc,
        docName: 'lantern-manual.md',
        manifests: loaded,
        scrubberIndex,
        findings,
        manifestErrors: errors,
        repaired: [],
        repairCount: 0,
        phase: findings.length > 0 ? 'haunted' : 'clean',
      };
    }

    case 'SET_DOC': {
      const { doc, name } = action;
      // Keep the release the user is looking at, so a pasted doc is haunted
      // straight away instead of resetting to the empty baseline.
      const scrubberIndex = state.scrubberIndex;
      const findings = runCheck(doc, state.manifests, scrubberIndex);
      return {
        ...state,
        doc,
        docName: name,
        scrubberIndex,
        findings,
        repaired: [],
        phase: findings.length > 0 ? 'haunted' : 'clean',
      };
    }

    case 'SET_MANIFESTS': {
      const { loaded, errors } = loadManifests(action.raws);
      const scrubberIndex = Math.min(state.scrubberIndex, Math.max(0, loaded.length - 1));
      // AC-9: a manifest that fails validation stops the check entirely.
      const findings = errors.length === 0 && loaded.length > 0
        ? runCheck(state.doc, loaded, scrubberIndex)
        : [];
      return {
        ...state,
        repaired: [],
        manifests: loaded,
        scrubberIndex,
        findings,
        manifestErrors: errors,
        phase: errors.length > 0 ? 'clean' : (findings.length > 0 ? 'haunted' : 'clean'),
      };
    }

    case 'SET_SCRUBBER': {
      const scrubberIndex = action.index;
      // AC-6: doc text is NOT modified here
      // AC-9: no check while a manifest error is showing.
      const findings = state.manifestErrors.length > 0
        ? []
        : runCheck(state.doc, state.manifests, scrubberIndex);
      return {
        ...state,
        scrubberIndex,
        findings,
        repaired: [],
        phase: findings.length > 0 ? 'haunted' : 'clean',
      };
    }

    case 'REPAIR_ONE': {
      const result = coreRepair(state.doc, [action.finding]);
      if (result.applied.length === 0) return state; // already up to date, no change
      const newDoc = result.doc;
      const findings = runCheck(newDoc, state.manifests, state.scrubberIndex);
      return {
        ...state,
        doc: newDoc,
        findings,
        repaired: repairedSpans(result.applied),
        repairCount: state.repairCount + 1,
        phase: findings.length > 0 ? 'haunted' : 'clean',
      };
    }

    case 'REPAIR_ALL': {
      const result = coreRepair(state.doc, state.findings);
      const newDoc = result.doc;
      const findings = runCheck(newDoc, state.manifests, state.scrubberIndex);
      return {
        ...state,
        doc: newDoc,
        findings,
        repaired: repairedSpans(result.applied),
        repairCount: state.repairCount + 1,
        phase: findings.length > 0 ? 'haunted' : 'clean',
      };
    }

    default:
      return state;
  }
}

// ── Initial state ─────────────────────────────────────────────────────────────

const INITIAL: DocState = {
  doc: '',
  docName: '',
  manifests: [],
  scrubberIndex: 0,
  findings: [],
  manifestErrors: [],
  repaired: [],
  repairCount: 0,
  phase: 'loading',
};

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useDocSession() {
  const [state, dispatch] = useReducer(reducer, INITIAL);

  const loadDemo = useCallback(() => dispatch({ type: 'LOAD_DEMO' }), []);
  const setDoc = useCallback(
    (doc: string, name: string) => dispatch({ type: 'SET_DOC', doc, name }),
    [],
  );
  const setManifests = useCallback(
    (raws: { name: string; raw: string }[]) => dispatch({ type: 'SET_MANIFESTS', raws }),
    [],
  );
  const setScrubber = useCallback(
    (index: number) => dispatch({ type: 'SET_SCRUBBER', index }),
    [],
  );
  const repairOne = useCallback(
    (finding: Finding) => dispatch({ type: 'REPAIR_ONE', finding }),
    [],
  );
  const repairAll = useCallback(() => dispatch({ type: 'REPAIR_ALL' }), []);

  return { state, loadDemo, setDoc, setManifests, setScrubber, repairOne, repairAll };
}
