import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.js';
import { createLogger } from './utils/logger.js';
import { openDatabase } from './db/database.js';
import { createRepository } from './db/repository.js';
import { scanDirectory } from './engine/scanner.js';
import { computeBlastRadius } from './engine/graph.js';
import { compareSnapshots } from './engine/diff.js';
import { exportSnapshotMarkdown } from './engine/exporter.js';
import {
  ValidationError,
  isPathInside,
  parseJsonBody,
  resolveWorkspaceFile,
  validateFindingStatus,
  validatePositiveInt,
  validateScanDirectory,
  validateStringField
} from './utils/validation.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self';"
  );
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function sendText(res, statusCode, text, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(text),
    ...extraHeaders
  });
  res.end(text);
}

export async function seedSampleWorkspaces(repo, config, logger) {
  const existing = repo.listWorkspaces();
  if (existing.length > 0) return;

  const samples = [
    {
      name: 'Sentinel Payments Engine',
      dir: path.join(config.samplesDir, 'sentinel-payments'),
      description: 'Event-driven payment gateway with intentional circular risk-ledger cluster & SAST hotspots.',
      label: 'Initial Baseline'
    },
    {
      name: 'Nexus PHP Core',
      dir: path.join(config.samplesDir, 'nexus-php-core'),
      description: 'Modular PHP billing & session architecture demonstrating include topology & SQLi detection.',
      label: 'Initial Baseline'
    }
  ];

  for (const sample of samples) {
    try {
      const stat = await fs.stat(sample.dir);
      if (!stat.isDirectory()) continue;
      const workspace = repo.upsertWorkspace({
        name: sample.name,
        rootPath: path.resolve(sample.dir),
        description: sample.description,
        isSample: true
      });
      const analysis = await scanDirectory(sample.dir, {
        label: sample.label,
        maxFiles: config.maxFiles,
        maxFileSizeBytes: config.maxFileSizeBytes
      });
      repo.saveSnapshot(workspace.id, analysis);
      logger.info('Seeded sample workspace', { name: sample.name, files: analysis.summary.fileCount });
    } catch (err) {
      logger.warn('Failed to seed sample workspace', { name: sample.name, error: err.message });
    }
  }
}

