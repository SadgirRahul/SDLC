import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { CornerDownLeft, FolderOpen, LayoutGrid, Lock, Network, Search } from "lucide-react";
import { PHASES, isPhaseOpen, phaseStatusLabel } from "../pages/phases/phaseMeta";
import { listProjects } from "../services/projectsApi";

/**
 * Ctrl/⌘ K palette: jump to a phase of the current project, to another project, or back to the
 * project list. Opened by the header's search button or the shortcut.
 */
const CommandPalette = ({ open, onClose, project }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [projects, setProjects] = useState(null);
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    setTimeout(() => inputRef.current?.focus(), 0);
    listProjects()
      .then(setProjects)
      .catch(() => setProjects([]));
  }, [open]);

  const items = useMemo(() => {
    const list = [];
    if (project) {
      const overviewOpen = project.phases.find((p) => p.key === "requirements")?.status === "approved";
      if (overviewOpen) {
        list.push({ id: "overview", group: project.name, label: "Overview", hint: "Traceability across phases", to: `/projects/${project.id}/overview`, icon: <Network size={15} className="text-phase-overview" /> });
      }
      PHASES.forEach((m, i) => {
        const state = project.phases.find((p) => p.key === m.key);
        const open = isPhaseOpen(state);
        list.push({
          id: m.key,
          group: project.name,
          label: `${i + 1}. ${m.label}`,
          hint: phaseStatusLabel(state),
          to: open ? `/projects/${project.id}/${m.key}` : null,
          icon: open ? <span className={`h-2 w-2 rounded-full ${m.dot}`} /> : <Lock size={13} className="text-ghost" />,
        });
      });
    }
    list.push({ id: "all", group: "Projects", label: "All projects", hint: "Project list", to: "/", icon: <LayoutGrid size={15} className="text-dim" /> });
    (projects || [])
      .filter((p) => p.id !== project?.id)
      .forEach((p) =>
        list.push({ id: `p-${p.id}`, group: "Projects", label: p.name, hint: p.domain || "", to: `/projects/${p.id}/requirements`, icon: <FolderOpen size={15} className="text-dim" /> })
      );
    const q = query.trim().toLowerCase();
    if (!q) return list;
    // Match the item's own name first, then its status line; the group name (the project) is not
    // searched, or every phase would match a word in the project's name.
    const byLabel = list.filter((x) => x.label.toLowerCase().includes(q));
    const byHint = list.filter((x) => !byLabel.includes(x) && String(x.hint).toLowerCase().includes(q));
    return [...byLabel, ...byHint];
  }, [project, projects, query]);

  useEffect(() => setIndex(0), [query]);
  if (!open) return null;

  const go = (item) => {
    if (!item?.to) return;
    onClose();
    navigate(item.to);
  };
  const onKey = (e) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(items[index]);
    }
  };

  let lastGroup = null;
  // Portal to <body>: the header has a backdrop blur, which would otherwise trap this fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Jump to"
        className="w-full max-w-xl overflow-hidden rounded-xl border border-line-strong bg-surface shadow-soft animate-rise-in"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={16} className="text-dim" aria-hidden="true" />
          <label htmlFor="palette-input" className="sr-only">
            Jump to a phase or project
          </label>
          <input
            id="palette-input"
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKey}
            placeholder="Jump to a phase or project…"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[index] ? `palette-${items[index].id}` : undefined}
            className="h-12 flex-1 bg-transparent text-sm text-fg outline-none"
          />
          <kbd className="rounded border border-line-strong px-1.5 font-mono text-[11px] text-dim">Esc</kbd>
        </div>
        <ul id="palette-list" role="listbox" className="max-h-[50vh] overflow-y-auto py-2">
          {items.length === 0 ? <li className="px-4 py-6 text-center text-sm text-dim">Nothing matches "{query}".</li> : null}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <React.Fragment key={item.id}>
                {header ? <li className="px-4 pb-1 pt-2 font-mono text-[11px] uppercase tracking-widest text-faint">{header}</li> : null}
                <li
                  id={`palette-${item.id}`}
                  role="option"
                  aria-selected={i === index}
                  aria-disabled={!item.to}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => go(item)}
                  className={`mx-2 flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm ${i === index ? "bg-muted text-fg" : "text-fg-2"} ${item.to ? "" : "cursor-not-allowed opacity-50"}`}
                >
                  <span className="flex w-4 justify-center">{item.icon}</span>
                  <span className="flex-1 truncate">{item.label}</span>
                  <span className="truncate text-xs text-dim">{item.to ? item.hint : "locked"}</span>
                  {i === index && item.to ? <CornerDownLeft size={13} className="text-dim" aria-hidden="true" /> : null}
                </li>
              </React.Fragment>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body
  );
};

export default CommandPalette;
