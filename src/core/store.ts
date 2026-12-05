import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Registry, ConfigEntry, validateRegistry, validateEntry } from './schema.js';

export class JsonStore {
  constructor(public readonly path: string) {}

  async load(): Promise<Registry> {
    try {
      const raw = await readFile(this.path, 'utf8');
      return validateRegistry(JSON.parse(raw));
    } catch (err: any) {
      if (err.code === 'ENOENT') return { version: 1, entries: [] };
      throw err;
    }
  }

  async save(reg: Registry): Promise<void> {
    validateRegistry(reg);
    await mkdir(dirname(this.path), { recursive: true });
    const tmp = join(dirname(this.path), `.tmp-${randomBytes(6).toString('hex')}`);
    await writeFile(tmp, JSON.stringify(reg, null, 2) + '\n', 'utf8');
    await rename(tmp, this.path);
  }

  async upsert(entry: ConfigEntry): Promise<Registry> {
    validateEntry(entry);
    const reg = await this.load();
    const idx = reg.entries.findIndex(e => e.id === entry.id);
    if (idx >= 0) reg.entries[idx] = entry;
    else reg.entries.push(entry);
    await this.save(reg);
    return reg;
  }

  async get(id: string): Promise<ConfigEntry | null> {
    const reg = await this.load();
    return reg.entries.find(e => e.id === id) ?? null;
  }

  async remove(id: string): Promise<boolean> {
    const reg = await this.load();
    const before = reg.entries.length;
    reg.entries = reg.entries.filter(e => e.id !== id);
    if (reg.entries.length === before) return false;
    await this.save(reg);
    return true;
  }
}
