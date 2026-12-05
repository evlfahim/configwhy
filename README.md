# ConfigWhy

A local-first config why-sheet that turns env vars, flags and tool settings into a searchable, linked, one-click-rollback sheet instead of a `.env` dump.

## Why

Config files answer *what* is set. ConfigWhy answers *why*, *who owns it*, and *what happens if we roll it back*.

| | mise / envy / Vars | `.env` dump | ConfigWhy |
|---|---|---|---|
| Shows values | ✅ | ✅ | ✅ |
| Per-entry **why** note | ❌ | ❌ | ✅ |
| Owner + code/issue links | ❌ | ❌ | ✅ |
| Source file:line | partial | ❌ | ✅ |
| Drift detection (value changed, no reason) | ❌ | ❌ | ✅ |
| One-click rollback to previous known-good value | ❌ | ❌ | ✅ |
| Local-first, no account | ✅ | ✅ | ✅ |

## Features

- Scans `.env` / `.env.*`, `mise.toml`, and tool config files into a unified registry
- Per-entry `why` note, owner, code/issue links, and source file:line
- Searchable local web dashboard with filters (status / source / owner)
- One-click rollback to a previous value, with a local history log
- `configwhy check` for CI: flags missing why/owner and unexplained drift
- Export to Markdown/JSON for docs and PR review
- Drift detection: flags entries whose value changed without a recorded reason

## Install / run

Requires Node >= 20.

```sh
npm install
npm run build
npm test
```

```sh
# scan a project into the local registry
node dist/cli/index.js scan --root .

# start the local web dashboard (no account, no network)
node dist/cli/index.js web --root . --port 4173
# then open http://127.0.0.1:4173
```

The CLI is exposed as `configwhy` via the `bin` entry once installed.

## CLI

```sh
configwhy scan [--root <dir>]
configwhy check [--root <dir>] [--ci] [--format json]
configwhy rollback <key> [--root <dir>] [--write] [--reason <text>]
configwhy history <key> [--root <dir>]
configwhy drift [--root <dir>]
configwhy explain <key> --reason <text> [--root <dir>]
configwhy export [--format md|json] [--out <file>] [--root <dir>]
configwhy web [--root <dir>] [--port <n>]
```

## Checks / CI

```sh
configwhy check --ci --format json --root .
```

Exits 1 when any entry is missing a why note, an owner, or an explanation for drift. `configwhy export --format json --out sheet.json` writes a machine-readable why-sheet for PR review; `--format md` renders a Markdown table.

## Rollback & drift

- `configwhy rollback <key> --write` restores the previous known-good value and rewrites the source file.
- `configwhy drift` flags entries whose value changed without a recorded reason; `configwhy explain <key> --reason "..."` records the reason.
- History is stored locally in the registry (JSON store); `configwhy history <key>` prints it.

## VS Code plugin (later)

Core logic (registry, scan, history, rollback, sheet rendering) lives in `src/core` as a framework-agnostic TypeScript package — no DOM, no CLI, no HTTP. The web UI and CLI are thin wrappers around it. To turn ConfigWhy into a VS Code plugin:

1. Add an extension that imports `configwhy` (or `src/core`) and registers commands: `ConfigWhy: Scan`, `ConfigWhy: Show Why-Sheet`, `ConfigWhy: Rollback`.
2. Render a sidebar webview (or `TreeView`) fed by `renderMarkdown` / `renderJson` / the registry API.
3. Hover provider: for a config file line, show the entry's why/owner/links.
4. Rollback command calls `rollbackEntry` and optionally rewrites the source file.

No core changes are needed — the plugin is a new thin wrapper.

## Development

```sh
npm test           # vitest
npm run typecheck  # tsc --noEmit
npm run build
```
