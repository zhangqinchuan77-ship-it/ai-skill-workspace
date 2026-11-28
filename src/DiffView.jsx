import { diffLines, sideColumns } from "./lib/controls.js";

export function DiffView({ mode, before, after }) {
  if (before == null) return <p className="muted diff-empty">No previous text for this file.</p>;
  const rows = diffLines(before, after);
  if (mode === "inline") {
    return (
      <div className="diff-inline" aria-label="Inline diff">
        {rows.map((row, index) => (
          <div key={`${row.kind}-${index}`} className={`diff-line is-${row.kind}`}>
            <span className="diff-mark">{row.kind === "add" ? "+" : row.kind === "del" ? "-" : " "}</span>
            <span>{row.text || " "}</span>
          </div>
        ))}
      </div>
    );
  }
  const columns = sideColumns(rows);
  return (
    <div className="diff-side" aria-label="Side by side diff">
      <div className="diff-col" aria-label="Previous text">
        {columns.left.map((row, index) => (
          <div key={`l-${index}`} className={`diff-line is-${row.kind}`}>{row.text || " "}</div>
        ))}
      </div>
      <div className="diff-col" aria-label="Current text">
        {columns.right.map((row, index) => (
          <div key={`r-${index}`} className={`diff-line is-${row.kind}`}>{row.text || " "}</div>
        ))}
      </div>
    </div>
  );
}
