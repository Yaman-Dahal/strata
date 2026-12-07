# Changelog

All notable changes to **Strata** are documented in this file.

## [1.0.0] — 2026-12-07

### Added
- **Multi-Language Static Analysis Engine** (`src/engine/lexer.js`, `src/engine/scanner.js`): Comment- and string-aware lexical tokenizer supporting JavaScript, TypeScript, PHP, Python, CSS, and HTML with McCabe cyclomatic complexity, nesting depth, and symbol extraction.
- **Graph Intelligence & Blast-Radius Engine** (`src/engine/graph.js`): Tarjan Strongly Connected Components (SCC) circular dependency detection, PageRank Architectural Gravity, `Ca`/`Ce`/Instability coupling metrics, and BFS transitive Blast-Radius simulation.
- **Static Security & Secret Entropy Scanner** (`src/engine/security.js`, `src/engine/metrics.js`): Deterministic SAST sink rules (command injection, SQL interpolation, DOM XSS, `eval`, weak crypto, disabled TLS verification) plus Shannon entropy secret detection.
- **SQLite Persistence & Drift Engine** (`src/db/database.js`, `src/db/repository.js`, `src/engine/diff.js`): WAL-mode relational store for workspaces, point-in-time snapshots, finding triage carry-forward, architectural notes, and snapshot-to-snapshot drift comparison.
- **Interactive Dark Engineering Studio UI** (`public/`): 60fps Canvas2D topology graph (Force, Layered, Radial Gravity, animated blast-radius shockwaves), Hotspot Treemap, Dependency Structure Matrix (DSM), Security Triage console, Snapshot Drift view, Module Inspector with live source & notes, and `Ctrl+K` Command Palette.
- **Exports & Live Telemetry**: Markdown architecture dossier (`.md`), JSON snapshot bundle (`.json`), vector topology diagram (`.svg`), and Server-Sent Events (`/api/events`) progress stream.
- **Automated Test Suite** (`tests/`): 10 unit, security, and end-to-end API/SQLite integration tests.
