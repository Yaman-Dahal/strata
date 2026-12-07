/**
 * Formats a snapshot detail record into a publication-grade Markdown architecture dossier.
 */
export function exportSnapshotMarkdown(detail) {
  const { workspace, snapshot, modules, cycles, findings, notes } = detail;
  const topGravity = [...modules].sort((a, b) => b.gravityScore - a.gravityScore).slice(0, 10);
  const topComplex = [...modules].sort((a, b) => b.complexity - a.complexity).slice(0, 10);

  const lines = [
    `# Strata Architecture Report — ${workspace.name}`,
    '',
    `- **Root Path:** \`${workspace.root_path}\``,
    `- **Snapshot:** ${snapshot.label} (#${snapshot.id})`,
    `- **Generated:** ${snapshot.created_at}`,
    `- **Health Score:** **${snapshot.health_score}/100**`,
    `- **Modules:** ${snapshot.file_count} | **Internal Edges:** ${snapshot.edge_count} | **Total LOC:** ${snapshot.total_loc}`,
    `- **Avg Complexity:** ${snapshot.avg_complexity} | **Cycles:** ${snapshot.cycle_count} | **Security Findings:** ${snapshot.finding_count}`,
    '',
    '## Architectural Gravity (Top Core Modules)',
    '',
    '| Module | Language | Gravity | Ca (In) | Ce (Out) | Complexity | LOC |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |'
  ];

  for (const m of topGravity) {
    lines.push(
      `| \`${m.relPath}\` | ${m.language} | ${m.gravityScore} | ${m.afferentCoupling} | ${m.efferentCoupling} | ${m.complexity} | ${m.loc} |`
    );
  }

  lines.push('', '## Complexity Hotspots', '', '| Module | Complexity | Max Nesting | Functions | Instability |', '| --- | ---: | ---: | ---: | ---: |');
  for (const m of topComplex) {
    lines.push(
      `| \`${m.relPath}\` | ${m.complexity} | ${m.maxNesting} | ${m.functionCount} | ${m.instability} |`
    );
  }

  lines.push('', '## Circular Dependency Clusters (Tarjan SCC)');
  if (cycles.length === 0) {
    lines.push('', '_No circular dependency clusters detected._');
  } else {
    for (const c of cycles) {
      lines.push('', `### Cycle #${c.cycleIndex} (${c.nodeCount} modules)`);
      for (const member of c.members) {
        lines.push(`- \`${member}\``);
      }
    }
  }

  lines.push('', '## Static Security Findings');
  if (findings.length === 0) {
    lines.push('', '_No security findings detected._');
  } else {
    lines.push('', '| Severity | Rule | File | Line | Title | Status |', '| --- | --- | --- | ---: | --- | --- |');
    for (const f of findings) {
      lines.push(`| ${f.severity.toUpperCase()} | ${f.rule_id} | \`${f.rel_path}\` | ${f.line_number} | ${f.title} | ${f.status} |`);
    }
  }

  if (notes.length > 0) {
    lines.push('', '## Architecture Notes');
    for (const n of notes) {
      lines.push(`- **[\`${n.rel_path}\`]** (${n.tag}): ${n.note}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}
