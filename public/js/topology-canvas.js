export class TopologyCanvas {
  constructor(canvas, tooltipEl, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tooltipEl = tooltipEl;
    this.callbacks = callbacks;

    this.nodes = [];
    this.edges = [];
    this.nodeMap = new Map();
    this.findingSeverityByPath = new Map();

    this.layoutMode = 'force'; // 'force' | 'layered' | 'radial'
    this.filterMode = 'all'; // 'all' | 'cycles' | 'risky'
    this.physicsPaused = false;
    this.blastData = null;
    this.selectedPath = null;
    this.hoveredPath = null;
    this.spotlightCycleId = null;

    this.camera = { x: 0, y: 0, zoom: 1 };
    this.draggingNode = null;
    this.panning = false;
    this.dragMoved = false;
    this.lastPointer = { x: 0, y: 0 };
    this.time = 0;

    this._bindEvents();
    this._resize();
    this._loop = this._loop.bind(this);
    this.rafId = requestAnimationFrame(this._loop);
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
  }

  setData(detail) {
    const oldPos = new Map(this.nodes.map((n) => [n.relPath, { x: n.x, y: n.y }]));
    this.findingSeverityByPath.clear();
    for (const f of detail.findings) {
      if (f.status === 'resolved') continue;
      const cur = this.findingSeverityByPath.get(f.relPath);
      const rank = { critical: 4, high: 3, medium: 2, low: 1 };
      if (!cur || (rank[f.severity] ?? 0) > (rank[cur] ?? 0)) {
        this.findingSeverityByPath.set(f.relPath, f.severity);
      }
    }

    const count = Math.max(1, detail.modules.length);
    this.nodes = detail.modules.map((mod, idx) => {
      const prev = oldPos.get(mod.relPath);
      const angle = (idx / count) * Math.PI * 2;
      const radius = 140 + (idx % 3) * 65;
      return {
        ...mod,
        x: prev ? prev.x : Math.cos(angle) * radius,
        y: prev ? prev.y : Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        targetX: 0,
        targetY: 0,
        radius: Math.max(14, Math.min(34, 13 + Math.sqrt(mod.gravityScore + 4) * 1.9))
      };
    });

    this.nodeMap = new Map(this.nodes.map((n) => [n.relPath, n]));
    this.edges = detail.dependencies.filter((d) => !d.isExternal && d.targetRelPath && this.nodeMap.has(d.targetRelPath));

    this._computeStaticTargets();
    if (this.layoutMode !== 'force') {
      for (const n of this.nodes) {
        n.x = n.targetX;
        n.y = n.targetY;
      }
    }
    this.fitToView();
  }

  setLayoutMode(mode) {
    this.layoutMode = mode;
    this._computeStaticTargets();
    this.physicsPaused = false;
  }

  setFilterMode(mode) {
    this.filterMode = mode;
  }

  setSelectedPath(relPath) {
    this.selectedPath = relPath;
  }

  setBlastData(blastData) {
    this.blastData = blastData;
  }

  spotlightCycle(cycleId) {
    this.spotlightCycleId = cycleId;
    if (cycleId !== null) {
      const members = this.nodes.filter((n) => n.cycleId === cycleId);
      if (members.length > 0) {
        const cx = members.reduce((a, b) => a + b.x, 0) / members.length;
        const cy = members.reduce((a, b) => a + b.y, 0) / members.length;
        this.camera.x = -cx;
        this.camera.y = -cy;
        this.camera.zoom = 1.15;
      }
    }
  }

  togglePause() {
    this.physicsPaused = !this.physicsPaused;
    return this.physicsPaused;
  }

  zoomBy(factor) {
    this.camera.zoom = Math.max(0.25, Math.min(3.2, this.camera.zoom * factor));
  }

  fitToView() {
    const visible = this._visibleNodes();
    if (visible.length === 0) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of visible) {
      minX = Math.min(minX, n.x - 60);
      maxX = Math.max(maxX, n.x + 60);
      minY = Math.min(minY, n.y - 60);
      maxY = Math.max(maxY, n.y + 60);
    }
    const w = this.canvas.clientWidth || 800;
    const h = this.canvas.clientHeight || 500;
    const spanX = Math.max(200, maxX - minX);
    const spanY = Math.max(200, maxY - minY);
    this.camera.zoom = Math.max(0.35, Math.min(1.35, Math.min(w / spanX, h / spanY) * 0.84));
    this.camera.x = -(minX + maxX) / 2;
    this.camera.y = -(minY + maxY) / 2;
  }

  _visibleNodes() {
    return this.nodes.filter((n) => {
      if (this.filterMode === 'cycles') return n.inCycle;
      if (this.filterMode === 'risky') return n.complexity >= 8 || this.findingSeverityByPath.has(n.relPath) || n.inCycle;
      return true;
    });
  }

  _computeStaticTargets() {
    const nCount = this.nodes.length;
    if (nCount === 0) return;

    if (this.layoutMode === 'radial') {
      const sorted = [...this.nodes].sort((a, b) => b.gravityScore - a.gravityScore);
      sorted.forEach((node, idx) => {
        if (idx === 0) {
          node.targetX = 0;
          node.targetY = 0;
        } else {
          const ring = Math.floor((idx - 1) / 8) + 1;
          const slot = (idx - 1) % 8;
          const totalInRing = Math.min(8, sorted.length - 1 - (ring - 1) * 8);
          const angle = (slot / Math.max(1, totalInRing)) * Math.PI * 2 + ring * 0.4;
          const r = ring * 155;
          node.targetX = Math.cos(angle) * r;
          node.targetY = Math.sin(angle) * r;
        }
      });
    } else if (this.layoutMode === 'layered') {
      // Layer by topological depth heuristic (instability: 0 = core bottom, 1 = entry top)
      const buckets = new Map();
      for (const node of this.nodes) {
        const layer = Math.round((1 - node.instability) * 4);
        if (!buckets.has(layer)) buckets.set(layer, []);
        buckets.get(layer).push(node);
      }
      const keys = Array.from(buckets.keys()).sort((a, b) => a - b);
      const yStep = 135;
      const yOffset = -((keys.length - 1) * yStep) / 2;
      keys.forEach((key, rowIdx) => {
        const row = buckets.get(key).sort((a, b) => a.relPath.localeCompare(b.relPath));
        const xStep = 155;
        const xOffset = -((row.length - 1) * xStep) / 2;
        row.forEach((node, colIdx) => {
          node.targetX = xOffset + colIdx * xStep;
          node.targetY = yOffset + rowIdx * yStep;
        });
      });
    }
  }

  _stepPhysics() {
    if (this.physicsPaused || this.nodes.length === 0) return;

    if (this.layoutMode !== 'force') {
      for (const n of this.nodes) {
        if (n === this.draggingNode) continue;
        n.x += (n.targetX - n.x) * 0.12;
        n.y += (n.targetY - n.y) * 0.12;
      }
      return;
    }

    const visible = this._visibleNodes();
    const visibleSet = new Set(visible.map((n) => n.relPath));

    // Repulsion between nodes
    for (let i = 0; i < visible.length; i += 1) {
      const a = visible[i];
      for (let j = i + 1; j < visible.length; j += 1) {
        const b = visible[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          dx = 1;
          dy = 1;
          distSq = 2;
        }
        const dist = Math.sqrt(distSq);
        const minDist = a.radius + b.radius + 95;
        const force = (minDist * minDist) / Math.max(180, distSq) * 1.4;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    // Spring attraction along edges
    for (const edge of this.edges) {
      if (!visibleSet.has(edge.sourceRelPath) || !visibleSet.has(edge.targetRelPath)) continue;
      const src = this.nodeMap.get(edge.sourceRelPath);
      const tgt = this.nodeMap.get(edge.targetRelPath);
      if (!src || !tgt) continue;
      const dx = tgt.x - src.x;
      const dy = tgt.y - src.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const ideal = edge.isCyclic ? 125 : 175;
      const force = (dist - ideal) * 0.018;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      src.vx += fx;
      src.vy += fy;
      tgt.vx -= fx;
      tgt.vy -= fy;
    }

    // Gentle center gravity + damping
    for (const n of visible) {
      if (n === this.draggingNode) continue;
      n.vx = (n.vx - n.x * 0.004) * 0.82;
      n.vy = (n.vy - n.y * 0.004) * 0.82;
      n.x += Math.max(-14, Math.min(14, n.vx));
      n.y += Math.max(-14, Math.min(14, n.vy));
    }
  }

  _loop(timestamp) {
    this.time = timestamp * 0.001;
    this._stepPhysics();
    this._draw();
    this.rafId = requestAnimationFrame(this._loop);
  }

  _worldFromClient(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left - rect.width / 2;
    const sy = clientY - rect.top - rect.height / 2;
    return {
      x: sx / this.camera.zoom - this.camera.x,
      y: sy / this.camera.zoom - this.camera.y
    };
  }

  _hitTest(worldX, worldY) {
    const visible = this._visibleNodes();
    for (let i = visible.length - 1; i >= 0; i -= 1) {
      const n = visible[i];
      const dx = worldX - n.x;
      const dy = worldY - n.y;
      if (dx * dx + dy * dy <= (n.radius + 6) * (n.radius + 6)) {
        return n;
      }
    }
    return null;
  }

  _draw() {
    const ctx = this.ctx;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;

    const dpr = window.devicePixelRatio || 1;
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.translate(w / 2, h / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(this.camera.x, this.camera.y);

    const visible = this._visibleNodes();
    const visibleSet = new Set(visible.map((n) => n.relPath));

    const blastHopMap = new Map();
    const blastEdgeSet = new Set();
    if (this.blastData) {
      blastHopMap.set(this.blastData.origin, 0);
      for (const layer of this.blastData.layers) {
        blastHopMap.set(layer.relPath, layer.hop);
      }
      for (const edge of this.blastData.impactedEdges) {
        blastEdgeSet.add(`${edge.source}->${edge.target}`);
      }
    }

    const focusSet = new Set();
    if (this.hoveredPath) {
      focusSet.add(this.hoveredPath);
      for (const e of this.edges) {
        if (e.sourceRelPath === this.hoveredPath) focusSet.add(e.targetRelPath);
        if (e.targetRelPath === this.hoveredPath) focusSet.add(e.sourceRelPath);
      }
    }

    // 1. Draw edges with curved quadratic paths and animated signal pulses
    for (const edge of this.edges) {
      if (!visibleSet.has(edge.sourceRelPath) || !visibleSet.has(edge.targetRelPath)) continue;
      const src = this.nodeMap.get(edge.sourceRelPath);
      const tgt = this.nodeMap.get(edge.targetRelPath);
      if (!src || !tgt) continue;

      const edgeKey = `${edge.sourceRelPath}->${edge.targetRelPath}`;
      const isBlastEdge = blastEdgeSet.has(edgeKey);
      const isHoveredEdge =
        this.hoveredPath && (edge.sourceRelPath === this.hoveredPath || edge.targetRelPath === this.hoveredPath);

      const dimmed =
        (this.hoveredPath && !isHoveredEdge) ||
        (this.blastData && !isBlastEdge) ||
        (this.spotlightCycleId !== null && (src.cycleId !== this.spotlightCycleId || tgt.cycleId !== this.spotlightCycleId));

      const dx = tgt.x - src.x;
      const dy = tgt.y - src.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const nx = -dy / dist;
      const ny = dx / dist;
      const curveOffset = edge.isCyclic ? 26 : 14;
      const cx = (src.x + tgt.x) / 2 + nx * curveOffset;
      const cy = (src.y + tgt.y) / 2 + ny * curveOffset;

      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.quadraticCurveTo(cx, cy, tgt.x, tgt.y);

      if (isBlastEdge) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 2.2;
      } else if (edge.isCyclic) {
        ctx.strokeStyle = dimmed ? 'rgba(244, 63, 94, 0.14)' : 'rgba(244, 63, 94, 0.68)';
        ctx.lineWidth = 1.7;
      } else if (isHoveredEdge) {
        ctx.strokeStyle = 'rgba(129, 140, 248, 0.88)';
        ctx.lineWidth = 1.8;
      } else {
        ctx.strokeStyle = dimmed ? 'rgba(255, 255, 255, 0.04)' : 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 1.1;
      }
      ctx.stroke();

      // Animated directional pulse along active/blast/cyclic edges
      if (isBlastEdge || isHoveredEdge || edge.isCyclic) {
        const speed = isBlastEdge ? 1.1 : 0.45;
        const t = isBlastEdge ? 1 - ((this.time * speed) % 1) : (this.time * speed) % 1;
        const px = (1 - t) * (1 - t) * src.x + 2 * (1 - t) * t * cx + t * t * tgt.x;
        const py = (1 - t) * (1 - t) * src.y + 2 * (1 - t) * t * cy + t * t * tgt.y;
        ctx.beginPath();
        ctx.arc(px, py, isBlastEdge ? 3.2 : 2.3, 0, Math.PI * 2);
        ctx.fillStyle = isBlastEdge ? '#38bdf8' : edge.isCyclic ? '#fb7185' : '#a5b4fc';
        ctx.fill();
      }
    }

    // 2. Blast origin expanding shockwave rings
    if (this.blastData && this.nodeMap.has(this.blastData.origin)) {
      const originNode = this.nodeMap.get(this.blastData.origin);
      for (let r = 0; r < 2; r += 1) {
        const phase = (this.time * 0.65 + r * 0.5) % 1;
        ctx.beginPath();
        ctx.arc(originNode.x, originNode.y, originNode.radius + phase * 65, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - phase) * 0.45})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }

    // 3. Draw nodes
    for (const node of visible) {
      const isSelected = node.relPath === this.selectedPath;
      const isHovered = node.relPath === this.hoveredPath;
      const blastHop = blastHopMap.get(node.relPath);
      const sev = this.findingSeverityByPath.get(node.relPath);

      const dimmed =
        (this.hoveredPath && !focusSet.has(node.relPath)) ||
        (this.blastData && blastHop === undefined) ||
        (this.spotlightCycleId !== null && node.cycleId !== this.spotlightCycleId);

      ctx.globalAlpha = dimmed ? 0.22 : 1;

      // Cycle dashed halo
      if (node.inCycle) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + 6, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // Node fill
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      if (blastHop === 0) {
        ctx.fillStyle = '#0ea5e9';
      } else if (blastHop !== undefined) {
        ctx.fillStyle = blastHop === 1 ? '#0369a1' : '#1e3a5f';
      } else if (node.gravityScore >= 60) {
        ctx.fillStyle = '#312e81';
      } else {
        ctx.fillStyle = '#151923';
      }
      ctx.fill();

      // Border ring
      ctx.lineWidth = isSelected || isHovered ? 2.4 : 1.4;
      if (isSelected || blastHop === 0) {
        ctx.strokeStyle = '#38bdf8';
      } else if (blastHop !== undefined) {
        ctx.strokeStyle = '#7dd3fc';
      } else if (node.inCycle) {
        ctx.strokeStyle = '#f43f5e';
      } else if (node.gravityScore >= 60) {
        ctx.strokeStyle = '#818cf8';
      } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      }
      ctx.stroke();

      // Security alert badge dot
      if (sev) {
        const bx = node.x + node.radius * 0.72;
        const by = node.y - node.radius * 0.72;
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = sev === 'critical' ? '#f43f5e' : '#fbbf24';
        ctx.fill();
        ctx.strokeStyle = '#07080a';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // Blast hop tag
      if (blastHop !== undefined && blastHop > 0) {
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.fillStyle = '#bae6fd';
        ctx.textAlign = 'center';
        ctx.fillText(`H${blastHop}`, node.x, node.y + 3);
      }

      // Node label
      ctx.font = isSelected || isHovered ? '600 11.5px Inter, sans-serif' : '500 10.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isSelected ? '#ffffff' : '#cbd5e1';
      ctx.fillText(node.name, node.x, node.y + node.radius + 14);

      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  exportSvg() {
    const visible = this._visibleNodes();
    if (visible.length === 0) return '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of visible) {
      minX = Math.min(minX, n.x - 80);
      minY = Math.min(minY, n.y - 60);
      maxX = Math.max(maxX, n.x + 80);
      maxY = Math.max(maxY, n.y + 60);
    }
    const w = Math.max(400, Math.round(maxX - minX));
    const h = Math.max(300, Math.round(maxY - minY));
    const visibleSet = new Set(visible.map((n) => n.relPath));

    const lines = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${Math.round(minX)} ${Math.round(minY)} ${w} ${h}" style="background:#07080a;font-family:Inter,sans-serif">`,
      '<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#64748b"/></marker></defs>'
    ];

    for (const e of this.edges) {
      if (!visibleSet.has(e.sourceRelPath) || !visibleSet.has(e.targetRelPath)) continue;
      const src = this.nodeMap.get(e.sourceRelPath);
      const tgt = this.nodeMap.get(e.targetRelPath);
      if (!src || !tgt) continue;
      const stroke = e.isCyclic ? '#f43f5e' : '#475569';
      lines.push(
        `<line x1="${src.x.toFixed(1)}" y1="${src.y.toFixed(1)}" x2="${tgt.x.toFixed(1)}" y2="${tgt.y.toFixed(1)}" stroke="${stroke}" stroke-width="1.4" stroke-opacity="0.7" marker-end="url(#arrow)"/>`
      );
    }

    for (const n of visible) {
      const stroke = n.inCycle ? '#f43f5e' : n.gravityScore >= 60 ? '#818cf8' : '#38bdf8';
      lines.push(
        `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.radius.toFixed(1)}" fill="#151923" stroke="${stroke}" stroke-width="2"/>`,
        `<text x="${n.x.toFixed(1)}" y="${(n.y + n.radius + 14).toFixed(1)}" text-anchor="middle" fill="#e2e8f0" font-size="11">${escapeXml(n.name)}</text>`
      );
    }

    lines.push('</svg>');
    return lines.join('\n');
  }

  _resize() {
    this._onResize = () => {};
    window.addEventListener('resize', this._onResize);
  }

  _bindEvents() {
    this.canvas.addEventListener('mousedown', (e) => {
      const world = this._worldFromClient(e.clientX, e.clientY);
      const hit = this._hitTest(world.x, world.y);
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.dragMoved = false;
      if (hit) {
        this.draggingNode = hit;
      } else {
        this.panning = true;
      }
    });

    window.addEventListener('mousemove', (e) => {
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) this.dragMoved = true;

      if (this.draggingNode) {
        this.draggingNode.x += dx / this.camera.zoom;
        this.draggingNode.y += dy / this.camera.zoom;
        this.draggingNode.vx = 0;
        this.draggingNode.vy = 0;
      } else if (this.panning) {
        this.camera.x += dx / this.camera.zoom;
        this.camera.y += dy / this.camera.zoom;
      } else if (e.target === this.canvas) {
        const world = this._worldFromClient(e.clientX, e.clientY);
        const hit = this._hitTest(world.x, world.y);
        this.hoveredPath = hit ? hit.relPath : null;
        this._updateTooltip(hit, e.clientX, e.clientY);
      }

      this.lastPointer = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('mouseup', () => {
      if (this.draggingNode && !this.dragMoved) {
        this.callbacks.onSelectModule?.(this.draggingNode.relPath);
      }
      this.draggingNode = null;
      this.panning = false;
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.hoveredPath = null;
      this.tooltipEl.classList.add('hidden');
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        this.zoomBy(factor);
      },
      { passive: false }
    );
  }

  _updateTooltip(node, clientX, clientY) {
    if (!node) {
      this.tooltipEl.classList.add('hidden');
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    this.tooltipEl.innerHTML = '';
    const title = document.createElement('strong');
    title.textContent = node.relPath;
    const meta = document.createElement('div');
    meta.style.color = '#98a2b3';
    meta.style.marginTop = '3px';
    meta.textContent = `Gravity ${node.gravityScore} · Complexity ${node.complexity} · Ca:${node.afferentCoupling} Ce:${node.efferentCoupling}`;
    this.tooltipEl.append(title, meta);

    this.tooltipEl.style.left = `${Math.min(rect.width - 240, clientX - rect.left + 14)}px`;
    this.tooltipEl.style.top = `${Math.max(10, clientY - rect.top - 10)}px`;
    this.tooltipEl.classList.remove('hidden');
  }
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
