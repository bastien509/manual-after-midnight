/**
 * Candlelit study: the midnight clock, the settle glow after a repair, and
 * the exact positions repairedSpans() reports.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import App from '../src/App.js';
import { clockTime } from '../src/Midnight.js';
import { repairedSpans } from '../src/docSegments.js';
import type { Finding } from '@mam/core';

vi.mock('../src/demoData.js', () => {
  const cmd = (names: string[]) => ({
    glow: { subcommands: { set: { flags: Object.fromEntries(names.map((n) => [n, {}])) } } },
  });
  const V1 = { tool: 'lantern', version: '1.0.0', commands: cmd(['--illuminate']) };
  const V2 = {
    tool: 'lantern', version: '2.0.0', commands: cmd(['--light-up']),
    changes: { renamed: [{ from: '--illuminate', to: '--light-up', command: 'lantern glow set' }] },
  };
  return {
    DEMO_DOC: '# M\n\n```sh\nlantern glow set --illuminate\n```\n',
    DEMO_MANIFEST_RAWS: [V1, V2].map((m, i) => ({ name: `v${i + 1}.json`, raw: JSON.stringify(m) })),
  };
});

describe('midnight clock', () => {
  it('the newest release is midnight, each earlier one an hour before', () => {
    expect(clockTime(2, 3)).toBe('midnight');
    expect(clockTime(1, 3)).toBe('11:00 pm');
    expect(clockTime(0, 3)).toBe('10:00 pm');
  });

  it('version stops move the scrubber', () => {
    render(<App />);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'v1.0.0' })));
    expect(screen.getByRole('slider')).toHaveAttribute('value', '0');
    expect(screen.getByRole('button', { name: 'v1.0.0' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('repair glow', () => {
  it('the replacement written by a repair is marked just-repaired', () => {
    render(<App />);
    act(() => fireEvent.click(screen.getByRole('button', { name: /repair: replace --illuminate/i })));
    const glow = document.querySelectorAll('.just-repaired');
    expect(glow).toHaveLength(1);
    expect(glow[0]!.textContent).toBe('--light-up');
  });

  it('repairedSpans shifts later spans by earlier length changes', () => {
    const f = (start: number, token: string, replacement: string) =>
      ({ span: { start, end: start + token.length }, token, replacement }) as Finding;
    // "--a --b" → "--aaaa --bb"
    expect(repairedSpans([f(4, '--b', '--bb'), f(0, '--a', '--aaaa')])).toEqual([
      { start: 0, end: 6 },
      { start: 7, end: 11 },
    ]);
  });
});
