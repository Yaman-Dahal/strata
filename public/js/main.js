import { ICONS } from './icons.js';
import { TopologyCanvas } from './topology-canvas.js';
import { renderTreemap } from './treemap-view.js';
import { renderMatrix } from './matrix-view.js';
import { renderSecurityList } from './security-view.js';
import { renderDiffResult } from './diff-view.js';
import { InspectorController } from './inspector.js';
import { CommandPalette } from './command-palette.js';
import { initSpeedInsights } from './speed-insights.js';

const state = {
  workspaces: [],
  snapshots: [],
  activeWorkspaceId: null,
  activeSnapshotId: null,
  detail: null,
  activeView: 'topology',
  treemapSize: 'loc',
  blastMode: false,
  blastData: null,
  selectedModule: null,
  securityFilters: { severity: 'all', status: 'all' }
};

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function showToast(message, isError = false) {
  const stack = document.getElementById('toast-stack');
  const toast = document.createElement('div');
  toast.className = `toast${isError ? ' error' : ''}`;
  toast.textContent = message;
  stack.appendChild(toast);
  setTimeout(() => toast.remove(), 3600);
}

function injectIcons() {
  document.getElementById('brand-logo').innerHTML = ICONS.logo;
  document.getElementById('cmd-search-icon').innerHTML = ICONS.search;
  document.getElementById('cmd-modal-icon').innerHTML = ICONS.search;
  document.getElementById('btn-mobile-nav').innerHTML = ICONS.menu;

  const rescanBtn = document.getElementById('btn-rescan');
  rescanBtn.innerHTML = `${ICONS.refresh}<span>Re-scan</span>`;

  const scanBtn = document.getElementById('btn-open-scan');
  scanBtn.innerHTML = `${ICONS.scan}<span>Scan Directory</span>`;

  const exportBtn = document.getElementById('btn-export-menu');
  exportBtn.innerHTML = `${ICONS.download}<span>Export</span>`;

  document.querySelectorAll('.nav-icon').forEach((el) => {
    const key = el.dataset.icon;
    if (ICONS[key]) el.innerHTML = ICONS[key];
  });
}

const topology = new TopologyCanvas(
  document.getElementById('topology-canvas'),
  document.getElementById('canvas-tooltip'),
  {
    onSelectModule: (relPath) => handleModuleClick(relPath)
  }
);

const inspector = new InspectorController({
  onSelectModule: (relPath) => selectModule(relPath),
  onRunBlastRadius: (relPath) => runBlastRadius(relPath),
  onSpotlightModule: (relPath) => {
    switchView('topology');
    topology.setSelectedPath(relPath);
    topology.spotlightCycle(null);
    topology.fitToView();
  },
  fetchSourceLines: (snapshotId, relPath) =>
    api(`/api/snapshots/${snapshotId}/file?path=${encodeURIComponent(relPath)}`),
  onAddNote: async (workspaceId, relPath, tag, note) => {
    await api(`/api/workspaces/${workspaceId}/notes`, {
      method: 'POST',
      body: JSON.stringify({ relPath, tag, note })
    });
    showToast('Architecture note saved to SQLite.');
    await loadSnapshot(state.activeSnapshotId);
    inspector.inspect(state.detail, relPath, { tab: 'notes' });
  },
  onDeleteNote: async (noteId) => {
    await api(`/api/notes/${noteId}`, { method: 'DELETE' });
    showToast('Note removed.');
    const activePath = state.selectedModule;
    await loadSnapshot(state.activeSnapshotId);
    if (activePath) inspector.inspect(state.detail, activePath, { tab: 'notes' });
  }
});

const commandPalette = new CommandPalette({
  switchView,
  openScanModal,
  rescanCurrent,
  exportSnapshot,
  selectModule: (relPath) => {
    switchView('topology');
    selectModule(relPath);
  },
  jumpToSource: (relPath, line) => {
    selectModule(relPath, { tab: 'source', highlightLine: line });
  }
});

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `view-${viewName}`);
  });
  document.getElementById('left-rail').classList.remove('open');

  if (viewName === 'treemap') renderActiveTreemap();
  if (viewName === 'matrix') renderActiveMatrix();
  if (viewName === 'security') renderActiveSecurity();
  if (viewName === 'topology') topology.fitToView();
}

