# Contributing to Strata

Thank you for helping improve **Strata**! This project maintains strict zero-dependency engineering standards, deterministic static analysis, and clean modular architecture.

## Development Setup

1. Ensure **Node.js `>= 22.5.0`** (recommended `v24+`) is installed.
2. Clone the repository and start the dev watcher:
   ```bash
   npm run dev
   ```
3. Run the automated test suite before and after your changes:
   ```bash
   npm test
   ```

## Engineering Guidelines

- **Zero External Dependencies:** Core functionality should rely exclusively on standard Node.js built-in modules (`node:http`, `node:sqlite`, `node:fs`, `node:crypto`, `node:test`) and standard browser APIs.
- **Security First:** Never introduce `eval`, unsafe `innerHTML` with untrusted data, or unvalidated filesystem paths. Always validate relative paths with `resolveWorkspaceFile()` or `isPathInside()`.
- **Database Integrity:** Use parameterized SQLite prepared statements inside `src/db/repository.js` and wrap multi-table writes in transactions.
- **Tests Required:** Every new parser rule, graph metric, API route, or validator must include corresponding unit or integration tests in `tests/`.

## Submitting a Pull Request

1. Create a descriptive feature branch (`feat/go-lexer` or `fix/cycle-layout`).
2. Verify `npm test` passes with zero failures or skipped assertions.
3. Update `README.md` or `CHANGELOG.md` if your change introduces user-facing capabilities.
4. Open a pull request explaining the problem solved and the architectural trade-offs made.
