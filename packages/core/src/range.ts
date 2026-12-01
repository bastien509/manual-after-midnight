/**
 * checkRange(doc, manifests) → Finding[]
 *
 * Check a document written for manifests[0] against the LAST manifest,
 * following every release in between. A manifest's `changes` section only
 * describes the step from the release right before it, so comparing v1 with
 * v3 directly loses v2's declarations: `--illuminate` (renamed in v2) would
 * look like an undeclared removal in v3.
 *
 * composeRelease() folds the chain into one synthetic "to" manifest whose
 * `changes` describe the whole jump (v1 → v3):
 *   - renames compose:  --a → --b (v2), --b → --c (v3)  ⇒  --a → --c
 *   - a removal at any step (declared or not) ends the chain ⇒ removed
 *   - deprecations come from the last release
 * check() then runs unchanged, so every guarantee of check()/repair()
 * (exact spans, replacement must exist in the target, idempotent repair)
 * still holds.
 */

import { check } from './check.js';
import { findRemoved, findRenamed, getFlagsForCommand } from './manifest.js';
import type {
  CliManifest,
  Finding,
  FlagDef,
  RemovedChange,
  RenamedChange,
} from './types.js';

/** Every (command path, declared flags) pair of a manifest, e.g. "lantern glow set". */
function commandPaths(m: CliManifest): { path: string; flags: Record<string, FlagDef> }[] {
  const out: { path: string; flags: Record<string, FlagDef> }[] = [];
  for (const [cmd, def] of Object.entries(m.commands)) {
    out.push({ path: `${m.tool} ${cmd}`, flags: def.flags ?? {} });
    for (const [sub, subDef] of Object.entries(def.subcommands ?? {})) {
      out.push({ path: `${m.tool} ${cmd} ${sub}`, flags: subDef.flags ?? {} });
    }
  }
  return out;
}

/**
 * Fold a chain of manifests (oldest first) into one manifest equal to the
 * last release, whose `changes` describe the jump from the first release.
 */
export function composeRelease(manifests: CliManifest[]): CliManifest {
  const first = manifests[0];
  const last = manifests[manifests.length - 1];
  if (!first || !last) throw new Error('composeRelease needs at least one manifest');
  if (manifests.length === 1) return last;

  const removed: RemovedChange[] = [];
  const renamed: RenamedChange[] = [];

  for (const { path, flags } of commandPaths(first)) {
    for (const flag of Object.keys(flags)) {
      let name = flag;
      let gone = false;

      for (let i = 1; i < manifests.length; i++) {
        const step = manifests[i]!;
        const rename = findRenamed(step, name, path);
        if (rename) {
          name = rename.to;
          continue;
        }
        if (findRemoved(step, name, path) || !getFlagsForCommand(step, path).has(name)) {
          gone = true;
          break;
        }
      }

      if (gone) removed.push({ flag, command: path });
      else if (name !== flag) renamed.push({ from: flag, to: name, command: path });
    }
  }

  return {
    ...last,
    changes: {
      removed,
      renamed,
      deprecated: last.changes?.deprecated ?? [],
    },
  };
}

/**
 * Check `source` (written for manifests[0]) against the last manifest,
 * following every release in between. With exactly two manifests this
 * reports the same findings (type, span, token, replacement) as check().
 */
export function checkRange(source: string, manifests: CliManifest[]): Finding[] {
  if (manifests.length < 2) return [];
  return check(source, manifests[0]!, composeRelease(manifests));
}
