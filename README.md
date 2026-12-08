<div align="center">

# STRATA

**Local Codebase Topology, Blast-Radius Simulation & Static Security Intelligence Studio**

*See the hidden gravity, circular fault lines, and cascading blast radius inside any codebase — locally, offline, in under a second.*

[![Node.js](https://img.shields.io/badge/Node.js-22.5%2B_%2F_24-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/SQLite-Native_WAL-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero_External-38BDF8?style=flat-square)](#architecture)
[![License: MIT](https://img.shields.io/badge/License-MIT-818CF8?style=flat-square)](./LICENSE)
[![Tests](https://img.shields.io/badge/Tests-10%2F10_Passing-34D399?style=flat-square)](#verification--testing)

</div>


---


## GitHub Repository Tagline

> **Strata** — Zero-dependency local codebase topology engine, Tarjan SCC cycle detector, BFS blast-radius simulator, SAST & Shannon-entropy scanner, and SQLite architectural drift workbench.


---

## Why Strata?

Modern developer tools either upload your proprietary source code to cloud SaaS analyzers or drown you in noisy terminal tables. **Strata** turns your local machine into an interactive, precision-engineered architecture observatory:

- **100% Local & Free:** Runs entirely on Node.js (`v22.5+` / `v24`) with built-in `node:sqlite` — zero paid APIs, zero `node_modules` bloat, zero telemetry leaving your machine.
- **Real Graph Theory, Not Toy Graphs:** Computes **Tarjan's Strongly Connected Components (SCC)** to isolate circular dependency clusters, **PageRank Architectural Gravity** to identify high-centrality core modules, **Afferent/Efferent Coupling (`Ca`/`Ce`) & Instability (`I`)**, and **BFS Transitive Blast Radius** across downstream callers.
- **Comment- & String-Aware Lexer:** Strips comments and string literal interiors before extracting dependencies and McCabe cyclomatic complexity across **JavaScript, TypeScript, PHP, Python, CSS, and HTML**.
- **Deterministic SAST & Secret Entropy Engine:** Flags hardcoded provider tokens, high-entropy credential assignments (Shannon entropy), `eval`/shell command sinks, DOM XSS (`innerHTML`/`dangerouslySetInnerHTML`), weak hashes, and SQL string interpolation — with persistent SQLite triage (`open` / `acknowledged` / `resolved`) that carries forward across re-scans.

---

## Key Features

| Module | Capabilities |
| :--- | :--- |
| **Interactive Topology Canvas** | 60fps HTML5 Canvas2D renderer with **Force Physics**, **Layered Hierarchy**, and **Radial Gravity** layouts; pan/zoom, node dragging, cycle halos, hover spotlighting, and live **SVG export**. |
| **Blast-Radius Simulator** | Click any module to trigger a server-computed BFS shockwave across transitive dependents, showing hop-by-hop ripple animations, reach percentage, and impacted LOC. |
| **Hotspot Treemap** | Proportional area tiles sized by **LOC**, **Cyclomatic Complexity**, or **Architectural Gravity**, shaded by risk and cycle membership. |
| **Dependency Structure Matrix (DSM)** | Caller × Target coupling matrix highlighting mutual/cyclic violations in crimson for instant architectural auditing. |
| **Security & Entropy Workbench** | Filterable SAST & credential triage console persisted in SQLite by finding fingerprint, with one-click jump to exact highlighted source lines. |
| **Snapshot Drift Diff** | Capture point-in-time SQLite snapshots (`Re-scan`) and compare any two snapshots to inspect health deltas, complexity creep, added/removed edges, and resolved alerts. |
| **Module Inspector & Notes** | Live disk source viewer (guarded against path traversal), extracted functions/classes, incoming/outgoing links, and persistent SQLite architectural notes. |
| **Raycast-Style Command Palette** | Press `Ctrl+K` (or `⌘K`) anywhere to jump directly to any module, symbol, security finding, view, or export action. |
| **Live SSE Telemetry** | Real-time Server-Sent Events (`/api/events`) progress stream during directory crawls and deep static analysis. |

---

## Architecture

```mermaid
flowchart LR
    UI["Precision Dark Studio UI<br/>(Canvas2D, Treemap, DSM, Cmd+K)"] <-- "REST JSON + SSE" --> HTTP["Node.js HTTP Server<br/>(CSP, Path & Input Guards)"]
    HTTP --> Crawler["Safe Directory Crawler<br/>(Symlink & Size Guarded)"]
    Crawler --> Lexer["Multi-Language Lexer<br/>(JS/TS, PHP, Python, CSS, HTML)"]
    Lexer --> SAST["SAST & Shannon Entropy<br/>(Secrets, SQLi, XSS, Cmd)"]
    Lexer --> Graph["Graph Intelligence Engine<br/>(Tarjan SCC, PageRank, BFS Blast)"]
    Graph --> Repo["SQLite Repository (WAL)<br/>(Workspaces, Snapshots, Triage, Notes)"]
    SAST --> Repo
    HTTP --> Diff["Snapshot Drift & Exporter<br/>(Diff, Markdown, JSON, SVG)"]
    Repo --> Diff
```

### Project Layout

```text
strata/
├── .env.example                 # Environment configuration template
├── .gitignore                   # Excludes runtime SQLite DBs, .env, logs
├── CHANGELOG.md                 # Release notes
├── CONTRIBUTING.md              # Contribution guidelines
├── LICENSE                      # MIT License
├── package.json                 # Node.js ESM scripts & engine spec
├── samples/                     # Bundled multi-language demo architectures
│   ├── sentinel-payments/       # JS/Node microservice sample (cycles & SAST demos)
│   └── nexus-php-core/          # Modular PHP billing & auth sample
├── src/
│   ├── config.js                # Bounded env config & .env loader
│   ├── server.js                # HTTP router, SSE telemetry, static server & seeder
│   ├── db/
│   │   ├── database.js          # node:sqlite WAL connection & relational schema
│   │   └── repository.js        # Prepared statements & transactional persistence
│   ├── engine/
│   │   ├── scanner.js           # Safe directory walker & scan orchestrator
│   │   ├── lexer.js             # Comment/string-aware tokenizer & AST-lite extractor
│   │   ├── metrics.js           # Shannon entropy & health score computation
│   │   ├── security.js          # Static SAST rules & secret entropy scanner
│   │   ├── graph.js             # Tarjan SCC, PageRank gravity & BFS blast radius
│   │   ├── diff.js              # Snapshot-to-snapshot architectural drift engine
│   │   └── exporter.js          # Markdown architecture dossier generator
│   └── utils/
│       ├── logger.js            # Structured console logger
│       └── validation.js        # Path traversal guards & strict request validation
├── public/
│   ├── index.html               # Studio workspace shell
│   ├── styles/strata.css        # Linear/Vercel/Nothing-inspired dark design system
│   └── js/                      # Modular ES frontend (Canvas2D, Treemap, DSM, Inspector)
└── tests/                       # Node native test runner suite (unit + security + E2E API)
```

---

## Installation & Quick Start

### Prerequisites
- **Node.js `v22.5.0+`** (tested on **Node.js `v24.20.0`** — uses built-in `node:sqlite` and `node:test`, requiring zero external npm packages).

### Run Locally

```bash
# 1. Clone the repository
git clone https://github.com/your-username/strata.git
cd strata

# 2. Optional: configure environment variables
cp .env.example .env

# 3. Start Strata Intelligence Studio
npm start
```

Open **`http://127.0.0.1:4310`** in your browser.

On first launch, Strata automatically seeds and analyzes two realistic sample workspaces (**Sentinel Payments Engine** and **Nexus PHP Core**) so you can explore the Topology Graph, Blast-Radius Simulator, Tarjan SCC Cycles, Security Triage, and Snapshot Drift immediately — or click **Scan Directory** to analyze any repository on your machine.

---

## Screenshots & Interactive Walkthrough

> When running locally at `http://127.0.0.1:4310`, capture screenshots of these primary workflows for your GitHub repository showcase:

1. **Topology Graph + Blast-Radius Shockwave** — Open *Sentinel Payments Engine*, enable **Blast Radius Mode**, and click `auditLog.js` to watch animated directional failure ripples propagate across callers.
2. **Circular Cluster Spotlight** — Click `Cluster #1 (3 nodes)` in the left rail to isolate the `ledger.js ⇄ settlement.js ⇄ riskEngine.js` Tarjan SCC cycle.
3. **Security & Secret Triage + Live Source Jump** — Switch to **Security Triage**, click `env.js:2 — Inspect source` or `merchantRepo.js:5`, and inspect the highlighted line directly in the right-hand Source viewer.
4. **Hotspot Treemap & Dependency Structure Matrix** — Toggle between proportional complexity tiles and the Caller × Target DSM grid.
5. **Snapshot Drift Diff** — Click **Re-scan** in the top bar, switch to **Snapshot Drift**, and click **Compare** to audit architectural deltas stored in SQLite.

---

## Verification & Testing

Run the full unit, security, and end-to-end HTTP/SQLite integration test suite:

```bash
npm test
```

Verified coverage includes:
- Comment/string-aware lexical sanitization and JS/TS/PHP/Python dependency extraction
- Tarjan SCC circular dependency detection, coupling (`Ca`/`Ce`), and PageRank gravity
- Transitive BFS blast-radius hop calculation
- Shannon entropy and SAST detection (secrets, SQLi, XSS) with placeholder filtering
- Path traversal prevention (`../`, null bytes, system roots, `STRATA_ALLOWED_ROOTS` allowlist)
- Full HTTP + SQLite persistence + triage carry-forward + diff + Markdown export integration test

---

## Roadmap

- [ ] Tree-sitter / WASM optional deep AST plugin for Go, Rust, and Java
- [ ] Git commit history auto-batcher to generate animated architecture timelines across commits
- [ ] SARIF v2.1.0 security export for GitHub Code Scanning CI integration
- [ ] Custom user-defined YAML/JSON SAST rule packs per workspace
- [ ] CLI headless mode (`npx strata check --max-cycles 0 --min-health 80`) for CI gates

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request.

## License

Released under the [MIT License](./LICENSE).
