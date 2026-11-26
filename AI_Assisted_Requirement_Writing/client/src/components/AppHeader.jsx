import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

const Logo = () => (
  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#185fa5]" aria-hidden="true">
    <svg width="16" height="16" viewBox="0 0 16 16">
      <rect x="1" y="1" width="6" height="6" rx="1.2" fill="#B5D4F4" />
      <rect x="9" y="1" width="6" height="6" rx="1.2" fill="#B5D4F4" />
      <rect x="1" y="9" width="6" height="6" rx="1.2" fill="#B5D4F4" />
      <rect x="9" y="9" width="6" height="6" rx="1.2" fill="#B5D4F4" />
    </svg>
  </span>
);

/**
 * Top bar shared by every page.
 * @param {{ crumbs?: {label: string, to?: string}[], right?: React.ReactNode }} props
 */
const AppHeader = ({ crumbs = [], right = null }) => (
  <header className="sticky top-0 z-40 bg-[#0f2040]">
    <div className="h-[3px] bg-gradient-to-r from-[#185fa5] via-[#1d9e75] to-[#534ab7]" />
    <div className="flex h-14 items-center gap-4 px-4 sm:px-7">
      <Link to="/" className="flex items-center gap-2.5 no-underline" title="All projects">
        <Logo />
        <span className="flex flex-col leading-tight">
          <span className="text-[15px] font-semibold text-white">
            Smart <span className="text-[#85b7eb]">SDLC</span>
          </span>
          <span className="hidden text-[11px] text-slate-400 sm:block">AI-powered development lifecycle</span>
        </span>
      </Link>

      {crumbs.length > 0 ? (
        <nav className="flex min-w-0 items-center gap-1.5 text-sm text-slate-300" aria-label="Breadcrumb">
          {crumbs.map((c, i) => (
            <React.Fragment key={`${c.label}-${i}`}>
              <ChevronRight size={14} className="shrink-0 text-slate-500" />
              {c.to ? (
                <Link to={c.to} className="truncate text-slate-300 no-underline hover:text-white">
                  {c.label}
                </Link>
              ) : (
                <span className="truncate font-medium text-white">{c.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
      ) : null}

      <div className="ml-auto flex items-center gap-2">{right}</div>
    </div>
  </header>
);

export default AppHeader;
