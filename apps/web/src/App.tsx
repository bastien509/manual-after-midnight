/**
 * App — top-level layout: scrubber, manuscript, findings panel.
 */

import { useRef, useCallback } from 'react';
import { ManuscriptView } from './ManuscriptView.js';
import type { ManuscriptHandle } from './ManuscriptView.js';
import { FindingsPanel } from './FindingsPanel.js';
import { useDocSession } from './useDocSession.js';
import { findingsToJson, findingsToMarkdown, downloadBlob } from './export.js';
import { Candle, MidnightClock, clockTime } from './Midnight.js';

export default function App() {
  const { state, loadDemo, setDoc, setManifests, setScrubber, repairOne, repairAll } =
    useDocSession();
  const manuscriptRef = useRef<ManuscriptHandle>(null);

  // Load demo immediately on first render
  const loaded = useRef(false);
  if (!loaded.current) {
    loaded.current = true;
    loadDemo();
  }

  const handleDocUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => setDoc(reader.result as string, file.name);
      reader.readAsText(file);
    },
    [setDoc],
  );

  const handleDocPaste = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setDoc(e.target.value, 'pasted-document.md');
    },
    [setDoc],
  );

  const handleManifestUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      if (files.length === 0) return;
      const raws: { name: string; raw: string }[] = [];
      let done = 0;
      files.forEach((file) => {
        const reader = new FileReader();
        reader.onload = () => {
          raws.push({ name: file.name, raw: reader.result as string });
          done++;
          if (done === files.length) setManifests(raws);
        };
        reader.readAsText(file);
      });
    },
    [setManifests],
  );

  const handleFocusFinding = useCallback((id: string) => {
    manuscriptRef.current?.focusSpan(id);
  }, []);

  const hasRepairableFindings = state.findings.some((f) => f.replacement !== undefined);

  const exportJSON = () => {
    const json = findingsToJson(state.docName, state.findings);
    downloadBlob(json, 'findings.json', 'application/json');
  };

  const exportMD = () => {
    const md = findingsToMarkdown(state.docName, state.findings);
    downloadBlob(md, 'findings.md', 'text/markdown');
  };

  const exportRepaired = () => {
    downloadBlob(state.doc, `repaired-${state.docName}`, 'text/markdown');
  };

  return (
    <div className="app">
      <header className="app-header">
        <Candle />
        <div>
          <h1 className="app-title">Manual After Midnight</h1>
          <p className="app-tagline">Find the flags that died while their documentation lived on.</p>
        </div>
      </header>

      {/* Controls bar */}
      <div className="controls-bar" role="toolbar" aria-label="Document controls">
        <button className="btn-ghost btn-load-demo" onClick={loadDemo}>
          Load demo (lantern)
        </button>

        <label className="file-label">
          Upload .md
          <input
            type="file"
            accept=".md,text/markdown"
            className="visually-hidden"
            onChange={handleDocUpload}
            aria-label="Upload Markdown document"
          />
        </label>

        <label className="file-label">
          Upload manifests
          <input
            type="file"
            accept=".json,application/json"
            multiple
            className="visually-hidden"
            onChange={handleManifestUpload}
            aria-label="Upload manifest JSON files (select 2 or more)"
          />
        </label>

        <div className="export-group" role="group" aria-label="Export">
          <button className="btn-ghost" onClick={exportRepaired}>⬇ .md</button>
          <button className="btn-ghost" onClick={exportJSON}>⬇ findings.json</button>
          <button className="btn-ghost" onClick={exportMD}>⬇ findings.md</button>
        </div>
      </div>

      {/* Scrubber */}
      {state.manifests.length > 0 && (
        <div className="scrubber-bar" role="group" aria-label="Release version scrubber">
          <MidnightClock index={state.scrubberIndex} count={state.manifests.length} />
          <div className="scrubber-track">
            <span className="scrubber-label" id="scrubber-label">
              Release — the manual was written for v{state.manifests[0]?.version ?? ''}
            </span>
            <input
              type="range"
              min={0}
              max={state.manifests.length - 1}
              step={1}
              value={state.scrubberIndex}
              onChange={(e) => setScrubber(Number(e.target.value))}
              aria-labelledby="scrubber-label"
              aria-valuetext={
                state.scrubberIndex === 0
                  ? 'No findings (baseline)'
                  : `v${state.manifests[state.scrubberIndex]?.version ?? ''} — ${state.findings.length} findings`
              }
              className="scrubber-input"
            />
            <ol className="scrubber-stops" aria-label="Jump to release">
              {state.manifests.map((m, i) => (
                <li key={m.name}>
                  <button
                    type="button"
                    aria-pressed={i === state.scrubberIndex}
                    onClick={() => setScrubber(i)}
                  >
                    v{m.version}
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <span className="scrubber-current-label" aria-live="polite">
            {state.scrubberIndex === 0
              ? 'Baseline'
              : `→ v${state.manifests[state.scrubberIndex]?.version ?? ''}`}
            <small>{clockTime(state.scrubberIndex, state.manifests.length)}</small>
          </span>
        </div>
      )}

      {/* Manifest validation errors */}
      {state.manifestErrors.length > 0 && (
        <div className="manifest-errors" role="alert" aria-live="assertive">
          <strong>Manifest validation errors:</strong>
          <ul>
            {state.manifestErrors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Optional paste area (collapsed by default) */}
      <details className="paste-area">
        <summary>Paste Markdown</summary>
        <textarea
          className="paste-textarea"
          aria-label="Paste Markdown document here"
          placeholder="Paste your Markdown document here…"
          onChange={handleDocPaste}
          rows={6}
        />
      </details>

      {/* Main editor area */}
      <main className="editor-area" aria-label="Document editor">
        {state.phase === 'loading' ? (
          <div className="loading-state">Loading demo…</div>
        ) : (
          <div className="editor-layout">
            <ManuscriptView
              ref={manuscriptRef}
              doc={state.doc}
              findings={state.findings}
              repaired={state.repaired}
              repairCount={state.repairCount}
            />
            <FindingsPanel
              findings={state.findings}
              onRepairOne={repairOne}
              onRepairAll={repairAll}
              onFocusFinding={handleFocusFinding}
              hasRepairableFindings={hasRepairableFindings}
            />
          </div>
        )}
      </main>
    </div>
  );
}
