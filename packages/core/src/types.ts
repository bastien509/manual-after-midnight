/**
 * Core shared types for Manual After Midnight.
 * No dependencies on UI or Node-specific APIs.
 */

/** Byte offsets into the original source document (0-based). */
export interface Span {
  start: number;
  end: number;
}

/** Kinds of tokens we extract from shell fenced blocks. */
export type TokenKind =
  | 'command'
  | 'subcommand'
  | 'long-flag'      // --flag or --flag=value
  | 'short-flag'     // -f
  | 'grouped-flags'  // -abc  (multiple letters, no value)
  | 'flag-value'     // the =value part of --flag=value, or the next token
  | 'argument'       // positional argument
  | 'unknown-token'; // something the tokenizer couldn't classify

/** A single token extracted from a fenced code block. */
export interface Token {
  text: string;
  kind: TokenKind;
  span: Span;        // absolute offsets in the original document string
  /** The resolved command path, e.g. "lantern glow set" */
  commandPath: string;
  /** Raw flag name without leading dashes, e.g. "glow-radius" */
  flagName?: string;
}

/** Severity determines whether a finding blocks CI. */
export type FindingType = 'removed' | 'renamed' | 'deprecated' | 'unknown';

/** A single finding from check(). */
export interface Finding {
  id: string;             // deterministic: `${type}:${span.start}:${token}`
  type: FindingType;
  token: string;          // exact text as it appears in the doc, e.g. "--glow-radius"
  span: Span;             // absolute offsets in the original document
  line: number;           // 1-based
  column: number;         // 1-based
  commandPath: string;    // e.g. "lantern glow"
  replacement?: string;   // only for renamed / deprecated-with-replacement
  note?: string;          // maintainer note from manifest
  message: string;        // human-readable explanation
  /**
   * true  = blocks CI (removed | renamed | unknown)
   * false = warning only (deprecated)
   */
  blocking: boolean;
}

/** Result of repair(). */
export interface RepairResult {
  doc: string;
  applied: Finding[];
  unresolved: Finding[];
}

// ── Manifest types ───────────────────────────────────────────────────────────

export interface FlagDef {
  aliases?: string[];
  description?: string;
  takesValue?: boolean;
}

export interface SubcommandDef {
  flags?: Record<string, FlagDef>;
  description?: string;
}

export interface CommandDef {
  flags?: Record<string, FlagDef>;
  subcommands?: Record<string, SubcommandDef>;
  description?: string;
}

export interface RemovedChange {
  flag: string;
  command?: string; // "lantern glow set" — if omitted, matches any command
}

export interface RenamedChange {
  from: string;
  to: string;
  command?: string;
}

export interface DeprecatedChange {
  flag: string;
  command?: string;
  replacement?: string;
  note?: string;
}

export interface ManifestChanges {
  removed?: RemovedChange[];
  renamed?: RenamedChange[];
  deprecated?: DeprecatedChange[];
}

export interface CliManifest {
  tool: string;
  version: string;
  commands: Record<string, CommandDef>;
  changes?: ManifestChanges;
}
