/**
 * Manifest loading, validation (AJV), and flag-lookup helpers.
 */

import { Ajv } from 'ajv';
import type { CliManifest, FlagDef, RemovedChange, RenamedChange, DeprecatedChange } from './types.js';

// The canonical schema lives at the repo root (schemas/). A copy is kept in
// this package (schemas/cli-manifest.schema.json) and a unit test asserts the
// two stay byte-identical, so they cannot drift.
import schema from '../schemas/cli-manifest.schema.json' with { type: 'json' };

const ajv = new Ajv({ allErrors: true, strict: false });
const validate = ajv.compile(schema);

export class ManifestValidationError extends Error {
  constructor(
    message: string,
    public readonly errors: string[],
  ) {
    super(message);
    this.name = 'ManifestValidationError';
  }
}

/** Parse and validate a JSON string as a CliManifest. Throws ManifestValidationError on failure. */
export function parseManifest(json: string): CliManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    throw new ManifestValidationError('Invalid JSON', [(e as Error).message]);
  }

  const valid = validate(raw);
  if (!valid) {
    const errors = (validate.errors ?? []).map(
      (err: { instancePath?: string; message?: string }) =>
        `${err.instancePath || '(root)'}: ${err.message ?? 'unknown error'}`,
    );
    throw new ManifestValidationError(
      `Manifest does not conform to schema: ${errors.join('; ')}`,
      errors,
    );
  }

  return raw as CliManifest;
}

// ── Lookup helpers ────────────────────────────────────────────────────────────

/**
 * Collect all flag names (including aliases) for a given command path
 * in a manifest.  commandPath = "lantern glow set" → tool "lantern",
 * command "glow", subcommand "set".
 */
export function getFlagsForCommand(
  manifest: CliManifest,
  commandPath: string,
): Map<string, FlagDef> {
  const result = new Map<string, FlagDef>();
  const parts = commandPath.trim().split(/\s+/);
  // first part is the tool name, skip it
  const [, cmdName, subName] = parts;

  const cmdDef = cmdName ? manifest.commands[cmdName] : undefined;
  if (!cmdDef) return result;

  // Top-level command flags
  for (const [flag, def] of Object.entries(cmdDef.flags ?? {})) {
    result.set(flag, def);
    for (const alias of def.aliases ?? []) result.set(alias, def);
  }

  // Subcommand flags
  if (subName) {
    const subDef = cmdDef.subcommands?.[subName];
    if (subDef) {
      for (const [flag, def] of Object.entries(subDef.flags ?? {})) {
        result.set(flag, def);
        for (const alias of def.aliases ?? []) result.set(alias, def);
      }
    }
  }

  return result;
}

/** Check whether a command path exists in the manifest. */
export function commandExists(manifest: CliManifest, commandPath: string): boolean {
  const parts = commandPath.trim().split(/\s+/);
  const [, cmdName, subName] = parts;
  if (!cmdName) return false;
  const cmdDef = manifest.commands[cmdName];
  if (!cmdDef) return false;
  if (subName) return !!(cmdDef.subcommands?.[subName]);
  return true;
}

/** Find a removed entry for a flag in a manifest's changes section. */
export function findRemoved(
  manifest: CliManifest,
  flagName: string,
  commandPath: string,
): RemovedChange | undefined {
  return manifest.changes?.removed?.find(
    (r) => r.flag === flagName && (!r.command || r.command === commandPath),
  );
}

/** Find a renamed entry for a flag in a manifest's changes section. */
export function findRenamed(
  manifest: CliManifest,
  flagName: string,
  commandPath: string,
): RenamedChange | undefined {
  return manifest.changes?.renamed?.find(
    (r) => r.from === flagName && (!r.command || r.command === commandPath),
  );
}

/** Find a deprecated entry for a flag in a manifest's changes section. */
export function findDeprecated(
  manifest: CliManifest,
  flagName: string,
  commandPath: string,
): DeprecatedChange | undefined {
  return manifest.changes?.deprecated?.find(
    (d) => d.flag === flagName && (!d.command || d.command === commandPath),
  );
}
