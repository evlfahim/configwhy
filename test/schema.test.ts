import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonStore } from '../src/core/store.js';
import { validateEntry, validateRegistry, makeEntryId, computeStatus, ConfigEntry } from '../src/core/schema.js';

const sample: ConfigEntry = {
  id: '.env::API_KEY',
  key: 'API_KEY',
  value: 'abc123',
  why: 'Auth for the payments API',
  owner: 'platform-team',
  links: [{ label: 'issue', url: 'https://example.com/1' }],
  source: { file: '.env', line: 3, type: 'env' },
  status: 'ok',
  history: [],
  updatedAt: new Date().toISOString(),
};

describe('schema', () => {
  it('validates a good entry', () => {
    expect(validateEntry(sample).id).toBe(sample.id);
  });
  it('rejects bad entry', () => {
    expect(() => validateEntry({ ...sample, value: 42 })).toThrow();
  });
  it('validates registry', () => {
    expect(validateRegistry({ version: 1, entries: [sample] }).entries).toHaveLength(1);
    expect(() => validateRegistry({ version: 2, entries: [] })).toThrow();
  });
  it('computes status', () => {
    expect(computeStatus({ ...sample, why: '' })).toBe('missing-why');
    expect(computeStatus({ ...sample, owner: null })).toBe('missing-owner');
    expect(computeStatus(sample)).toBe('ok');
  });
  it('makeEntryId', () => {
    expect(makeEntryId('K', '.env')).toBe('.env::K');
  });
});

describe('JsonStore', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'configwhy-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('loads empty registry when file missing', async () => {
    const s = new JsonStore(join(dir, 'reg.json'));
    expect((await s.load()).entries).toEqual([]);
  });
  it('upserts and gets', async () => {
    const s = new JsonStore(join(dir, 'reg.json'));
    await s.upsert(sample);
    await s.upsert({ ...sample, value: 'new' });
    const reg = await s.load();
    expect(reg.entries).toHaveLength(1);
    expect(reg.entries[0].value).toBe('new');
    expect((await s.get(sample.id))?.key).toBe('API_KEY');
  });
  it('removes', async () => {
    const s = new JsonStore(join(dir, 'reg.json'));
    await s.upsert(sample);
    expect(await s.remove(sample.id)).toBe(true);
    expect(await s.remove(sample.id)).toBe(false);
  });
});
