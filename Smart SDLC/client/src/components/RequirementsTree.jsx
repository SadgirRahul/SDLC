import React, { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import Tree from "react-d3-tree";
import { ArrowDownFromLine, ArrowRightFromLine, ChevronsDownUp, ChevronsUpDown, Maximize, Minus, Plus, Search, X } from "lucide-react";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const PRIORITY = { High: "#dc2626", Medium: "#f59e0b", Low: "#64748b" };
const BRANCH = {
  functional: { fill: "#185fa5", soft: "#e6f1fb", text: "#0c447c", label: "Functional" },
  nonFunctional: { fill: "#1d9e75", soft: "#e1f5ee", text: "#085041", label: "Non-functional" },
};
const HEALTH = { good: "#10b981", warn: "#f59e0b", bad: "#ef4444", none: "#cbd5e1" };
const HEALTH_LABEL = { good: "On track", warn: "At risk", bad: "Broken", none: "Not traced yet" };

const LEAF_W = 270;
const LEAF_H = 54;
const NODE_SIZE = { x: 215, y: 64 };
const SPREAD = 1.2; // extra gap between different categories
// Top-down layout: narrower, taller requirement cards spread in a row.
const DOWN_W = 152;
const DOWN_H = 96;
const DOWN_NODE = { x: 168, y: 130 };
// Column layout (top-down): each category is a column, its requirements stacked under it.
const COL_W = 166;
const BRANCH_GAP = 36;
const ROW = { root: 0, branch: 72, category: 148, cards: 210 };
const CARD_GAP = 12;
const elbow = (x1, y1, x2, y2) => {
  const mid = (y1 + y2) / 2;
  return `M${x1},${y1} V${mid} H${x2} V${y2}`;
};
const DOWN_PILL_MAX = 152;

/** Split text into at most `maxLines` lines of about `width` characters (last line gets "…"). */
const wrap = (text, width, maxLines) => {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > width && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else line = (line + " " + w).trim();
  }
  if (lines.length < maxLines && line) lines.push(line);
  const used = lines.join(" ").length;
  if (used < String(text || "").replace(/\s+/g, " ").trim().length) {
    const last = lines[lines.length - 1] || "";
    lines[lines.length - 1] = `${last.slice(0, Math.max(0, width - 1))}…`;
  }
  return lines.slice(0, maxLines);
};
const ROOT_HALF = 115; // half the widest root pill

