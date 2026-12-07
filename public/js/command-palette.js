export class CommandPalette {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.modal = document.getElementById('cmd-modal');
    this.input = document.getElementById('cmd-input');
    this.resultsEl = document.getElementById('cmd-results');
    this.items = [];
    this.filtered = [];
    this.selectedIndex = 0;

    this.input.addEventListener('input', () => this._filter());
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.selectedIndex = Math.min(this.filtered.length - 1, this.selectedIndex + 1);
        this._render();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.selectedIndex = Math.max(0, this.selectedIndex - 1);
        this._render();
      } else if (e.key === 'Enter' && this.filtered[this.selectedIndex]) {
        e.preventDefault();
        const item = this.filtered[this.selectedIndex];
        this.close();
        item.action();
      } else if (e.key === 'Escape') {
        this.close();
      }
    });

    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });
  }

  open(detail) {
    this.items = [
      { title: 'View: Topology Graph', sub: 'Interactive dependency physics canvas', action: () => this.callbacks.switchView('topology') },
      { title: 'View: Hotspot Treemap', sub: 'Complexity and LOC area visualization', action: () => this.callbacks.switchView('treemap') },
      { title: 'View: Dependency Structure Matrix', sub: 'Caller x Target coupling grid', action: () => this.callbacks.switchView('matrix') },
      { title: 'View: Security Triage Workbench', sub: 'SAST sinks and credential entropy findings', action: () => this.callbacks.switchView('security') },
      { title: 'View: Snapshot Drift Diff', sub: 'Compare historical SQLite snapshots', action: () => this.callbacks.switchView('diff') },
      { title: 'Action: Scan Local Repository', sub: 'Index a directory on disk', action: () => this.callbacks.openScanModal() },
      { title: 'Action: Re-scan Active Workspace', sub: 'Capture a fresh snapshot', action: () => this.callbacks.rescanCurrent() },
      { title: 'Action: Export Architecture Dossier (.md)', sub: 'Download Markdown report', action: () => this.callbacks.exportSnapshot('md') }
    ];

    if (detail) {
      for (const mod of detail.modules) {
        this.items.push({
          title: mod.relPath,
          sub: `${mod.language} · Gravity ${mod.gravityScore} · CC ${mod.complexity}`,
          action: () => this.callbacks.selectModule(mod.relPath)
        });
        for (const sym of mod.symbols) {
          this.items.push({
            title: `${sym.name}()`,
            sub: `Symbol in ${mod.relPath}:${sym.line}`,
            action: () => this.callbacks.jumpToSource(mod.relPath, sym.line)
          });
        }
      }
      for (const f of detail.findings) {
        this.items.push({
          title: `[${f.severity.toUpperCase()}] ${f.title}`,
          sub: `${f.rel_path}:${f.line_number}`,
          action: () => this.callbacks.jumpToSource(f.rel_path, f.line_number)
        });
      }
    }

    this.input.value = '';
    this._filter();
    this.modal.classList.remove('hidden');
    requestAnimationFrame(() => this.input.focus());
  }

  close() {
    this.modal.classList.add('hidden');
  }

  _filter() {
    const q = this.input.value.trim().toLowerCase();
    this.filtered = (q
      ? this.items.filter((it) => it.title.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q))
      : this.items
    ).slice(0, 18);
    this.selectedIndex = 0;
    this._render();
  }

  _render() {
    this.resultsEl.innerHTML = '';
    if (this.filtered.length === 0) {
      const empty = document.createElement('div');
      empty.style.padding = '16px';
      empty.style.color = '#667085';
      empty.textContent = 'No matching modules, symbols, or commands.';
      this.resultsEl.appendChild(empty);
      return;
    }

    this.filtered.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cmd-row${idx === this.selectedIndex ? ' selected' : ''}`;

      const left = document.createElement('span');
      left.textContent = item.title;

      const right = document.createElement('span');
      right.className = 'cmd-row-sub';
      right.textContent = item.sub;

      btn.append(left, right);
      btn.addEventListener('click', () => {
        this.close();
        item.action();
      });
      this.resultsEl.appendChild(btn);
    });
  }
}
