#!/usr/bin/env node
import { join, resolve } from 'node:path';
import { stat } from 'node:fs/promises';
import { scanDirectory, scanDirectoryDetailed } from '../core/scanner.js';
import { JsonStore } from '../core/store.js';
import { syncRegistry, rollbackEntry, rewriteSourceValue, historyFor, driftReport, explainDrift, AmbiguousMatchError } from '../core/sync.js';
import { renderMarkdown, renderJson } from '../core/sheet.js';
import { startWebServer } from '../web/server.js';

const STORE_REL = '.configwhy/registry.json';

function parseArgs(argv: string[]): { cmd: string; args: string[]; flags: Set<string> } {
  const args = argv.slice(2);
  const cmd = args[0] ?? 'help';
  const rest = args.slice(1);
  const flags = new Set<string>();
  const positional: string[] = [];
  for (const a of rest) {
    if (a.startsWith('--')) flags.add(a.slice(2));
    else positional.push(a);
  }
  return { cmd, args: positional, flags };
}

function storePath(root: string): string { return join(root, STORE_REL); }

async function validateRoot(root: string): Promise<string | null> {
  try {
    const st = await stat(root);
    if (!st.isDirectory()) return `--root "${root}" is not a directory`;
    return null;
  } catch {
    return `--root "${root}" does not exist or is not accessible`;
  }
}

function parsePort(raw: string | undefined): number | null {
  if (raw === undefined) return 4173;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  if (n < 1 || n > 65535) return null;
  return n;
}

function printHelp(): void {
  console.log(`configwhy — local-first config why-sheet

Usage:
  configwhy scan [--root <dir>]     Scan .env/mise/tool configs into the registry
  configwhy check [--root <dir>]    Validate why/owner/drift; exit 1 if issues
  configwhy rollback <key> [--root <dir>] [--write] [--reason <text>]  Restore previous value
  configwhy history <key> [--root <dir>]  Show value history for an entry
  configwhy drift [--root <dir>]  List drifted entries and whether they are explained
  configwhy explain <key> --reason <text> [--root <dir>]  Record a reason for the latest drift
  configwhy export [--format md|json] [--out <file>] [--root <dir>]  Print or write the why-sheet
  configwhy check --ci [--format json] [--root <dir>]  CI-friendly JSON summary; exit 1 on issues
  configwhy web [--root <dir>] [--port <n>]  Start the local web UI
  configwhy help
`);
}

async function cmdScan(root: string): Promise<void> {
  const store = new JsonStore(storePath(root));
  const { entries: scanned, warnings } = await scanDirectoryDetailed({ root });
  const reg = await syncRegistry(store, scanned);
  for (const w of warnings) console.error(`warning: ${w}`);
  console.log(`Scanned ${scanned.length} entries (${reg.entries.length} in registry).`);
  for (const e of reg.entries) {
    console.log(`  ${e.status === 'ok' ? '✓' : '✗'} ${e.key} (${e.source.file}) = ${e.value} [${e.status}]`);
  }
}

async function cmdCheck(root: string, opts: { ci?: boolean; format?: string } = {}): Promise<number> {
  if (opts.format && opts.format !== 'json' && opts.format !== 'text') {
    console.error(`check: unknown format "${opts.format}" (use json|text)`);
    return 1;
  }
  const store = new JsonStore(storePath(root));
  const { entries: scanned, warnings } = await scanDirectoryDetailed({ root });
  const reg = await syncRegistry(store, scanned);
  for (const w of warnings) console.error(`warning: ${w}`);
  const drift = await driftReport(store);
  const explained = new Set(drift.filter(d => d.explained).map(d => d.entry.id));
  const issues = reg.entries.filter(e => e.status !== 'ok' && !(e.status === 'drifted' && explained.has(e.id)));
  const summary = {
    total: reg.entries.length,
    ok: reg.entries.filter(e => e.status === 'ok').length,
    drifted: reg.entries.filter(e => e.status === 'drifted').length,
    missingWhy: reg.entries.filter(e => e.status === 'missing-why').length,
    missingOwner: reg.entries.filter(e => e.status === 'missing-owner').length,
    issues: issues.map(e => ({ key: e.key, status: e.status, file: e.source.file, line: e.source.line })),
  };
  if (opts.ci || opts.format === 'json') {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    for (const e of issues) {
      const hint = e.status === 'missing-why' ? 'add a why note' : e.status === 'missing-owner' ? 'set an owner' : 'run: configwhy explain <key> --reason <text>';
      console.error(`${e.status.toUpperCase()}: ${e.key} (${e.source.file}:${e.source.line ?? '?'}) — ${hint}`);
    }
    console.log(`check: ${reg.entries.length} entries, ${issues.length} issue(s)`);
  }
  return issues.length ? 1 : 0;
}