const snippet = (text, max) => {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/** Lifecycle checkpoints for one requirement: design, code, tests (from the traceability API). */
const checkpoints = (row) => {
  if (!row) return [];
  const tone = (ok, warn, bad) => (ok ? "good" : warn ? "warn" : bad ? "bad" : "none");
  return [
    { key: "D", label: "Design", tone: !row.design ? "none" : tone(row.design.status === "covered", false, row.design.status === "uncovered") },
    {
      key: "C",
      label: "Code",
      tone: !row.code ? "none" : tone(row.code.status === "implemented", row.code.status === "partial", row.code.status === "missing"),
    },
    {
      key: "T",
      label: "Tests",
      tone: !row.tests ? "none" : tone(row.tests.status === "passing", row.tests.status === "untested" || row.tests.status === "manual", row.tests.status === "failing"),
    },
  ];
};

/**
 * Requirements as an interactive mind map: project → functional / non-functional → category → requirement.
 * Leaves can be coloured by priority or by lifecycle health (designed? built? tested?), and clicking any
 * node opens its details, including where the requirement went in later phases.
 */
const RequirementsTree = ({ requirements, projectId, projectName }) => {
  const fr = requirements?.functional_requirements || [];
  const nfr = requirements?.non_functional_requirements || [];
  const wrapRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(0.85);
  const [translate, setTranslate] = useState({ x: 90, y: 300 });
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [selected, setSelected] = useState(null); // { kind: "leaf" | "group", id, title, items }
  const [query, setQuery] = useState("");
  const [colourBy, setColourBy] = useState("priority");
  const [layout, setLayout] = useState(() => {
    try {
      return localStorage.getItem("req-tree-layout") || "down";
    } catch {
      return "down";
    }
  });
  const down = layout === "down";
  const chooseLayout = (next) => {
    setLayout(next);
    try {
      localStorage.setItem("req-tree-layout", next);
    } catch {
      /* storage unavailable */
    }
  };
  const svgRef = useRef(null);
  const drag = useRef(null);
  const view = useRef({ zoom: 0.85, translate: { x: 0, y: 0 } });
  const [trace, setTrace] = useState(null);

  useEffect(() => {
    if (!projectId) return undefined;
    let cancelled = false;
    axios
      .get(`${API_BASE_URL}/api/projects/${projectId}/traceability`)
      .then((r) => !cancelled && setTrace(new Map(r.data.rows.map((row) => [row.id, row]))))
      .catch(() => !cancelled && setTrace(null));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const groups = useMemo(() => {
    const build = (items, branch) => {
      const map = new Map(); // lower-cased category -> { name, items }, so "security" and "Security" merge
      items.forEach((r) => {
        const name = String(r.category || "General").trim() || "General";
        const key = name.toLowerCase();
        if (!map.has(key)) map.set(key, { name: name[0].toUpperCase() + name.slice(1), items: [] });
        map.get(key).items.push(r);
      });
      return [...map.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, g]) => ({ id: `${branch}:${key}`, name: g.name, branch, items: g.items }));
    };
    return { functional: build(fr, "functional"), nonFunctional: build(nfr, "nonFunctional") };
  }, [fr, nfr]);

  const q = query.trim().toLowerCase();
  const matches = (r) => !q || `${r.id} ${r.description} ${r.category}`.toLowerCase().includes(q);
  const matchCount = q ? [...fr, ...nfr].filter(matches).length : 0;

  const data = useMemo(() => {
    const branchNode = (key, list, all) => ({
      name: BRANCH[key].label,
      attributes: { kind: "branch", branch: key, count: all.length, id: key },
      children: list.map((g) => ({
        name: g.name,
        attributes: { kind: "category", branch: key, count: g.items.length, id: g.id, collapsed: collapsed.has(g.id) },
        children: collapsed.has(g.id)
          ? []
          : g.items.map((r) => ({ name: r.id, attributes: { kind: "leaf", branch: key, id: r.id }, req: r })),
      })),
    });
    return {
      name: projectName || "Requirements",
      attributes: { kind: "root", count: fr.length + nfr.length, id: "root" },
      children: [
        ...(groups.functional.length ? [branchNode("functional", groups.functional, fr)] : []),
        ...(groups.nonFunctional.length ? [branchNode("nonFunctional", groups.nonFunctional, nfr)] : []),
      ],
    };
  }, [groups, collapsed, projectName, fr, nfr]);

  const visibleLeaves = useMemo(
    () => [...groups.functional, ...groups.nonFunctional].reduce((n, g) => n + (collapsed.has(g.id) ? 1 : g.items.length), 0),
    [groups, collapsed]
  );

  view.current = { zoom, translate };

  /** Top-down column layout: positions for every node and the connecting lines. */
  const columns = useMemo(() => {
    const nodes = [];
    const links = [];
    const branches = [];
    let x = 0;
    [
      ["functional", groups.functional, fr],
      ["nonFunctional", groups.nonFunctional, nfr],
    ].forEach(([key, gs, all]) => {
      if (!gs.length) return;
      const cats = gs.map((g) => {
        const cx = x + COL_W / 2;
        x += COL_W;
        return { cx, g, isCollapsed: collapsed.has(g.id) };
      });
      x += BRANCH_GAP;
      branches.push({ key, bx: (cats[0].cx + cats[cats.length - 1].cx) / 2, cats, count: all.length });
    });
    if (!branches.length) return { nodes, links, width: 0, height: 0 };
    const rootX = (branches[0].bx + branches[branches.length - 1].bx) / 2;
    nodes.push({ key: "root", x: rootX, y: ROW.root, datum: { name: projectName || "Requirements", attributes: { kind: "root", count: fr.length + nfr.length, id: "root" } } });
    let height = ROW.category + 30;
    branches.forEach((b) => {
      nodes.push({ key: b.key, x: b.bx, y: ROW.branch, datum: { name: BRANCH[b.key].label, attributes: { kind: "branch", branch: b.key, count: b.count, id: b.key } } });
      links.push(elbow(rootX, ROW.root + 23, b.bx, ROW.branch - 20));
      b.cats.forEach((c) => {
        nodes.push({
          key: c.g.id,
          x: c.cx,
          y: ROW.category,
          datum: { name: c.g.name, attributes: { kind: "category", branch: b.key, count: c.g.items.length, id: c.g.id, collapsed: c.isCollapsed } },
        });
        links.push(elbow(b.bx, ROW.branch + 20, c.cx, ROW.category - 22));
        if (c.isCollapsed || !c.g.items.length) return;
        const lastTop = ROW.cards + (c.g.items.length - 1) * (DOWN_H + CARD_GAP);
        links.push(`M${c.cx},${ROW.category + 22} V${lastTop - 14}`); // spine behind the stacked cards
        c.g.items.forEach((r, i) => {
          const y = ROW.cards + i * (DOWN_H + CARD_GAP);
          nodes.push({ key: `leaf:${r.id}`, x: c.cx, y, datum: { name: r.id, attributes: { kind: "leaf", branch: b.key, id: r.id }, req: r } });
          height = Math.max(height, y + DOWN_H);
        });
      });
    });
    return { nodes, links, width: x - BRANCH_GAP, height: height + 30 };
  }, [groups, collapsed, projectName, fr, nfr]);

  // Pan by dragging and zoom with the wheel (column layout; the left-right tree handles its own).
  useEffect(() => {
    const el = svgRef.current;
    if (!el || !down) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const { zoom: z, translate: t } = view.current;
      const nz = Math.min(1.6, Math.max(0.3, +(z * (e.deltaY < 0 ? 1.1 : 0.9)).toFixed(3)));
      setZoom(nz);
      setTranslate({ x: mx - ((mx - t.x) * nz) / z, y: my - ((my - t.y) * nz) / z });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [down, size.width]);

  useEffect(() => {
    if (!down) return undefined;
    const move = (e) => {
      if (!drag.current) return;
      setTranslate({ x: drag.current.t.x + e.clientX - drag.current.x, y: drag.current.t.y + e.clientY - drag.current.y });
    };
    const up = () => {
      drag.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [down]);

  // Column layout: the canvas is as tall as the fitted tree (no empty band).
  const downFitZoom = columns.width && size.width ? Math.max(0.3, Math.min(1, (size.width - 48) / columns.width)) : 1;
  const canvasHeight = down ? Math.max(460, Math.round(columns.height * Math.max(downFitZoom, 0.6) + 120)) : null;

  // Fit using the drawn tree's real bounds. whole = everything visible; otherwise fit the width
  // at a readable zoom and start from the top.
  const fit = (whole = true) => {
    const el = wrapRef.current;
    const g = el?.querySelector("svg.rd3t-svg > g");
    if (!el || !g || !size.width) return;
    const box = g.getBBox();
    if (!box.width || !box.height) return;
    const pad = 24;
    const byWidth = (size.width - 2 * pad) / box.width;
    const byHeight = (size.height - 2 * pad - 24) / box.height;
    const z = +(whole ? Math.max(0.3, Math.min(1, byWidth, byHeight)) : Math.max(0.6, Math.min(1, byWidth))).toFixed(2);
    const centredY = (size.height - box.height * z) / 2 - box.y * z;
    setZoom(z);
    const x = Math.max(pad, (size.width - box.width * z) / 2) - box.x * z;
    setTranslate({ x, y: whole ? centredY : Math.max(pad + 18 - box.y * z, centredY) });
  };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Refit when the canvas size or the number of visible leaves changes.
  useEffect(() => {
    // After the tree has drawn (and again once its layout transition has settled).
    const timers = [60, 450].map((ms) => setTimeout(() => fit(false), ms));
    return () => timers.forEach(clearTimeout);
  }, [size.width, size.height, visibleLeaves, layout]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleGroup = (id) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allGroups = [...groups.functional, ...groups.nonFunctional];
  const selectNode = (attrs, nodeDatum) => {
    if (attrs.kind === "leaf") {
      setSelected({ kind: "leaf", id: attrs.id, req: nodeDatum.req });
      return;
    }
    if (attrs.kind === "category") toggleGroup(attrs.id);
    const items =
      attrs.kind === "root" ? [...fr, ...nfr] : attrs.kind === "branch" ? (attrs.branch === "functional" ? fr : nfr) : allGroups.find((g) => g.id === attrs.id)?.items || [];
    setSelected({ kind: "group", id: attrs.id, title: nodeDatum.name, sub: attrs.kind === "category" ? BRANCH[attrs.branch].label : null, items });
  };

  const leafColour = (r) => (colourBy === "health" ? HEALTH[trace?.get(r.id)?.health || "none"] : PRIORITY[r.priority] || "#64748b");

  const renderNode = ({ nodeDatum }) => {
    const a = nodeDatum.attributes || {};
    const isSel = selected?.id === a.id;
    if (a.kind === "leaf") {
      const r = nodeDatum.req;
      const hit = matches(r);
      const row = trace?.get(r.id);
      if (down) {
        const lines = wrap(r.description, 23, 3);
        return (
          <g onClick={() => selectNode(a, nodeDatum)} style={{ cursor: "pointer", opacity: q && !hit ? 0.25 : 1, stroke: "none" }}>
            <title>{`${r.id} · ${r.priority}\n${r.description}`}</title>
            <rect x={-DOWN_W / 2} y={-14} width={DOWN_W} height={DOWN_H} rx={10} fill="#fff" stroke={isSel ? "#0f172a" : q && hit ? "#f59e0b" : "#e2e8f0"} strokeWidth={isSel || (q && hit) ? 2.5 : 1.2} />
            <rect x={-DOWN_W / 2} y={-14} width={DOWN_W} height={5} rx={2.5} fill={leafColour(r)} />
            <text x={-DOWN_W / 2 + 10} y={6} style={{ fontSize: 11.5, fontWeight: 700, fill: BRANCH[a.branch].text, fontFamily: "ui-monospace, monospace" }}>
              {r.id}
            </text>
            <text x={DOWN_W / 2 - 10} y={6} textAnchor="end" style={{ fontSize: 9.5, fontWeight: 700, fill: PRIORITY[r.priority] || "#64748b" }}>
              {String(r.priority || "").toUpperCase()}
            </text>
            {lines.map((ln, k) => (
              <text key={k} x={-DOWN_W / 2 + 10} y={23 + k * 14} style={{ fontSize: 10.5, fill: "#334155" }}>
                {ln}
              </text>
            ))}
            {checkpoints(row).map((c, i) => (
              <g key={c.key} transform={`translate(${DOWN_W / 2 - 50 + i * 18}, ${DOWN_H - 26})`}>
                <title>{`${c.label}: ${HEALTH_LABEL[c.tone] || c.tone}`}</title>
                <circle r={7} fill={HEALTH[c.tone]} />
                <text textAnchor="middle" dy="0.35em" style={{ fontSize: 8, fontWeight: 700, fill: "#fff" }}>
                  {c.key}
                </text>
              </g>
            ))}
          </g>
        );
      }
      return (
        <g onClick={() => selectNode(a, nodeDatum)} style={{ cursor: "pointer", opacity: q && !hit ? 0.25 : 1, stroke: "none" }}>
          <title>{`${r.id} · ${r.priority}\n${r.description}`}</title>
          <rect x={0} y={-LEAF_H / 2} width={LEAF_W} height={LEAF_H} rx={10} fill="#fff" stroke={isSel ? "#0f172a" : q && hit ? "#f59e0b" : "#e2e8f0"} strokeWidth={isSel || (q && hit) ? 2.5 : 1.2} />
          <rect x={0} y={-LEAF_H / 2} width={6} height={LEAF_H} rx={3} fill={leafColour(r)} />
          <text x={16} y={-8} style={{ fontSize: 12, fontWeight: 700, fill: BRANCH[a.branch].text, fontFamily: "ui-monospace, monospace" }}>
            {r.id}
          </text>
          <text x={16 + String(r.id).length * 8 + 6} y={-8} style={{ fontSize: 10, fontWeight: 600, fill: PRIORITY[r.priority] || "#64748b" }}>
            {String(r.priority || "").toUpperCase()}
          </text>
          <text x={16} y={12} style={{ fontSize: 11.5, fill: "#334155" }}>
            {snippet(r.description, 38)}
          </text>
          {checkpoints(row).map((c, i) => (
            <g key={c.key} transform={`translate(${LEAF_W - 62 + i * 19}, -10)`}>
              <title>{`${c.label}: ${HEALTH_LABEL[c.tone] || c.tone}`}</title>
              <circle r={7.5} fill={HEALTH[c.tone]} />
              <text textAnchor="middle" dy="0.35em" style={{ fontSize: 8.5, fontWeight: 700, fill: "#fff" }}>
                {c.key}
              </text>
            </g>
          ))}
        </g>
      );
    }
    const isRoot = a.kind === "root";
    const isBranch = a.kind === "branch";
    const b = BRANCH[a.branch];
    const isCategory = a.kind === "category";
    const lines = down && isCategory ? wrap(nodeDatum.name, 14, 2) : [snippet(nodeDatum.name, 20)];
    const label = lines[0];
    const longest = Math.max(...lines.map((l) => l.length));
    const w = down && isCategory
      ? Math.min(DOWN_PILL_MAX, Math.max(100, longest * 7.4 + 54))
      : Math.min(isRoot ? ROOT_HALF * 2 : 200, Math.max(isRoot ? 150 : 110, label.length * (isRoot ? 8.6 : 7.6) + 54));
    const h = isRoot ? 46 : isBranch ? 40 : lines.length > 1 ? 44 : 34;
    const fill = isRoot ? "#0f2040" : isBranch ? b.fill : b.soft;
    const color = isRoot || isBranch ? "#fff" : b.text;
    return (
      <g onClick={() => selectNode(a, nodeDatum)} style={{ cursor: "pointer", stroke: "none" }}>
        <title>{a.kind === "category" ? `${nodeDatum.name}: click to ${a.collapsed ? "expand" : "collapse"}` : nodeDatum.name}</title>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill={fill} stroke={isSel ? "#0f172a" : a.kind === "category" ? b.fill : "none"} strokeWidth={isSel ? 2.5 : 1.2} />
        {lines.map((ln, k) => (
          <text
            key={k}
            x={-w / 2 + 16}
            y={lines.length > 1 ? (k === 0 ? -7 : 8) : 0}
            dy="0.35em"
            style={{ fontSize: isRoot ? 14 : lines.length > 1 ? 11.5 : 12.5, fontWeight: isRoot || isBranch ? 700 : 600, fill: color }}
          >
            {ln}
          </text>
        ))}
        <g transform={`translate(${w / 2 - 18}, 0)`}>
          <circle r={11} fill={isRoot || isBranch ? "rgba(255,255,255,0.22)" : a.collapsed ? b.fill : "#fff"} stroke={a.kind === "category" ? b.fill : "none"} />
          <text textAnchor="middle" dy="0.35em" style={{ fontSize: 10, fontWeight: 700, fill: isRoot || isBranch || a.collapsed ? "#fff" : b.text }}>
            {a.collapsed ? `+${a.count}` : a.count}
          </text>
        </g>
      </g>
    );
  };

  if (!fr.length && !nfr.length) return <p className="p-6 text-sm text-slate-500">No requirements to show yet.</p>;

  const selRow = selected?.kind === "leaf" ? trace?.get(selected.id) : null;
  const btn = "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <span className="sr-only">Search requirements</span>
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID, text or category…"
            className="w-full rounded-md border border-slate-300 py-1.5 pl-8 pr-7 text-sm focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20"
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label="Clear search">
              <X size={13} />
            </button>
          ) : null}
        </label>
        {q ? <span className="text-xs text-slate-500">{matchCount} match{matchCount === 1 ? "" : "es"}</span> : null}
        <div className="flex rounded-md border border-slate-200 bg-white p-0.5 text-xs" role="group" aria-label="Tree layout">
          {[
            ["down", "Top-down", ArrowDownFromLine],
            ["right", "Left-right", ArrowRightFromLine],
          ].map(([k, l, Icon]) => (
            <button
              key={k}
              type="button"
              aria-pressed={layout === k}
              onClick={() => chooseLayout(k)}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${layout === k ? "bg-[#185fa5] text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              <Icon size={12} /> {l}
            </button>
          ))}
        </div>
        <div className="flex rounded-md border border-slate-200 bg-white p-0.5 text-xs" role="group" aria-label="Colour requirements by">
          {[
            ["priority", "Priority"],
            ["health", "Lifecycle health"],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              aria-pressed={colourBy === k}
              disabled={k === "health" && !trace}
              title={k === "health" && !trace ? "Available once requirements are approved" : ""}
              onClick={() => setColourBy(k)}
              className={`rounded px-2.5 py-1 font-medium disabled:opacity-40 ${colourBy === k ? "bg-[#185fa5] text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              {l}
            </button>
          ))}
        </div>
        <button type="button" className={btn} onClick={() => setCollapsed(new Set())} title="Expand all categories">
          <ChevronsUpDown size={13} /> Expand
        </button>
        <button type="button" className={btn} onClick={() => setCollapsed(new Set(allGroups.map((g) => g.id)))} title="Collapse all categories">
          <ChevronsDownUp size={13} /> Collapse
        </button>
        <span className="flex">
          <button type="button" className={`${btn} rounded-r-none`} onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.1).toFixed(2)))} aria-label="Zoom out">
            <Minus size={13} />
          </button>
          <button type="button" className={`${btn} -ml-px rounded-none`} onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.1).toFixed(2)))} aria-label="Zoom in">
            <Plus size={13} />
          </button>
          <button type="button" className={`${btn} -ml-px rounded-l-none`} onClick={() => fit(true)}>
            <Maximize size={12} /> Fit
          </button>
        </span>
      </div>

      <div className="relative">
        <div
          ref={wrapRef}
          style={down ? { height: `min(${canvasHeight}px, calc(100vh - 230px))` } : undefined}
          className={`relative overflow-hidden rounded-xl border border-slate-200 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:18px_18px] ${
            down ? "min-h-[460px]" : "h-[calc(100vh-260px)] min-h-[480px]"
          }`}
        >
          {size.width > 0 && down ? (
            <svg
              ref={svgRef}
              className="rd3t-svg h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
              onPointerDown={(e) => {
                drag.current = { x: e.clientX, y: e.clientY, t: { ...translate } };
              }}
            >
              <g transform={`translate(${translate.x},${translate.y}) scale(${zoom})`}>
                {columns.links.map((d, k) => (
                  <path key={k} d={d} fill="none" stroke="#cbd5e1" strokeWidth={1.5} />
                ))}
                {columns.nodes.map((n) => (
                  <g key={n.key} transform={`translate(${n.x},${n.y})`}>
                    {renderNode({ nodeDatum: n.datum })}
                  </g>
                ))}
              </g>
            </svg>
          ) : null}
          {size.width > 0 && !down ? (
            <Tree
              data={data}
              key={layout}
              orientation={down ? "vertical" : "horizontal"}
              translate={translate}
              zoom={zoom}
              scaleExtent={{ min: 0.3, max: 1.6 }}
              nodeSize={down ? DOWN_NODE : NODE_SIZE}
              separation={down ? { siblings: 1, nonSiblings: 1.12 } : { siblings: 1, nonSiblings: SPREAD }}
              renderCustomNodeElement={renderNode}
              pathFunc="step"
              pathClassFunc={() => "!stroke-slate-300 !stroke-[1.5px]"}
              collapsible={false}
              zoomable
              draggable
              onUpdate={({ zoom: z, translate: t }) => {
                if (z !== zoom) setZoom(z);
                if (t.x !== translate.x || t.y !== translate.y) setTranslate(t);
              }}
            />
          ) : null}
          <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-3 rounded-md bg-white/90 px-2.5 py-1.5 text-[11px] text-slate-600 shadow-sm">
            {colourBy === "priority"
              ? Object.entries(PRIORITY).map(([k, c]) => (
                  <span key={k} className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} /> {k}
                  </span>
                ))
              : ["good", "warn", "bad", "none"].map((k) => (
                  <span key={k} className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: HEALTH[k] }} /> {HEALTH_LABEL[k]}
                  </span>
                ))}
            {trace ? <span className="text-slate-400">· D / C / T = designed / coded / tested</span> : null}
          </div>
          <p className="pointer-events-none absolute right-2 top-2 z-10 rounded bg-white/90 px-2 py-0.5 text-[10px] text-slate-400 shadow-sm">
            Click a requirement for details · drag to pan · scroll to zoom · click a category to fold it
          </p>
        </div>

        {selected ? (
        <aside
          className="absolute right-3 top-9 z-20 flex max-h-[calc(100%-3rem)] w-[300px] flex-col gap-3 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
          aria-label="Selected node details"
        >
          <button type="button" onClick={() => setSelected(null)} className="absolute right-2 top-2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close details">
            <X size={14} />
          </button>
          {selected.kind === "leaf" ? (
            <LeafDetails req={selected.req} row={selRow} />
          ) : (
            <>
              <div>
                <p className="text-sm font-semibold text-slate-900">{selected.title}</p>
                <p className="text-xs text-slate-500">
                  {selected.sub ? `${selected.sub} · ` : ""}
                  {selected.items.length} requirement{selected.items.length === 1 ? "" : "s"}
                </p>
              </div>
              <ul className="flex flex-col gap-1.5">
                {selected.items.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setSelected({ kind: "leaf", id: r.id, req: r })}
                      className="flex w-full items-start gap-2 rounded-md border border-slate-100 p-2 text-left hover:border-slate-300 hover:bg-slate-50"
                    >
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: leafColour(r) }} />
                      <span className="min-w-0">
                        <span className="font-mono text-xs font-semibold text-slate-700">{r.id}</span>
                        <span className="block text-xs text-slate-600">{snippet(r.description, 90)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
        ) : null}
      </div>
    </div>
  );
};

const Stage = ({ label, tone, children }) => (
  <div className="flex gap-2.5">
    <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: HEALTH[tone] }} />
    <div className="min-w-0 text-xs">
      <p className="font-semibold text-slate-800">{label}</p>
      <div className="text-slate-600">{children}</div>
    </div>
  </div>
);

const LeafDetails = ({ req, row }) => {
  const cp = Object.fromEntries(checkpoints(row).map((c) => [c.key, c.tone]));
  return (
    <>
      <div className="flex items-center gap-2 pr-6">
        <span className="font-mono text-sm font-bold text-slate-900">{req.id}</span>
        <span className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase text-white" style={{ background: PRIORITY[req.priority] || "#64748b" }}>
          {req.priority}
        </span>
        {row ? (
          <span className="ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ background: HEALTH[row.health] }}>
            {HEALTH_LABEL[row.health]}
          </span>
        ) : null}
      </div>
      <p className="text-sm leading-6 text-slate-700">{req.description}</p>
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{req.category || "General"}</span>
        {req.confidence != null ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">Confidence {Math.round(Number(req.confidence) * (req.confidence <= 1 ? 100 : 1))}%</span> : null}
      </div>
      {row ? (
        <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Through the lifecycle</p>
          <Stage label="Design" tone={cp.D}>
            {row.design ? (row.design.count ? `${row.design.count} element(s): ${row.design.elements.slice(0, 3).join(", ")}${row.design.count > 3 ? "…" : ""}` : "No concrete design element") : "No approved design yet"}
          </Stage>
          <Stage label="Code" tone={cp.C}>
            {row.code ? (
              <>
                {{ implemented: "Implemented", partial: "Partly implemented", missing: "Not implemented", unknown: "Not assessed" }[row.code.status]}
                {row.code.files.length ? <span className="block truncate font-mono text-[11px] text-slate-500">{row.code.files.slice(0, 2).join(", ")}</span> : null}
                {row.findings?.open ? <span className="block text-red-600">{row.findings.open} open finding(s), worst {row.findings.worst}</span> : null}
              </>
            ) : (
              "No code review yet"
            )}
          </Stage>
          <Stage label="Tests" tone={cp.T}>
            {row.tests ? (row.tests.passed + row.tests.failed ? `${row.tests.passed} passed · ${row.tests.failed} failed` : row.tests.status) : "No test run yet"}
          </Stage>
          {row.issues?.total ? (
            <Stage label="Maintenance" tone={row.issues.open ? "warn" : "good"}>
              {row.issues.open} open issue(s) of {row.issues.total}
            </Stage>
          ) : null}
        </div>
      ) : null}
    </>
  );
};

export default RequirementsTree;
