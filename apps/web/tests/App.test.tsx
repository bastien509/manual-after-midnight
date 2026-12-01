/**
 * Web editor tests (vitest + @testing-library/react + jsdom).
 *
 * 1. Scrubber does not change the document text (AC-6).
 * 2. Repair button for --illuminate only (AC-4).
 * 3. Repair changes only the flagged span (AC-3).
 * 4. Every finding has an icon, text label and aria-describedby (AR-1, AR-4).
 * 5. Invalid manifest shows schema error paths (AC-9).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import App from '../src/App.js';

// ── Vite ?raw mocks ─────────────────────────────────────────────────────────

vi.mock('../src/demoData.js', () => {
  const DOC = [
    '# Lantern Manual',
    '',
    '```sh',
    'lantern glow set --illuminate --glow-radius 40',
    '```',
    '',
    '```sh',
    'lantern glow set --glwo --wane',
    '```',
    '',
  ].join('\n');

  const V1 = JSON.stringify({
    tool: 'lantern',
    version: '1.0.0',
    commands: {
      glow: {
        subcommands: {
          set: {
            flags: {
              '--illuminate': {},
              '--glow-radius': {},
              '--wane': {},
            },
          },
        },
      },
    },
  });

  const V2 = JSON.stringify({
    tool: 'lantern',
    version: '2.0.0',
    commands: {
      glow: {
        subcommands: {
          set: {
            flags: { '--light-up': {}, '--wane': {} },
          },
        },
      },
    },
    changes: {
      removed: [{ flag: '--glow-radius', command: 'lantern glow set' }],
      renamed: [
        { from: '--illuminate', to: '--light-up', command: 'lantern glow set' },
      ],
      // --wane deprecated, but --dim is NOT a v2 flag of `glow set`,
      // so no repair may be offered (review-pass rule 12).
      deprecated: [
        { flag: '--wane', replacement: '--dim', command: 'lantern glow set' },
      ],
    },
  });

  return {
    DEMO_DOC: DOC,
    DEMO_MANIFEST_RAWS: [
      { name: 'lantern-v1.json', raw: V1 },
      { name: 'lantern-v2.json', raw: V2 },
    ],
  };
});

// ── Helpers ─────────────────────────────────────────────────────────────────

/** The raw document buffer, straight from state (never mutated by scrub). */
function getDocBuffer(): string {
  const pre = document.querySelector('.manuscript-text');
  expect(pre, 'manuscript rendered').toBeTruthy();
  return (pre as HTMLElement).dataset['doc'] ?? '';
}

function getScrubber(): HTMLElement {
  return screen.getByRole('slider');
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1 — scrubber v1→v2→v1 leaves the document text unchanged (AC-6)', () => {
    render(<App />);
    const original = getDocBuffer();

    expect(getScrubber()).toHaveAttribute('value', '1'); // v1→v2, findings on

    act(() => fireEvent.change(getScrubber(), { target: { value: '0' } }));
    const at0 = getDocBuffer();

    act(() => fireEvent.change(getScrubber(), { target: { value: '1' } }));
    const backAt1 = getDocBuffer();

    expect(at0).toBe(original);
    expect(backAt1).toBe(original);
  });

  it('2 — repair button only for the renamed flag (AC-4)', () => {
    render(<App />);

    // --illuminate is renamed to --light-up → repairable
    expect(
      screen.getAllByRole('button', { name: /repair/i }).some((b) =>
        /light-up/.test(b.textContent ?? ''),
      ),
    ).toBe(true);

    // --glow-radius removed, --glwo unknown, --wane deprecated-without-valid-
    // replacement → no repair buttons for them
    for (const forbidden of [/glow-radius/, /--glwo/, /--wane/]) {
      expect(
        screen.queryAllByRole('button', { name: /repair/i }).some((b) =>
          forbidden.test(b.textContent ?? ''),
        ),
      ).toBe(false);
    }
  });

  it('3 — repairing one finding changes only that span (AC-3)', () => {
    render(<App />);
    const before = getDocBuffer();

    const repairBtn = screen
      .getAllByRole('button', { name: /repair/i })
      .find((b) => /light-up/.test(b.textContent ?? ''))!;
    expect(repairBtn).toBeTruthy();

    act(() => fireEvent.click(repairBtn));
    const after = getDocBuffer();

    // The only difference must be --illuminate → --light-up (single occurrence)
    expect(after).toBe(before.replace('--illuminate', '--light-up'));
    expect(after).not.toBe(before);
  });

  it('4 — every finding has an icon, text label and aria-describedby', () => {
    render(<App />);

    const items = document.querySelectorAll('.finding-item');
    expect(items.length).toBeGreaterThanOrEqual(4); // renamed, removed, unknown, deprecated

    for (const item of Array.from(items)) {
      const describedBy = item.getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
      const sr = document.getElementById(describedBy!);
      expect(sr).toBeTruthy();
      expect(sr!.textContent!.trim().length).toBeGreaterThan(10);
      // icon + label present in the badge
      const badge = item.querySelector('.finding-type-badge');
      expect(badge).toBeTruthy();
      expect(badge!.textContent).toMatch(/removed|renamed|deprecated|unknown/);
    }

    // manuscript spans also described
    for (const span of Array.from(document.querySelectorAll('.finding-span'))) {
      expect(span.getAttribute('aria-describedby')).toBeTruthy();
    }
  });

  it('5 — invalid manifest shows the schema error paths (AC-9)', async () => {
    render(<App />);

    // Simulate uploading a bad manifest via the file input
    const input = screen.getByLabelText(
      'Upload manifest JSON files (select 2 or more)',
    ) as HTMLInputElement;

    const bad = new File(
      [JSON.stringify({ tool: 'x' })], // missing version + commands
      'bad.json',
      { type: 'application/json' },
    );

    // Mock FileReader so it fires synchronously in jsdom
    const mockRead = vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(
      function (this: FileReader) {
        Object.defineProperty(this, 'result', { value: JSON.stringify({ tool: 'x' }) });
        this.onload?.({ target: this } as unknown as ProgressEvent<FileReader>);
      },
    );

    Object.defineProperty(input, 'files', { value: [bad], configurable: true });
    act(() => { fireEvent.change(input); });

    mockRead.mockRestore();

    // The error box should appear
    const errors = document.querySelector('.manifest-errors');
    expect(errors).toBeTruthy();
    expect(errors!.textContent).toMatch(/version|commands|required|schema/i);
  });
});
