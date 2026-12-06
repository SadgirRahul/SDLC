import React from "react";

/**
 * Requirement ID chips ("FR-3"). Hovering shows the requirement text, so every design
 * element visibly traces back to the requirements it serves.
 * @param {{ ids: string[], lookup?: Map<string, {description: string}>, className?: string }} props
 */
const ReqChips = ({ ids = [], lookup, className = "" }) => {
  if (!ids.length) return null;
  return (
    <span className={`flex flex-wrap gap-1 ${className}`}>
      {ids.map((id) => {
        const req = lookup?.get(id);
        const nfr = id.startsWith("NFR");
        return (
          <span
            key={id}
            title={req ? `${id}: ${req.description}` : id}
            className={`cursor-help rounded px-1.5 py-0.5 font-mono text-[11px] font-medium ${
              nfr ? "bg-purple-50 text-purple-700" : "bg-blue-50 text-blue-700"
            }`}
          >
            {id}
          </span>
        );
      })}
    </span>
  );
};

export default ReqChips;
