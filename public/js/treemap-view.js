export function renderTreemap(container, detail, sizeMetric, onSelectModule) {
  container.innerHTML = '';
  if (!detail || detail.modules.length === 0) {
    container.innerHTML = '<div class="inspector-empty"><h3>No Modules Found</h3><p>Scan a directory with supported source files.</p></div>';
    return;
  }

  const findingsByPath = new Map();
  for (const f of detail.findings) {
    if (f.status !== 'resolved') {
      findingsByPath.set(f.rel_path, (findingsByPath.get(f.rel_path) ?? 0) + 1);
    }
  }

  const metricVal = (m) => {
    if (sizeMetric === 'complexity') return Math.max(1, m.complexity);
    if (sizeMetric === 'gravity') return Math.max(1, m.gravityScore);
    return Math.max(8, m.loc);
  };

  const sorted = [...detail.modules].sort((a, b) => metricVal(b) - metricVal(a));
  const total = sorted.reduce((acc, m) => acc + metricVal(m), 0);

  for (const mod of sorted) {
    const share = metricVal(mod) / Math.max(1, total);
    const basisPct = Math.max(11, Math.min(48, Math.round(share * 320)));
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'treemap-tile';
    tile.style.flex = `1 1 ${basisPct}%`;

    const findingCount = findingsByPath.get(mod.relPath) ?? 0;
    if (mod.inCycle) {
      tile.style.background = 'linear-gradient(135deg, rgba(244, 63, 94, 0.2), rgba(18, 21, 28, 0.95))';
      tile.style.borderColor = 'rgba(244, 63, 94, 0.45)';
    } else if (findingCount > 0 || mod.complexity >= 12) {
      tile.style.background = 'linear-gradient(135deg, rgba(251, 191, 36, 0.16), rgba(18, 21, 28, 0.95))';
      tile.style.borderColor = 'rgba(251, 191, 36, 0.35)';
    } else if (mod.gravityScore >= 50) {
      tile.style.background = 'linear-gradient(135deg, rgba(129, 140, 248, 0.18), rgba(18, 21, 28, 0.95))';
      tile.style.borderColor = 'rgba(129, 140, 248, 0.35)';
    } else {
      tile.style.background = 'linear-gradient(135deg, rgba(56, 189, 248, 0.08), rgba(18, 21, 28, 0.95))';
    }

    const top = document.createElement('div');
    const nameEl = document.createElement('div');
    nameEl.className = 'treemap-name';
    nameEl.textContent = mod.name;
    const pathEl = document.createElement('div');
    pathEl.className = 'treemap-meta';
    pathEl.textContent = mod.relPath;
    top.append(nameEl, pathEl);

    const bottom = document.createElement('div');
    bottom.className = 'treemap-meta';
    bottom.textContent = `LOC ${mod.loc} · CC ${mod.complexity} · Gravity ${mod.gravityScore}${findingCount ? ` · ${findingCount} alerts` : ''}`;

    tile.append(top, bottom);
    tile.addEventListener('click', () => onSelectModule(mod.relPath));
    container.appendChild(tile);
  }
}
