import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanDirectory } from '../src/core/scanner.js';
import { JsonStore } from '../src/core/store.js';
import { syncRegistry, rollbackEntry, AmbiguousMatchError } from '../src/core/sync.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cw-amb-'));
  await writeFile(join(dir, '.tool-versions'), 'node 20.0.0\n');
  await writeFile(join(dir, '.nvmrc'), '20.0.0\n');
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('rollback disambiguation', () => {
  it('throws AmbiguousMatchError on ambiguous key', async () => {
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    const reg = await syncRegistry(store, await scanDirectory({ root: dir }));
    expect(reg.entries.filter(e => e.key === 'node').length).toBe(2);
    await expect(rollbackEntry(store, 'node')).rejects.toBeInstanceOf(AmbiguousMatchError);
  });
  it('rolls back by full id', async () => {
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    await syncRegistry(store, await scanDirectory({ root: dir }));
    // force a history record by changing value
    await writeFile(join(dir, '.nvmrc'), '20.1.0\n');
    await syncRegistry(store, await scanDirectory({ root: dir }));
    const r = await rollbackEntry(store, '.nvmrc::node');
    expect(r?.entry.source.file).toBe('.nvmrc');
    expect(r?.entry.value).toBe('20.0.0');
  });
});
