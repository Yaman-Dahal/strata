/**
 * Repository encapsulating all parameterized SQLite queries and transactions.
 */
export function createRepository(db) {
  function withTransaction(fn) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failure when already rolled back
      }
      throw err;
    }
  }

  function listWorkspaces() {
    const rows = db.prepare(`
      SELECT
        w.*,
        (SELECT COUNT(*) FROM snapshots s WHERE s.workspace_id = w.id) AS snapshot_count,
        (SELECT s.id FROM snapshots s WHERE s.workspace_id = w.id ORDER BY s.id DESC LIMIT 1) AS latest_snapshot_id,
        (SELECT s.health_score FROM snapshots s WHERE s.workspace_id = w.id ORDER BY s.id DESC LIMIT 1) AS latest_health_score,
        (SELECT s.file_count FROM snapshots s WHERE s.workspace_id = w.id ORDER BY s.id DESC LIMIT 1) AS latest_file_count,
        (SELECT s.finding_count FROM snapshots s WHERE s.workspace_id = w.id ORDER BY s.id DESC LIMIT 1) AS latest_finding_count
      FROM workspaces w
      ORDER BY w.is_sample ASC, COALESCE(w.last_scanned_at, w.created_at) DESC, w.id DESC
    `).all();
    return rows;
  }

  function getWorkspaceById(id) {
    return db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) ?? null;
  }

  function getWorkspaceByRoot(rootPath) {
    return db.prepare('SELECT * FROM workspaces WHERE root_path = ?').get(rootPath) ?? null;
  }

  function upsertWorkspace({ name, rootPath, description = '', isSample = false }) {
    const existing = getWorkspaceByRoot(rootPath);
    if (existing) {
      db.prepare(`
        UPDATE workspaces
        SET name = COALESCE(?, name),
            description = CASE WHEN ? != '' THEN ? ELSE description END
        WHERE id = ?
      `).run(name || existing.name, description, description, existing.id);
      return getWorkspaceById(existing.id);
    }

    const info = db.prepare(`
      INSERT INTO workspaces (name, root_path, description, is_sample)
      VALUES (?, ?, ?, ?)
    `).run(name, rootPath, description, isSample ? 1 : 0);
    return getWorkspaceById(Number(info.lastInsertRowid));
  }

  function deleteWorkspace(id) {
    const info = db.prepare('DELETE FROM workspaces WHERE id = ?').run(id);
    return info.changes > 0;
  }

  function saveSnapshot(workspaceId, analysis) {
    return withTransaction(() => {
      // Carry forward prior triage decisions by finding fingerprint for this workspace
      const priorStatuses = new Map();
      const prevRows = db.prepare(`
        SELECT fingerprint, status
        FROM findings
        WHERE workspace_id = ? AND status != 'open'
        ORDER BY id DESC
      `).all(workspaceId);
      for (const row of prevRows) {
        if (!priorStatuses.has(row.fingerprint)) {
          priorStatuses.set(row.fingerprint, row.status);
        }
      }

      const snapInfo = db.prepare(`
        INSERT INTO snapshots (
          workspace_id, label, file_count, edge_count, total_loc,
          avg_complexity, cycle_count, finding_count, health_score, duration_ms, languages_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        workspaceId,
        analysis.label,
        analysis.summary.fileCount,
        analysis.summary.edgeCount,
        analysis.summary.totalLoc,
        analysis.summary.avgComplexity,
        analysis.summary.cycleCount,
        analysis.summary.findingCount,
        analysis.summary.healthScore,
        analysis.summary.durationMs,
        JSON.stringify(analysis.summary.languages)
      );

      const snapshotId = Number(snapInfo.lastInsertRowid);
      const moduleIdByRelPath = new Map();

      const insertModule = db.prepare(`
        INSERT INTO modules (
          snapshot_id, rel_path, name, extension, language, directory,
          loc, sloc, complexity, max_nesting, function_count,
          afferent_coupling, efferent_coupling, instability, gravity_score,
          in_cycle, cycle_id, symbols_json, snippet_preview
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const mod of analysis.modules) {
        const res = insertModule.run(
          snapshotId,
          mod.relPath,
          mod.name,
          mod.extension,
          mod.language,
          mod.directory,
          mod.loc,
          mod.sloc,
          mod.complexity,
          mod.maxNesting,
          mod.functionCount,
          mod.afferentCoupling,
          mod.efferentCoupling,
          mod.instability,
          mod.gravityScore,
          mod.inCycle ? 1 : 0,
          mod.cycleId ?? null,
          JSON.stringify(mod.symbols),
          mod.snippetPreview
        );
        moduleIdByRelPath.set(mod.relPath, Number(res.lastInsertRowid));
      }

      const insertDep = db.prepare(`
        INSERT INTO dependencies (
          snapshot_id, source_module_id, target_module_id, target_raw,
          kind, is_external, is_cyclic, line_number
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const edge of analysis.edges) {
        const srcId = moduleIdByRelPath.get(edge.sourceRelPath);
        if (!srcId) continue;
        const tgtId = edge.targetRelPath ? (moduleIdByRelPath.get(edge.targetRelPath) ?? null) : null;
        insertDep.run(
          snapshotId,
          srcId,
          tgtId,
          edge.targetRaw,
          edge.kind,
          edge.isExternal ? 1 : 0,
          edge.isCyclic ? 1 : 0,
          edge.lineNumber
        );
      }

      const insertCycle = db.prepare(`
        INSERT INTO cycles (snapshot_id, cycle_index, node_count, members_json)
        VALUES (?, ?, ?, ?)
      `);
      for (const cycle of analysis.cycles) {
        insertCycle.run(snapshotId, cycle.cycleIndex, cycle.members.length, JSON.stringify(cycle.members));
      }

      const insertFinding = db.prepare(`
        INSERT INTO findings (
          snapshot_id, workspace_id, module_id, rel_path, rule_id, severity,
          category, title, description, line_number, code_excerpt, status, fingerprint
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const f of analysis.findings) {
        const moduleId = moduleIdByRelPath.get(f.relPath) ?? null;
        const status = priorStatuses.get(f.fingerprint) ?? 'open';
        insertFinding.run(
          snapshotId,
          workspaceId,
          moduleId,
          f.relPath,
          f.ruleId,
          f.severity,
          f.category,
          f.title,
          f.description,
          f.lineNumber,
          f.codeExcerpt,
          status,
          f.fingerprint
        );
      }

      db.prepare(`
        UPDATE workspaces
        SET last_scanned_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `).run(workspaceId);

      return getSnapshotDetail(snapshotId);
    });
  }

  function listSnapshots(workspaceId) {
    return db.prepare(`
      SELECT * FROM snapshots
      WHERE workspace_id = ?
      ORDER BY id DESC
    `).all(workspaceId).map((row) => ({
      ...row,
      languages: JSON.parse(row.languages_json || '{}')
    }));
  }

  function getSnapshotMeta(snapshotId) {
    const row = db.prepare('SELECT * FROM snapshots WHERE id = ?').get(snapshotId);
    if (!row) return null;
    return {
      ...row,
      languages: JSON.parse(row.languages_json || '{}')
    };
  }

  function getSnapshotDetail(snapshotId) {
    const snapshot = getSnapshotMeta(snapshotId);
    if (!snapshot) return null;

    const workspace = getWorkspaceById(snapshot.workspace_id);
    const modules = db.prepare(`
      SELECT * FROM modules WHERE snapshot_id = ? ORDER BY gravity_score DESC, complexity DESC, rel_path ASC
    `).all(snapshotId).map((m) => ({
      id: m.id,
      snapshotId: m.snapshot_id,
      relPath: m.rel_path,
      name: m.name,
      extension: m.extension,
      language: m.language,
      directory: m.directory,
      loc: m.loc,
      sloc: m.sloc,
      complexity: m.complexity,
      maxNesting: m.max_nesting,
      functionCount: m.function_count,
      afferentCoupling: m.afferent_coupling,
      efferentCoupling: m.efferent_coupling,
      instability: m.instability,
      gravityScore: m.gravity_score,
      inCycle: Boolean(m.in_cycle),
      cycleId: m.cycle_id,
      symbols: JSON.parse(m.symbols_json || '[]'),
      snippetPreview: m.snippet_preview
    }));

    const dependencies = db.prepare(`
      SELECT
        d.*,
        src.rel_path AS source_rel_path,
        tgt.rel_path AS target_rel_path
      FROM dependencies d
      JOIN modules src ON src.id = d.source_module_id
      LEFT JOIN modules tgt ON tgt.id = d.target_module_id
      WHERE d.snapshot_id = ?
    `).all(snapshotId).map((d) => ({
      id: d.id,
      sourceModuleId: d.source_module_id,
      targetModuleId: d.target_module_id,
      sourceRelPath: d.source_rel_path,
      targetRelPath: d.target_rel_path,
      targetRaw: d.target_raw,
      kind: d.kind,
      isExternal: Boolean(d.is_external),
      isCyclic: Boolean(d.is_cyclic),
      lineNumber: d.line_number
    }));

    const cycles = db.prepare(`
      SELECT * FROM cycles WHERE snapshot_id = ? ORDER BY cycle_index ASC
    `).all(snapshotId).map((c) => ({
      id: c.id,
      cycleIndex: c.cycle_index,
      nodeCount: c.node_count,
      members: JSON.parse(c.members_json || '[]')
    }));

    const findings = db.prepare(`
      SELECT * FROM findings
      WHERE snapshot_id = ?
      ORDER BY
        CASE severity WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
        rel_path ASC,
        line_number ASC
    `).all(snapshotId);

    const notes = db.prepare(`
      SELECT * FROM module_notes
      WHERE workspace_id = ?
      ORDER BY id DESC
    `).all(snapshot.workspace_id);

    return {
      workspace,
      snapshot,
      modules,
      dependencies,
      cycles,
      findings,
      notes
    };
  }

  function updateFindingStatus(findingId, status) {
    const info = db.prepare(`
      UPDATE findings
      SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(status, findingId);
    if (info.changes === 0) return null;
    return db.prepare('SELECT * FROM findings WHERE id = ?').get(findingId);
  }

  function addModuleNote(workspaceId, { relPath, tag = 'architecture', note }) {
    const info = db.prepare(`
      INSERT INTO module_notes (workspace_id, rel_path, tag, note)
      VALUES (?, ?, ?, ?)
    `).run(workspaceId, relPath, tag, note);
    return db.prepare('SELECT * FROM module_notes WHERE id = ?').get(Number(info.lastInsertRowid));
  }

  function deleteModuleNote(noteId) {
    const info = db.prepare('DELETE FROM module_notes WHERE id = ?').run(noteId);
    return info.changes > 0;
  }

  return {
    listWorkspaces,
    getWorkspaceById,
    getWorkspaceByRoot,
    upsertWorkspace,
    deleteWorkspace,
    saveSnapshot,
    listSnapshots,
    getSnapshotMeta,
    getSnapshotDetail,
    updateFindingStatus,
    addModuleNote,
    deleteModuleNote
  };
}
