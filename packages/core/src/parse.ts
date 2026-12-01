/**
 * Markdown parser and shell-command tokenizer.
 *
 * Pipeline:
 *   1. Parse Markdown with mdast-util-from-markdown (position=true).
 *   2. Walk the whole tree (lists and blockquotes included); collect fenced
 *      `code` nodes with qualifying info strings.
 *   3. Map each content line of the fence back to its absolute offset in the
 *      original source (never re-serialize — this preserves byte-exact spans).
 *   4. Tokenize each line: strip prompts, handle continuations, drop comments,
 *      split on pipes / && / || / ; chains, then classify tokens.
 *
 * We work with offsets into the original `source` string throughout.
 * This satisfies the round-trip property: the original source is never
 * mutated, and every span sliced from it equals the token text.
 */

import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Code, Nodes, Root } from 'mdast';
import type { Token, Span } from './types.js';

const QUALIFYING_INFO = new Set(['sh', 'bash', 'shell', 'console', 'zsh']);

/** Extract qualifying info string (first word, lower-cased). */
function qualifies(info: string | null | undefined): boolean {
  if (!info) return false;
  const first = info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  return QUALIFYING_INFO.has(first);
}

/**
 * Parse `source` and return all tokens extracted from qualifying fenced
 * code blocks, with spans that are absolute offsets into `source`.
 */
export function parseDocument(source: string): Token[] {
  const tree: Root = fromMarkdown(source);
  const tokens: Token[] = [];
  const lineStarts = computeLineStarts(source);

  for (const codeNode of collectCodeNodes(tree)) {
    if (!qualifies(codeNode.lang)) continue;
    const lines = fenceContentLines(source, lineStarts, codeNode);
    if (lines.length === 0) continue;
    tokenizeFence(source, lines, tokens);
  }

  return tokens;
}

// ── Fence discovery ──────────────────────────────────────────────────────────

/**
 * Depth-first walk that collects every `code` node in document order.
 * Fences inside list items and blockquotes are common in real manuals, so we
 * cannot look at `tree.children` only.
 */
function collectCodeNodes(tree: Root): Code[] {
  const out: Code[] = [];
  const visit = (n: Nodes): void => {
    if (n.type === 'code') {
      out.push(n);
      return;
    }
    if ('children' in n) {
      for (const child of n.children) visit(child);
    }
  };
  visit(tree);
  return out;
}

/** Offset of the first character of every physical line in `source`. */
function computeLineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

/**
 * Map each content line of a fence to its absolute offset in `source`.
 *
 * mdast strips container prefixes (list indentation, `> ` markers) from
 * `codeNode.value`, so content line i sits on the physical line right after
 * the opening fence + i, and is always a suffix of that physical line.
 * A line that cannot be mapped (e.g. tab expansion) is skipped rather than
 * given a wrong span. A trailing `\r` (CRLF files) is never part of a line.
 */
function fenceContentLines(
  source: string,
  lineStarts: number[],
  codeNode: Code,
): PhysicalLine[] {
  const openLine = codeNode.position?.start?.line; // 1-based
  if (openLine === undefined || codeNode.value === '') return [];

  const out: PhysicalLine[] = [];
  const valueLines = codeNode.value.split(/\r?\n/);
  for (let i = 0; i < valueLines.length; i++) {
    const text = valueLines[i]!;
    // Physical line (openLine + 1 + i) starts at lineStarts[openLine + i].
    const rawStart = lineStarts[openLine + i];
    if (rawStart === undefined) break;
    const nextStart = lineStarts[openLine + i + 1];
    let raw = nextStart === undefined
      ? source.slice(rawStart)
      : source.slice(rawStart, nextStart - 1);
    if (raw.endsWith('\r')) raw = raw.slice(0, -1);
    if (!raw.endsWith(text)) continue;
    out.push({ text, offset: rawStart + raw.length - text.length });
  }
  return out;
}

/**
 * Tokenize the content of a single fenced block.
 *
 * @param source Full original document string.
 * @param lines  The fence's content lines, with absolute offsets.
 * @param out    Accumulator for Token objects.
 */
function tokenizeFence(
  source: string,
  lines: PhysicalLine[],
  out: Token[],
): void {
  // Merge continuation lines (trailing \)
  const logicalLines = mergeLineContinuations(lines);

  // Strip leading whitespace and prompt ($ or %). In a transcript-style
  // block (any block that uses prompts, which is how `console` blocks are
  // written), only prompted lines are commands — the rest is program output.
  const prompted = logicalLines.map(stripPrompt);
  const transcript = prompted.some((ll) => ll.hadPrompt);

  for (const ll of prompted) {
    if (transcript && !ll.hadPrompt) continue;

    // Split on &&, ||, | and ; (but not inside quotes); drop # comments.
    // We handle simple cases only: no nested subshells.
    const segments = splitOnOperators(ll);

    for (const seg of segments) {
      tokenizeSegment(source, seg, out);
    }
  }
}

