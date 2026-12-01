/**
 * MCP server tests — a real MCP Client connected over the SDK's in-memory
 * transport (no child process). The workspace root is the REPO root, so
 * all demo paths resolve. Repairs are tested on a COPY in os.tmpdir()…
 * but the copy must live under the workspace root, so we copy demo docs
 * into a temp folder INSIDE the repo (cleaned up afterwards). The real
 * demo/ files are never written.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const DEMO_DOCS = path.join('demo', 'docs');
const V1 = path.join('demo', 'manifests', 'lantern-v1.json');
const V2 = path.join('demo', 'manifests', 'lantern-v2.json');
const V3 = path.join('demo', 'manifests', 'lantern-v3.json');

/** Scratch dir for write tests, inside the repo so realpath allows it. */
const SCRATCH = path.join(REPO_ROOT, 'node_modules', '.mam-test-scratch');

let client: Client;

beforeAll(async () => {
  const server = createServer(REPO_ROOT);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  client = new Client({ name: 'mam-test', version: '1.0.0' }, { capabilities: {} });
  await client.connect(clientTransport);
});

afterAll(() => {
  fs.rmSync(SCRATCH, { recursive: true, force: true });
});

/** Call a tool and parse the JSON text the server returns. */
async function callJson(name: string, args: Record<string, unknown>): Promise<any> {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content as { type: string; text: string }[])[0]!.text;
  return JSON.parse(text);
}

const BASE = {
  docsPath: DEMO_DOCS,
  from: V1,
  to: V2,
};

