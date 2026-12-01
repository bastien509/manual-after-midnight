/**
 * Scrubbing across three releases (checkRange) and AC-9 stopping the check.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import App from '../src/App.js';

vi.mock('../src/demoData.js', () => {
  const flags = (names: string[]) => Object.fromEntries(names.map((n) => [n, {}]));
  const cmd = (names: string[]) => ({ glow: { subcommands: { set: { flags: flags(names) } } } });
  const V1 = { tool: 'lantern', version: '1.0.0', commands: cmd(['--illuminate']) };
  const V2 = {
    tool: 'lantern', version: '2.0.0', commands: cmd(['--light-up']),
    changes: { renamed: [{ from: '--illuminate', to: '--light-up', command: 'lantern glow set' }] },
  };
  // v3 declares nothing about --illuminate: only the chain knows the rename.
  const V3 = { tool: 'lantern', version: '3.0.0', commands: cmd(['--light-up']) };
  return {
    DEMO_DOC: '# M\n\n```sh\nlantern glow set --illuminate\n```\n',
    DEMO_MANIFEST_RAWS: [V1, V2, V3].map((m, i) => ({ name: `v${i + 1}.json`, raw: JSON.stringify(m) })),
  };
});

const repairButtons = () =>
  screen.queryAllByRole('button', { name: /repair: replace --illuminate/i });

describe('release chain', () => {
  it('a v2 rename is still repairable when the scrubber is on v3', () => {
    render(<App />);
    act(() => fireEvent.change(screen.getByRole('slider'), { target: { value: '2' } }));
    expect(repairButtons()).toHaveLength(1);
    expect(repairButtons()[0]!.textContent).toContain('--light-up');
  });

  it('a manifest error clears the findings instead of checking with the rest (AC-9)', () => {
    render(<App />);
    expect(document.querySelectorAll('.finding-item').length).toBeGreaterThan(0);

    const input = screen.getByLabelText('Upload manifest JSON files (select 2 or more)') as HTMLInputElement;
    const raws = [JSON.stringify({ tool: 'lantern', version: '1.0.0', commands: {} }), '{ broken'];
    let call = 0;
    const spy = vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
      Object.defineProperty(this, 'result', { value: raws[call++] });
      this.onload?.({ target: this } as unknown as ProgressEvent<FileReader>);
    });
    const files = [new File(['a'], 'good.json'), new File(['b'], 'bad.json')];
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    act(() => { fireEvent.change(input); });
    spy.mockRestore();

    expect(document.querySelector('.manifest-errors')?.textContent).toMatch(/bad\.json/);
    expect(document.querySelectorAll('.finding-item')).toHaveLength(0);
  });
});
