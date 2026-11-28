export function Charts({ charts, chart, zoom, full, collapsed, onToggle, onChart, onZoom, onFit, onFull, onExport, onPick, onReparent }) {
  if (!charts) {
    return <p className="muted chart-wait">Charts appear when the write finishes.</p>;
  }
  const view = charts[chart] || charts.flow;
  return (
    <section className={full ? "chart-panel is-fullscreen" : "chart-panel"} aria-label="Charts">
      <div className="chart-tools">
        <label className="model-label">
          Chart
          <select aria-label="Chart" value={chart} onChange={(event) => onChart(event.target.value)}>
            <option value="flow">Flow</option>
            <option value="hierarchy">Hierarchy</option>
            <option value="dependencies">Dependencies</option>
            <option value="architecture">Architecture</option>
            <option value="sequence">Sequence</option>
            <option value="data">Data</option>
            <option value="stats">Stats</option>
          </select>
        </label>
        <button type="button" onClick={onZoom}>Zoom</button>
        <button type="button" onClick={onFit}>Fit</button>
        <button type="button" onClick={onFull}>{full ? "Exit" : "Fullscreen"}</button>
        <button type="button" onClick={onExport}>Export SVG</button>
      </div>
      <div className="chart-stage" data-zoom={zoom}>
        <div style={{ width: `${Math.round(zoom * 100)}%` }}>
        {chart === "data" ? <DataChart spec={charts.data} /> : null}
        {chart === "stats" ? <DataChart spec={{ ...charts.stats, kind: "bar", title: "Execution stats" }} /> : null}
        {chart === "sequence" ? <SequenceChart spec={charts.sequence} /> : null}
        {chart === "hierarchy" ? <HierarchyChart spec={charts.flow} collapsed={collapsed} onToggle={onToggle} onPick={onPick} onReparent={onReparent} /> : null}
        {chart === "flow" || chart === "architecture" || chart === "dependencies" ? (
          <FlowChart spec={view} nested={chart === "architecture"} arrows={chart === "flow" || chart === "dependencies"} onPick={chart === "flow" ? onPick : null} />
        ) : null}
        </div>
      </div>
    </section>
  );
}

let draggedNode = "";

function HierarchyChart({ spec, collapsed, onToggle, onPick, onReparent }) {
  const nodes = spec?.nodes || [];
  const edges = spec?.edges || [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const children = new Map();
  for (const edge of edges) {
    const list = children.get(edge.from) || [];
    list.push(edge.to);
    children.set(edge.from, list);
  }
  const roots = nodes.filter((node) => !edges.some((edge) => edge.to === node.id));
  const rows = [];
  const walk = (id, depth) => {
    const node = byId.get(id);
    if (!node) return;
    const kids = children.get(id) || [];
    rows.push({ node, depth, kids: kids.length, open: !collapsed?.has(id) });
    if (kids.length && !collapsed?.has(id)) kids.forEach((kid) => walk(kid, depth + 1));
  };
  roots.forEach((node) => walk(node.id, 0));
  return (
    <div className="hierarchy" aria-label="Hierarchy">
      {rows.map((row) => (
        <div
          key={row.node.id}
          className="hierarchy-row"
          style={{ paddingLeft: 8 + row.depth * 16 }}
          data-node={row.node.path || row.node.id}
          draggable
          onDragStart={(event) => {
            draggedNode = row.node.path || row.node.id;
            event.dataTransfer?.setData("text/plain", draggedNode);
            if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const from = event.dataTransfer?.getData("text/plain") || draggedNode;
            const to = row.node.path || row.node.id;
            draggedNode = "";
            if (from && from !== to) onReparent?.(from, to);
          }}
        >
          {row.kids ? (
            <button type="button" aria-label={row.open ? `Collapse ${row.node.label}` : `Expand ${row.node.label}`} onClick={() => onToggle?.(row.node.id)}>
              {row.open ? "▾" : "▸"}
            </button>
          ) : (
            <span className="hierarchy-gap" />
          )}
          <button type="button" data-node={row.node.path || row.node.id} onClick={() => onPick?.(row.node)}>{row.node.label}</button>
        </div>
      ))}
    </div>
  );
}

function FlowChart({ spec, nested, arrows, onPick }) {
  const nodes = spec?.nodes || [];
  const edges = spec?.edges || [];
  const width = 520;
  const boxW = arrows ? 168 : 220;
  const boxH = 32;
  let placed = nodes.map((node, index) => ({
    node,
    x: 16 + Math.min(node.depth - 1, 3) * (nested ? 28 : 18),
    y: 16 + index * 46,
  }));
  let height = Math.max(160, nodes.length * 46 + 24);
  if (arrows) {
    const byDepth = new Map();
    for (const node of nodes) {
      const row = byDepth.get(node.depth) || [];
      row.push(node);
      byDepth.set(node.depth, row);
    }
    const depths = [...byDepth.keys()].sort((a, b) => a - b);
    const rowH = 92;
    height = Math.max(160, depths.length * rowH + 8);
    const pos = new Map();
    depths.forEach((depth, row) => {
      const list = byDepth.get(depth);
      const total = list.length * boxW + Math.max(0, list.length - 1) * 28;
      let x = Math.max(12, (width - total) / 2);
      for (const node of list) {
        pos.set(node.id, { x, y: 12 + row * rowH });
        x += boxW + 28;
      }
    });
    placed = nodes.map((node) => ({ node, ...pos.get(node.id) }));
  }
  const at = new Map(placed.map((item) => [item.node.id, item]));
  return (
    <svg className="chart-svg" style={{ aspectRatio: `${width} / ${height}` }} data-chart="flow" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Flow chart">
      {arrows ? (
        <defs>
          <marker id="flow-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0 0 L8 4 L0 8 Z" fill="#f3f3f3" />
          </marker>
        </defs>
      ) : null}
      {arrows
        ? edges.map((edge) => {
            const from = at.get(edge.from);
            const to = at.get(edge.to);
            if (!from || !to) return null;
            const x1 = from.x + boxW / 2;
            const y1 = from.y + boxH;
            const x2 = to.x + boxW / 2;
            const y2 = to.y;
            const label = edge.label || `${edge.step || ""}. ${edge.title || ""}`.trim();
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy) || 1;
            const side = dx < 0 ? -1 : 1;
            const lx = x1 + dx * 0.46 + (dy / len) * 10 * side;
            const ly = y1 + dy * 0.46 + (-dx / len) * 10 * side;
            return (
              <g key={`${edge.from}-${edge.to}`} data-edge={label} style={{ pointerEvents: "none" }}>
                <line x1={x1} y1={y1} x2={x2} y2={y2 - 2} stroke="#f3f3f3" strokeWidth="1.5" markerEnd="url(#flow-arrow)" />
                <text x={lx} y={ly} fill="#f3f3f3" fontSize="11" textAnchor={side < 0 ? "end" : "start"}>{label}</text>
              </g>
            );
          })
        : null}
      {placed.map(({ node, x, y }) => (
        <g key={node.id} data-node={node.path} onClick={onPick ? () => onPick(node) : undefined} style={{ cursor: onPick ? "pointer" : "default" }}>
          <rect x={x} y={y} width={boxW} height={boxH} rx="8" fill="#2d2d2d" stroke="#f3f3f3" />
          <text x={x + 12} y={y + 21} fill="#f3f3f3" fontSize="13">{node.label}</text>
        </g>
      ))}
    </svg>
  );
}

