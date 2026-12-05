# ConfigWhy

> A local-first config why-sheet that turns env vars, flags and tool settings into a searchable, linked, one-click-rollback sheet instead of a .env dump.

Task: ConfigWhy: local-first config why-sheet for env vars, flags and tools; links each to code/issue/owner and one-click rollback; better than .env dumps by explaining why and ending in action, later a VS Code plugin #devtools #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- mise/envy/Vars show what is configured but not why or who owns it
- .env dumps have no owner, no issue link, no rollback path
- Existing tools lack a single 'why' narrative per setting
- No one-click rollback to a previous known-good value

## Features
- Scan .env/.env.*, mise config, flags and tool config files into a unified registry
- Per-entry 'why' note, owner, code/issue link, and source file:line
- Searchable web dashboard (local-first, no account) with filters by owner/source/status
- One-click rollback to previous value with a local history log
- CLI to generate and validate the why-sheet (configwhy check)
- Drift detection: flag entries whose value changed without a recorded reason
- Export to Markdown/JSON for docs and PR review
- VS Code plugin (later): hover/sidebar showing the why-sheet for the current file

## Stack
TypeScript/Node (CLI + local web UI via a small local server), SQLite or JSON file for local history, no paid services

## Becoming a plugin
Core logic (registry, scan, history, rollback) lives in a framework-agnostic TS package; the web UI and CLI are thin wrappers, so the same package can be loaded by a VS Code extension later (sidebar webview + commands) without rewriting logic

## Steps
- [x] 1. Set up npm/pnpm project with TypeScript, vitest, and a src/ layout (core, cli, web)
- [x] 2. Define the entry schema (id, key, value, why, owner, links, source, history) and a JSON/SQLite store
- [x] 3. Implement the scanner: parse .env files, mise.toml, and tool config files into registry entries
- [x] 4. Implement the why-sheet generator: render entries as Markdown/JSON with owner/link/why
- [x] 5. Build the CLI: configwhy scan, configwhy check (drift/missing why), configwhy rollback <key>
- [x] 6. Build the local web UI: dashboard listing entries with search, filters, and rollback button
- [x] 7. Add rollback: record previous values in history and restore on one click
- [x] 8. Add drift detection: diff current values vs recorded and flag unexplained changes
- [x] 9. Add export command (Markdown/JSON) and wire it into CI-friendly check mode
- [x] 10. Write README with how to run locally, how to run checks, and how to turn it into a VS Code plugin
- [x] 11. Make rollback disambiguate by id/source and warn/error on multiple matches
- [ ] 12. Scan before rollback/explain/web actions and re-sync after web rollback
- [ ] 13. Parse mise.toml top-level keys and warn on unparsed config
- [ ] 14. Validate --root/--port and improve explain/check error messages
