export type SourceType = 'env' | 'mise' | 'tool' | 'flag';

export interface SourceRef {
  file: string;
  line: number | null;
  type: SourceType;
}

export interface EntryLink {
  label: string;
  url: string;
}

export interface HistoryRecord {
  value: string;
  recordedAt: string; // ISO
  reason: string | null;
}

export type EntryStatus = 'ok' | 'drifted' | 'missing-why' | 'missing-owner';

export interface ConfigEntry {
  id: string;
  key: string;
  value: string;
  why: string | null;
  owner: string | null;
  links: EntryLink[];
  source: SourceRef;
  status: EntryStatus;
  history: HistoryRecord[];
  updatedAt: string;
}

export interface Registry {
  version: 1;
  entries: ConfigEntry[];
}

export function makeEntryId(key: string, sourceFile: string): string {
  return `${sourceFile}::${key}`;
}

export function computeStatus(e: Pick<ConfigEntry, 'why' | 'owner' | 'history'> & { value: string }): EntryStatus {
  if (!e.why || e.why.trim() === '') return 'missing-why';
  if (!e.owner || e.owner.trim() === '') return 'missing-owner';
  return 'ok';
}

export function validateEntry(e: unknown): ConfigEntry {
  if (typeof e !== 'object' || e === null) throw new Error('entry must be an object');
  const o = e as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) throw new Error('entry.id required');
  if (typeof o.key !== 'string' || !o.key) throw new Error('entry.key required');
  if (typeof o.value !== 'string') throw new Error('entry.value must be string');
  if (o.why !== null && typeof o.why !== 'string') throw new Error('entry.why must be string|null');
  if (o.owner !== null && typeof o.owner !== 'string') throw new Error('entry.owner must be string|null');
  if (!Array.isArray(o.links)) throw new Error('entry.links must be array');
  for (const l of o.links as unknown[]) {
    if (typeof l !== 'object' || l === null) throw new Error('link must be object');
    const lo = l as Record<string, unknown>;
    if (typeof lo.label !== 'string' || typeof lo.url !== 'string') throw new Error('link needs label and url');
  }
  const s = o.source as Record<string, unknown>;
  if (typeof s !== 'object' || s === null) throw new Error('entry.source required');
  if (typeof s.file !== 'string') throw new Error('source.file required');
  if (s.line !== null && typeof s.line !== 'number') throw new Error('source.line must be number|null');
  if (!['env', 'mise', 'tool', 'flag'].includes(s.type as string)) throw new Error('source.type invalid');
  if (!Array.isArray(o.history)) throw new Error('entry.history must be array');
  if (typeof o.updatedAt !== 'string') throw new Error('entry.updatedAt required');
  return o as unknown as ConfigEntry;
}

export function validateRegistry(r: unknown): Registry {
  if (typeof r !== 'object' || r === null) throw new Error('registry must be object');
  const o = r as Record<string, unknown>;
  if (o.version !== 1) throw new Error('registry.version must be 1');
  if (!Array.isArray(o.entries)) throw new Error('registry.entries must be array');
  for (const e of o.entries) validateEntry(e);
  return o as unknown as Registry;
}
