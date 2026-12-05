import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonStore } from '../src/core/store.js';
import { syncRegistry, driftReport, explainDrift } from '../src/core/sync.js';
import { scanDirectory } from '../src/core/scanner.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'cw-drift-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('drift detection', () => {
  it('flags unexplained drift and explainDrift records a reason', async () => {
    await writeFile(join(dir, '.env'), 'FOO=bar\n');
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    let reg = await syncRegistry(store, await scanDirectory({ root: dir, now: '2026-01-01T00:00:00Z' }));
    reg.entries[0].why = 'needed'; reg.entries[0].owner = 'team';
    await store.save(reg);
    await writeFile(join(dir, '.env'), 'FOO=baz\n');
    reg = await syncRegistry(store, await scanDirectory({ root: dir, now: '2026-01-02T00:00:00Z' }));
    expect(reg.entries[0].status).toBe('drifted');

    let items = await driftReport(store);
    expect(items).toHaveLength(1);
    expect(items[0].explained).toBe(false);

    const updated = await explainDrift(store, 'FOO', 'bumped for release', { now: '2026-01-03T00:00:00Z' });
    expect(updated).not.toBeNull();
    expect(updated!.history[updated!.history.length - 1].reason).toBe('bumped for release');

    items = await driftReport(store);
    expect(items[0].explained).toBe(true);
  });

  it('returns empty report when no drift', async () => {
    await writeFile(join(dir, '.env'), 'FOO=bar\n');
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    await syncRegistry(store, await scanDirectory({ root: dir }));
    expect(await driftReport(store)).toHaveLength(0);
  });
});
