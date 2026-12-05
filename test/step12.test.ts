import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startWebServer } from '../src/web/server.js';
import { JsonStore } from '../src/core/store.js';
import { syncRegistry, rollbackEntry, rewriteSourceValue } from '../src/core/sync.js';
import { scanDirectory } from '../src/core/scanner.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'cw-s12-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('step 12: scan before drift/rollback and re-sync after web rollback', () => {
  it('web /api/drift reflects freshly changed file without prior sync', async () => {
    await writeFile(join(dir, '.env'), 'FOO=bar\n');
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    await syncRegistry(store, await scanDirectory({ root: dir, now: '2026-01-01T00:00:00Z' }));
    await writeFile(join(dir, '.env'), 'FOO=baz\n');
    const server = await startWebServer({ root: dir, port: 0 });
    try {
      const r = await fetch(`http://127.0.0.1:${server.port}/api/drift`);
      const j = await r.json();
      expect(j.items.length).toBe(1);
      expect(j.items[0].entry.value).toBe('baz');
    } finally { await server.close(); }
  });

  it('web rollback re-syncs registry after rewrite', async () => {
    await writeFile(join(dir, '.env'), 'FOO=baz\n');
    const store = new JsonStore(join(dir, '.configwhy/registry.json'));
    let reg = await syncRegistry(store, await scanDirectory({ root: dir, now: '2026-01-01T00:00:00Z' }));
    reg.entries[0].history = [{ value: 'bar', recordedAt: '2026-01-01T00:00:00Z', reason: null }];
    await store.save(reg);
    const server = await startWebServer({ root: dir, port: 0 });
    try {
      const base = `http://127.0.0.1:${server.port}`;
      const r = await fetch(base + '/api/rollback?key=FOO', { method: 'POST' });
      expect(r.status).toBe(200);
      const content = await readFile(join(dir, '.env'), 'utf8');
      expect(content).toContain('FOO=bar');
      const after = await fetch(base + '/api/entries');
      const j = await after.json();
      expect(j.entries[0].value).toBe('bar');
    } finally { await server.close(); }
  });
});
