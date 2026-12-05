# ConfigWhy

Local-first config why-sheet: env vars, flags and tool settings, each with a **why**, an **owner**, links and one-click rollback — instead of a `.env` dump.

## Why

- mise/envy/Vars show *what* is configured but not *why* or *who owns it*
- `.env` dumps have no owner, no issue link, no rollback path
- No single "why" narrative per setting
- No one-click rollback to a previous known-good value

## Install / build

Requires Node >= 20.

```sh
npm install
npm run build        # compiles src/ -> dist/
npm test             # vitest
```

The CLI is exposed as `configwhy` via the `bin` entry; locally you can run it with `node dist/cli/index.js`.

Layout: `src/core` (framework-agnostic registry/scan/history/rollback/sheet), `src/cli` (CLI wrapper), `src/web` (local web UI wrapper).

## Run locally

```sh
# scan a project into the local registry
node dist/cli/index.js scan --root .

# start the local web dashboard (no account, no network)
node dist/cli/index.js web --root . --port 4173
# then open http://127.0.0.1:4173
```

The dashboard lists every entry with search, filters (status/source/owner), a status summary, per-entry Rollback / History / Explain buttons, and JSON APIs (`/api/entries`, `/api/export?format=md|json`, `/api/history?key=`, `/api/drift`, `/api/explain`, `/api/rollback?key=`, `/api/scan`).

## CLI

```sh
configwhy scan [--root <dir>]                                  # scan .env/mise/tool configs into the registry
configwhy check [--root <dir>] [--ci] [--format json]          # validate why/owner/drift; exit 1 on issues
configwhy rollback <key> [--root <dir>] [--write] [--reason <text>]
configwhy history <key> [--root <dir>]                         # show value history for an entry
configwhy drift [--root <dir>]                                 # list drifted entries and whether they are explained
configwhy explain <key> --reason <text> [--root <dir>]         # record a reason for the latest drift (errors distinguish missing entry vs missing history)
configwhy export [--format md|json] [--out <file>] [--root <dir>]
configwhy web [--root <dir>] [--port <n>]                    # local web UI (default port 4173; --root must be an existing directory; --port must be 1-65535)
```

## Checks / CI

```sh
configwhy check --ci --format json --root .
```

`check` validates that every entry has a `why` note and an owner and that drift is explained. With `--ci` it prints a JSON summary (totals + per-issue list) and exits 1 when any issue is found — drop it into CI. `configwhy export --format json --out sheet.json` writes a machine-readable why-sheet for PR review; `--format md` renders a Markdown table.

## Rollback & drift

- `configwhy rollback <key> --write` restores the previous known-good value and rewrites the source file (`.env`, `.nvmrc`, `.tool-versions`, `mise.toml`).
- `configwhy drift` flags entries whose value changed without a recorded reason; `configwhy explain <key> --reason "..."` records the reason.
- History is stored locally in the registry (JSON store); `configwhy history <key>` prints it.

## VS Code plugin (later)

Core logic (registry, scan, history, rollback, sheet rendering) lives in `src/core` as a framework-agnostic TypeScript package — no DOM, no CLI, no HTTP. The web UI and CLI are thin wrappers around it. To turn ConfigWhy into a VS Code plugin:

1. Add an extension (e.g. `vscode-configwhy`) that imports `configwhy` (or `src/core`) and registers commands: `ConfigWhy: Scan`, `ConfigWhy: Show Why-Sheet`, `ConfigWhy: Rollback`.
2. Render a sidebar webview (or a `TreeView`) fed by `renderMarkdown` / `renderJson` / the registry API.
3. Hover provider: for a config file line, show the entry's why/owner/links.
4. Rollback command calls `rollbackEntry` and optionally rewrites the source file.

No core changes are needed — the plugin is a new thin wrapper.

## Development

```sh
npm test           # vitest
npm run typecheck  # tsc --noEmit
npm run build
```