// ── Line helpers ─────────────────────────────────────────────────────────────

interface PhysicalLine {
  text: string;
  offset: number; // absolute offset of text[0] in the source document
}

interface LogicalLine {
  /** The joined text of one or more physical lines. */
  text: string;
  /** Per-character offset mapping: logicalLine.text[i] is source[offsets[i]] */
  offsets: number[];
}

/** Join lines ending with \ into logical lines, preserving per-char offsets. */
function mergeLineContinuations(physical: PhysicalLine[]): LogicalLine[] {
  const result: LogicalLine[] = [];
  let i = 0;
  while (i < physical.length) {
    const line = physical[i]!;
    let text = line.text;
    const offsets: number[] = Array.from({ length: text.length }, (_, j) => line.offset + j);

    while (text.endsWith('\\') && i + 1 < physical.length) {
      // Remove the trailing backslash
      text = text.slice(0, -1);
      offsets.pop();
      i++;
      const next = physical[i]!;
      // Skip leading whitespace on continuation
      const trimmed = next.text.trimStart();
      const skip = next.text.length - trimmed.length;
      text += ' ' + trimmed;
      offsets.push(next.offset + skip - 1); // the joined space
      for (let j = 0; j < trimmed.length; j++) {
        offsets.push(next.offset + skip + j);
      }
    }

    result.push({ text, offsets });
    i++;
  }
  return result;
}

interface PromptedLine extends LogicalLine {
  /** true when the line began with a `$ ` or `% ` prompt. */
  hadPrompt: boolean;
}

/** Strip a leading `$ ` or `% ` prompt, returning a new line. */
function stripPrompt(ll: LogicalLine): PromptedLine {
  const m = ll.text.match(/^(\s*[$%]\s)/);
  if (!m) return { ...ll, hadPrompt: false };
  const skip = m[1]!.length;
  return {
    text: ll.text.slice(skip),
    offsets: ll.offsets.slice(skip),
    hadPrompt: true,
  };
}

// ── Operator splitting ────────────────────────────────────────────────────────

interface Segment {
  text: string;
  offsets: number[];
}

/**
 * Split on `&&`, `||`, `|` and `;` at the top level (not inside single/double
 * quotes). An unquoted `#` at the start of a word begins a comment that runs
 * to the end of the line; comments are never tokenized.
 * Returns individual command segments.
 */
function splitOnOperators(ll: LogicalLine): Segment[] {
  const segments: Segment[] = [];
  let segText = '';
  let segOffsets: number[] = [];
  let inSingle = false;
  let inDouble = false;
  let i = 0;

  while (i < ll.text.length) {
    const ch = ll.text[i]!;
    const ch2 = ll.text.slice(i, i + 2);

    if (ch === "'" && !inDouble) { inSingle = !inSingle; }
    else if (ch === '"' && !inSingle) { inDouble = !inDouble; }

    if (!inSingle && !inDouble) {
      if (ch === '#' && (i === 0 || /\s/.test(ll.text[i - 1]!))) break; // comment
      if (ch2 === '&&' || ch2 === '||') {
        pushSegment(segments, segText, segOffsets);
        segText = ''; segOffsets = []; i += 2; continue;
      }
      if (ch === '|' || ch === ';') {
        pushSegment(segments, segText, segOffsets);
        segText = ''; segOffsets = []; i += 1; continue;
      }
    }

    segText += ch;
    segOffsets.push(ll.offsets[i]!);
    i++;
  }

  pushSegment(segments, segText, segOffsets);
  return segments;
}

function pushSegment(out: Segment[], text: string, offsets: number[]): void {
  const trimmed = text.trim();
  if (trimmed) {
    const leading = text.length - text.trimStart().length;
    out.push({ text: trimmed, offsets: offsets.slice(leading, leading + trimmed.length) });
  }
}

// ── Token classification ──────────────────────────────────────────────────────

/** `VAR=value` before the command, e.g. `DEBUG=1 lantern glow`. */
const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
/** Wrappers that run the real command, e.g. `sudo lantern snuff`. */
const COMMAND_WRAPPERS = new Set(['sudo', 'env', 'time', 'nohup']);

/**
 * Tokenize a single shell segment into Tokens, using per-char offsets to
 * compute absolute spans in the source document.
 */