async function cmdRollback(root: string, key: string, write: boolean, reason?: string | null): Promise<number> {
  const store = new JsonStore(storePath(root));
  const scanned = await scanDirectory({ root });
  await syncRegistry(store, scanned);
  let result;
  try {
    result = await rollbackEntry(store, key, { reason: reason ?? null });
  } catch (err) {
    if (err instanceof AmbiguousMatchError) {
      console.error(`rollback: ambiguous key "${key}" — ${err.matches.length} matches:`);
      for (const m of err.matches) console.error(`  ${m.id}  (${m.source.file}:${m.source.line ?? '?'})`);
      console.error('  use the full id (e.g. ".nvmrc::node") to disambiguate');
      return 2;
    }
    throw err;
  }
  if (!result) {
    console.error(`rollback: no entry or no history for "${key}"`);
    return 1;
  }
  if (write) await rewriteSourceValue(root, result.entry, result.entry.value);
  console.log(`rolled back ${result.entry.key}: ${result.previousCurrentValue} -> ${result.entry.value}`);
  return 0;
}

async function cmdHistory(root: string, key: string): Promise<number> {
  const store = new JsonStore(storePath(root));
  const scanned = await scanDirectory({ root });
  await syncRegistry(store, scanned);
  let res;
  try {
    res = await historyFor(store, key);
  } catch (err) {
    if (err instanceof AmbiguousMatchError) {
      console.error(`history: ambiguous key "${key}" — ${err.matches.length} matches:`);
      for (const m of err.matches) console.error(`  ${m.id}  (${m.source.file}:${m.source.line ?? '?'})`);
      return 2;
    }
    throw err;
  }
  if (!res) { console.error(`history: no entry for "${key}"`); return 1; }
  console.log(`${res.entry.key} (${res.entry.source.file}) — current: ${res.entry.value}`);
  if (!res.history.length) { console.log('  (no history)'); return 0; }
  for (const h of res.history) {
    console.log(`  ${h.recordedAt}  ${h.value}${h.reason ? `  [${h.reason}]` : ''}`);
  }
  return 0;
}

async function cmdDrift(root: string): Promise<number> {
  const store = new JsonStore(storePath(root));
  const scanned = await scanDirectory({ root });
  await syncRegistry(store, scanned);
  const items = await driftReport(store);
  if (!items.length) { console.log('No drift.'); return 0; }
  for (const it of items) {
    const e = it.entry;
    console.log(`${e.key} (${e.source.file}): ${it.explained ? 'explained' : 'UNEXPLAINED'} — latest change ${it.latestChange?.recordedAt ?? '?'}${it.latestChange?.reason ? ` [${it.latestChange.reason}]` : ''}`);
  }
  const unexplained = items.filter(i => !i.explained).length;
  console.log(`drift: ${items.length} drifted, ${unexplained} unexplained`);
  return unexplained ? 1 : 0;
}

async function cmdExplain(root: string, key: string, reason: string): Promise<number> {
  const store = new JsonStore(storePath(root));
  const scanned = await scanDirectory({ root });
  await syncRegistry(store, scanned);
  const reg = await store.load();
  const matches = reg.entries.filter(e => e.id === key || e.key === key);
  if (matches.length === 0) { console.error(`explain: no entry found for "${key}" (run 'configwhy scan' first)`); return 1; }
  if (matches.length > 1) {
    console.error(`explain: ambiguous key "${key}" — ${matches.length} matches:`);
    for (const m of matches) console.error(`  ${m.id}  (${m.source.file}:${m.source.line ?? '?'})`);
    return 2;
  }
  if (!matches[0].history.length) { console.error(`explain: entry "${key}" exists but has no history (nothing to explain)`); return 1; }
  let e;
  try {
    e = await explainDrift(store, key, reason);
  } catch (err) {
    if (err instanceof AmbiguousMatchError) {
      console.error(`explain: ambiguous key "${key}" — ${err.matches.length} matches:`);
      for (const m of err.matches) console.error(`  ${m.id}  (${m.source.file}:${m.source.line ?? '?'})`);
      return 2;
    }
    throw err;
  }
  if (!e) { console.error(`explain: no entry or no history for "${key}"`); return 1; }
  console.log(`explained drift for ${e.key}: ${reason}`);
  return 0;
}

