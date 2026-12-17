import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import CommandPalette from "./CommandPalette";

/** Six-segment mark: one slice per lifecycle phase colour. */
const Logo = () => (
  <span
    className="h-7 w-7 shrink-0 rounded-lg"
    aria-hidden="true"
    style={{
      background:
        "conic-gradient(rgb(var(--c-ph-requirements)) 0 60deg, rgb(var(--c-ph-design)) 60deg 120deg, rgb(var(--c-ph-development)) 120deg 180deg, rgb(var(--c-ph-testing)) 180deg 240deg, rgb(var(--c-ph-deployment)) 240deg 300deg, rgb(var(--c-ph-maintenance)) 300deg 360deg)",
    }}
  />
);

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/**
 * Top bar shared by every page: logo, breadcrumbs, the Ctrl/⌘ K jump palette and page actions.
 * @param {{ crumbs?: {label: string, to?: string}[], right?: React.ReactNode, project?: object }} props
 */
const AppHeader = ({ crumbs = [], right = null, project = null }) => {
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur">
      <div className="flex h-14 items-center gap-3 px-4 sm:gap-5 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 no-underline" title="All projects">
          <Logo />
          <span className="hidden text-[15px] font-semibold tracking-tight text-fg sm:inline">Smart SDLC</span>
        </Link>

        {crumbs.length > 0 ? (
          <nav className="flex min-w-0 items-center gap-2 text-sm" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <React.Fragment key={`${c.label}-${i}`}>
                <span className="text-ghost" aria-hidden="true">
                  /
                </span>
                {c.to ? (
                  <Link to={c.to} className="truncate text-dim no-underline hover:text-fg">
                    {c.label}
                  </Link>
                ) : (
                  <span className="truncate font-medium text-fg">{c.label}</span>
                )}
              </React.Fragment>
            ))}
          </nav>
        ) : null}

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm text-dim transition hover:border-line-strong hover:text-fg-2 md:w-72"
            aria-label="Jump to a phase or project"
          >
            <Search size={15} aria-hidden="true" />
            <span className="hidden flex-1 text-left md:inline">Jump to a phase or project…</span>
            <kbd className="hidden rounded border border-line-strong px-1.5 font-mono text-[11px] md:inline">{isMac ? "⌘ K" : "Ctrl K"}</kbd>
          </button>
          {right}
        </div>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} project={project} />
    </header>
  );
};

export default AppHeader;
