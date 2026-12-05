# ConfigWhy

Local-first config why-sheet: env vars, flags and tool settings, each with a why, an owner, links and one-click rollback.

## Develop

```sh
npm install
npm run build
npm test
node dist/cli/index.js
```

Layout: `src/core` (framework-agnostic logic), `src/cli` (CLI wrapper), `src/web` (local web UI wrapper).

## CLI

```sh
configwhy scan [--root <dir>]                 # scan .env/mise/tool configs into the registry
configwhy check [--root <dir>]                # validate why/owner/drift; exit 1 on issues
configwhy rollback <key> [--root <dir>] [--write]
configwhy export [--format md|json] [--out <file>] [--root <dir>]
configwhy check --ci [--format json] [--root <dir>]   # CI-friendly JSON summary; exit 1 on issues
configwhy web [--root <dir>] [--port <n>]     # start the local web UI (default port 4173)
```

## CI

`configwhy check --ci` prints a JSON summary (totals, per-issue list) and exits 1 when any entry is missing why/owner or has unexplained drift — drop it into CI. `configwhy export --format json --out sheet.json` writes a machine-readable why-sheet for PR review.

## Web UI

```sh
node dist/cli/index.js web --root .
# then open http://127.0.0.1:4173
```

The dashboard lists every entry with search, filters (status/source/owner), a status summary, and a one-click Rollback button per entry with history. `/api/entries`, `/api/export?format=md|json`, `/api/rollback?key=<key>` (POST) and `/api/scan` (POST) are exposed.

## VS Code plugin (later)

Core logic (registry, scan, history, rollback) lives in `src/core` as a framework-agnostic TS package. The web UI and CLI are thin wrappers, so the same package can be loaded by a VS Code extension later (sidebar webview + commands) without rewriting logic.