describe('MCP server', () => {
  it('lists exactly the 3 tools', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      'apply_declared_repairs',
      'check_docs',
      'explain_finding',
    ]);
  });

  it('check_docs v1→v2 returns 19 findings, 17 blocking', async () => {
    const report = await callJson('check_docs', BASE);
    expect(report.totalFindings).toBe(19);
    expect(report.blocking).toBe(17);
    expect(report.checkedFiles).toBe(1);
    expect(report.files[0].findings.length).toBe(19);
  });

  it('check_docs via [v2] v1→v3 reports the composed --illuminate rename', async () => {
    const report = await callJson('check_docs', {
      docsPath: DEMO_DOCS,
      from: V1,
      to: V3,
      via: [V2],
    });
    const renamed = report.files[0].findings.filter(
      (f: any) => f.type === 'renamed' && f.token === '--illuminate',
    );
    expect(renamed.length).toBeGreaterThan(0);
    expect(renamed[0].replacement).toBe('--light-up');
  });

  it('explain_finding works for a renamed id', async () => {
    const report = await callJson('check_docs', BASE);
    const renamed = report.files[0].findings.find(
      (f: any) => f.type === 'renamed' && f.token === '--illuminate',
    );
    const explained = await callJson('explain_finding', {
      ...BASE,
      file: report.files[0].file,
      findingId: renamed.id,
    });
    expect(explained.finding.token).toBe('--illuminate');
    expect(explained.finding.replacement).toBe('--light-up');
    expect(explained.commandLine).toContain('lantern glow set');
    expect(explained.commandLine).toContain('--illuminate');
    expect(explained.why.manifestChange.kind ?? explained.why.manifestChange).toBeTruthy();
    expect(explained.repair).toMatch(/--light-up/);
  });

  it('explain_finding returns an error for an unknown id', async () => {
    const report = await callJson('check_docs', BASE);
    const result = await client.callTool({
      name: 'explain_finding',
      arguments: {
        ...BASE,
        file: report.files[0].file,
        findingId: 'renamed:999999:--nonexistent',
      },
    });
    expect(result.isError).toBeTruthy();
    const text = (result.content as { type: string; text: string }[])[0]!.text;
    expect(text).toMatch(/run check_docs again; the document may have changed/i);
  });

  it('apply_declared_repairs dryRun (default) changes nothing', async () => {
    const before = fs.readFileSync(
      path.join(REPO_ROOT, DEMO_DOCS, 'lantern-manual.md'),
      'utf-8',
    );

    // dryRun omitted → defaults to true
    const result = await callJson('apply_declared_repairs', BASE);
    expect(result.dryRun).toBe(true);
    expect(result.wouldChange.length).toBeGreaterThan(0);
    expect(result.wouldChange[0].replacement).toBe('--light-up');

    const after = fs.readFileSync(
      path.join(REPO_ROOT, DEMO_DOCS, 'lantern-manual.md'),
      'utf-8',
    );
    expect(after).toBe(before); // byte-identical
  });

  it('apply_declared_repairs dryRun=false writes --light-up to a copy; second run changes nothing', async () => {
    // Copy the demo doc into a scratch folder inside the repo
    fs.mkdirSync(SCRATCH, { recursive: true });
    const copy = path.join(SCRATCH, 'manual-copy.md');
    fs.copyFileSync(
      path.join(REPO_ROOT, DEMO_DOCS, 'lantern-manual.md'),
      copy,
    );

    const args = {
      docsPath: path.relative(REPO_ROOT, copy),
      from: V1,
      to: V2,
    };

    // Dry run first: nothing written
    const dry = await callJson('apply_declared_repairs', { ...args, dryRun: true });
    const before = fs.readFileSync(copy, 'utf-8');
    expect(dry.wouldChange.length).toBe(9);

    // Real run
    const wet = await callJson('apply_declared_repairs', { ...args, dryRun: false });
    const after1 = fs.readFileSync(copy, 'utf-8');
    expect(after1).toContain('$ lantern glow set --light-up --glow-radius 80');
    // Only shell examples are repaired: the prose tables still name the old
    // flag on purpose, so check the fenced examples, not the whole file.
    expect(after1).not.toMatch(/lantern glow set[^\n]*--illuminate/);
    expect(wet.applied.length).toBe(9);
    expect(wet.unresolved.length).toBeGreaterThan(0); // removed/unknown stay

    // Second run: nothing more to apply
    const wet2 = await callJson('apply_declared_repairs', { ...args, dryRun: false });
    const after2 = fs.readFileSync(copy, 'utf-8');
    expect(after2).toBe(after1);
    expect(wet2.applied.length).toBe(0);
  });

  it('rejects a path outside the workspace', async () => {
    const result = await client.callTool({
      name: 'check_docs',
      arguments: {
        docsPath: '../../etc',
        from: V1,
        to: V2,
      },
    });
    expect(result.isError).toBeTruthy();
    const text = (result.content as { type: string; text: string }[])[0]!.text;
    expect(text).toMatch(/outside the workspace/i);
  });

  it('an invalid manifest returns the schema paths', async () => {
    // Write a bad manifest into the scratch dir
    fs.mkdirSync(SCRATCH, { recursive: true });
    const bad = path.join(SCRATCH, 'bad-manifest.json');
    fs.writeFileSync(bad, JSON.stringify({ tool: 'x' }), 'utf-8');

    const result = await client.callTool({
      name: 'check_docs',
      arguments: {
        docsPath: DEMO_DOCS,
        from: path.relative(REPO_ROOT, bad),
        to: V2,
      },
    });
    expect(result.isError).toBeTruthy();
    const text = (result.content as { type: string; text: string }[])[0]!.text;
    expect(text).toMatch(/schema validation/i);
    expect(text).toMatch(/version|commands|required/i);
  });
});

describe('MCP server — review-pass regressions', () => {
  it('explain_finding over a chain names the composed change (v2 rename seen at v3)', async () => {
    const chainArgs = { docsPath: DEMO_DOCS, from: V1, to: V3, via: [V2] };
    const report = await callJson('check_docs', chainArgs);
    const renamed = report.files[0].findings.find(
      (f: any) => f.type === 'renamed' && f.token === '--illuminate',
    );
    const explained = await callJson('explain_finding', {
      ...chainArgs,
      file: report.files[0].file,
      findingId: renamed.id,
    });
    expect(explained.why.manifestChange).toMatchObject({
      kind: 'renamed',
      from: '--illuminate',
      to: '--light-up',
    });
  });

  it('refuses a path outside the workspace before checking it exists', async () => {
    for (const docsPath of ['../../no-such-dir-anywhere', path.resolve(REPO_ROOT, '..', '..')]) {
      const result = await client.callTool({
        name: 'check_docs',
        arguments: { docsPath, from: V1, to: V2 },
      });
      expect(result.isError).toBeTruthy();
      const text = (result.content as { type: string; text: string }[])[0]!.text;
      expect(text).toMatch(/outside the workspace/i);
      expect(text).not.toMatch(/not found/i);
    }
  });
});
