#!/usr/bin/env node
import { resolve } from 'node:path';
import { stat } from 'node:fs/promises';
import { startWebServer } from '../web/server.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const rootIdx = args.indexOf('--root');
  const root = rootIdx >= 0 ? resolve(args[rootIdx + 1]) : resolve('.');
  const portIdx = args.indexOf('--port');
  const portRaw = portIdx >= 0 ? args[portIdx + 1] : undefined;
  const port = portRaw === undefined ? 4173 : (/^\d+$/.test(portRaw) ? Number(portRaw) : NaN);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`web: invalid --port "${portRaw}" (expected 1-65535)`);
    process.exitCode = 1;
    return;
  }
  try {
    const st = await stat(root);
    if (!st.isDirectory()) throw new Error('not a directory');
  } catch {
    console.error(`--root "${root}" does not exist or is not accessible`);
    process.exitCode = 1;
    return;
  }
  const { port: actual } = await startWebServer({ root, port });
  console.log(`ConfigWhy web UI running at http://127.0.0.1:${actual}`);
  console.log(`Root: ${root}`);
}

main().catch(err => { console.error(err); process.exitCode = 1; });