async function cmdExport(root: string, format: string, out?: string | null): Promise<number> {
  if (format !== 'md' && format !== 'json') {
    console.error(`export: unknown format "${format}" (use md|json)`);
    return 1;
  }
  const store = new JsonStore(storePath(root));
  const scanned = await scanDirectory({ root });
  const reg = await syncRegistry(store, scanned);
  const body = format === 'json' ? renderJson(reg.entries) : renderMarkdown(reg.entries);
  if (out) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(out, body, 'utf8');
    console.log(`exported ${reg.entries.length} entries to ${out} (${format})`);
  } else {
    process.stdout.write(body);
  }
  return 0;
}

async function main(): Promise<void> {
  const { cmd, args, flags } = parseArgs(process.argv);
  const rootIdx = process.argv.indexOf('--root');
  const rootDir = rootIdx >= 0 ? resolve(process.argv[rootIdx + 1] ?? '') : resolve('.');
  if (cmd !== 'help' && cmd !== '--help' && cmd !== '-h') {
    const rootErr = await validateRoot(rootDir);
    if (rootErr) { console.error(rootErr); process.exitCode = 1; return; }
  }
  switch (cmd) {
    case 'scan': await cmdScan(rootDir); break;
    case 'check': {
      const fmtIdx = process.argv.indexOf('--format');
      const fmt = fmtIdx >= 0 ? process.argv[fmtIdx + 1] : undefined;
      process.exitCode = await cmdCheck(rootDir, { ci: flags.has('ci'), format: fmt });
      break;
    }
    case 'rollback': {
      const key = args[0];
      if (!key) { console.error('rollback: key required'); process.exitCode = 1; break; }
      const rIdx = process.argv.indexOf('--reason');
      const reason = rIdx >= 0 ? process.argv[rIdx + 1] : null;
      process.exitCode = await cmdRollback(rootDir, key, flags.has('write'), reason);
      break;
    }
    case 'history': {
      const key = args[0];
      if (!key) { console.error('history: key required'); process.exitCode = 1; break; }
      process.exitCode = await cmdHistory(rootDir, key);
      break;
    }
    case 'drift': process.exitCode = await cmdDrift(rootDir); break;
    case 'explain': {
      const key = args[0];
      const rIdx = process.argv.indexOf('--reason');
      const reason = rIdx >= 0 ? process.argv[rIdx + 1] : null;
      if (!key || !reason) { console.error('explain: key and --reason required'); process.exitCode = 1; break; }
      process.exitCode = await cmdExplain(rootDir, key, reason);
      break;
    }
    case 'export': {
      const fmtIdx = process.argv.indexOf('--format');
      const fmt = fmtIdx >= 0 ? process.argv[fmtIdx + 1] : 'md';
      const outIdx = process.argv.indexOf('--out');
      const out = outIdx >= 0 ? process.argv[outIdx + 1] : null;
      process.exitCode = await cmdExport(rootDir, fmt, out);
      break;
    }
    case 'web': {
      const portIdx = process.argv.indexOf('--port');
      const portRaw = portIdx >= 0 ? process.argv[portIdx + 1] : undefined;
      const port = parsePort(portRaw);
      if (port === null) { console.error(`web: invalid --port "${portRaw}" (expected 1-65535)`); process.exitCode = 1; break; }
      const { port: actual } = await startWebServer({ root: rootDir, port });
      console.log(`ConfigWhy web UI running at http://127.0.0.1:${actual}`);
      console.log(`Root: ${rootDir}`);
      await new Promise(() => {});
      break;
    }
    case 'help': case '--help': case '-h': printHelp(); break;
    default: console.error(`unknown command: ${cmd}`); printHelp(); process.exitCode = 1;
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
