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