function tokenizeSegment(
  source: string,
  seg: Segment,
  out: Token[],
): void {
  if (!seg.text.trim()) return;

  // Tokenize the segment text into raw string tokens with their spans.
  const rawTokens = shellSplit(source, seg.text, seg.offsets);

  let commandPath = '';
  let seenCommand = false;
  let seenFlag = false;
  let subcommandCount = 0;
  const MAX_SUBCOMMANDS = 2; // "tool cmd sub" depth
  let endOfFlags = false;

  for (const rt of rawTokens) {
    const absSpan: Span = rt.span;

    if (rt.text === '--') {
      endOfFlags = true;
      continue; // don't emit a token for --
    }

    // Quoted words are values, never flags or subcommands: `"--x"` is a
    // string argument. Its span keeps the quotes so it still slices back to
    // exactly the token text.
    if (endOfFlags || rt.quoted) {
      out.push({
        text: rt.text, kind: 'argument', span: absSpan,
        commandPath, flagName: undefined,
      });
      continue;
    }

    // Long flag: --flag or --flag=value
    if (rt.text.startsWith('--')) {
      seenFlag = true;
      const eqIdx = rt.text.indexOf('=');
      const flagName = eqIdx === -1 ? rt.text : rt.text.slice(0, eqIdx);
      out.push({
        text: rt.text, kind: 'long-flag', span: absSpan,
        commandPath, flagName,
      });
      continue;
    }

    // Short flag / grouped: -f or -abc
    if (rt.text.startsWith('-') && rt.text.length >= 2 && !/^\d/.test(rt.text.slice(1))) {
      seenFlag = true;
      const letters = rt.text.slice(1);
      const kind = letters.length === 1 ? 'short-flag' : 'grouped-flags';
      out.push({
        text: rt.text, kind, span: absSpan,
        commandPath, flagName: rt.text,
      });
      continue;
    }

    // Command / subcommand
    if (!seenCommand) {
      // Env assignments and wrappers come before the real command.
      if (ENV_ASSIGNMENT.test(rt.text) || COMMAND_WRAPPERS.has(rt.text)) {
        out.push({ text: rt.text, kind: 'argument', span: absSpan, commandPath });
        continue;
      }
      seenCommand = true;
      commandPath = rt.text;
      out.push({ text: rt.text, kind: 'command', span: absSpan, commandPath });
      continue;
    }
    // Once a flag has appeared, a bare word is a flag value or positional
    // argument (`--level 25`), never a subcommand.
    if (!seenFlag && subcommandCount < MAX_SUBCOMMANDS) {
      subcommandCount++;
      commandPath = `${commandPath} ${rt.text}`;
      out.push({ text: rt.text, kind: 'subcommand', span: absSpan, commandPath });
      continue;
    }

    // Positional argument
    out.push({ text: rt.text, kind: 'argument', span: absSpan, commandPath });
  }
}

// ── Shell splitter ────────────────────────────────────────────────────────────

interface RawToken {
  /** Exact source text of the word (quotes included). */
  text: string;
  /** Absolute span in the source document. */
  span: Span;
  /** true if the word contains a quote character. */
  quoted: boolean;
}

/**
 * Split a shell segment string into raw tokens, respecting single/double
 * quotes. Each token's text is sliced from `source` by its span, so
 * `source.slice(span.start, span.end) === text` always holds.
 */
function shellSplit(source: string, text: string, offsets: number[]): RawToken[] {
  const tokens: RawToken[] = [];
  let i = 0;

  while (i < text.length) {
    // Skip whitespace
    while (i < text.length && /\s/.test(text[i]!)) i++;
    if (i >= text.length) break;

    const tokenStart = i;
    let inSingle = false;
    let inDouble = false;
    let quoted = false;

    while (i < text.length) {
      const ch = text[i]!;
      if (ch === "'" && !inDouble) {
        inSingle = !inSingle; quoted = true; i++; continue;
      }
      if (ch === '"' && !inSingle) {
        inDouble = !inDouble; quoted = true; i++; continue;
      }
      if (!inSingle && !inDouble && /\s/.test(ch)) break;
      i++;
    }

    const start = offsets[tokenStart];
    const last = offsets[i - 1];
    if (start === undefined || last === undefined) continue;
    const span: Span = { start, end: last + 1 };
    tokens.push({ text: source.slice(span.start, span.end), span, quoted });
  }

  return tokens;
}

// ── Re-export for round-trip verification ────────────────────────────────────

/**
 * Given `source` and a list of tokens previously parsed from it, verify
 * that every token's span sliced from `source` equals token.text.
 * Returns the first mismatch, or null if all match.
 */
export function verifySpans(
  source: string,
  tokens: Token[],
): { token: Token; sliced: string } | null {
  for (const tok of tokens) {
    const sliced = source.slice(tok.span.start, tok.span.end);
    if (sliced !== tok.text) return { token: tok, sliced };
  }
  return null;
}
