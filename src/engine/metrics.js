/**
 * Computes Shannon entropy in bits per character for secret detection.
 */
export function shannonEntropy(input) {
  if (!input || input.length === 0) return 0;
  const freq = new Map();
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    freq.set(ch, (freq.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  const len = input.length;
  for (const count of freq.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

/**
 * Computes an overall architectural health score (0-100) from structural, cycle, and SAST signals.
 */
export function computeHealthScore({ modules, cycles, findings }) {
  if (modules.length === 0) return 100;

  const avgComplexity = modules.reduce((acc, m) => acc + m.complexity, 0) / modules.length;
  const maxComplexity = modules.reduce((max, m) => Math.max(max, m.complexity), 1);

  let penalty = 0;
  // Complexity penalty
  if (avgComplexity > 8) penalty += Math.min(20, (avgComplexity - 8) * 1.8);
  if (maxComplexity > 25) penalty += Math.min(12, (maxComplexity - 25) * 0.5);

  // Circular dependency penalty
  const cyclicNodes = modules.filter((m) => m.inCycle).length;
  penalty += Math.min(28, cycles.length * 6 + cyclicNodes * 1.5);

  // SAST findings penalty
  for (const f of findings) {
    if (f.severity === 'critical') penalty += 8;
    else if (f.severity === 'high') penalty += 4.5;
    else if (f.severity === 'medium') penalty += 2;
    else penalty += 0.5;
  }

  return Math.max(8, Math.round(100 - Math.min(92, penalty)));
}
