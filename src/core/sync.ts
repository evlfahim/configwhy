import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ConfigEntry, Registry, computeStatus } from './schema.js';
import { JsonStore } from './store.js';

export interface SyncOptions {
  now?: string;
}

// Merge freshly scanned entries with the stored registry: preserve why/owner/links,
// record history on value change, mark drifted.
export async function syncRegistry(store: JsonStore, scanned: ConfigEntry[], opts: SyncOptions = {}): Promise<Registry> {
  const now = opts.now ?? new Date().toISOString();
  const prev = await store.load();
  const byId = new Map(prev.entries.map(e => [e.id, e]));
  const out: ConfigEntry[] = [];
  for (const s of scanned) {
    const p = byId.get(s.id);
    if (!p) { out.push(s); continue; }
    const changed = p.value !== s.value;
    const history = changed ? [...p.history, { value: p.value, recordedAt: now, reason: null }] : [...p.history];
    const merged: ConfigEntry = {
      ...s,
      why: p.why,
      owner: p.owner,
      links: p.links,
      history,
      updatedAt: now,
      status: 'ok',
    };
    if (changed) merged.status = 'drifted';
    else merged.status = computeStatus(merged);
    out.push(merged);
  }
  const reg: Registry = { version: 1, entries: out };
  await store.save(reg);
  return reg;
}

export class AmbiguousMatchError extends Error {
  matches: ConfigEntry[];
  constructor(matches: ConfigEntry[]) {
    super(`ambiguous key "${matches[0]?.key}": ${matches.length} matches`);
    this.name = 'AmbiguousMatchError';
    this.matches = matches;
  }
}

export function findMatches(reg: Registry, key: string): ConfigEntry[] {
  return reg.entries.filter(e => e.id === key || e.key === key);
}

export interface RollbackResult {
  entry: ConfigEntry;
  restoredFrom: string;
  previousValue: string;
  previousCurrentValue: string;
}

// Restore the previous recorded value for an entry. Returns null if no history.
export interface RollbackOptions extends SyncOptions {
  reason?: string | null;
}

export async function rollbackEntry(store: JsonStore, key: string, opts: RollbackOptions = {}): Promise<RollbackResult | null> {
  const now = opts.now ?? new Date().toISOString();
  const reg = await store.load();
  const matches = findMatches(reg, key);
  if (matches.length === 0) return null;
  if (matches.length > 1) throw new AmbiguousMatchError(matches);
  const idx = reg.entries.indexOf(matches[0]);
  const e = matches[0];
  if (!e.history.length) return null;
  const prev = e.history[e.history.length - 1];
  const previousCurrentValue = e.value;
  const history = e.history.slice(0, -1);
  history.push({ value: e.value, recordedAt: now, reason: opts.reason ?? 'rollback' });
  const updated: ConfigEntry = {
    ...e,
    value: prev.value,
    history,
    updatedAt: now,
    status: 'ok',
  };
  updated.status = computeStatus(updated);
  reg.entries[idx] = updated;
  await store.save(reg);
  return { entry: updated, restoredFrom: prev.recordedAt, previousValue: prev.value, previousCurrentValue };
}

// Rewrite the value of an entry in its source file (env / mise.toml / .tool-versions / .nvmrc).
export async function rewriteSourceValue(root: string, entry: ConfigEntry, newValue: string): Promise<void> {
  const path = join(root, entry.source.file);
  const content = await readFile(path, 'utf8');
  const lines = content.split(/\r?\n/);
  const file = entry.source.file;
  if (file === '.nvmrc') {
    await writeFile(path, newValue + '\n', 'utf8');
    return;
  }
  if (file === '.tool-versions') {
    const idx = lines.findIndex(l => l.trim().split(/\s+/)[0] === entry.key);
    if (idx >= 0) lines[idx] = `${entry.key} ${newValue}`;
    await writeFile(path, lines.join('\n'), 'utf8');
    return;
  }
  if (file === 'mise.toml') {
    const idx = lines.findIndex(l => {
      const t = l.trim();
      const eq = t.indexOf('=');
      return eq > 0 && t.slice(0, eq).trim() === entry.key;
    });
    if (idx >= 0) lines[idx] = `${entry.key} = "${newValue}"`;
    await writeFile(path, lines.join('\n'), 'utf8');
    return;
  }
  // .env files
  const idx = lines.findIndex(l => {
    const t = l.trim();
    const eq = t.indexOf('=');
    if (eq < 0) return false;
    const k = t.slice(0, eq).trim().replace(/^export\s+/, '');
    return k === entry.key;
  });
  if (idx >= 0) lines[idx] = `${entry.key}=${newValue}`;
  await writeFile(path, lines.join('\n'), 'utf8');
}

// Return the full history for an entry (newest last), or null if not found.
export async function historyFor(store: JsonStore, key: string): Promise<{ entry: ConfigEntry; history: import('./schema.js').HistoryRecord[] } | null> {
  const reg = await store.load();
  const matches = findMatches(reg, key);
  if (matches.length === 0) return null;
  if (matches.length > 1) throw new AmbiguousMatchError(matches);
  return { entry: matches[0], history: [...matches[0].history] };
}

// Drift report: entries whose value changed since last sync (status drifted)
// and whether the change has a recorded reason.
export interface DriftItem {
  entry: ConfigEntry;
  latestChange: import('./schema.js').HistoryRecord | null;
  explained: boolean;
}

export async function driftReport(store: JsonStore): Promise<DriftItem[]> {
  const reg = await store.load();
  const out: DriftItem[] = [];
  for (const e of reg.entries) {
    if (e.status !== 'drifted') continue;
    const latest = e.history.length ? e.history[e.history.length - 1] : null;
    out.push({ entry: e, latestChange: latest, explained: !!(latest && latest.reason) });
  }
  return out;
}

// Record a reason for the latest drift on an entry; marks it explained.
export async function explainDrift(store: JsonStore, key: string, reason: string, opts: SyncOptions = {}): Promise<ConfigEntry | null> {
  const now = opts.now ?? new Date().toISOString();
  const reg = await store.load();
  const matches = findMatches(reg, key);
  if (matches.length === 0) return null;
  if (matches.length > 1) throw new AmbiguousMatchError(matches);
  const idx = reg.entries.indexOf(matches[0]);
  const e = matches[0];
  if (!e.history.length) return null;
  const history = [...e.history];
  history[history.length - 1] = { ...history[history.length - 1], reason };
  const updated: ConfigEntry = { ...e, history, updatedAt: now, status: 'drifted' };
  reg.entries[idx] = updated;
  await store.save(reg);
  return updated;
}