function handleModuleClick(relPath) {
  selectModule(relPath);
  if (state.blastMode) {
    runBlastRadius(relPath);
  }
}

function selectModule(relPath, options = {}) {
  state.selectedModule = relPath;
  topology.setSelectedPath(relPath);
  if (state.detail) {
    inspector.inspect(state.detail, relPath, options);
  }
}

async function runBlastRadius(relPath) {
  if (!state.activeSnapshotId) return;
  try {
    const data = await api(
      `/api/snapshots/${state.activeSnapshotId}/blast-radius?module=${encodeURIComponent(relPath)}`
    );
    state.blastData = data;
    topology.setBlastData(data);
    switchView('topology');

    const banner = document.getElementById('blast-banner');
    const summary = document.getElementById('blast-summary');
    summary.textContent = `${data.origin} impacts ${data.impactedCount} downstream modules (${data.reachPercent}% reach, ${data.maxHop} hops, ${data.impactedLoc} LOC).`;
    banner.classList.remove('hidden');
  } catch (err) {
    showToast(err.message, true);
  }
}

function clearBlastRadius() {
  state.blastData = null;
  topology.setBlastData(null);
  document.getElementById('blast-banner').classList.add('hidden');
}

function renderActiveTreemap() {
  renderTreemap(document.getElementById('treemap-container'), state.detail, state.treemapSize, (relPath) =>
    selectModule(relPath)
  );
}

function renderActiveMatrix() {
  renderMatrix(
    document.getElementById('matrix-container'),
    document.getElementById('matrix-stats'),
    state.detail,
    (relPath) => selectModule(relPath)
  );
}

function renderActiveSecurity() {
  renderSecurityList(document.getElementById('security-list'), state.detail, state.securityFilters, {
    onTriage: async (findingId, status) => {
      try {
        await api(`/api/findings/${findingId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status })
        });
        await loadSnapshot(state.activeSnapshotId);
        showToast(`Finding marked ${status}.`);
      } catch (err) {
        showToast(err.message, true);
      }
    },
    onJumpToSource: (relPath, lineNumber) => {
      selectModule(relPath, { tab: 'source', highlightLine: lineNumber });
    }
  });
}

function renderChromeAndTelemetry() {
  const detail = state.detail;
  if (!detail) return;
  const { snapshot, cycles, findings } = detail;

  // Health pill
  const healthPill = document.getElementById('health-pill');
  const healthVal = document.getElementById('health-value');
  healthVal.textContent = `${snapshot.health_score}/100`;
  healthPill.classList.remove('warn', 'danger');
  if (snapshot.health_score < 60) healthPill.classList.add('danger');
  else if (snapshot.health_score < 80) healthPill.classList.add('warn');

  // KPIs
  document.getElementById('kpi-modules').textContent = String(snapshot.file_count);
  document.getElementById('kpi-edges').textContent = String(snapshot.edge_count);
  document.getElementById('kpi-loc').textContent = snapshot.total_loc.toLocaleString();
  document.getElementById('kpi-complexity').textContent = String(snapshot.avg_complexity);

  const openAlerts = findings.filter((f) => f.status === 'open').length;
  document.getElementById('nav-badge-security').textContent = String(openAlerts);

  // Cycle clusters
  document.getElementById('cycle-count-pill').textContent = String(cycles.length);
  const cycleList = document.getElementById('cycle-list');
  cycleList.innerHTML = '';
  if (cycles.length === 0) {
    const ok = document.createElement('div');
    ok.style.color = '#34d399';
    ok.style.fontSize = '11.5px';
    ok.textContent = 'Acyclic architecture verified.';
    cycleList.appendChild(ok);
  } else {
    for (const c of cycles) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'cycle-chip';
      const head = document.createElement('div');
      head.className = 'cycle-chip-title';
      head.innerHTML = `<span>Cluster #${c.cycleIndex}</span><span>${c.nodeCount} nodes</span>`;
      const members = document.createElement('div');
      members.className = 'cycle-chip-members';
      members.textContent = c.members.map((m) => m.split('/').pop()).join(' ⇄ ');
      chip.append(head, members);
      chip.addEventListener('click', () => {
        switchView('topology');
        const nextId = topology.spotlightCycleId === c.cycleIndex ? null : c.cycleIndex;
        topology.spotlightCycle(nextId);
      });
      cycleList.appendChild(chip);
    }
  }
}

function renderWorkspaceLists() {
  const select = document.getElementById('workspace-select');
  const railList = document.getElementById('workspace-list');
  document.getElementById('workspace-count-pill').textContent = String(state.workspaces.length);

  select.innerHTML = '';
  railList.innerHTML = '';

  for (const ws of state.workspaces) {
    const opt = document.createElement('option');
    opt.value = String(ws.id);
    opt.textContent = ws.name;
    opt.selected = ws.id === state.activeWorkspaceId;
    select.appendChild(opt);

    const card = document.createElement('div');
    card.className = `ws-card${ws.id === state.activeWorkspaceId ? ' active' : ''}`;
    const info = document.createElement('div');
    info.className = 'ws-card-info';
    const name = document.createElement('div');
    name.className = 'ws-card-name';
    name.textContent = ws.name;
    const meta = document.createElement('div');
    meta.className = 'ws-card-meta';
    meta.textContent = `${ws.latest_file_count ?? 0} files · Health ${ws.latest_health_score ?? '--'}`;
    info.append(name, meta);
    card.appendChild(info);

    card.addEventListener('click', () => selectWorkspace(ws.id));

    if (!ws.is_sample) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'ws-delete-btn';
      del.textContent = '×';
      del.title = 'Remove workspace';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        await api(`/api/workspaces/${ws.id}`, { method: 'DELETE' });
        showToast(`Deleted workspace ${ws.name}`);
        await refreshWorkspaces();
      });
      card.appendChild(del);
    }

    railList.appendChild(card);
  }
}

