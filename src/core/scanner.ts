import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { ConfigEntry, SourceType, makeEntryId, computeStatus } from './schema.js';

export interface ScanOptions {
  root: string;
  now?: string;
}

export interface ScanResult {
  entries: ConfigEntry[];
  warnings: string[];
}

function nowIso(now?: string): string {
  return now ?? new Date().toISOString();
}

function parseEnvContent(content: string, file: string): Array<{ key: string; value: string; line: number }> {
  const out: Array<{ key: string; value: string; line: number }> = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = raw.indexOf('=');
    if (eq < 0) continue;
    const key = raw.slice(0, eq).trim().replace(/^export\s+/, '');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = raw.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      const hash = value.indexOf(' #');
      if (hash >= 0) value = value.slice(0, hash).trimEnd();
    }
    out.push({ key, value, line: i + 1 });
  }
  return out;
}

function parseToolVersions(content: string): Array<{ key: string; value: string; line: number }> {
  const out: Array<{ key: string; value: string; line: number }> = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('#')) continue;
    const m = raw.match(/^([A-Za-z0-9_.-]+)\s+(.+)$/);
    if (m) out.push({ key: m[1], value: m[2].trim(), line: i + 1 });
  }
  return out;
}

// Minimal TOML parser: handles [section] headers and key = "value" / key = 'value' / key = number / key = bool
function parseToml(content: string): Array<{ section: string; key: string; value: string; line: number }> {
  const out: Array<{ section: string; key: string; value: string; line: number }> = [];
  let section = '';
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const sec = trimmed.match(/^\[([^\]]+)\]$/);
    if (sec) { section = sec[1].trim(); continue; }
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    const comment = val.indexOf(' #');
    if (comment >= 0 && !val.startsWith('"') && !val.startsWith("'")) val = val.slice(0, comment).trimEnd();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out.push({ section, key, value: val, line: i + 1 });
  }
  return out;
}

function makeEntry(key: string, value: string, file: string, line: number | null, type: SourceType, now: string): ConfigEntry {
  const id = makeEntryId(key, file);
  const base = { id, key, value, why: null, owner: null, links: [], source: { file, line, type }, history: [], updatedAt: now };
  return { ...base, status: computeStatus(base) };
}

export async function scanDirectoryDetailed(opts: ScanOptions): Promise<ScanResult> {
  const { root } = opts;
  const now = nowIso(opts.now);
  const entries: ConfigEntry[] = [];
  const warnings: string[] = [];

  // .env files
  let files: string[] = [];
  try { files = await readdir(root); } catch { files = []; }
  const envFiles = files.filter(f => f === '.env' || (f.startsWith('.env.') && !f.endsWith('.example')));
  for (const f of envFiles.sort()) {
    const path = join(root, f);
    const content = await readFile(path, 'utf8');
    for (const p of parseEnvContent(content, f)) {
      entries.push(makeEntry(p.key, p.value, f, p.line, 'env', now));
    }
  }

  // mise.toml
  const misePath = join(root, 'mise.toml');
  try {
    const content = await readFile(misePath, 'utf8');
    for (const item of parseToml(content)) {
      if (item.section === 'tools' || item.section === 'tool' || item.section === '') {
        entries.push(makeEntry(item.key, item.value, 'mise.toml', item.line, 'mise', now));
      } else {
        warnings.push(`mise.toml: unparsed section [${item.section}] (key "${item.key}" at line ${item.line})`);
      }
    }
  } catch (err: any) { if (err.code !== 'ENOENT') throw err; }

  // .tool-versions
  const tvPath = join(root, '.tool-versions');
  try {
    const content = await readFile(tvPath, 'utf8');
    for (const p of parseToolVersions(content)) {
      entries.push(makeEntry(p.key, p.value, '.tool-versions', p.line, 'tool', now));
    }
  } catch (err: any) { if (err.code !== 'ENOENT') throw err; }

  // .nvmrc
  const nvmrcPath = join(root, '.nvmrc');
  try {
    const content = await readFile(nvmrcPath, 'utf8');
    const v = content.trim();
    if (v) entries.push(makeEntry('node', v, '.nvmrc', 1, 'tool', now));
  } catch (err: any) { if (err.code !== 'ENOENT') throw err; }

  return { entries, warnings };
}

export async function scanDirectory(opts: ScanOptions): Promise<ConfigEntry[]> {
  return (await scanDirectoryDetailed(opts)).entries;
}

export { parseEnvContent, parseToml, parseToolVersions };
