import { ConfigEntry, Registry } from './schema.js';

export interface SheetOptions {
  title?: string;
  generatedAt?: string;
  filter?: (e: ConfigEntry) => boolean;
}

function esc(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function linkCell(e: ConfigEntry): string {
  if (!e.links.length) return '—';
  return e.links.map(l => `[${esc(l.label)}](${l.url})`).join(', ');
}

function statusBadge(e: ConfigEntry): string {
  switch (e.status) {
    case 'ok': return '✅ ok';
    case 'drifted': return '⚠️ drifted';
    case 'missing-why': return '❓ missing why';
    case 'missing-owner': return '👤 missing owner';
  }
}

export function renderMarkdown(entries: ConfigEntry[], opts: SheetOptions = {}): string {
  const title = opts.title ?? 'ConfigWhy — Why-Sheet';
  const generatedAt = opts.generatedAt ?? new Date().toISOString();
  const list = opts.filter ? entries.filter(opts.filter) : entries;
  const lines: string[] = [];
  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`_Generated ${generatedAt} · ${list.length} entr${list.length === 1 ? 'y' : 'ies'}_`);
  lines.push('');
  const counts = { ok: 0, drifted: 0, 'missing-why': 0, 'missing-owner': 0 } as Record<string, number>;
  for (const e of list) counts[e.status] = (counts[e.status] ?? 0) + 1;
  lines.push(`**Status:** ${counts.ok} ok · ${counts.drifted} drifted · ${counts['missing-why']} missing why · ${counts['missing-owner']} missing owner`);
  lines.push('');
  lines.push('| Key | Value | Owner | Why | Links | Source | Status |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const e of list) {
    const src = `${e.source.file}${e.source.line != null ? `:${e.source.line}` : ''}`;
    lines.push(`| \`${esc(e.key)}\` | \`${esc(e.value)}\` | ${esc(e.owner ?? '—')} | ${esc(e.why ?? '—')} | ${linkCell(e)} | ${esc(src)} | ${statusBadge(e)} |`);
  }
  lines.push('');
  lines.push('## Details');
  lines.push('');
  for (const e of list) {
    lines.push(`### \`${e.key}\` — \`${e.value}\``);
    lines.push('');
    lines.push(`- **Source:** ${e.source.file}${e.source.line != null ? ` line ${e.source.line}` : ''} (${e.source.type})`);
    lines.push(`- **Owner:** ${e.owner ?? '—'}`);
    lines.push(`- **Why:** ${e.why ?? '—'}`);
    lines.push(`- **Status:** ${e.status}`);
    if (e.links.length) {
      lines.push(`- **Links:** ${e.links.map(l => `[${l.label}](${l.url})`).join(', ')}`);
    }
    if (e.history.length) {
      lines.push(`- **History:**`);
      for (const h of e.history) lines.push(`  - ${h.recordedAt}: \`${h.value}\`${h.reason ? ` — ${h.reason}` : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderJson(entries: ConfigEntry[], opts: SheetOptions = {}): string {
  const list = opts.filter ? entries.filter(opts.filter) : entries;
  const registry: Registry = { version: 1, entries: list };
  const out = {
    title: opts.title ?? 'ConfigWhy — Why-Sheet',
    generatedAt: opts.generatedAt ?? new Date().toISOString(),
    summary: {
      total: list.length,
      ok: list.filter(e => e.status === 'ok').length,
      drifted: list.filter(e => e.status === 'drifted').length,
      missingWhy: list.filter(e => e.status === 'missing-why').length,
      missingOwner: list.filter(e => e.status === 'missing-owner').length,
    },
    registry,
  };
  return JSON.stringify(out, null, 2) + '\n';
}