function renderSnapshotSelectors() {
  const snapSelect = document.getElementById('snapshot-select');
  const diffBase = document.getElementById('diff-base');
  const diffTarget = document.getElementById('diff-target');

  snapSelect.innerHTML = '';
  diffBase.innerHTML = '';
  diffTarget.innerHTML = '';

  state.snapshots.forEach((s, idx) => {
    const label = `#${s.id} · ${s.label} (${s.health_score})`;
    for (const sel of [snapSelect, diffBase, diffTarget]) {
      const opt = document.createElement('option');
      opt.value = String(s.id);
      opt.textContent = label;
      sel.appendChild(opt);
    }
    if (s.id === state.activeSnapshotId) snapSelect.value = String(s.id);
    if (idx === 0) diffTarget.value = String(s.id);
    if (idx === Math.min(1, state.snapshots.length - 1)) diffBase.value = String(s.id);
  });
}

async function refreshWorkspaces(preferredWorkspaceId = null) {
  const data = await api('/api/workspaces');
  state.workspaces = data.workspaces;
  if (state.workspaces.length === 0) {
    renderWorkspaceLists();
    return;
  }

  const targetId =
    preferredWorkspaceId && state.workspaces.some((w) => w.id === preferredWorkspaceId)
      ? preferredWorkspaceId
      : state.activeWorkspaceId && state.workspaces.some((w) => w.id === state.activeWorkspaceId)
        ? state.activeWorkspaceId
        : state.workspaces[0].id;

  await selectWorkspace(targetId);
}

async function selectWorkspace(workspaceId) {
  state.activeWorkspaceId = workspaceId;
  clearBlastRadius();
  topology.spotlightCycle(null);
  inspector.clear();

  const data = await api(`/api/workspaces/${workspaceId}/snapshots`);
  state.snapshots = data.snapshots;
  renderWorkspaceLists();

  if (state.snapshots.length > 0) {
    await loadSnapshot(state.snapshots[0].id);
  }
  renderSnapshotSelectors();
}

