import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { scanDirectory, scanDirectoryDetailed } from '../core/scanner.js';
import { JsonStore } from '../core/store.js';
import { syncRegistry, rollbackEntry, rewriteSourceValue, historyFor, driftReport, explainDrift, AmbiguousMatchError } from '../core/sync.js';
import { renderMarkdown, renderJson } from '../core/sheet.js';

export interface WebServerOptions {
  root: string;
  port?: number;
  host?: string;
}

const STORE_REL = '.configwhy/registry.json';

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function sendText(res: ServerResponse, status: number, body: string, type = 'text/plain; charset=utf-8'): void {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

async function loadRegistry(root: string) {
  const store = new JsonStore(join(root, STORE_REL));
  const scanned = await scanDirectory({ root });
  return syncRegistry(store, scanned);
}

async function loadRegistryWithWarnings(root: string) {
  const store = new JsonStore(join(root, STORE_REL));
  const { entries, warnings } = await scanDirectoryDetailed({ root });
  const reg = await syncRegistry(store, entries);
  return { reg, warnings };
}

export function createWebServer(opts: WebServerOptions) {
  const { root } = opts;
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;

      if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
        return sendText(res, 200, HTML, 'text/html; charset=utf-8');
      }

      if (req.method === 'GET' && path === '/api/entries') {
        const { reg, warnings } = await loadRegistryWithWarnings(root);
        return sendJson(res, 200, { ...reg, warnings });
      }

      if (req.method === 'GET' && path === '/api/export') {
        const reg = await loadRegistry(root);
        const fmt = url.searchParams.get('format') ?? 'md';
        if (fmt === 'json') return sendText(res, 200, renderJson(reg.entries), 'application/json; charset=utf-8');
        return sendText(res, 200, renderMarkdown(reg.entries), 'text/markdown; charset=utf-8');
      }

      if (req.method === 'GET' && path === '/api/history') {
        const key = url.searchParams.get('key');
        if (!key) return sendJson(res, 400, { error: 'key required' });
        await loadRegistry(root);
        const store = new JsonStore(join(root, STORE_REL));
        try {
          const res2 = await historyFor(store, key);
          if (!res2) return sendJson(res, 404, { error: 'not found' });
          return sendJson(res, 200, res2);
        } catch (err) {
          if (err instanceof AmbiguousMatchError) return sendJson(res, 409, { error: 'ambiguous key', matches: err.matches.map(m => ({ id: m.id, file: m.source.file, line: m.source.line })) });
          throw err;
        }
      }

      if (req.method === 'POST' && path === '/api/rollback') {
        const key = url.searchParams.get('key');
        if (!key) return sendJson(res, 400, { error: 'key required' });
        const reason = url.searchParams.get('reason');
        await loadRegistry(root);
        const store = new JsonStore(join(root, STORE_REL));
        let result;
        try {
          result = await rollbackEntry(store, key, { reason: reason ?? null });
        } catch (err) {
          if (err instanceof AmbiguousMatchError) return sendJson(res, 409, { error: 'ambiguous key', matches: err.matches.map(m => ({ id: m.id, file: m.source.file, line: m.source.line })) });
          throw err;
        }
        if (!result) return sendJson(res, 404, { error: 'no entry or no history' });
        try { await rewriteSourceValue(root, result.entry, result.entry.value); } catch { /* keep registry result */ }
        await loadRegistry(root);
        return sendJson(res, 200, result);
      }

      if (req.method === 'GET' && path === '/api/drift') {
        await loadRegistry(root);
        const store = new JsonStore(join(root, STORE_REL));
        const items = await driftReport(store);
        return sendJson(res, 200, { items });
      }

      if (req.method === 'POST' && path === '/api/explain') {
        const key = url.searchParams.get('key');
        const reason = url.searchParams.get('reason');
        if (!key || !reason) return sendJson(res, 400, { error: 'key and reason required' });
        await loadRegistry(root);
        const store = new JsonStore(join(root, STORE_REL));
        let e;
        try {
          e = await explainDrift(store, key, reason);
        } catch (err) {
          if (err instanceof AmbiguousMatchError) return sendJson(res, 409, { error: 'ambiguous key', matches: err.matches.map(m => ({ id: m.id, file: m.source.file, line: m.source.line })) });
          throw err;
        }
        if (!e) {
          const reg = await store.load();
          const matches = reg.entries.filter(x => x.id === key || x.key === key);
          const msg = matches.length === 0 ? `no entry found for "${key}"` : `entry "${key}" exists but has no history`;
          return sendJson(res, 404, { error: msg });
        }
        return sendJson(res, 200, e);
      }

      if (req.method === 'POST' && path === '/api/scan') {
        const reg = await loadRegistry(root);
        return sendJson(res, 200, reg);
      }

      return sendJson(res, 404, { error: 'not found' });
    } catch (err: any) {
      return sendJson(res, 500, { error: String(err?.message ?? err) });
    }
  });
  return server;
}

