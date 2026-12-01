/**
 * @mam/core — public API surface.
 */

export * from './types.js';
export { parseDocument, verifySpans } from './parse.js';
export {
  parseManifest,
  ManifestValidationError,
  getFlagsForCommand,
  commandExists,
  findRemoved,
  findRenamed,
  findDeprecated,
} from './manifest.js';
export { check } from './check.js';
export { checkRange, composeRelease } from './range.js';
export { repair } from './repair.js';
