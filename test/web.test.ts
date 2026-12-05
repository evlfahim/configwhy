import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startWebServer } from '../src/web/server.js';

let dir: string;
let server: { port: number; close: () => Promise<void> };

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cw-web-'));
  await writeFile(join(dir, '.env'), 'API_KEY=abc123\n');
});
afterEach(async () => {
  await server?.close();
  await rm(dir, { recursive: true, force: true });
});

describe('web server', () => {
  it('serves dashboard HTML and entries API', async () => {
    server = await startWebServer({ root: dir, port: 0 });
    const base = `http://127.0.0.1:${server.port}`;
    const html = await fetch(base + '/');
    expect(html.status).toBe(200);
    expect(await html.text()).toContain('ConfigWhy');
    const r = await fetch(base + '/api/entries');
    expect(r.status).toBe(200);
    const reg = await r.json();
    expect(reg.entries.length).toBe(1);
    expect(reg.entries[0].key).toBe('API_KEY');
  });

  it('exports markdown and json', async () => {
    server = await startWebServer({ root: dir, port: 0 });
    const base = `http://127.0.0.1:${server.port}`;
    const md = await fetch(base + '/api/export?format=md');
    expect(md.status).toBe(200);
    expect(await md.text()).toContain('ConfigWhy');
    const js = await fetch(base + '/api/export?format=json');
    expect(js.status).toBe(200);
    const j = await js.json();
    expect(j.summary.total).toBe(1);
  });

  it('returns 404 for unknown rollback key', async () => {
    server = await startWebServer({ root: dir, port: 0 });
    const base = `http://127.0.0.1:${server.port}`;
    const r = await fetch(base + '/api/rollback?key=NOPE', { method: 'POST' });
    expect(r.status).toBe(404);
  });
});
