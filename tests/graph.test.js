import test from 'node:test';
import assert from 'node:assert/strict';
import { buildArchitectureGraph, computeBlastRadius } from '../src/engine/graph.js';

function makeMod(relPath, imports = []) {
  return {
    relPath,
    name: relPath.split('/').pop(),
    extension: '.js',
    language: 'JavaScript',
    directory: 'src',
    loc: 50,
    sloc: 40,
    complexity: 3,
    maxNesting: 2,
    functionCount: 2,
    symbols: [],
    imports,
    snippetPreview: ''
  };
}

test('buildArchitectureGraph detects Tarjan SCC cycles and computes coupling', () => {
  const mods = [
    makeMod('src/a.js', [{ targetRaw: './b.js', kind: 'esm-import', lineNumber: 1 }]),
    makeMod('src/b.js', [{ targetRaw: './c.js', kind: 'esm-import', lineNumber: 1 }]),
    makeMod('src/c.js', [{ targetRaw: './a.js', kind: 'esm-import', lineNumber: 1 }]),
    makeMod('src/entry.js', [{ targetRaw: './a.js', kind: 'esm-import', lineNumber: 1 }]),
    makeMod('src/leaf.js', [])
  ];

  const graph = buildArchitectureGraph(mods);
  assert.equal(graph.cycles.length, 1);
  assert.deepEqual(graph.cycles[0].members, ['src/a.js', 'src/b.js', 'src/c.js']);

  const map = new Map(graph.modules.map((m) => [m.relPath, m]));
  assert.equal(map.get('src/a.js').inCycle, true);
  assert.equal(map.get('src/entry.js').inCycle, false);
  assert.equal(map.get('src/a.js').afferentCoupling, 2); // c.js and entry.js
  assert.equal(map.get('src/a.js').efferentCoupling, 1); // b.js
  assert.equal(map.get('src/leaf.js').gravityScore >= 0, true);
});

test('computeBlastRadius traces transitive downstream dependents by hop distance', () => {
  const mods = [
    makeMod('core/db.js', []),
    makeMod('services/user.js', [{ targetRaw: '../core/db.js', kind: 'esm-import', lineNumber: 1 }]),
    makeMod('api/auth.js', [{ targetRaw: '../services/user.js', kind: 'esm-import', lineNumber: 1 }]),
    makeMod('api/isolated.js', [])
  ];

  const graph = buildArchitectureGraph(mods);
  const blast = computeBlastRadius('core/db.js', graph.modules, graph.edges);

  assert.equal(blast.origin, 'core/db.js');
  assert.equal(blast.impactedCount, 2);
  assert.equal(blast.maxHop, 2);
  assert.deepEqual(
    blast.layers.map((l) => ({ path: l.relPath, hop: l.hop })),
    [
      { path: 'services/user.js', hop: 1 },
      { path: 'api/auth.js', hop: 2 }
    ]
  );
});