export function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  const logger = createLogger(config.logLevel);
  const db = openDatabase(config.dbPath);
  const repo = createRepository(db);
  const sseClients = new Set();

  function broadcastSse(eventName, payload) {
    const packet = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(packet);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  async function handleApi(req, res, url) {
    const pathname = url.pathname;
    const method = req.method || 'GET';

    // GET /api/health
    if (method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        status: 'ok',
        service: 'strata-intelligence',
        version: '1.0.0',
        uptimeSec: Math.round(process.uptime()),
        workspaces: repo.listWorkspaces().length
      });
    }

    // GET /api/events (SSE stream for live scan progress)
    if (method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive'
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    // GET /api/workspaces
    if (method === 'GET' && pathname === '/api/workspaces') {
      return sendJson(res, 200, { workspaces: repo.listWorkspaces() });
    }

    // POST /api/workspaces/scan
    if (method === 'POST' && pathname === '/api/workspaces/scan') {
      const body = await parseJsonBody(req);
      const resolvedRoot = validateScanDirectory(body.rootPath, config.allowedRoots);
      const defaultName = path.basename(resolvedRoot) || 'Workspace';
      const name = validateStringField(body.name ?? defaultName, 'name', { max: 80 });
      const description = validateStringField(body.description ?? '', 'description', {
        min: 0,
        max: 240,
        required: false
      }) || '';
      const label = validateStringField(body.label ?? '', 'label', {
        min: 0,
        max: 80,
        required: false
      }) || `Snapshot ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;

      const workspace = repo.upsertWorkspace({
        name,
        rootPath: resolvedRoot,
        description,
        isSample: false
      });

      broadcastSse('scan:progress', {
        workspaceId: workspace.id,
        phase: 'starting',
        message: `Scanning ${resolvedRoot}...`
      });

      const analysis = await scanDirectory(resolvedRoot, {
        label,
        maxFiles: config.maxFiles,
        maxFileSizeBytes: config.maxFileSizeBytes,
        onProgress: (progress) => {
          broadcastSse('scan:progress', { workspaceId: workspace.id, ...progress });
        }
      });

      const detail = repo.saveSnapshot(workspace.id, analysis);
      broadcastSse('scan:complete', {
        workspaceId: workspace.id,
        snapshotId: detail.snapshot.id,
        summary: analysis.summary
      });

      return sendJson(res, 201, detail);
    }

    // DELETE /api/workspaces/:id
    let match = pathname.match(/^\/api\/workspaces\/(\d+)$/);
    if (method === 'DELETE' && match) {
      const id = validatePositiveInt(match[1], 'workspaceId');
      const deleted = repo.deleteWorkspace(id);
      if (!deleted) {
        return sendJson(res, 404, { error: 'Workspace not found.' });
      }
      return sendJson(res, 200, { deleted: true, id });
    }

    // GET /api/workspaces/:id/snapshots
    match = pathname.match(/^\/api\/workspaces\/(\d+)\/snapshots$/);
    if (method === 'GET' && match) {
      const id = validatePositiveInt(match[1], 'workspaceId');
      const workspace = repo.getWorkspaceById(id);
      if (!workspace) return sendJson(res, 404, { error: 'Workspace not found.' });
      return sendJson(res, 200, { workspace, snapshots: repo.listSnapshots(id) });
    }

    // POST /api/workspaces/:id/notes
    match = pathname.match(/^\/api\/workspaces\/(\d+)\/notes$/);
    if (method === 'POST' && match) {
      const workspaceId = validatePositiveInt(match[1], 'workspaceId');
      const workspace = repo.getWorkspaceById(workspaceId);
      if (!workspace) return sendJson(res, 404, { error: 'Workspace not found.' });

      const body = await parseJsonBody(req);
      const relPath = validateStringField(body.relPath, 'relPath', { max: 300 });
      const tag = validateStringField(body.tag ?? 'architecture', 'tag', { max: 32 }) || 'architecture';
      const note = validateStringField(body.note, 'note', { max: 1000 });

      const created = repo.addModuleNote(workspaceId, { relPath, tag, note });
      return sendJson(res, 201, { note: created });
    }

    // DELETE /api/notes/:id
    match = pathname.match(/^\/api\/notes\/(\d+)$/);
    if (method === 'DELETE' && match) {
      const noteId = validatePositiveInt(match[1], 'noteId');
      const deleted = repo.deleteModuleNote(noteId);
      if (!deleted) return sendJson(res, 404, { error: 'Note not found.' });
      return sendJson(res, 200, { deleted: true, id: noteId });
    }

    // GET /api/snapshots/diff?base=1&target=2
    if (method === 'GET' && pathname === '/api/snapshots/diff') {
      const baseId = validatePositiveInt(url.searchParams.get('base'), 'base');
      const targetId = validatePositiveInt(url.searchParams.get('target'), 'target');
      const baseDetail = repo.getSnapshotDetail(baseId);
      const targetDetail = repo.getSnapshotDetail(targetId);
      if (!baseDetail || !targetDetail) {
        return sendJson(res, 404, { error: 'One or both snapshots were not found.' });
      }
      if (baseDetail.workspace.id !== targetDetail.workspace.id) {
        throw new ValidationError('Snapshots must belong to the same workspace.');
      }
      return sendJson(res, 200, compareSnapshots(baseDetail, targetDetail));
    }

    // GET /api/snapshots/:id
    match = pathname.match(/^\/api\/snapshots\/(\d+)$/);
    if (method === 'GET' && match) {
      const snapshotId = validatePositiveInt(match[1], 'snapshotId');
      const detail = repo.getSnapshotDetail(snapshotId);
      if (!detail) return sendJson(res, 404, { error: 'Snapshot not found.' });
      return sendJson(res, 200, detail);
    }

    // GET /api/snapshots/:id/blast-radius?module=...
    match = pathname.match(/^\/api\/snapshots\/(\d+)\/blast-radius$/);
    if (method === 'GET' && match) {
      const snapshotId = validatePositiveInt(match[1], 'snapshotId');
      const modulePath = validateStringField(url.searchParams.get('module'), 'module', { max: 400 });
      const detail = repo.getSnapshotDetail(snapshotId);
      if (!detail) return sendJson(res, 404, { error: 'Snapshot not found.' });
      const result = computeBlastRadius(modulePath, detail.modules, detail.dependencies);
      if (!result) return sendJson(res, 404, { error: 'Module not found in snapshot.' });
      return sendJson(res, 200, result);
    }

    // GET /api/snapshots/:id/file?path=...
    match = pathname.match(/^\/api\/snapshots\/(\d+)\/file$/);
    if (method === 'GET' && match) {
      const snapshotId = validatePositiveInt(match[1], 'snapshotId');
      const relPath = validateStringField(url.searchParams.get('path'), 'path', { max: 400 });
      const detail = repo.getSnapshotDetail(snapshotId);
      if (!detail) return sendJson(res, 404, { error: 'Snapshot not found.' });

      const resolvedFile = resolveWorkspaceFile(detail.workspace.root_path, relPath);
      let content;
      try {
        const stat = await fs.stat(resolvedFile);
        if (!stat.isFile() || stat.size > config.maxFileSizeBytes) {
          return sendJson(res, 404, { error: 'Source file unavailable or exceeds inspection limit.' });
        }
        content = await fs.readFile(resolvedFile, 'utf8');
      } catch {
        return sendJson(res, 404, { error: 'Source file no longer exists on disk.' });
      }

      return sendJson(res, 200, {
        relPath,
        lines: content.split(/\r?\n/).slice(0, 600)
      });
    }

    // GET /api/snapshots/:id/export?format=md|json
    match = pathname.match(/^\/api\/snapshots\/(\d+)\/export$/);
    if (method === 'GET' && match) {
      const snapshotId = validatePositiveInt(match[1], 'snapshotId');
      const format = (url.searchParams.get('format') || 'md').toLowerCase();
      const detail = repo.getSnapshotDetail(snapshotId);
      if (!detail) return sendJson(res, 404, { error: 'Snapshot not found.' });

      const safeSlug = detail.workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (format === 'json') {
        const payload = JSON.stringify(detail, null, 2);
        return sendText(res, 200, payload, 'application/json; charset=utf-8', {
          'Content-Disposition': `attachment; filename="${safeSlug}-snapshot-${snapshotId}.json"`
        });
      }

      const markdown = exportSnapshotMarkdown(detail);
      return sendText(res, 200, markdown, 'text/markdown; charset=utf-8', {
        'Content-Disposition': `attachment; filename="${safeSlug}-report-${snapshotId}.md"`
      });
    }

    // PATCH /api/findings/:id
    match = pathname.match(/^\/api\/findings\/(\d+)$/);
    if (method === 'PATCH' && match) {
      const findingId = validatePositiveInt(match[1], 'findingId');
      const body = await parseJsonBody(req);
      const status = validateFindingStatus(body.status);
      const updated = repo.updateFindingStatus(findingId, status);
      if (!updated) return sendJson(res, 404, { error: 'Finding not found.' });
      return sendJson(res, 200, { finding: updated });
    }

    return sendJson(res, 404, { error: `Unknown API route: ${method} ${pathname}` });
  }

  async function handleStatic(req, res, url) {
    const reqPath = url.pathname === '/' ? '/index.html' : url.pathname;
    const cleanRel = decodeURIComponent(reqPath).replace(/^\/+/, '');
    const targetPath = path.resolve(config.publicDir, cleanRel);

    if (!isPathInside(config.publicDir, targetPath)) {
      return sendText(res, 403, 'Forbidden');
    }

    try {
      const stat = await fs.stat(targetPath);
      if (!stat.isFile()) {
        return sendText(res, 404, 'Not found');
      }
      const ext = path.extname(targetPath).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const content = await fs.readFile(targetPath);
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': content.length,
        'Cache-Control': 'no-cache'
      });
      res.end(content);
    } catch {
      return sendText(res, 404, 'Not found');
    }
  }

  const server = http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);

    try {
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        await handleStatic(req, res, url);
      }
    } catch (err) {
      if (err instanceof ValidationError) {
        return sendJson(res, err.statusCode, { error: err.message });
      }
      logger.error('Unhandled request error', { path: url.pathname, error: err.message });
      if (!res.headersSent) {
        return sendJson(res, 500, { error: 'Internal server error.' });
      }
    }
  });

  async function start() {
    await seedSampleWorkspaces(repo, config, logger);
    await new Promise((resolve) => {
      server.listen(config.port, config.host, resolve);
    });
    const addr = server.address();
    logger.info(`Strata Intelligence Studio listening at http://${config.host}:${addr.port}`);
    return addr;
  }

  async function close() {
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }

  return { config, db, repo, server, start, close };
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isEntrypoint) {
  const app = createApp();
  app.start().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}