export function startWebServer(opts: WebServerOptions): Promise<{ port: number; close: () => Promise<void> }> {
  const port = opts.port ?? 0;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    return Promise.reject(new Error(`invalid port "${opts.port}" (expected 1-65535)`));
  }
  const host = opts.host ?? '127.0.0.1';
  const server = createWebServer(opts);
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolvePromise({
        port: actualPort,
        close: () => new Promise<void>((res2) => server.close(() => res2())),
      });
    });
  });
}

const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ConfigWhy — Why-Sheet</title>
<style>
.warnings { background:#fff8e1; border:1px solid #f0d060; color:#6b5300; padding:8px 12px; border-radius:6px; margin-bottom:12px; font-size:13px; }

  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 0; background: #0f1115; color: #e6e8ee; }
  header { padding: 20px 28px; border-bottom: 1px solid #23262f; display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
  header h1 { font-size: 20px; margin: 0; font-weight: 700; }
  header .sub { color: #8b90a0; font-size: 12px; }
  main { padding: 20px 28px; max-width: 1400px; margin: 0 auto; }
  .controls { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 16px; }
  input[type=search], select { background: #171a21; color: #e6e8ee; border: 1px solid #2a2e3a; border-radius: 8px; padding: 8px 10px; font-size: 14px; }
  input[type=search] { flex: 1; min-width: 220px; }
  button { background: #2b6cff; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-size: 13px; cursor: pointer; }
  button.secondary { background: #23262f; color: #cfd3dd; border: 1px solid #2a2e3a; }
  button.rollback { background: #3a2b12; color: #ffd479; border: 1px solid #5a451d; padding: 5px 10px; font-size: 12px; }
  button:disabled { opacity: .5; cursor: not-allowed; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid #1e212a; vertical-align: top; }
  th { color: #8b90a0; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; }
  tr:hover td { background: #14171e; }
  code { background: #1c1f27; padding: 1px 5px; border-radius: 4px; font-size: 12px; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
  .ok { background: #12351f; color: #6ee7a0; }
  .drifted { background: #3a2b12; color: #ffd479; }
  .missing-why, .missing-owner { background: #3a1d1d; color: #ff9a9a; }
  .muted { color: #8b90a0; }
  .summary { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
  .chip { background: #171a21; border: 1px solid #23262f; border-radius: 8px; padding: 8px 12px; font-size: 12px; }
  .chip b { display: block; font-size: 18px; margin-bottom: 2px; }
  .empty { text-align: center; color: #8b90a0; padding: 60px 0; }
  .hist-row td { background: #14171e; padding: 8px 10px; }
  .hist-item { padding: 3px 0; font-size: 12px; }
  a { color: #7aa2ff; }
</style>
</head>
<body>
<header>
  <h1>ConfigWhy</h1>
  <span class="sub">local-first config why-sheet</span>
  <span style="flex:1"></span>
  <button class="secondary" id="refresh">↻ Refresh</button>
  <a class="secondary" style="color:#cfd3dd;text-decoration:none;border:1px solid #2a2e3a;border-radius:8px;padding:8px 14px;font-size:13px" href="/api/export?format=md" target="_blank">Export MD</a>
</header>
<main>
<div id="warnings" class="warnings" style="display:none"></div>
  <div class="summary" id="summary"></div>
  <div class="controls">
    <input type="search" id="q" placeholder="Search key, value, owner, why…">
    <select id="fStatus"><option value="">All statuses</option><option>ok</option><option>drifted</option><option>missing-why</option><option>missing-owner</option></select>
    <select id="fSource"><option value="">All sources</option></select>
    <select id="fOwner"><option value="">All owners</option></select>
  </div>
  <table>
    <thead><tr><th>Key</th><th>Value</th><th>Owner</th><th>Why</th><th>Source</th><th>Status</th><th></th></tr></thead>
    <tbody id="rows"></tbody>
  </table>
  <div class="empty" id="empty" style="display:none">No entries found. Run <code>configwhy scan</code> or press Refresh.</div>
</main>
<script>
let entries = [];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function load() {
  const r = await fetch('/api/entries');
  const reg = await r.json();
  entries = reg.entries || [];
  const warn = document.getElementById('warnings');
  const ws = reg.warnings || [];
  if (ws.length) { warn.style.display='block'; warn.innerHTML = ws.map(w=>'<div>⚠ '+esc(w)+'</div>').join(''); }
  else { warn.style.display='none'; warn.innerHTML=''; }
  buildFilters();
  render();
}
function buildFilters() {
  const src = new Set(entries.map(e => e.source.type));
  const own = new Set(entries.map(e => e.owner).filter(Boolean));
  const fS = document.getElementById('fSource');
  const fO = document.getElementById('fOwner');
  const curS = fS.value, curO = fO.value;
  fS.innerHTML = '<option value="">All sources</option>' + [...src].sort().map(s => '<option>'+esc(s)+'</option>').join('');
  fO.innerHTML = '<option value="">All owners</option>' + [...own].sort().map(o => '<option>'+esc(o)+'</option>').join('');
  fS.value = curS; fO.value = curO;
}
function render() {
  const q = document.getElementById('q').value.toLowerCase();
  const st = document.getElementById('fStatus').value;
  const src = document.getElementById('fSource').value;
  const own = document.getElementById('fOwner').value;
  const list = entries.filter(e => {
    if (st && e.status !== st) return false;
    if (src && e.source.type !== src) return false;
    if (own && e.owner !== own) return false;
    if (q) {
      const hay = [e.key, e.value, e.owner, e.why, e.source.file, ...(e.links||[]).map(l=>l.label+' '+l.url)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const counts = { ok:0, drifted:0, 'missing-why':0, 'missing-owner':0 };
  for (const e of entries) counts[e.status] = (counts[e.status]||0)+1;
  document.getElementById('summary').innerHTML =
    '<div class="chip"><b>'+entries.length+'</b>total</div>' +
    '<div class="chip"><b>'+counts.ok+'</b>ok</div>' +
    '<div class="chip"><b>'+counts.drifted+'</b>drifted</div>' +
    '<div class="chip"><b>'+counts['missing-why']+'</b>missing why</div>' +
    '<div class="chip"><b>'+counts['missing-owner']+'</b>missing owner</div>';
  const rows = document.getElementById('rows');
  rows.innerHTML = list.map(e => {
    const src = e.source.file + (e.source.line != null ? ':'+e.source.line : '');
    const links = (e.links||[]).map(l => '<a href="'+esc(l.url)+'" target="_blank">'+esc(l.label)+'</a>').join(' ');
    const canRollback = e.history && e.history.length > 0;
    const hist = (e.history||[]).map(h => '<div class="hist-item"><code>'+esc(h.value)+'</code> <span class="muted">'+esc(h.recordedAt)+'</span>'+(h.reason?' <span class="muted">['+esc(h.reason)+']</span>':'')+'</div>').join('');
    return '<tr><td><code>'+esc(e.key)+'</code></td><td><code>'+esc(e.value)+'</code></td><td>'+esc(e.owner||'—')+'</td><td>'+esc(e.why||'—')+(links?'<div>'+links+'</div>':'')+'</td><td class="muted">'+esc(src)+'</td><td><span class="badge '+esc(e.status)+'">'+esc(e.status)+'</span></td><td><button class="rollback" data-key="'+esc(e.id)+'" '+(canRollback?'':'disabled')+'>Rollback</button> <button class="rollback" data-hist="'+esc(e.id)+'">History</button>'+(e.status==='drifted'?' <button class="rollback" data-explain="'+esc(e.id)+'">Explain</button>':'')+'</td></tr><tr class="hist-row" data-hist-row="'+esc(e.id)+'" style="display:none"><td colspan="7"><div class="hist-list">'+(hist||'<span class="muted">No history</span>')+'</div></td></tr>';
  }).join('');
  document.getElementById('empty').style.display = list.length ? 'none' : 'block';
  rows.querySelectorAll('button.rollback[data-key]').forEach(b => b.addEventListener('click', () => doRollback(b.dataset.key, b)));
  rows.querySelectorAll('button.rollback[data-hist]').forEach(b => b.addEventListener('click', () => toggleHistory(b.dataset.hist, b)));
  rows.querySelectorAll('button.rollback[data-explain]').forEach(b => b.addEventListener('click', () => doExplain(b.dataset.explain, b)));
}
async function toggleHistory(key, btn) {
  const row = document.querySelector('tr[data-hist-row="'+CSS.escape(key)+'"]');
  if (!row) return;
  const open = row.style.display !== 'none';
  row.style.display = open ? 'none' : 'table-row';
  btn.textContent = open ? 'History' : 'Hide';
  if (!open) {
    try {
      const r = await fetch('/api/history?key=' + encodeURIComponent(key));
      if (r.ok) {
        const j = await r.json();
        const list = row.querySelector('.hist-list');
        list.innerHTML = (j.history||[]).map(h => '<div class="hist-item"><code>'+esc(h.value)+'</code> <span class="muted">'+esc(h.recordedAt)+'</span>'+(h.reason?' <span class="muted">['+esc(h.reason)+']</span>':'')+'</div>').join('') || '<span class="muted">No history</span>';
      }
    } catch {}
  }
}
async function doExplain(key, btn) {
  const reason = prompt('Reason for this drift:');
  if (!reason) return;
  btn.disabled = true;
  try {
    const r = await fetch('/api/explain?key=' + encodeURIComponent(key) + '&reason=' + encodeURIComponent(reason), { method: 'POST' });
    if (!r.ok) { const j = await r.json().catch(()=>({})); alert('Explain failed: ' + (j.error || r.status) + (j.matches ? '\n' + j.matches.map(m=>'  '+m.id).join('\n') : '')); }
    await load();
  } catch (e) { alert('Explain failed: ' + e); btn.disabled = false; }
}
async function doRollback(key, btn) {
  btn.disabled = true; btn.textContent = '…';
  try {
    const r = await fetch('/api/rollback?key=' + encodeURIComponent(key), { method: 'POST' });
    if (!r.ok) { const j = await r.json().catch(()=>({})); alert('Rollback failed: ' + (j.error || r.status) + (j.matches ? '\n' + j.matches.map(m=>'  '+m.id).join('\n') : '')); }
    await load();
  } catch (e) { alert('Rollback failed: ' + e); btn.disabled = false; btn.textContent = 'Rollback'; }
}
document.getElementById('q').addEventListener('input', render);
document.getElementById('fStatus').addEventListener('change', render);
document.getElementById('fSource').addEventListener('change', render);
document.getElementById('fOwner').addEventListener('change', render);
document.getElementById('refresh').addEventListener('click', load);
load();
</script>
</body>
</html>`;
