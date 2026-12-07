export class InspectorController {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.activeTab = 'overview';
    this.currentModule = null;
    this.currentDetail = null;
    this.highlightLine = null;

    this.emptyEl = document.getElementById('inspector-empty');
    this.contentEl = document.getElementById('inspector-content');
    this.langBadgeEl = document.getElementById('insp-lang-badge');
    this.cycleBadgeEl = document.getElementById('insp-cycle-badge');
    this.nameEl = document.getElementById('insp-name');
    this.pathEl = document.getElementById('insp-path');

    this.gravityEl = document.getElementById('insp-gravity');
    this.complexityEl = document.getElementById('insp-complexity');
    this.couplingEl = document.getElementById('insp-coupling');
    this.instabilityEl = document.getElementById('insp-instability');
    this.locEl = document.getElementById('insp-loc');
    this.nestingEl = document.getElementById('insp-nesting');
    this.notesCountEl = document.getElementById('insp-notes-count');

    this.tabOverviewEl = document.getElementById('insp-tab-overview');
    this.tabSourceEl = document.getElementById('insp-tab-source');
    this.tabNotesEl = document.getElementById('insp-tab-notes');

    document.querySelectorAll('.insp-tab').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.inspTab));
    });

    document.getElementById('btn-insp-blast').addEventListener('click', () => {
      if (this.currentModule) {
        this.callbacks.onRunBlastRadius(this.currentModule.relPath);
      }
    });

    document.getElementById('btn-insp-spotlight').addEventListener('click', () => {
      if (this.currentModule) {
        this.callbacks.onSpotlightModule(this.currentModule.relPath);
      }
    });
  }

  clear() {
    this.currentModule = null;
    this.emptyEl.classList.remove('hidden');
    this.contentEl.classList.add('hidden');
  }

  switchTab(tabName) {
    this.activeTab = tabName;
    document.querySelectorAll('.insp-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.inspTab === tabName);
    });
    document.querySelectorAll('.insp-tab-body').forEach((body) => {
      body.classList.toggle('active', body.id === `insp-tab-${tabName}`);
    });
    if (tabName === 'source' && this.currentModule) {
      this._loadSourceLines(this.currentModule.relPath);
    }
  }

  inspect(detail, relPath, { tab = null, highlightLine = null } = {}) {
    this.currentDetail = detail;
    const mod = detail.modules.find((m) => m.relPath === relPath);
    if (!mod) return;

    this.currentModule = mod;
    this.highlightLine = highlightLine;

    this.emptyEl.classList.add('hidden');
    this.contentEl.classList.remove('hidden');

    this.langBadgeEl.textContent = mod.language;
    this.cycleBadgeEl.classList.toggle('hidden', !mod.inCycle);
    this.nameEl.textContent = mod.name;
    this.pathEl.textContent = mod.relPath;

    this.gravityEl.textContent = String(mod.gravityScore);
    this.complexityEl.textContent = String(mod.complexity);
    this.couplingEl.textContent = `${mod.afferentCoupling} / ${mod.efferentCoupling}`;
    this.instabilityEl.textContent = mod.instability.toFixed(2);
    this.locEl.textContent = `${mod.loc} / ${mod.sloc}`;
    this.nestingEl.textContent = String(mod.maxNesting);

    const modNotes = detail.notes.filter((n) => n.rel_path === mod.relPath);
    this.notesCountEl.textContent = String(modNotes.length);

    this._renderOverview(detail, mod);
    this._renderNotes(detail.workspace.id, mod.relPath, modNotes);

    if (tab) {
      this.switchTab(tab);
    } else if (this.activeTab === 'source') {
      this._loadSourceLines(mod.relPath);
    }
  }

  _renderOverview(detail, mod) {
    this.tabOverviewEl.innerHTML = '';

    const incoming = detail.dependencies.filter((d) => !d.isExternal && d.targetRelPath === mod.relPath);
    const outgoing = detail.dependencies.filter((d) => d.sourceRelPath === mod.relPath);
    const modFindings = detail.findings.filter((f) => f.rel_path === mod.relPath);

    const buildDepSection = (title, list, isIncoming) => {
      const block = document.createElement('div');
      block.className = 'insp-block';
      const h4 = document.createElement('h4');
      h4.textContent = `${title} (${list.length})`;
      block.appendChild(h4);

      if (list.length === 0) {
        const none = document.createElement('div');
        none.style.color = '#667085';
        none.style.fontSize = '11.5px';
        none.textContent = 'None';
        block.appendChild(none);
        return block;
      }

      const ul = document.createElement('div');
      ul.className = 'dep-link-list';
      for (const d of list) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dep-link-btn';
        const label = document.createElement('span');
        label.textContent = isIncoming ? d.sourceRelPath : d.targetRelPath || d.targetRaw;
        const tag = document.createElement('span');
        tag.className = 'dep-tag';
        tag.textContent = d.isExternal ? 'external' : d.isCyclic ? 'cycle' : `L${d.lineNumber}`;
        btn.append(label, tag);
        if (!d.isExternal && (isIncoming || d.targetRelPath)) {
          const target = isIncoming ? d.sourceRelPath : d.targetRelPath;
          btn.addEventListener('click', () => this.callbacks.onSelectModule(target));
        } else {
          btn.disabled = true;
          btn.style.opacity = '0.65';
          btn.style.cursor = 'default';
        }
        ul.appendChild(btn);
      }
      block.appendChild(ul);
      return block;
    };

    this.tabOverviewEl.appendChild(buildDepSection('Dependents (Incoming Ca)', incoming, true));
    this.tabOverviewEl.appendChild(buildDepSection('Dependencies (Outgoing Ce)', outgoing, false));

    // Symbols
    const symBlock = document.createElement('div');
    symBlock.className = 'insp-block';
    const symH4 = document.createElement('h4');
    symH4.textContent = `Extracted Symbols (${mod.symbols.length})`;
    symBlock.appendChild(symH4);
    if (mod.symbols.length === 0) {
      const none = document.createElement('div');
      none.style.color = '#667085';
      none.style.fontSize = '11.5px';
      none.textContent = 'No named functions or classes detected.';
      symBlock.appendChild(none);
    } else {
      const list = document.createElement('div');
      list.className = 'dep-link-list';
      for (const s of mod.symbols) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dep-link-btn';
        const name = document.createElement('span');
        name.textContent = `${s.name}()`;
        const meta = document.createElement('span');
        meta.className = 'dep-tag';
        meta.textContent = `${s.type} · L${s.line}`;
        btn.append(name, meta);
        btn.addEventListener('click', () => {
          this.highlightLine = s.line;
          this.switchTab('source');
        });
        list.appendChild(btn);
      }
      symBlock.appendChild(list);
    }
    this.tabOverviewEl.appendChild(symBlock);

    // Module Security Alerts
    if (modFindings.length > 0) {
      const secBlock = document.createElement('div');
      secBlock.className = 'insp-block';
      const secH4 = document.createElement('h4');
      secH4.textContent = `Security Alerts (${modFindings.length})`;
      secBlock.appendChild(secH4);
      const list = document.createElement('div');
      list.className = 'dep-link-list';
      for (const f of modFindings) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dep-link-btn';
        btn.style.borderColor = 'rgba(244, 63, 94, 0.35)';
        const name = document.createElement('span');
        name.textContent = `[${f.severity.toUpperCase()}] ${f.title}`;
        const meta = document.createElement('span');
        meta.className = 'dep-tag';
        meta.textContent = `L${f.line_number}`;
        btn.append(name, meta);
        btn.addEventListener('click', () => {
          this.highlightLine = f.line_number;
          this.switchTab('source');
        });
        list.appendChild(btn);
      }
      secBlock.appendChild(list);
      this.tabOverviewEl.appendChild(secBlock);
    }
  }

  async _loadSourceLines(relPath) {
    if (!this.currentDetail) return;
    this.tabSourceEl.innerHTML = '<div style="color:#98a2b3;font-size:12px;">Loading live source lines...</div>';
    try {
      const data = await this.callbacks.fetchSourceLines(this.currentDetail.snapshot.id, relPath);
      const table = document.createElement('table');
      table.className = 'source-table';
      const tbody = document.createElement('tbody');

      const findingLines = new Set(
        this.currentDetail.findings
          .filter((f) => f.rel_path === relPath && f.status !== 'resolved')
          .map((f) => f.line_number)
      );

      data.lines.forEach((lineText, idx) => {
        const lineNo = idx + 1;
        const tr = document.createElement('tr');
        tr.className = 'source-line';
        if (this.highlightLine === lineNo || findingLines.has(lineNo)) {
          tr.classList.add('highlight-line');
        }
        const tdLn = document.createElement('td');
        tdLn.className = 'source-ln';
        tdLn.textContent = String(lineNo);
        const tdCode = document.createElement('td');
        tdCode.className = 'source-code';
        tdCode.textContent = lineText || ' ';
        tr.append(tdLn, tdCode);
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      this.tabSourceEl.innerHTML = '';
      this.tabSourceEl.appendChild(table);

      if (this.highlightLine) {
        const targetRow = tbody.children[this.highlightLine - 1];
        targetRow?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    } catch (err) {
      this.tabSourceEl.innerHTML = '';
      const errBox = document.createElement('div');
      errBox.className = 'form-error';
      errBox.textContent = err.message;
      this.tabSourceEl.appendChild(errBox);
    }
  }

  _renderNotes(workspaceId, relPath, notes) {
    this.tabNotesEl.innerHTML = '';

    const form = document.createElement('form');
    form.className = 'note-form';

    const tagSelect = document.createElement('select');
    for (const tag of ['architecture', 'refactor', 'security', 'tech-debt']) {
      const opt = document.createElement('option');
      opt.value = tag;
      opt.textContent = `Tag: ${tag}`;
      tagSelect.appendChild(opt);
    }

    const textarea = document.createElement('textarea');
    textarea.rows = 3;
    textarea.placeholder = 'Document architectural decisions, refactor plans, or risk context...';
    textarea.required = true;

    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'btn btn-primary btn-sm';
    submit.textContent = 'Save Note to SQLite';

    form.append(tagSelect, textarea, submit);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!textarea.value.trim()) return;
      await this.callbacks.onAddNote(workspaceId, relPath, tagSelect.value, textarea.value.trim());
      textarea.value = '';
    });

    this.tabNotesEl.appendChild(form);

    if (notes.length === 0) {
      const empty = document.createElement('div');
      empty.style.color = '#667085';
      empty.style.fontSize = '12px';
      empty.textContent = 'No persisted notes for this module yet.';
      this.tabNotesEl.appendChild(empty);
      return;
    }

    for (const n of notes) {
      const item = document.createElement('div');
      item.className = 'note-item';

      const head = document.createElement('div');
      head.className = 'note-item-head';
      const tagSpan = document.createElement('span');
      tagSpan.textContent = `${n.tag.toUpperCase()} · ${n.created_at.slice(0, 10)}`;

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'ws-delete-btn';
      delBtn.textContent = '×';
      delBtn.title = 'Delete note';
      delBtn.addEventListener('click', () => this.callbacks.onDeleteNote(n.id));

      head.append(tagSpan, delBtn);

      const body = document.createElement('div');
      body.style.fontSize = '12px';
      body.textContent = n.note;

      item.append(head, body);
      this.tabNotesEl.appendChild(item);
    }
  }
}
