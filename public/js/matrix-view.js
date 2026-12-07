export function renderMatrix(container, statsEl, detail, onSelectModule) {
  container.innerHTML = '';
  if (!detail || detail.modules.length === 0) {
    container.innerHTML = '<div class="inspector-empty"><h3>No Modules</h3></div>';
    return;
  }

  // Cap matrix to top 40 modules by coupling/gravity for crisp legibility
  const modules = [...detail.modules]
    .sort((a, b) => b.gravityScore + b.efferentCoupling - (a.gravityScore + a.efferentCoupling))
    .slice(0, 40);

  const edgeLookup = new Map();
  for (const d of detail.dependencies) {
    if (d.isExternal || !d.targetRelPath) continue;
    edgeLookup.set(`${d.sourceRelPath}->${d.targetRelPath}`, d);
  }

  statsEl.textContent = `Showing ${modules.length} of ${detail.modules.length} modules`;

  const table = document.createElement('table');
  table.className = 'matrix-table';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  const corner = document.createElement('th');
  corner.className = 'matrix-row-label';
  corner.textContent = 'Caller \\ Target';
  headRow.appendChild(corner);

  for (const colMod of modules) {
    const th = document.createElement('th');
    th.className = 'matrix-col-header';
    th.textContent = colMod.name;
    th.title = colMod.relPath;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const rowMod of modules) {
    const tr = document.createElement('tr');
    const rowLabel = document.createElement('th');
    rowLabel.className = 'matrix-row-label';
    rowLabel.textContent = rowMod.relPath;
    rowLabel.addEventListener('click', () => onSelectModule(rowMod.relPath));
    tr.appendChild(rowLabel);

    for (const colMod of modules) {
      const td = document.createElement('td');
      td.className = 'matrix-cell';
      if (rowMod.relPath === colMod.relPath) {
        td.classList.add('diag');
        td.title = rowMod.relPath;
      } else {
        const edge = edgeLookup.get(`${rowMod.relPath}->${colMod.relPath}`);
        if (edge) {
          td.classList.add(edge.isCyclic ? 'cyclic' : 'edge');
          td.textContent = edge.isCyclic ? '!' : '1';
          td.title = `${rowMod.relPath} -> ${colMod.relPath} (${edge.kind}, line ${edge.lineNumber})`;
          td.addEventListener('click', () => onSelectModule(rowMod.relPath));
        }
      }
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  container.appendChild(table);
}
