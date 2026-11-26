import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ClipboardList, Download, Search, X } from "lucide-react";
import "./RequirementsOutput.css";

// Summary bar showing total FR + NFR counts and priority breakdown
const SummaryBar = ({ fr, nfr }) => {
  const all = [...fr, ...nfr];
  const counts = { High: 0, Medium: 0, Low: 0 };
  all.forEach((r) => {
    const p = r.priority || "";
    if (counts[p] !== undefined) counts[p]++;
  });

  return (
    <div className="summary-bar">
      <div className="summary-stat">
        <span className="summary-number">{all.length}</span>
        <span className="summary-label">Total</span>
      </div>
      <div className="summary-divider" />
      <div className="summary-stat">
        <span className="summary-number">{fr.length}</span>
        <span className="summary-label">Functional</span>
      </div>
      <div className="summary-divider" />
      <div className="summary-stat">
        <span className="summary-number">{nfr.length}</span>
        <span className="summary-label">Non-Functional</span>
      </div>
      <div className="summary-divider" />
      <div className="summary-priorities">
        {Object.entries(counts).map(([level, count]) => (
          <span key={level} className={`priority-pill priority-${level.toLowerCase()}`}>
            {level}: {count}
          </span>
        ))}
      </div>
    </div>
  );
};

// Single requirements table with priority filter
const RequirementsTable = ({ items, title, accentColor }) => {
  const [filter, setFilter] = useState("All");
  const [expandedSuggestionKeys, setExpandedSuggestionKeys] = useState({});
  const [activeRequirement, setActiveRequirement] = useState(null);
  const priorities = ["All", "High", "Medium", "Low"];
  const filtered = filter === "All" ? items : items.filter((r) => r.priority === filter);

  const toggleSuggestion = (key) => {
    setExpandedSuggestionKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getRelevanceText = (req) => {
    const priority = String(req?.priority || "Medium").toLowerCase();
    const confidence = typeof req?.confidence === "number" ? req.confidence : 75;

    if (priority === "high" && confidence >= 80) {
      return "Core requirement with strong extraction confidence. Prioritize validation and implementation planning first.";
    }
    if (priority === "high") {
      return "Business-critical requirement. Keep it in immediate review scope before release planning.";
    }
    if (priority === "medium") {
      return "Important supporting requirement. Validate dependencies and confirm acceptance criteria.";
    }
    return "Lower-priority enhancement candidate. Useful for roadmap grooming after core scope is stable.";
  };

  const getImpactText = (req) => {
    const category = String(req?.category || "General");
    const ambiguous = !!req?.ambiguity?.isAmbiguous;
    const confidence = typeof req?.confidence === "number" ? req.confidence : null;

    if (ambiguous) {
      return `Potential implementation risk in ${category}: wording is ambiguous and may cause interpretation drift across teams.`;
    }
    if (typeof confidence === "number" && confidence < 70) {
      return `Moderate delivery impact in ${category}: low confidence indicates this requirement should be reviewed with stakeholders.`;
    }
    return `Positive delivery impact in ${category}: this requirement is suitable for clean traceability into design, test cases, and implementation.`;
  };

  const closeModal = () => setActiveRequirement(null);

  return (
    <div className="req-section">
      <div className="req-section-header">
        <div className="req-section-title">
          <span className="req-section-accent" style={{ background: accentColor }} />
          <h3>{title}</h3>
          <span className="badge" style={{ background: accentColor }}>{items.length}</span>
        </div>
        {items.length > 0 && (
          <div className="filter-pills">
            {priorities.map((p) => (
              <button
                key={p}
                className={`filter-pill ${filter === p ? "active" : ""}`}
                style={filter === p ? { borderColor: accentColor, color: accentColor } : {}}
                onClick={() => setFilter(p)}
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <p className="no-data">No requirements found in this category.</p>
      ) : filtered.length === 0 ? (
        <p className="no-data">No {filter} priority requirements.</p>
      ) : (
        <div className="table-wrapper">
          <table className="req-table">
            <thead>
              <tr>
                <th style={{ width: "7%" }}>ID</th>
                <th style={{ width: "52%" }}>Description</th>
                <th style={{ width: "13%" }}>Priority</th>
                <th style={{ width: "28%" }}>Category</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((req, idx) => (
                <tr
                  key={req.id || idx}
                  className={`${idx % 2 === 0 ? "row-even" : "row-odd"} req-row-clickable`}
                  onClick={() => setActiveRequirement(req)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveRequirement(req);
                    }
                  }}
                  tabIndex={0}
                  aria-label={`Open details for ${req.id || `requirement ${idx + 1}`}`}
                >
                  <td><span className="req-id">{req.id || `#${idx + 1}`}</span></td>
                  <td className="req-description">
                    <div className="req-description-wrap">
                      <span>{req.description}</span>
                      {req.ambiguity?.isAmbiguous ? (
                        <button
                          type="button"
                          className="ambiguity-warning-btn"
                          title={req.ambiguity.reason || "Ambiguous wording detected"}
                          onClick={() => toggleSuggestion(`${req.id || idx}`)}
                        >
                          <AlertTriangle size={14} />
                        </button>
                      ) : null}
                    </div>
                    {req.ambiguity?.isAmbiguous && expandedSuggestionKeys[`${req.id || idx}`] ? (
                      <div className="ambiguity-suggestion">
                        <strong>Suggested measurable rewrite:</strong>
                        <p>{req.ambiguity.suggestedRewrite}</p>
                      </div>
                    ) : null}
                    {reviewReasons(req).length ? (
                      <p className="mt-1 text-[11px] text-amber-700">Needs review: {reviewReasons(req).join("; ")}</p>
                    ) : null}
                  </td>
                  <td>
                    <span className={`priority-badge priority-${(req.priority || "unknown").toLowerCase()}`}>
                      {req.priority || "—"}
                    </span>
                  </td>
                  <td>
                    <div className="req-meta-tags">
                      <span className="category-tag">{req.category || "General"}</span>
                      {typeof req.confidence === "number" ? (
                        <span className={`confidence-badge ${req.confidence < 70 ? "low" : ""}`}>
                          {req.confidence}%
                        </span>
                      ) : null}
                      {req.status ? <span className="status-badge-inline">{req.status}</span> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeRequirement ? (
        <div className="req-info-overlay" role="dialog" aria-modal="true" onClick={closeModal}>
          <div className="req-info-card" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="req-info-close" onClick={closeModal} aria-label="Close">
              <X size={14} />
            </button>

            <div className="req-info-top">
              <span className="req-info-id">{activeRequirement.id || "Requirement"}</span>
              <span className={`priority-badge priority-${(activeRequirement.priority || "unknown").toLowerCase()}`}>
                {activeRequirement.priority || "—"}
              </span>
            </div>

            <h4 className="req-info-title">Requirement Insight Card</h4>

            <div className="req-info-block">
              <span className="req-info-label">Description</span>
              <p>{activeRequirement.description || "No description available."}</p>
            </div>

            <div className="req-info-grid">
              <div className="req-info-block soft-blue">
                <span className="req-info-label">Relevance</span>
                <p>{getRelevanceText(activeRequirement)}</p>
              </div>
              <div className="req-info-block soft-emerald">
                <span className="req-info-label">Impact</span>
                <p>{getImpactText(activeRequirement)}</p>
              </div>
            </div>

            <div className="req-info-footer">
              <span className="category-tag">{activeRequirement.category || "General"}</span>
              {typeof activeRequirement.confidence === "number" ? (
                <span className={`confidence-badge ${activeRequirement.confidence < 70 ? "low" : ""}`}>
                  {activeRequirement.confidence}% confidence
                </span>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {items.length > 0 && (
        <p className="table-footer">Showing {filtered.length} of {items.length} requirements</p>
      )}
    </div>
  );
};

const QualityScoreCard = ({ scorecard }) => {
  if (!scorecard) return null;
  const c = scorecard.counts || {};
  const missing = scorecard.coverageAreas?.missing || [];
  const breakdownItems = [
    { key: "testability", label: "Testability", hint: c.total ? `${c.testable} of ${c.total} can be verified by a test as written` : "" },
    { key: "specificity", label: "Specificity", hint: c.total ? `${c.specific} of ${c.total} state one concrete action without vague quantities` : "" },
    { key: "clarity", label: "Clarity", hint: c.total ? `${c.unambiguous ?? c.total - (c.ambiguous || 0)} of ${c.total} free of vague wording` : "" },
    {
      key: "coverage",
      label: "Coverage",
      hint: scorecard.coverageAreas
        ? missing.length
          ? `Quality areas not addressed: ${missing.join(", ")}`
          : "All key quality areas addressed"
        : "",
    },
  ];

  return (
    <div className="quality-score-card" role="region" aria-label="Completeness score card">
      <div className="quality-score-main">
        <span className="quality-score-value">{scorecard.overall}%</span>
        <span className="quality-score-label">Completeness Score</span>
      </div>

      <div className="quality-score-breakdown">
        {breakdownItems.map((item) => {
          const value = scorecard.breakdown?.[item.key] ?? 0;
          return (
            <div key={item.key} className="quality-breakdown-row">
              <div className="quality-breakdown-top">
                <span>{item.label}</span>
                <span>{value}%</span>
              </div>
              <div className="quality-breakdown-track">
                <div className="quality-breakdown-fill" style={{ width: `${value}%` }} />
              </div>
              {item.hint ? <p className="mt-0.5 text-[11px] text-slate-500">{item.hint}</p> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const DuplicateGroupsPanel = ({ duplicateGroups = [], onDismissGroup, onMergeGroup }) => {
  const [open, setOpen] = useState(true);

  if (!duplicateGroups || duplicateGroups.length === 0) return null;

  return (
    <div className="duplicates-panel" role="region" aria-label="Detected duplicate requirements">
      <div className="duplicates-header">
        <div className="duplicates-title-wrap">
          <h3>Suggested Duplicate Groups</h3>
          <span className="duplicates-badge">Duplicates Found: {duplicateGroups.length}</span>
        </div>
        <button type="button" className="duplicates-toggle" onClick={() => setOpen((v) => !v)}>
          {open ? "Hide" : "Show"}
        </button>
      </div>

      {open ? (
        <div className="duplicates-list">
          {duplicateGroups.map((group) => (
            <div key={group.groupId} className="duplicate-group-card">
              <div className="duplicate-group-top">
                <strong>{group.groupId.toUpperCase()}</strong>
                <span>{group.items.length} overlapping requirements</span>
              </div>

              <ul>
                {group.items.map((item) => (
                  <li key={`${group.groupId}-${item.id}`}>
                    <span className="dup-item-id">{item.id}</span>
                    <span className="dup-item-desc">{item.description}</span>
                    {typeof item.similarity === "number" ? (
                      <span className="dup-item-sim">sim {Math.round(item.similarity * 100)}%</span>
                    ) : null}
                  </li>
                ))}
              </ul>

              <div className="duplicate-actions">
                {onMergeGroup ? (
                  <button type="button" className="dup-action merge" onClick={() => onMergeGroup(group)}>
                    Merge Group
                  </button>
                ) : null}
                <button type="button" className="dup-action dismiss" onClick={() => onDismissGroup(group.groupId)}>
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};

const normalizePriorityWeight = (p = "") => {
  const v = String(p || "").toLowerCase();
  if (v === "high") return 3;
  if (v === "medium") return 2;
  if (v === "low") return 1;
  return 0;
};

// Mirrors server/src/services/qualityService.js computeCompletenessScorecard, using the
// per-requirement qualitySignals the server attached. Recomputed client-side so the card
// stays accurate after duplicates are merged. No floors: scores are reported as measured.
const percentOf = (num, den) => (den <= 0 ? 0 : Math.round((num / den) * 100));

// Mirrors QUALITY_AREAS in server/src/services/qualityService.js.
const QUALITY_AREAS = [
  { label: "Performance", regex: /\b(performance|response time|latency|load(?:s|ing)?|throughput|concurrent|speed|within \d)/i },
  { label: "Security", regex: /\b(secur\w*|encrypt\w*|authenticat\w*|authori[sz]\w*|password|tls|privacy|access control|vulnerab\w*|injection)/i },
  { label: "Availability", regex: /\b(availab\w*|uptime|reliab\w*|failover|backup|recover\w*|downtime)/i },
  { label: "Usability", regex: /\b(usab\w*|accessib\w*|wcag|user experience|ux\b|learnab\w*|ease of use|intuitive)/i },
  { label: "Maintainability", regex: /\b(maintainab\w*|modular\w*|code quality|test coverage|refactor\w*|documentation|logging|monitoring|extensib\w*)/i },
  { label: "Data integrity", regex: /\b(validat\w*|integrity|consisten\w*|accura\w*|data quality|sanitiz\w*)/i },
];

/** A requirement needs review when any quality check fails. */
export const reviewReasons = (r) => {
  const q = r?.qualitySignals;
  if (!q) return [];
  return [
    !q.unambiguous && `vague wording${r.ambiguity?.ambiguousTerms?.length ? ` (${r.ambiguity.ambiguousTerms.join(", ")})` : ""}`,
    !q.testable && "not testable as written",
    !q.specific && "not specific (vague quantity or missing action)",
  ].filter(Boolean);
};

const buildScorecard = (baseScorecard, functional, nonFunctional) => {
  const fr = functional || [];
  const nfr = nonFunctional || [];
  const all = [...fr, ...nfr];
  if (all.length === 0) return baseScorecard || null;
  if (!all.some((r) => r?.qualitySignals)) return baseScorecard || null;

  const total = all.length;
  const testable = all.filter((r) => r?.qualitySignals?.testable).length;
  const specific = all.filter((r) => r?.qualitySignals?.specific).length;
  const unambiguous = all.filter((r) => r?.qualitySignals?.unambiguous).length;
  const coveredAreas = QUALITY_AREAS.filter((a) => nfr.some((r) => a.regex.test(`${r.category || ""} ${r.description || ""}`)));

  const testability = percentOf(testable, total);
  const specificity = percentOf(specific, total);
  const clarity = percentOf(unambiguous, total);
  const coverage = Math.round((coveredAreas.length / QUALITY_AREAS.length) * 100 * (fr.length ? 1 : 0.5));
  const overall = Math.round(testability * 0.3 + specificity * 0.25 + clarity * 0.25 + coverage * 0.2);

  return {
    ...baseScorecard,
    overall,
    breakdown: { testability, specificity, clarity, coverage },
    coverageAreas: {
      covered: coveredAreas.map((a) => a.label),
      missing: QUALITY_AREAS.filter((a) => !coveredAreas.includes(a)).map((a) => a.label),
    },
    counts: { total, testable, specific, unambiguous },
  };
};

const chipCls = (active) =>
  `rounded-full border px-2.5 py-1 text-xs font-medium transition ${
    active ? "border-[#185fa5] bg-[#185fa5] text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
  }`;

/** One compact panel: search, category, sort, type, priority and needs-review. */
const CompactFilters = ({
  search,
  onSearch,
  selectedTypes,
  onToggleType,
  selectedPriorities,
  onTogglePriority,
  categories,
  category,
  onCategory,
  sortBy,
  onSortBy,
  ambiguousOnly,
  onToggleAmbiguous,
  ambiguousCount,
  shown,
  total,
  onClear,
}) => {
  const active = search || selectedTypes.length || selectedPriorities.length || category || ambiguousOnly;
  const select =
    "rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20";
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3" role="region" aria-label="Search and filters">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[180px] flex-1">
          <span className="sr-only">Search requirements</span>
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search ID, text or category…"
            className="w-full rounded-md border border-slate-300 py-1.5 pl-8 pr-2 text-sm focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20"
          />
        </label>
        <select value={category} onChange={(e) => onCategory(e.target.value)} className={select} aria-label="Filter by category">
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select value={sortBy} onChange={(e) => onSortBy(e.target.value)} className={select} aria-label="Sort requirements">
          <option value="id">Sort by ID</option>
          <option value="priority">Sort by priority</option>
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          ["functional", "Functional"],
          ["nonFunctional", "Non-functional"],
        ].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={selectedTypes.includes(id)} className={chipCls(selectedTypes.includes(id))} onClick={() => onToggleType(id)}>
            {label}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden="true" />
        {["High", "Medium", "Low"].map((p) => (
          <button key={p} type="button" aria-pressed={selectedPriorities.includes(p)} className={chipCls(selectedPriorities.includes(p))} onClick={() => onTogglePriority(p)}>
            {p}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden="true" />
        <button
          type="button"
          aria-pressed={ambiguousOnly}
          onClick={onToggleAmbiguous}
          title="Requirements that fail a quality check: vague wording, not testable or not specific"
          className={`${chipCls(ambiguousOnly)} inline-flex items-center gap-1`}
        >
          <AlertTriangle size={11} /> Needs review ({ambiguousCount})
        </button>
        <span className="ml-auto text-[11px] text-slate-500">{active ? `${shown} of ${total} shown` : `${total} requirements`}</span>
        {active ? (
          <button type="button" onClick={onClear} className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#185fa5] hover:underline">
            <X size={11} /> Clear
          </button>
        ) : null}
      </div>
    </div>
  );
};

// onRequirementsChange: when provided (editable draft), merges are reported upward to be saved.
// When absent (approved / read-only version), merging is disabled.
const RequirementsOutput = ({ requirements, isLoading, view = "list", showExportButton = true, onRequirementsChange }) => {
  // Always define hooks in a stable order; handle "no data" states later.
  const [localRequirements, setLocalRequirements] = useState(requirements || null);

  useEffect(() => {
    setLocalRequirements(requirements || null);
  }, [requirements]);

  const functional_requirements =
    localRequirements?.functional_requirements ?? localRequirements?.functional ?? [];
  const non_functional_requirements =
    localRequirements?.non_functional_requirements ?? localRequirements?.nonFunctional ?? [];
  const total = functional_requirements.length + non_functional_requirements.length;
  const qualityScorecard = useMemo(
    () => buildScorecard(localRequirements?.qualityScorecard || null, functional_requirements, non_functional_requirements),
    [functional_requirements, non_functional_requirements, localRequirements]
  );
  const duplicateGroupsFromApi = localRequirements?.duplicates?.groups || [];

  const [search, setSearch] = useState("");
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [selectedPriorities, setSelectedPriorities] = useState([]);
  const [category, setCategory] = useState("");
  const [ambiguousOnly, setAmbiguousOnly] = useState(false);
  const [sortBy, setSortBy] = useState("id");
  const [dismissedDuplicateGroupIds, setDismissedDuplicateGroupIds] = useState([]);
  const [mergedDuplicateGroupIds, setMergedDuplicateGroupIds] = useState([]);

  useEffect(() => {
    setDismissedDuplicateGroupIds([]);
    setMergedDuplicateGroupIds([]);
  }, [localRequirements]);

  const allRequirements = useMemo(
    () => [
      ...functional_requirements.map((r) => ({ ...r, __type: "functional" })),
      ...non_functional_requirements.map((r) => ({ ...r, __type: "nonFunctional" })),
    ],
    [functional_requirements, non_functional_requirements]
  );

  const availableCategories = useMemo(
    () =>
      Array.from(new Set(allRequirements.map((r) => r.category || "General"))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [allRequirements]
  );

  const toggleFromSetState = (setter, value) => {
    setter((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = allRequirements.filter((r) => {
      if (q) {
        const hay = [r.id, r.description, r.category, r.priority]
          .map((v) => String(v || "").toLowerCase())
          .join(" ");
        if (!hay.includes(q)) return false;
      }

      if (selectedTypes.length > 0 && !selectedTypes.includes(r.__type)) return false;
      if (selectedPriorities.length > 0 && !selectedPriorities.includes(r.priority || "")) return false;
      if (category && (r.category || "General") !== category) return false;
      if (ambiguousOnly && reviewReasons(r).length === 0) return false;

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === "priority") {
        return normalizePriorityWeight(b.priority) - normalizePriorityWeight(a.priority);
      }

      return String(a.id || "").localeCompare(String(b.id || ""), undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });

    return sorted;
  }, [
    allRequirements,
    ambiguousOnly,
    search,
    category,
    selectedPriorities,
    selectedTypes,
    sortBy,
  ]);

  const filteredFunctional = useMemo(
    () => filteredAndSorted.filter((r) => r.__type === "functional"),
    [filteredAndSorted]
  );
  const filteredNonFunctional = useMemo(
    () => filteredAndSorted.filter((r) => r.__type === "nonFunctional"),
    [filteredAndSorted]
  );

  const visibleDuplicateGroups = useMemo(
    () =>
      duplicateGroupsFromApi.filter(
        (g) =>
          !dismissedDuplicateGroupIds.includes(g.groupId) &&
          !mergedDuplicateGroupIds.includes(g.groupId)
      ),
    [duplicateGroupsFromApi, dismissedDuplicateGroupIds, mergedDuplicateGroupIds]
  );

  const handleDismissDuplicateGroup = (groupId) => {
    setDismissedDuplicateGroupIds((prev) => (prev.includes(groupId) ? prev : [...prev, groupId]));
  };

  const mergeRequirementDescriptions = (items = []) => {
    const descriptions = items
      .map((i) => String(i.description || "").trim())
      .filter(Boolean);

    if (descriptions.length === 0) return "";
    if (descriptions.length === 1) return descriptions[0];

    return `${descriptions[0]} (Consolidated with: ${descriptions.slice(1).join(" | ")})`;
  };

  const handleMergeDuplicateGroup = (group) => {
    if (!group || !Array.isArray(group.items) || group.items.length < 2) return;

    const primary = group.items[0];
    const mergedDescription = mergeRequirementDescriptions(group.items);
    const toRemoveIds = new Set(group.items.slice(1).map((i) => i.id));

    const updateCollection = (items = [], typeHint) => {
      const next = [];
      items.forEach((item) => {
        if (toRemoveIds.has(item.id)) return;

        if (item.id === primary.id) {
          next.push({
            ...item,
            description: mergedDescription,
            mergedFrom: group.items.map((i) => i.id),
            __type: typeHint,
          });
          return;
        }

        next.push({ ...item, __type: typeHint });
      });
      return next;
    };

    const mergedFunctional = updateCollection(functional_requirements, "functional");
    const mergedNonFunctional = updateCollection(non_functional_requirements, "nonFunctional");

    setMergedDuplicateGroupIds((prev) => (prev.includes(group.groupId) ? prev : [...prev, group.groupId]));

    setLocalRequirements((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        functional_requirements: mergedFunctional,
        non_functional_requirements: mergedNonFunctional,
        functional: mergedFunctional,
        nonFunctional: mergedNonFunctional,
      };
    });

    onRequirementsChange?.({
      ...localRequirements,
      functional_requirements: mergedFunctional,
      non_functional_requirements: mergedNonFunctional,
    });
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(localRequirements, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "requirements.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  // Early-render branches AFTER hooks to keep hook order stable.
  if (isLoading) {
    return (
      <div className="output-placeholder">
        <div className="loading-spinner" />
        <p>Analyzing document…</p>
        <span>The AI is extracting requirements, please wait</span>
      </div>
    );
  }

  if (!requirements) {
    return (
      <div className="output-placeholder">
        <div className="placeholder-icon" aria-hidden>
          <ClipboardList size={24} />
        </div>
        <p>Generated requirements will appear here</p>
        <span>Upload a document and click Generate Requirements</span>
      </div>
    );
  }

  if (total === 0) {
    return (
      <div className="output-placeholder">
        <div className="placeholder-icon" aria-hidden>
          <AlertTriangle size={24} />
        </div>
        <p>No requirements were extracted</p>
        <span>Try uploading a more detailed document</span>
      </div>
    );
  }

  return (
    <div className="requirements-output">
      <SummaryBar fr={functional_requirements} nfr={non_functional_requirements} />
      <DuplicateGroupsPanel
        duplicateGroups={visibleDuplicateGroups}
        onDismissGroup={handleDismissDuplicateGroup}
        onMergeGroup={onRequirementsChange ? handleMergeDuplicateGroup : undefined}
      />
      <QualityScoreCard scorecard={qualityScorecard} />
      <CompactFilters
        search={search}
        onSearch={setSearch}
        selectedTypes={selectedTypes}
        onToggleType={(value) => toggleFromSetState(setSelectedTypes, value)}
        selectedPriorities={selectedPriorities}
        onTogglePriority={(value) => toggleFromSetState(setSelectedPriorities, value)}
        categories={availableCategories}
        category={category}
        onCategory={setCategory}
        sortBy={sortBy}
        onSortBy={setSortBy}
        ambiguousOnly={ambiguousOnly}
        onToggleAmbiguous={() => setAmbiguousOnly((prev) => !prev)}
        ambiguousCount={allRequirements.filter((r) => reviewReasons(r).length > 0).length}
        shown={filteredAndSorted.length}
        total={allRequirements.length}
        onClear={() => {
          setSearch("");
          setSelectedTypes([]);
          setSelectedPriorities([]);
          setCategory("");
          setAmbiguousOnly(false);
        }}
      />
      {showExportButton ? (
        <div className="export-row">
          <button className="export-btn" onClick={handleExport}>
            <Download size={14} />
            Export JSON
          </button>
        </div>
      ) : null}
      <RequirementsTable
        items={filteredFunctional}
        title="Functional Requirements"
        accentColor="#1a73e8"
      />
      <RequirementsTable
        items={filteredNonFunctional}
        title="Non-Functional Requirements"
        accentColor="#7b1fa2"
      />
    </div>
  );
};

export default RequirementsOutput;
