import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS workspaces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  root_path TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_scanned_at TEXT
);

CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  file_count INTEGER NOT NULL DEFAULT 0,
  edge_count INTEGER NOT NULL DEFAULT 0,
  total_loc INTEGER NOT NULL DEFAULT 0,
  avg_complexity REAL NOT NULL DEFAULT 0,
  cycle_count INTEGER NOT NULL DEFAULT 0,
  finding_count INTEGER NOT NULL DEFAULT 0,
  health_score INTEGER NOT NULL DEFAULT 100,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  languages_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS modules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
  rel_path TEXT NOT NULL,
  name TEXT NOT NULL,
  extension TEXT NOT NULL,
  language TEXT NOT NULL,
  directory TEXT NOT NULL,
  loc INTEGER NOT NULL DEFAULT 0,
  sloc INTEGER NOT NULL DEFAULT 0,
  complexity INTEGER NOT NULL DEFAULT 1,
  max_nesting INTEGER NOT NULL DEFAULT 0,
  function_count INTEGER NOT NULL DEFAULT 0,
  afferent_coupling INTEGER NOT NULL DEFAULT 0,
  efferent_coupling INTEGER NOT NULL DEFAULT 0,
  instability REAL NOT NULL DEFAULT 0,
  gravity_score REAL NOT NULL DEFAULT 0,
  in_cycle INTEGER NOT NULL DEFAULT 0,
  cycle_id INTEGER,
  symbols_json TEXT NOT NULL DEFAULT '[]',
  snippet_preview TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS dependencies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
  source_module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  target_module_id INTEGER REFERENCES modules(id) ON DELETE CASCADE,
  target_raw TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'import',
  is_external INTEGER NOT NULL DEFAULT 0,
  is_cyclic INTEGER NOT NULL DEFAULT 0,
  line_number INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS cycles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
  cycle_index INTEGER NOT NULL,
  node_count INTEGER NOT NULL,
  members_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS findings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  module_id INTEGER REFERENCES modules(id) ON DELETE CASCADE,
  rel_path TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  severity TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  line_number INTEGER NOT NULL DEFAULT 1,
  code_excerpt TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  fingerprint TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS module_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  rel_path TEXT NOT NULL,
  tag TEXT NOT NULL DEFAULT 'architecture',
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_snapshots_workspace ON snapshots(workspace_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_modules_snapshot ON modules(snapshot_id);
CREATE INDEX IF NOT EXISTS idx_modules_relpath ON modules(snapshot_id, rel_path);
CREATE INDEX IF NOT EXISTS idx_deps_snapshot ON dependencies(snapshot_id);
CREATE INDEX IF NOT EXISTS idx_findings_snapshot ON findings(snapshot_id);
CREATE INDEX IF NOT EXISTS idx_findings_fingerprint ON findings(workspace_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_notes_workspace ON module_notes(workspace_id, rel_path);
`;

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec(SCHEMA_SQL);
  return db;
}
