function formatDelta(val, invert = false) {
  if (val === 0) return { text: '0', cls: '' };
  const sign = val > 0 ? '+' : '';
  const isGood = invert ? val < 0 : val > 0;
  return { text: `${sign}${val}`, cls: isGood ? 'delta-good' : 'delta-bad' };
}

export function renderDiffResult(container, diff) {
  container.innerHTML = '';
  if (!diff) {
    container.innerHTML =
      '<div class="inspector-empty"><h3>No Snapshot Comparison Loaded</h3><p>Capture at least two snapshots (use Re-scan in the top bar) and click Compare.</p></div>';
    return;
  }

  const kpiRow = document.createElement('div');
  kpiRow.className = 'diff-kpi-row';

  const metrics = [
    { label: 'HEALTH DELTA', delta: formatDelta(diff.deltas.healthScore, false) },
    { label: 'MODULES DELTA', delta: { text: `${diff.deltas.fileCount >= 0 ? '+' : ''}${diff.deltas.fileCount}`, cls: '' } },
    { label: 'LOC DELTA', delta: { text: `${diff.deltas.totalLoc >= 0 ? '+' : ''}${diff.deltas.totalLoc}`, cls: '' } },
    { label: 'AVG COMPLEXITY', delta: formatDelta(diff.deltas.avgComplexity, true) },
    { label: 'CYCLES DELTA', delta: formatDelta(diff.deltas.cycleCount, true) },
    { label: 'FINDINGS DELTA', delta: formatDelta(diff.deltas.findingCount, true) }
  ];

  for (const m of metrics) {
    const card = document.createElement('div');
    card.className = 'diff-card';
    const label = document.createElement('span');
    label.textContent = m.label;
    const val = document.createElement('strong');
    val.className = m.delta.cls;
    val.textContent = m.delta.text;
    card.append(label, val);
    kpiRow.appendChild(card);
  }
  container.appendChild(kpiRow);

  const buildListSection = (title, items, renderRow) => {
    const sec = document.createElement('section');
    sec.className = 'diff-section';
    const h3 = document.createElement('h3');
    h3.textContent = `${title} (${items.length})`;
    sec.appendChild(h3);

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.style.color = '#667085';
      empty.textContent = 'No changes recorded between these snapshots.';
      sec.appendChild(empty);
    } else {
      for (const item of items.slice(0, 30)) {
        sec.appendChild(renderRow(item));
      }
    }
    return sec;
  };

  container.appendChild(
    buildListSection('Modified Modules', diff.modifiedModules, (m) => {
      const row = document.createElement('div');
      row.className = 'diff-row';
      const left = document.createElement('span');
      left.textContent = m.relPath;
      const right = document.createElement('span');
      right.textContent = `LOC ${m.locDelta >= 0 ? '+' : ''}${m.locDelta} · CC ${m.complexityDelta >= 0 ? '+' : ''}${m.complexityDelta}`;
      row.append(left, right);
      return row;
    })
  );

  container.appendChild(
    buildListSection('Added Modules', diff.addedModules, (m) => {
      const row = document.createElement('div');
      row.className = 'diff-row';
      const left = document.createElement('span');
      left.className = 'delta-good';
      left.textContent = `+ ${m.relPath}`;
      const right = document.createElement('span');
      right.textContent = `${m.language} · ${m.loc} LOC`;
      row.append(left, right);
      return row;
    })
  );

  container.appendChild(
    buildListSection('Removed Modules', diff.removedModules, (m) => {
      const row = document.createElement('div');
      row.className = 'diff-row';
      const left = document.createElement('span');
      left.className = 'delta-bad';
      left.textContent = `- ${m.relPath}`;
      const right = document.createElement('span');
      right.textContent = `${m.language} · ${m.loc} LOC`;
      row.append(left, right);
      return row;
    })
  );

  container.appendChild(
    buildListSection('Edge Changes', [...diff.addedEdges.map((e) => ({ op: '+', edge: e })), ...diff.removedEdges.map((e) => ({ op: '-', edge: e }))], (item) => {
      const row = document.createElement('div');
      row.className = 'diff-row';
      const span = document.createElement('span');
      span.className = item.op === '+' ? 'delta-good' : 'delta-bad';
      span.textContent = `${item.op} ${item.edge}`;
      row.appendChild(span);
      return row;
    })
  );
}