function DataChart({ spec }) {
  const points = spec?.points || [];
  const kind = spec?.kind || "bar";
  const width = 520;
  const height = 220;
  const max = Math.max(1, ...points.map((point) => point.value));
  if (kind === "pie") {
    const total = points.reduce((sum, point) => sum + point.value, 0) || 1;
    let angle = -Math.PI / 2;
    const arcs = points.map((point, index) => {
      const slice = (point.value / total) * Math.PI * 2;
      const start = angle;
      angle += slice;
      const large = slice > Math.PI ? 1 : 0;
      const r = 70;
      const x1 = 110 + r * Math.cos(start);
      const y1 = 100 + r * Math.sin(start);
      const x2 = 110 + r * Math.cos(angle);
      const y2 = 100 + r * Math.sin(angle);
      return <path key={point.label} d={`M110 100 L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`} fill={index % 2 ? "#6d9cff" : "#f3f3f3"} stroke="#2d2d2d" />;
    });
    return (
      <svg className="chart-svg" style={{ aspectRatio: `${width} / ${height}` }} data-chart="data" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Data chart">
        {arcs}
        {points.map((point, index) => (
          <text key={point.label} x="210" y={28 + index * 18} fill="#f3f3f3" fontSize="12">{point.label} {point.value}</text>
        ))}
      </svg>
    );
  }
  if (kind === "line") {
    const step = points.length > 1 ? 460 / (points.length - 1) : 0;
    const coords = points.map((point, index) => `${30 + index * step},${170 - (point.value / max) * 130}`).join(" ");
    return (
      <svg className="chart-svg" style={{ aspectRatio: `${width} / ${height}` }} data-chart="data" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Data chart">
        <polyline points={coords} fill="none" stroke="#6d9cff" strokeWidth="2" />
        {points.map((point, index) => (
          <text key={point.label} x={24 + index * step} y="208" fill="#f3f3f3" fontSize="11">{point.label}</text>
        ))}
      </svg>
    );
  }
  const gap = 520 / Math.max(points.length, 1);
  return (
    <svg className="chart-svg" style={{ aspectRatio: `${width} / ${height}` }} data-chart="data" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Data chart">
      {points.map((point, index) => {
        const bar = (point.value / max) * 130;
        return (
          <g key={point.label}>
            <rect x={20 + index * gap} y={160 - bar} width={Math.max(18, gap - 28)} height={bar} fill="#6d9cff" />
            <text x={20 + index * gap} y="198" fill="#f3f3f3" fontSize="11">{point.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function SequenceChart({ spec }) {
  const actors = spec?.actors || [];
  const width = 520;
  const height = 180;
  const gap = actors.length > 1 ? 460 / (actors.length - 1) : 0;
  return (
    <svg className="chart-svg" style={{ aspectRatio: `${width} / ${height}` }} data-chart="sequence" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Sequence chart">
      {actors.map((actor, index) => (
        <g key={actor}>
          <rect x={16 + index * gap} y="12" width="90" height="28" rx="8" fill="#2d2d2d" stroke="#f3f3f3" />
          <text x={24 + index * gap} y="30" fill="#f3f3f3" fontSize="12">{actor}</text>
          <line x1={61 + index * gap} y1="40" x2={61 + index * gap} y2="160" stroke="#4a4a4a" />
        </g>
      ))}
    </svg>
  );
}
