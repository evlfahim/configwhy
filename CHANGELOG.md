# Changelog

## 0.1.0

Initial release.

- Unified registry of env vars, flags and tool settings (`.env`/`.env.*`, `mise.toml`, tool config files)
- Per-entry why note, owner, code/issue links, source file:line
- Searchable local web dashboard with filters (status/source/owner), rollback/history/explain buttons, JSON APIs
- One-click rollback to previous known-good value with local history log
- Drift detection with recorded-reason explanations
- CLI: `scan`, `check` (CI-friendly, `--ci`, `--format json`), `rollback`, `history`, `drift`, `explain`, `export`, `web`
- Markdown/JSON export for docs and PR review
- Input validation for `--root`/`--port`; ambiguous-match disambiguation for rollback/history/explain
