import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanDirectory, parseEnvContent, parseToml } from '../src/core/scanner.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'cw-scan-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('parseEnvContent', () => {
  it('parses keys, quotes, comments', () => {
    const r = parseEnvContent('A=1\n# comment\nB="two words"\nC=\'three\'\nD=4 # trailing\n', '.env');
    expect(r).toEqual([
      { key: 'A', value: '1', line: 1 },
      { key: 'B', value: 'two words', line: 3 },
      { key: 'C', value: 'three', line: 4 },
      { key: 'D', value: '4', line: 5 },
    ]);
  });
});

describe('parseToml', () => {
  it('parses sections and values', () => {
    const r = parseToml('[tools]\nnode = "20"\npython = "3.12"\n');
    expect(r).toEqual([
      { section: 'tools', key: 'node', value: '20', line: 2 },
      { section: 'tools', key: 'python', value: '3.12', line: 3 },
    ]);
  });
});

describe('scanDirectory', () => {
  it('scans env, mise.toml, .tool-versions, .nvmrc', async () => {
    await writeFile(join(dir, '.env'), 'API_KEY=secret\nDEBUG=true\n');
    await writeFile(join(dir, 'mise.toml'), '[tools]\nnode = "20"\n');
    await writeFile(join(dir, '.tool-versions'), 'nodejs 20.11.0\n');
    await writeFile(join(dir, '.nvmrc'), 'v20\n');
    const entries = await scanDirectory({ root: dir, now: '2026-01-01T00:00:00.000Z' });
    const keys = entries.map(e => `${e.source.type}:${e.key}`).sort();
    expect(keys).toEqual(['env:API_KEY', 'env:DEBUG', 'mise:node', 'tool:node', 'tool:nodejs']);
    for (const e of entries) {
      expect(e.status).toBe('missing-why');
      expect(e.source.file).toBeTruthy();
    }
  });

  it('ignores missing files', async () => {
    const entries = await scanDirectory({ root: dir });
    expect(entries).toEqual([]);
  });
});

describe('mise.toml top-level keys and warnings', () => {
  it('parses top-level keys and warns on unparsed sections', async () => {
    const { scanDirectoryDetailed } = await import('../src/core/scanner.js');
    await writeFile(join(dir, 'mise.toml'), 'node = "20"\n[tools]\npython = "3.12"\n[env]\nFOO = "bar"\n');
    const { entries, warnings } = await scanDirectoryDetailed({ root: dir });
    const keys = entries.map(e => e.key).sort();
    expect(keys).toEqual(['node', 'python']);
    expect(warnings.some(w => w.includes('[env]'))).toBe(true);
  });
});
