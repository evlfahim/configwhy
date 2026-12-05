#!/usr/bin/env node
import { resolve } from 'node:path';
import { startWebServer } from '../web/server.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const rootIdx = args.indexOf('--root');
  const root = rootIdx >= 0 ? resolve(args[rootIdx + 1]) : resolve('.');
  const portIdx = args.indexOf('--port');
  const port = portIdx >= 0 ? Number(args[portIdx + 1]) : 4173;
  const { port: actual } = await startWebServer({ root, port });
  console.log(`ConfigWhy web UI running at http://127.0.0.1:${actual}`);
  console.log(`Root: ${root}`);
}

main().catch(err => { console.error(err); process.exitCode = 1; });
