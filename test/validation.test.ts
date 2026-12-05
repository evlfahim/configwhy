import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = promisify(execFile);

async function cli(args: string[]) {
  try {
    const { stdout, stderr } = await run('node', ['dist/cli/index.js', ...args]);
    return { code: 0, stdout, stderr };
  } catch (e: any) {
    return { code: e.code ?? 1, stdout: e.stdout ?? '', stderr: e.stderr ?? '' };
  }
}

describe('step 14 validation', () => {
  it('rejects invalid --root', async () => {
    const r = await cli(['scan', '--root', '/nonexistent-dir-xyz']);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/--root/);
  });
  it('rejects invalid --port', async () => {
    const r = await cli(['web', '--port', 'abc']);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/--port/);
  });
  it('explain distinguishes missing entry vs missing history', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cw-val-'));
    try {
      await writeFile(join(dir, '.env'), 'FOO=bar\n');
      await cli(['scan', '--root', dir]);
      const missing = await cli(['explain', 'NOPE', '--reason', 'x', '--root', dir]);
      expect(missing.code).toBe(1);
      expect(missing.stderr).toMatch(/no entry found/);
      const noHist = await cli(['explain', 'FOO', '--reason', 'x', '--root', dir]);
      expect(noHist.code).toBe(1);
      expect(noHist.stderr).toMatch(/no history/);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('check rejects unknown format', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cw-val-'));
    try {
      await writeFile(join(dir, '.env'), 'FOO=bar\n');
      const r = await cli(['check', '--format', 'yaml', '--root', dir]);
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(/unknown format/);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
