import path from 'node:path';

const RESOLVE_EXTENSIONS = ['.js', '.mjs', '.ts', '.tsx', '.jsx', '.php', '.py', '.css', '.html', '.json'];

/**
 * Resolves a raw import/include specifier against the scanned module index.
 */
export function resolveDependencyTarget(sourceRelPath, targetRaw, kind, relPathSet) {
  const clean = targetRaw.split('?')[0].split('#')[0].trim();
  if (!clean) return null;

  // Python module import resolution (e.g. `from services.billing import ...` or `from .auth import ...`)
  if (kind === 'py-from' || kind === 'py-import') {
    const leadingDotsMatch = clean.match(/^(\.+)(.*)$/);
    if (leadingDotsMatch) {
      const dots = leadingDotsMatch[1].length;
      const rest = leadingDotsMatch[2].replace(/\./g, '/');
      let baseDir = path.posix.dirname(sourceRelPath);
      for (let d = 1; d < dots; d += 1) {
        baseDir = path.posix.dirname(baseDir);
      }
      const joined = baseDir === '.' ? rest : `${baseDir}/${rest}`.replace(/\/+/g, '/');
      const candidates = [`${joined}.py`, `${joined}/__init__.py`];
      for (const cand of candidates) {
        if (relPathSet.has(cand)) return cand;
      }
      return null;
    }

    const dotted = clean.replace(/\./g, '/');
    for (const cand of [`${dotted}.py`, `${dotted}/__init__.py`]) {
      if (relPathSet.has(cand)) return cand;
    }
    return null;
  }

  // PHP namespace `use App\Services\Auth;` -> try suffix matching against scanned PHP files
  if (kind === 'php-use') {
    const suffix = `${clean.replace(/^\/+/, '')}.php`.toLowerCase();
    for (const candidate of relPathSet) {
      if (candidate.toLowerCase().endsWith(suffix)) {
        return candidate;
      }
    }
    return null;
  }

  // Relative or root-relative paths
  if (!clean.startsWith('.') && !clean.startsWith('/')) {
    // Also check if a bare relative path exists directly inside the project (common in PHP `require 'config.php'`)
    const sourceDir = path.posix.dirname(sourceRelPath);
    const localCandidate = sourceDir === '.' ? clean : path.posix.normalize(`${sourceDir}/${clean}`);
    if (relPathSet.has(localCandidate)) return localCandidate;
    if (relPathSet.has(clean)) return clean;
    return null;
  }

  const sourceDir = path.posix.dirname(sourceRelPath);
  const normalized = clean.startsWith('/')
    ? clean.slice(1)
    : path.posix.normalize(sourceDir === '.' ? clean : `${sourceDir}/${clean}`);

  if (relPathSet.has(normalized)) return normalized;

  for (const ext of RESOLVE_EXTENSIONS) {
    if (relPathSet.has(`${normalized}${ext}`)) return `${normalized}${ext}`;
  }
  for (const ext of RESOLVE_EXTENSIONS) {
    if (relPathSet.has(`${normalized}/index${ext}`)) return `${normalized}/index${ext}`;
  }
  return null;
}

/**
 * Tarjan's Strongly Connected Components algorithm for cycle detection.
 * Returns cycles containing >= 2 nodes, plus self-loops if present.
 */
export function detectStronglyConnectedCycles(nodeKeys, adjacency) {
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const onStack = new Set();
  const stack = [];
  const cycles = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    const neighbors = adjacency.get(v) ?? [];
    for (const w of neighbors) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component = [];
      while (stack.length > 0) {
        const w = stack.pop();
        onStack.delete(w);
        component.push(w);
        if (w === v) break;
      }
      const hasSelfLoop = component.length === 1 && (adjacency.get(component[0]) ?? []).includes(component[0]);
      if (component.length > 1 || hasSelfLoop) {
        cycles.push(component.sort());
      }
    }
  }

  for (const v of nodeKeys) {
    if (!indices.has(v)) {
      strongConnect(v);
    }
  }

  return cycles.map((members, idx) => ({
    cycleIndex: idx + 1,
    members
  }));
}

/**
 * Computes PageRank ("Architectural Gravity") over the internal dependency graph.
 * Modules depended upon by many critical modules receive higher gravity.
 */
export function computePageRankGravity(nodeKeys, reverseAdjacency, forwardAdjacency, iterations = 24, damping = 0.85) {
  const n = nodeKeys.length;
  if (n === 0) return new Map();

  let scores = new Map();
  const init = 1 / n;
  for (const k of nodeKeys) scores.set(k, init);

  for (let iter = 0; iter < iterations; iter += 1) {
    const next = new Map();
    let danglingSum = 0;

    for (const k of nodeKeys) {
      const outDegree = (forwardAdjacency.get(k) ?? []).length;
      if (outDegree === 0) {
        danglingSum += scores.get(k);
      }
    }

    for (const k of nodeKeys) {
      let sum = 0;
      const dependents = reverseAdjacency.get(k) ?? [];
      for (const dep of dependents) {
        const depOut = Math.max(1, (forwardAdjacency.get(dep) ?? []).length);
        sum += scores.get(dep) / depOut;
      }
      // Note: reverseAdjacency means `dep` imports `k`, so `k` inherits gravity from `dep`
      next.set(k, (1 - damping) / n + damping * (sum + danglingSum / n));
    }
    scores = next;
  }

  // Normalize to 0..100 scale for intuitive UI display
  let maxScore = 0;
  for (const val of scores.values()) {
    if (val > maxScore) maxScore = val;
  }
  const normalized = new Map();
  for (const [k, val] of scores.entries()) {
    const scaled = maxScore > 0 ? Math.round((val / maxScore) * 1000) / 10 : 0;
    normalized.set(k, scaled);
  }
  return normalized;
}

