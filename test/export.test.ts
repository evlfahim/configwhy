import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const CLI = 'dist/cli/index.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cw-export-'));
  await writeFile(join(dir, '.env'), 'FOO=bar\n');
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

async function cli(...args: string[]) {
  try {
    const { stdout, stderr } = await run('node', [CLI, ...args, '--root', dir]);
    return { code: 0, stdout, stderr };
  } catch (e: any) {
    return { code: e.code ?? 1, stdout: e.stdout ?? '', stderr: e.stderr ?? '' };
  }
}

describe('export command', () => {
  it('exports markdown to stdout', async () => {
    const r = await cli('export', '--format', 'md');
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('# ConfigWhy');
    expect(r.stdout).toContain('FOO');
  });
  it('exports json to a file', async () => {
    const out = join(dir, 'sheet.json');
    const r = await cli('export', '--format', 'json', '--out', out);
    expect(r.code).toBe(0);
    const parsed = JSON.parse(await readFile(out, 'utf8'));
    expect(parsed.summary.total).toBe(1);
    expect(parsed.registry.entries[0].key).toBe('FOO');
  });
  it('rejects unknown format', async () => {
    const r = await cli('export', '--format', 'yaml');
    expect(r.code).toBe(1);
  });
});

describe('check --ci', () => {
  it('emits JSON summary and exits 1 on issues', async () => {
    const r = await cli('check', '--ci');
    expect(r.code).toBe(1);
    const parsed = JSON.parse(r.stdout);
    expect(parsed.total).toBe(1);
    expect(parsed.issues.length).toBeGreaterThan(0);
  });
  it('exits 0 when all entries are ok', async () => {
    // set why/owner via registry
    await cli('scan');
    const regPath = join(dir, '.configwhy/registry.json');
    const reg = JSON.parse(await readFile(regPath, 'utf8'));
    reg.entries[0].why = 'needed'; reg.entries[0].owner = 'team';
    await writeFile(regPath, JSON.stringify(reg, null, 2));
    const r = await cli('check', '--ci');
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout).issues).toHaveLength(0);
  });
});
