#!/usr/bin/env node
/**
 * Stdio entry point for the Manual After Midnight MCP server.
 *
 * Workspace root (the only folder the server may read or write):
 *   1. MAM_WORKSPACE, if set;
 *   2. otherwise the repo this file lives in (packages/mcp/dist → ../../..),
 *      so the server works no matter which folder the MCP client starts it
 *      from.
 */

import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

async function main(): Promise<void> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = process.env['MAM_WORKSPACE'] || path.resolve(here, '..', '..', '..');
  const server = createServer(root);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((e) => {
  console.error('mam mcp server failed to start:', (e as Error).message);
  process.exit(1);
});