async function loadSnapshot(snapshotId) {
  state.activeSnapshotId = snapshotId;
  const detail = await api(`/api/snapshots/${snapshotId}`);
  state.detail = detail;

  renderChromeAndTelemetry();
  topology.setData(detail);
  renderActiveTreemap();
  renderActiveMatrix();
  renderActiveSecurity();
  renderSnapshotSelectors();

  if (state.selectedModule) {
    const stillExists = detail.modules.some((m) => m.relPath === state.selectedModule);
    if (stillExists) inspector.inspect(detail, state.selectedModule);
    else inspector.clear();
  }
}

async function runDiffComparison() {
  const base = document.getElementById('diff-base').value;
  const target = document.getElementById('diff-target').value;
  if (!base || !target) return;
  try {
    const diff = await api(`/api/snapshots/diff?base=${base}&target=${target}`);
    renderDiffResult(document.getElementById('diff-container'), diff);
  } catch (err) {
    showToast(err.message, true);
  }
}

function openScanModal() {
  document.getElementById('scan-error').classList.add('hidden');
  document.getElementById('scan-modal').classList.remove('hidden');
  document.getElementById('scan-root-input').focus();
}

function closeScanModal() {
  document.getElementById('scan-modal').classList.add('hidden');
}

async function rescanCurrent() {
  const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  if (!ws) return;
  try {
    const label = `Re-scan ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    const detail = await api('/api/workspaces/scan', {
      method: 'POST',
      body: JSON.stringify({ rootPath: ws.root_path, name: ws.name, label })
    });
    showToast(`Captured snapshot #${detail.snapshot.id} (${detail.snapshot.file_count} files).`);
    await refreshWorkspaces(ws.id);
    await loadSnapshot(detail.snapshot.id);
  } catch (err) {
    showToast(err.message, true);
  }
}