/**
 * Computes transitive Blast Radius via BFS over reverse-dependency edges (who depends on `originRelPath`).
 */
export function computeBlastRadius(originRelPath, modules, dependencies) {
  const moduleMap = new Map(modules.map((m) => [m.relPath, m]));
  if (!moduleMap.has(originRelPath)) {
    return null;
  }

  const dependentsMap = new Map();
  for (const dep of dependencies) {
    if (dep.isExternal || !dep.targetRelPath) continue;
    if (!dependentsMap.has(dep.targetRelPath)) {
      dependentsMap.set(dep.targetRelPath, new Set());
    }
    dependentsMap.get(dep.targetRelPath).add(dep.sourceRelPath);
  }

  const visited = new Map([[originRelPath, 0]]);
  const queue = [{ relPath: originRelPath, hop: 0, via: null }];
  const layers = [];
  const impactedEdges = [];

  while (queue.length > 0) {
    const current = queue.shift();
    const callers = Array.from(dependentsMap.get(current.relPath) ?? []).sort();
    for (const caller of callers) {
      impactedEdges.push({ source: caller, target: current.relPath, hop: current.hop + 1 });
      if (!visited.has(caller)) {
        const nextHop = current.hop + 1;
        visited.set(caller, nextHop);
        queue.push({ relPath: caller, hop: nextHop, via: current.relPath });
        layers.push({
          relPath: caller,
          hop: nextHop,
          via: current.relPath,
          module: moduleMap.get(caller)
        });
      }
    }
  }

  const totalModules = Math.max(1, modules.length - 1);
  const impactedCount = layers.length;
  const reachPercent = Math.round((impactedCount / totalModules) * 1000) / 10;
  const maxHop = layers.reduce((acc, item) => Math.max(acc, item.hop), 0);
  const impactedLoc = layers.reduce((acc, item) => acc + (item.module?.loc ?? 0), 0);

  return {
    origin: originRelPath,
    impactedCount,
    reachPercent,
    maxHop,
    impactedLoc,
    layers,
    impactedEdges
  };
}

/**
 * Enriches parsed modules & raw imports into a complete topological graph model.
 */
export function buildArchitectureGraph(parsedModules) {
  const relPathSet = new Set(parsedModules.map((m) => m.relPath));
  const nodeKeys = parsedModules.map((m) => m.relPath);
  const forwardAdj = new Map(nodeKeys.map((k) => [k, []]));
  const reverseAdj = new Map(nodeKeys.map((k) => [k, []]));
  const edges = [];

  for (const mod of parsedModules) {
    for (const imp of mod.imports) {
      const resolvedTarget = resolveDependencyTarget(mod.relPath, imp.targetRaw, imp.kind, relPathSet);
      const isExternal = resolvedTarget === null;
      edges.push({
        sourceRelPath: mod.relPath,
        targetRelPath: resolvedTarget,
        targetRaw: imp.targetRaw,
        kind: imp.kind,
        isExternal,
        isCyclic: false,
        lineNumber: imp.lineNumber
      });

      if (!isExternal && resolvedTarget !== mod.relPath) {
        if (!forwardAdj.get(mod.relPath).includes(resolvedTarget)) {
          forwardAdj.get(mod.relPath).push(resolvedTarget);
        }
        if (!reverseAdj.get(resolvedTarget).includes(mod.relPath)) {
          reverseAdj.get(resolvedTarget).push(mod.relPath);
        }
      }
    }
  }

  const cycles = detectStronglyConnectedCycles(nodeKeys, forwardAdj);
  const cycleByNode = new Map();
  for (const cycle of cycles) {
    for (const member of cycle.members) {
      cycleByNode.set(member, cycle.cycleIndex);
    }
  }

  for (const edge of edges) {
    if (
      !edge.isExternal &&
      edge.targetRelPath &&
      cycleByNode.has(edge.sourceRelPath) &&
      cycleByNode.get(edge.sourceRelPath) === cycleByNode.get(edge.targetRelPath)
    ) {
      edge.isCyclic = true;
    }
  }

  // Note: for PageRank gravity, a module imported by many important callers has high gravity
  // Pass forwardAdj as "incoming gravity sources" and reverseAdj as "outgoing fan-out"
  const gravityMap = computePageRankGravity(nodeKeys, forwardAdj, reverseAdj);

  const enrichedModules = parsedModules.map((mod) => {
    const ca = (reverseAdj.get(mod.relPath) ?? []).length; // Afferent coupling (incoming dependents)
    const ce = (forwardAdj.get(mod.relPath) ?? []).length; // Efferent coupling (outgoing dependencies)
    const instability = ca + ce > 0 ? Math.round((ce / (ca + ce)) * 100) / 100 : 0;
    const cycleId = cycleByNode.get(mod.relPath) ?? null;

    return {
      ...mod,
      afferentCoupling: ca,
      efferentCoupling: ce,
      instability,
      gravityScore: gravityMap.get(mod.relPath) ?? 0,
      inCycle: cycleId !== null,
      cycleId
    };
  });

  return {
    modules: enrichedModules,
    edges,
    cycles
  };
}
