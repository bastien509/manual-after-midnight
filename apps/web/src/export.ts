/**
 * Export formatters for the web editor.
 * Produces the same JSON shape as `mam check --json`.
 */

import type { Finding } from '@mam/core';

// ── JSON export ───────────────────────────────────────────────────────────────

export interface FindingsReport {
  checkedFiles: number;
  totalFindings: number;
  blocking: number;
  files: { file: string; findings: SerializedFinding[] }[];
}

export interface SerializedFinding {
  id: string;
  type: string;
  token: string;
  line: number;
  column: number;
  span: { start: number; end: number };
  commandPath: string;
  replacement: string | null;
  note: string | null;
  message: string;
  blocking: boolean;
}

function serializeFinding(f: Finding): SerializedFinding {
  return {
    id: f.id,
    type: f.type,
    token: f.token,
    line: f.line,
    column: f.column,
    span: f.span,
    commandPath: f.commandPath,
    replacement: f.replacement ?? null,
    note: f.note ?? null,
    message: f.message,
    blocking: f.blocking,
  };
}

export function findingsToJson(fileName: string, findings: Finding[]): string {
  const report: FindingsReport = {
    checkedFiles: 1,
    totalFindings: findings.length,
    blocking: findings.filter((f) => f.blocking).length,
    files: [
      {
        file: fileName,
        findings: findings.map(serializeFinding),
      },
    ],
  };
  return JSON.stringify(report, null, 2);
}

// ── Markdown report ───────────────────────────────────────────────────────────

export function findingsToMarkdown(fileName: string, findings: Finding[]): string {
  const lines: string[] = [
    '# Findings Report',
    '',
    `**File:** ${fileName}`,
    `**Total:** ${findings.length} (${findings.filter((f) => f.blocking).length} blocking)`,
    '',
  ];

  if (findings.length === 0) {
    lines.push('No findings — docs are clean for this version pair.');
    return lines.join('\n');
  }

  lines.push('| Type | Line | Col | Token | Replacement |', '|---|---|---|---|---|');
  for (const f of findings) {
    const rep = f.replacement ?? '—';
    lines.push(`| ${f.type} | ${f.line} | ${f.column} | \`${f.token}\` | ${rep} |`);
  }

  return lines.join('\n');
}

// ── Blob download helper ──────────────────────────────────────────────────────

export function downloadBlob(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
