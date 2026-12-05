import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonStore } from '../src/core/store.js';
import { syncRegistry, rollbackEntry, rewriteSourceValue } from '../src/core/sync.js';
import { scanDirectory } from '../src/core/scanner.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'cw-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('syncRegistry', () => {
  it('preserves why/owner and records history on change', async () => {
    await writeFile(join(dir, '.env'), 'FOO=bar\n');
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    let reg = await syncRegistry(store, await scanDirectory({ root: dir, now: '2026-01-01T00:00:00Z' }));
    expect(reg.entries[0].value).toBe('bar');
    // set why/owner manually
    reg.entries[0].why = 'needed'; reg.entries[0].owner = 'team';
    await store.save(reg);
    await writeFile(join(dir, '.env'), 'FOO=baz\n');
    reg = await syncRegistry(store, await scanDirectory({ root: dir, now: '2026-01-02T00:00:00Z' }));
    const e = reg.entries[0];
    expect(e.value).toBe('baz');
    expect(e.why).toBe('needed');
    expect(e.history).toHaveLength(1);
    expect(e.history[0].value).toBe('bar');
    expect(e.status).toBe('drifted');
  });
});

describe('rollbackEntry', () => {
  it('restores previous value and rewrites source', async () => {
    await writeFile(join(dir, '.env'), 'FOO=baz\n');
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    let reg = await syncRegistry(store, await scanDirectory({ root: dir, now: '2026-01-01T00:00:00Z' }));
    reg.entries[0].history = [{ value: 'bar', recordedAt: '2026-01-01T00:00:00Z', reason: null }];
    await store.save(reg);
    const res = await rollbackEntry(store, 'FOO', { now: '2026-01-03T00:00:00Z' });
    expect(res).not.toBeNull();
    expect(res!.entry.value).toBe('bar');
    await rewriteSourceValue(dir, res!.entry, res!.entry.value);
    const content = await readFile(join(dir, '.env'), 'utf8');
    expect(content).toContain('FOO=bar');
  });

  it('returns null when no history', async () => {
    await writeFile(join(dir, '.env'), 'FOO=bar\n');
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    await syncRegistry(store, await scanDirectory({ root: dir }));
    expect(await rollbackEntry(store, 'FOO')).toBeNull();
  });
});

describe('historyFor and rollback reason', () => {
  it('returns history and supports reason on rollback', async () => {
    const { historyFor } = await import('../src/core/sync.js');
    await writeFile(join(dir, '.env'), 'FOO=baz\n');
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    let reg = await syncRegistry(store, await scanDirectory({ root: dir, now: '2026-01-01T00:00:00Z' }));
    reg.entries[0].history = [{ value: 'bar', recordedAt: '2026-01-01T00:00:00Z', reason: null }];
    await store.save(reg);
    const res = await rollbackEntry(store, 'FOO', { now: '2026-01-03T00:00:00Z', reason: 'revert bad deploy' });
    expect(res!.entry.history[res!.entry.history.length - 1].reason).toBe('revert bad deploy');
    const h = await historyFor(store, 'FOO');
    expect(h).not.toBeNull();
    expect(h!.history.length).toBeGreaterThan(0);
  });
});
