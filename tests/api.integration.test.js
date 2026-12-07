import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createApp } from '../src/server.js';

test('End-to-end API, SQLite persistence, blast radius, triage, diff, notes, and security guards', async () => {
  const app = createApp({
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    logLevel: 'error'
  });

  const addr = await app.start();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Health check & seeded sample workspaces
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.workspaces, 2);

    const wsRes = await fetch(`${baseUrl}/api/workspaces`);
    const { workspaces } = await wsRes.json();
    const sentinel = workspaces.find((w) => w.name.includes('Sentinel'));
    assert.ok(sentinel);
    assert.ok(sentinel.latest_snapshot_id > 0);

    // 2. Snapshot detail includes Tarjan SCC cycle & SAST findings
    const snapRes = await fetch(`${baseUrl}/api/snapshots/${sentinel.latest_snapshot_id}`);
    assert.equal(snapRes.status, 200);
    const detail1 = await snapRes.json();
    assert.equal(detail1.cycles.length, 1);
    assert.ok(detail1.findings.length >= 3);

    // 3. Blast radius calculation
    const blastRes = await fetch(
      `${baseUrl}/api/snapshots/${sentinel.latest_snapshot_id}/blast-radius?module=${encodeURIComponent('src/telemetry/auditLog.js')}`
    );
    assert.equal(blastRes.status, 200);
    const blast = await blastRes.json();
    assert.ok(blast.impactedCount >= 4);

    // 4. Live source file inspection + path traversal guard
    const fileRes = await fetch(
      `${baseUrl}/api/snapshots/${sentinel.latest_snapshot_id}/file?path=${encodeURIComponent('src/index.js')}`
    );
    assert.equal(fileRes.status, 200);
    const fileJson = await fileRes.json();
    assert.ok(fileJson.lines.some((l) => l.includes('bootstrapGateway')));

    const traversalRes = await fetch(
      `${baseUrl}/api/snapshots/${sentinel.latest_snapshot_id}/file?path=${encodeURIComponent('../../package.json')}`
    );
    assert.equal(traversalRes.status, 403);

    // 5. Triage finding and verify carry-forward on re-scan + diff
    const targetFinding = detail1.findings[0];
    const patchRes = await fetch(`${baseUrl}/api/findings/${targetFinding.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'acknowledged' })
    });
    assert.equal(patchRes.status, 200);

    const rescanRes = await fetch(`${baseUrl}/api/workspaces/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rootPath: path.resolve('./samples/sentinel-payments'),
        name: sentinel.name,
        label: 'Second Snapshot'
      })
    });
    assert.equal(rescanRes.status, 201);
    const detail2 = await rescanRes.json();

    const carriedFinding = detail2.findings.find((f) => f.fingerprint === targetFinding.fingerprint);
    assert.equal(carriedFinding.status, 'acknowledged');

    // 6. Snapshot diff
    const diffRes = await fetch(
      `${baseUrl}/api/snapshots/diff?base=${detail1.snapshot.id}&target=${detail2.snapshot.id}`
    );
    assert.equal(diffRes.status, 200);
    const diff = await diffRes.json();
    assert.equal(diff.deltas.fileCount, 0);

    // 7. Module notes CRUD
    const noteRes = await fetch(`${baseUrl}/api/workspaces/${sentinel.id}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        relPath: 'src/core/riskEngine.js',
        tag: 'refactor',
        note: 'Break cycle with ledger via domain event queue.'
      })
    });
    assert.equal(noteRes.status, 201);
    const { note } = await noteRes.json();

    const delNoteRes = await fetch(`${baseUrl}/api/notes/${note.id}`, { method: 'DELETE' });
    assert.equal(delNoteRes.status, 200);

    // 8. Export Markdown dossier
    const mdRes = await fetch(`${baseUrl}/api/snapshots/${detail2.snapshot.id}/export?format=md`);
    assert.equal(mdRes.status, 200);
    const mdText = await mdRes.text();
    assert.ok(mdText.includes('# Strata Architecture Report'));
    assert.ok(mdText.includes('Circular Dependency Clusters'));
  } finally {
    await app.close();
  }
});
