import fs from 'node:fs/promises';
import path from 'node:path';
import { analyzeModuleSource, SUPPORTED_EXTENSIONS } from './lexer.js';
import { scanModuleSecurity } from './security.js';
import { buildArchitectureGraph } from './graph.js';
import { computeHealthScore } from './metrics.js';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'vendor',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  'data',
  '.cache'
]);

/**
 * Recursively collects supported source files inside rootDir without following external symlinks.
 */
async function collectSourceFiles(rootDir, { maxFiles, maxFileSizeBytes, onProgress }) {
  const files = [];
  const queue = [rootDir];

  while (queue.length > 0 && files.length < maxFiles) {
    const currentDir = queue.shift();
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      continue;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (entry.isSymbolicLink()) continue;

      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
        queue.push(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(ext)) continue;

      try {
        const stat = await fs.stat(fullPath);
        if (stat.size > maxFileSizeBytes) continue;
        const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
        files.push({ fullPath, relPath, ext, size: stat.size });
      } catch {
        // Skip unreadable files
      }
    }

    if (onProgress && files.length % 15 === 0) {
      onProgress({ phase: 'discovering', discovered: files.length });
    }
  }

  return files;
}

/**
 * Executes a full multi-stage static scan of a directory and emits structured progress updates.
 */
export async function scanDirectory(rootDir, options = {}) {
  const startedAt = Date.now();
  const maxFiles = options.maxFiles ?? 2500;
  const maxFileSizeBytes = options.maxFileSizeBytes ?? 512 * 1024;
  const label = options.label || `Scan ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

  onProgress?.({ phase: 'discovering', discovered: 0, message: 'Walking source tree...' });
  const files = await collectSourceFiles(rootDir, { maxFiles, maxFileSizeBytes, onProgress });

  const parsedModules = [];
  const findings = [];
  const languages = {};

  for (let idx = 0; idx < files.length; idx += 1) {
    const file = files[idx];
    let rawSource;
    try {
      rawSource = await fs.readFile(file.fullPath, 'utf8');
    } catch {
      continue;
    }

    // Skip binary files containing null bytes
    if (rawSource.includes('\0')) continue;

    const analysis = analyzeModuleSource(file.relPath, rawSource);
    const modFindings = scanModuleSecurity(file.relPath, analysis.language, rawSource, analysis.sanitized);
    findings.push(...modFindings);

    languages[analysis.language] = (languages[analysis.language] ?? 0) + 1;

    const dir = path.posix.dirname(file.relPath);
    parsedModules.push({
      relPath: file.relPath,
      name: path.posix.basename(file.relPath),
      extension: file.ext,
      language: analysis.language,
      directory: dir === '.' ? 'root' : dir,
      loc: analysis.loc,
      sloc: analysis.sloc,
      complexity: analysis.complexity,
      maxNesting: analysis.maxNesting,
      functionCount: analysis.functionCount,
      symbols: analysis.symbols,
      imports: analysis.imports,
      snippetPreview: analysis.snippetPreview
    });

    if (onProgress && (idx % 10 === 0 || idx === files.length - 1)) {
      onProgress({
        phase: 'analyzing',
        processed: idx + 1,
        total: files.length,
        currentFile: file.relPath
      });
    }
  }

  onProgress?.({ phase: 'graphing', message: 'Resolving topology, Tarjan SCC cycles & PageRank gravity...' });
  const graph = buildArchitectureGraph(parsedModules);

  const totalLoc = graph.modules.reduce((acc, m) => acc + m.loc, 0);
  const avgComplexity =
    graph.modules.length > 0
      ? Math.round((graph.modules.reduce((acc, m) => acc + m.complexity, 0) / graph.modules.length) * 100) / 100
      : 0;

  const healthScore = computeHealthScore({
    modules: graph.modules,
    cycles: graph.cycles,
    findings
  });

  const durationMs = Math.max(1, Date.now() - startedAt);
  const internalEdgeCount = graph.edges.filter((e) => !e.isExternal).length;

  return {
    label,
    summary: {
      fileCount: graph.modules.length,
      edgeCount: internalEdgeCount,
      totalEdgeCount: graph.edges.length,
      totalLoc,
      avgComplexity,
      cycleCount: graph.cycles.length,
      findingCount: findings.length,
      healthScore,
      durationMs,
      languages
    },
    modules: graph.modules,
    edges: graph.edges,
    cycles: graph.cycles,
    findings
  };
}
