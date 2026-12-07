/**
 * Computes structural, topological, and security drift between two saved snapshots.
 */
export function compareSnapshots(baseDetail, targetDetail) {
  const baseMap = new Map(baseDetail.modules.map((m) => [m.relPath, m]));
  const targetMap = new Map(targetDetail.modules.map((m) => [m.relPath, m]));

  const addedModules = [];
  const removedModules = [];
  const modifiedModules = [];

  for (const [relPath, targetMod] of targetMap.entries()) {
    const baseMod = baseMap.get(relPath);
    if (!baseMod) {
      addedModules.push({
        relPath,
        language: targetMod.language,
        loc: targetMod.loc,
        complexity: targetMod.complexity
      });
      continue;
    }

    const locDelta = targetMod.loc - baseMod.loc;
    const complexityDelta = targetMod.complexity - baseMod.complexity;
    const couplingDelta =
      targetMod.afferentCoupling +
      targetMod.efferentCoupling -
      (baseMod.afferentCoupling + baseMod.efferentCoupling);

    if (locDelta !== 0 || complexityDelta !== 0 || couplingDelta !== 0 || targetMod.inCycle !== baseMod.inCycle) {
      modifiedModules.push({
        relPath,
        locDelta,
        complexityDelta,
        couplingDelta,
        cycleChanged: targetMod.inCycle !== baseMod.inCycle,
        nowInCycle: targetMod.inCycle
      });
    }
  }

  for (const [relPath, baseMod] of baseMap.entries()) {
    if (!targetMap.has(relPath)) {
      removedModules.push({
        relPath,
        language: baseMod.language,
        loc: baseMod.loc,
        complexity: baseMod.complexity
      });
    }
  }

  modifiedModules.sort((a, b) => Math.abs(b.complexityDelta) - Math.abs(a.complexityDelta));

  const edgeKey = (e) => `${e.sourceRelPath} -> ${e.targetRelPath}`;
  const baseEdges = new Set(baseDetail.dependencies.filter((e) => !e.isExternal).map(edgeKey));
  const targetEdges = new Set(targetDetail.dependencies.filter((e) => !e.isExternal).map(edgeKey));

  const addedEdges = Array.from(targetEdges).filter((k) => !baseEdges.has(k));
  const removedEdges = Array.from(baseEdges).filter((k) => !targetEdges.has(k));

  const baseFindings = new Set(baseDetail.findings.map((f) => f.fingerprint));
  const targetFindings = new Set(targetDetail.findings.map((f) => f.fingerprint));

  const introducedFindings = targetDetail.findings.filter((f) => !baseFindings.has(f.fingerprint));
  const resolvedFindings = baseDetail.findings.filter((f) => !targetFindings.has(f.fingerprint));

  return {
    baseSnapshot: baseDetail.snapshot,
    targetSnapshot: targetDetail.snapshot,
    deltas: {
      healthScore: targetDetail.snapshot.health_score - baseDetail.snapshot.health_score,
      fileCount: targetDetail.snapshot.file_count - baseDetail.snapshot.file_count,
      totalLoc: targetDetail.snapshot.total_loc - baseDetail.snapshot.total_loc,
      avgComplexity:
        Math.round((targetDetail.snapshot.avg_complexity - baseDetail.snapshot.avg_complexity) * 100) / 100,
      cycleCount: targetDetail.snapshot.cycle_count - baseDetail.snapshot.cycle_count,
      findingCount: targetDetail.snapshot.finding_count - baseDetail.snapshot.finding_count
    },
    addedModules,
    removedModules,
    modifiedModules,
    addedEdges,
    removedEdges,
    introducedFindings,
    resolvedFindings
  };
}
