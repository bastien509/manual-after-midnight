import { describe, it, expect } from 'vitest';
import { parseManifest, ManifestValidationError } from '../src/manifest.js';

const VALID = JSON.stringify({
  tool: 'lantern',
  version: '1.0.0',
  commands: {
    glow: {
      subcommands: {
        set: {
          flags: {
            '--illuminate': { aliases: ['--light'] },
            '--glow-radius': { takesValue: true },
          },
        },
      },
    },
  },
  changes: {
    renamed: [{ from: '--illuminate', to: '--light-up', command: 'lantern glow set' }],
  },
});

describe('parseManifest', () => {
  it('accepts a valid manifest', () => {
    const m = parseManifest(VALID);
    expect(m.tool).toBe('lantern');
    expect(m.commands.glow?.subcommands?.set?.flags?.['--illuminate']).toBeDefined();
  });

  it('rejects invalid JSON', () => {
    expect(() => parseManifest('{oops')).toThrow(ManifestValidationError);
  });

  it('rejects a manifest missing required fields', () => {
    expect(() => parseManifest(JSON.stringify({ tool: 'x' }))).toThrow(ManifestValidationError);
  });

  it('rejects a bad version string', () => {
    const m = JSON.parse(VALID);
    m.version = 'not-a-version';
    expect(() => parseManifest(JSON.stringify(m))).toThrow(/version/);
  });

  it('rejects unknown top-level properties', () => {
    const m = JSON.parse(VALID);
    (m as any).extra = true;
    expect(() => parseManifest(JSON.stringify(m))).toThrow(ManifestValidationError);
  });

  it('lists failing schema paths in the error', () => {
    try {
      parseManifest(JSON.stringify({ tool: 'x', version: '1.0', commands: {} , changes: { renamed: [{ from: '--a' }] } }));
      expect.unreachable('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(ManifestValidationError);
      const err = e as ManifestValidationError;
      expect(err.errors.some((x) => x.includes('renamed'))).toBe(true);
    }
  });
});