function exportSnapshot(format) {
  if (!state.activeSnapshotId) return;
  if (format === 'svg') {
    const svg = topology.exportSvg();
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `strata-topology-${state.activeSnapshotId}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported SVG topology diagram.');
    return;
  }
  window.location.href = `/api/snapshots/${state.activeSnapshotId}/export?format=${format}`;
}

function connectSse() {
  const banner = document.getElementById('scan-banner');
  const bannerText = document.getElementById('scan-banner-text');
  const fill = document.getElementById('scan-progress-fill');

  const source = new EventSource('/api/events');
  source.addEventListener('scan:progress', (evt) => {
    const payload = JSON.parse(evt.data);
    banner.classList.remove('hidden');
    if (payload.phase === 'analyzing' && payload.total) {
      const pct = Math.round((payload.processed / payload.total) * 100);
      fill.style.width = `${pct}%`;
      bannerText.textContent = `Analyzing ${payload.processed}/${payload.total}: ${payload.currentFile}`;
    } else {
      fill.style.width = '30%';
      bannerText.textContent = payload.message || 'Discovering source modules...';
    }
  });

  source.addEventListener('scan:complete', () => {
    fill.style.width = '100%';
    setTimeout(() => banner.classList.add('hidden'), 600);
  });
}

function bindUiEvents() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.getElementById('btn-mobile-nav').addEventListener('click', () => {
    document.getElementById('left-rail').classList.toggle('open');
  });

  document.getElementById('workspace-select').addEventListener('change', (e) => {
    selectWorkspace(Number(e.target.value));
  });

  document.getElementById('snapshot-select').addEventListener('change', (e) => {
    loadSnapshot(Number(e.target.value));
  });

  document.getElementById('btn-rescan').addEventListener('click', rescanCurrent);
  document.getElementById('btn-open-scan').addEventListener('click', openScanModal);
  document.getElementById('btn-close-scan').addEventListener('click', closeScanModal);
  document.getElementById('btn-cancel-scan').addEventListener('click', closeScanModal);

  document.getElementById('scan-modal').addEventListener('click', (e) => {
    if (e.target.id === 'scan-modal') closeScanModal();
  });

  document.querySelectorAll('[data-quick-path]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ws = state.workspaces[0];
      const strataSampleRoot = ws ? ws.root_path.replace(/[\\/]samples[\\/].*$/, '') : '.';
      const parentRoot = strataSampleRoot.replace(/[\\/][^\\/]+$/, '');
      const input = document.getElementById('scan-root-input');
      const nameInput = document.getElementById('scan-name-input');
      if (btn.dataset.quickPath === 'self') {
        input.value = strataSampleRoot;
        nameInput.value = 'Strata Engine (Self-Analysis)';
      } else {
        input.value = parentRoot || strataSampleRoot;
        nameInput.value = 'Local Workspace Root';
      }
    });
  });

  document.getElementById('scan-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('scan-error');
    const submitBtn = document.getElementById('btn-submit-scan');
    errEl.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Scanning...';

    try {
      const rootPath = document.getElementById('scan-root-input').value.trim();
      const name = document.getElementById('scan-name-input').value.trim();
      const label = document.getElementById('scan-label-input').value.trim();
      const detail = await api('/api/workspaces/scan', {
        method: 'POST',
        body: JSON.stringify({
          rootPath,
          name: name || undefined,
          label: label || undefined
        })
      });
      closeScanModal();
      showToast(`Scanned ${detail.snapshot.file_count} modules in ${detail.snapshot.duration_ms}ms.`);
      await refreshWorkspaces(detail.workspace.id);
      await loadSnapshot(detail.snapshot.id);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Run Deep Scan';
    }
  });

  // Export menu
  const exportMenu = document.getElementById('export-dropdown');
  document.getElementById('btn-export-menu').addEventListener('click', (e) => {
    e.stopPropagation();
    exportMenu.classList.toggle('hidden');
  });
  document.addEventListener('click', () => exportMenu.classList.add('hidden'));
  exportMenu.querySelectorAll('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => exportSnapshot(btn.dataset.export));
  });

  // Topology HUD controls
  document.querySelectorAll('[data-layout]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-layout]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      topology.setLayoutMode(btn.dataset.layout);
    });
  });

  document.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      topology.setFilterMode(btn.dataset.filter);
    });
  });

  document.getElementById('btn-blast-toggle').addEventListener('click', (e) => {
    state.blastMode = !state.blastMode;
    e.currentTarget.classList.toggle('active', state.blastMode);
    if (state.blastMode && state.selectedModule) {
      runBlastRadius(state.selectedModule);
    } else if (!state.blastMode) {
      clearBlastRadius();
    }
  });

  document.getElementById('btn-clear-blast').addEventListener('click', () => {
    state.blastMode = false;
    document.getElementById('btn-blast-toggle').classList.remove('active');
    clearBlastRadius();
  });

  document.getElementById('btn-freeze-physics').addEventListener('click', (e) => {
    const paused = topology.togglePause();
    e.currentTarget.textContent = paused ? 'Resume' : 'Pause';
  });

  document.getElementById('btn-fit-graph').addEventListener('click', () => topology.fitToView());
  document.getElementById('btn-zoom-in').addEventListener('click', () => topology.zoomBy(1.18));
  document.getElementById('btn-zoom-out').addEventListener('click', () => topology.zoomBy(0.84));

  // Treemap metric toggles
  document.querySelectorAll('[data-treemap-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-treemap-size]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.treemapSize = btn.dataset.treemapSize;
      renderActiveTreemap();
    });
  });

  // Security filters
  document.getElementById('filter-severity').addEventListener('change', (e) => {
    state.securityFilters.severity = e.target.value;
    renderActiveSecurity();
  });
  document.getElementById('filter-status').addEventListener('change', (e) => {
    state.securityFilters.status = e.target.value;
    renderActiveSecurity();
  });

  // Diff
  document.getElementById('btn-run-diff').addEventListener('click', runDiffComparison);

  // Command Palette shortcuts
  document.getElementById('btn-command-palette').addEventListener('click', () => {
    commandPalette.open(state.detail);
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      commandPalette.open(state.detail);
    }
  });
}

async function bootstrap() {
  injectIcons();
  bindUiEvents();
  connectSse();
  initSpeedInsights(); // Initialize Vercel Speed Insights
  try {
    await refreshWorkspaces();
    renderDiffResult(document.getElementById('diff-container'), null);
  } catch (err) {
    showToast(`Initialization failed: ${err.message}`, true);
  }
}

bootstrap();
