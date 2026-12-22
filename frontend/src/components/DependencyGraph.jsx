/**
 * components/DependencyGraph.jsx — interactive dependency map over
 * GET /dependencies/graph ({ nodes, edges }).
 *
 * An edge means "<source> depends on <dependsOn>", so the layout is layered by
 * depth: nothing-depends-on-me sits in column 0 (the entry points) and each
 * further dependency sits one column to the right. Hover a node to light up its
 * edges, click to select it (the parent page shows the detail panel). Zoom in /
 * out / fit changes the scale of the inner group; the wrapper scrolls when the
 * map is wider than the card, so nothing is ever clipped.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { SERVICE_STATUS_TONES } from '../utils/constants.js';

const NODE_W = 176;
const NODE_H = 58;
const COL_GAP = 104;
const ROW_GAP = 22;
const PAD = 28;

const TONE_STROKE = {
  ok: 'var(--color-ok)',
  warn: 'var(--color-warn)',
  fail: 'var(--color-fail)',
  crit: 'var(--color-crit)',
};

const idOf = (v) => (v && typeof v === 'object' ? String(v._id ?? v.id) : String(v));

export default function DependencyGraph({ nodes = [], edges = [], selectedId, onSelect }) {
  const [scale, setScale] = useState(1);
  const [hoverId, setHoverId] = useState(null);
  const scrollRef = useRef(null);

  const layout = useMemo(() => {
    const ids = nodes.map(idOf);
    const known = new Set(ids);
    const clean = edges.filter(
      (e) => known.has(idOf(e.sourceServiceId)) && known.has(idOf(e.dependsOnServiceId)),
    );

    // depth(x) = 0 when nothing depends on x, else 1 + deepest dependent.
    const dependents = new Map(); // x -> [nodes that depend on x]
    clean.forEach((e) => {
      const target = idOf(e.dependsOnServiceId);
      if (!dependents.has(target)) dependents.set(target, []);
      dependents.get(target).push(idOf(e.sourceServiceId));
    });

    const depth = new Map();
    const resolve = (id, trail) => {
      if (depth.has(id)) return depth.get(id);
      if (trail.has(id)) return 0; // defensive: cycles are rejected by the API
      trail.add(id);
      const ups = dependents.get(id) || [];
      const d = ups.length === 0 ? 0 : 1 + Math.max(...ups.map((u) => resolve(u, trail)));
      trail.delete(id);
      depth.set(id, d);
      return d;
    };
    ids.forEach((id) => resolve(id, new Set()));

    const byColumn = new Map();
    ids.forEach((id) => {
      const d = depth.get(id) || 0;
      if (!byColumn.has(d)) byColumn.set(d, []);
      byColumn.get(d).push(id);
    });

    const columns = [...byColumn.keys()].sort((a, b) => a - b);
    const rows = Math.max(1, ...columns.map((c) => byColumn.get(c).length));
    const pos = new Map();
    columns.forEach((col, ci) => {
      const list = byColumn.get(col).slice().sort((a, b) => {
        const na = nodes.find((n) => idOf(n._id) === a)?.name || '';
        const nb = nodes.find((n) => idOf(n._id) === b)?.name || '';
        return na.localeCompare(nb);
      });
      const blockH = list.length * NODE_H + (list.length - 1) * ROW_GAP;
      const top = PAD + (rows * NODE_H + (rows - 1) * ROW_GAP - blockH) / 2;
      list.forEach((id, ri) => {
        pos.set(id, { x: PAD + ci * (NODE_W + COL_GAP), y: top + ri * (NODE_H + ROW_GAP) });
      });
    });

    return {
      pos,
      clean,
      width: PAD * 2 + columns.length * NODE_W + Math.max(0, columns.length - 1) * COL_GAP,
      height: PAD * 2 + rows * NODE_H + Math.max(0, rows - 1) * ROW_GAP,
      columnCount: columns.length,
    };
  }, [nodes, edges]);

  useEffect(() => {
    if (!selectedId || !scrollRef.current) return;
    const spot = layout.pos.get(String(selectedId));
    if (!spot) return;
    scrollRef.current.scrollTo({
      left: Math.max(0, (spot.x + NODE_W / 2) * scale - scrollRef.current.clientWidth / 2),
      behavior: 'smooth',
    });
  }, [selectedId, scale, layout]);

  const activeId = hoverId || selectedId;
  const isActiveEdge = (e) =>
    activeId && (idOf(e.sourceServiceId) === activeId || idOf(e.dependsOnServiceId) === activeId);

  if (nodes.length === 0) return null;

  const zoom = (delta) => setScale((s) => Math.min(2, Math.max(0.6, +(s + delta).toFixed(2))));

  return (
    <div className="flex flex-col gap-2">
      <div className="no-print flex items-center justify-between gap-2">
        <p className="text-[0.7rem] text-faint">
          {nodes.length} service{nodes.length === 1 ? '' : 's'} · {layout.clean.length} edge
          {layout.clean.length === 1 ? '' : 's'} · {layout.columnCount} layer
          {layout.columnCount === 1 ? '' : 's'} — arrow points at the dependency
        </p>
        <div className="flex items-center gap-1">
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => zoom(-0.1)} aria-label="Zoom out">
            <ZoomOut aria-hidden="true" size={15} />
          </button>
          <span className="w-11 text-center text-xs font-bold tabular-nums text-muted">
            {Math.round(scale * 100)}%
          </span>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => zoom(0.1)} aria-label="Zoom in">
            <ZoomIn aria-hidden="true" size={15} />
          </button>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => setScale(1)} aria-label="Fit to actual size">
            <Maximize2 aria-hidden="true" size={15} />
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="overflow-x-auto rounded-lg border border-line bg-ink/50">
        <svg
          width={layout.width * scale}
          height={layout.height * scale}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="img"
          aria-label="Service dependency graph"
        >
          <g transform={`scale(${scale})`}>
            {layout.clean.map((e) => {
              const from = layout.pos.get(idOf(e.sourceServiceId));
              const to = layout.pos.get(idOf(e.dependsOnServiceId));
              if (!from || !to) return null;
              const x1 = from.x + NODE_W;
              const y1 = from.y + NODE_H / 2;
              const x2 = to.x;
              const y2 = to.y + NODE_H / 2;
              const mid = Math.max(28, (x2 - x1) / 2);
              const active = isActiveEdge(e);
              return (
                <path
                  key={`${idOf(e.sourceServiceId)}-${idOf(e.dependsOnServiceId)}`}
                  d={`M ${x1} ${y1} C ${x1 + mid} ${y1}, ${x2 - mid} ${y2}, ${x2 - 8} ${y2}`}
                  fill="none"
                  markerEnd="url(#rx-arrow)"
                  stroke={active ? 'var(--color-accent)' : 'var(--color-line)'}
                  strokeWidth={active ? 2 : 1.4}
                  style={{ transition: 'stroke 0.2s ease' }}
                />
              );
            })}

            <defs>
              <marker id="rx-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-accent)" />
              </marker>
            </defs>

            {nodes.map((node) => {
              const id = idOf(node._id);
              const spot = layout.pos.get(id);
              if (!spot) return null;
              const tone = SERVICE_STATUS_TONES[node.status] || 'info';
              const selected = String(selectedId) === id;
              const dim = activeId && !selected && id !== activeId &&
                !layout.clean.some((e) => isActiveEdge(e) && (idOf(e.sourceServiceId) === id || idOf(e.dependsOnServiceId) === id));
              return (
                <g
                  key={id}
                  transform={`translate(${spot.x} ${spot.y})`}
                  className="cursor-pointer focus:outline-none"
                  opacity={dim ? 0.42 : 1}
                  onMouseEnter={() => setHoverId(id)}
                  onMouseLeave={() => setHoverId((cur) => (cur === id ? null : cur))}
                  onClick={() => onSelect?.(selected ? null : id)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      onSelect?.(selected ? null : id);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`${node.name}, ${node.type}, ${node.status}`}
                  aria-pressed={selected}
                >
                  <rect
                    width={NODE_W}
                    height={NODE_H}
                    rx={10}
                    fill={selected ? 'var(--color-elevated)' : 'var(--color-surface)'}
                    stroke={selected ? 'var(--color-accent)' : TONE_STROKE[tone] || 'var(--color-line)'}
                    strokeWidth={selected ? 2 : 1}
                  />
                  <circle cx={16} cy={NODE_H / 2 - 8} r={4} fill={TONE_STROKE[tone] || 'var(--color-faint)'} />
                  <text x={28} y={NODE_H / 2 - 4} fill="var(--color-fog)" fontSize="12" fontWeight="700">
                    {node.name.length > 20 ? `${node.name.slice(0, 19)}…` : node.name}
                  </text>
                  <text x={16} y={NODE_H / 2 + 14} fill="var(--color-faint)" fontSize="10" fontWeight="600">
                    {node.type} · {node.status}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}
