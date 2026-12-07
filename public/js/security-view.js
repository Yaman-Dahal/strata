export function renderSecurityList(container, detail, filters, { onTriage, onJumpToSource }) {
  container.innerHTML = '';
  if (!detail) return;

  const filtered = detail.findings.filter((f) => {
    if (filters.severity !== 'all' && f.severity !== filters.severity) return false;
    if (filters.status !== 'all' && f.status !== filters.status) return false;
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML =
      '<div class="inspector-empty"><h3>Zero Matching Findings</h3><p>No SAST alerts match the active severity and triage filters.</p></div>';
    return;
  }

  for (const finding of filtered) {
    const card = document.createElement('article');
    card.className = 'finding-card';

    const top = document.createElement('div');
    top.className = 'finding-top';

    const sev = document.createElement('span');
    sev.className = `sev-badge sev-${finding.severity}`;
    sev.textContent = finding.severity;

    const title = document.createElement('span');
    title.className = 'finding-title';
    title.textContent = finding.title;

    const rule = document.createElement('span');
    rule.className = 'finding-rule';
    rule.textContent = `${finding.rule_id} · ${finding.category}`;

    top.append(sev, title, rule);

    const desc = document.createElement('div');
    desc.style.color = '#98a2b3';
    desc.style.fontSize = '12px';
    desc.textContent = finding.description;

    const code = document.createElement('pre');
    code.className = 'finding-code';
    code.textContent = `${finding.line_number}: ${finding.code_excerpt}`;

    const actions = document.createElement('div');
    actions.className = 'finding-actions';

    const locBtn = document.createElement('button');
    locBtn.type = 'button';
    locBtn.className = 'finding-location';
    locBtn.textContent = `${finding.rel_path}:${finding.line_number} — Inspect source`;
    locBtn.addEventListener('click', () => onJumpToSource(finding.rel_path, finding.line_number));

    const triagePills = document.createElement('div');
    triagePills.className = 'triage-pills';

    for (const status of ['open', 'acknowledged', 'resolved']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `triage-btn${finding.status === status ? ' active' : ''}`;
      btn.textContent = status;
      btn.addEventListener('click', () => onTriage(finding.id, status));
      triagePills.appendChild(btn);
    }

    actions.append(locBtn, triagePills);
    card.append(top, desc, code, actions);
    container.appendChild(card);
  }
}
