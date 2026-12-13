import { useState } from "react";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  formatVariableDisplay,
  isNumericOutcomeColumn,
  type CorrelationMethod,
  type CorrelationPair,
} from "../types/api";
import { AnalysisErrorAlert, AnalysisNotes, SyntaxPreviewButton } from "./AnalysisChrome";
import { CorrelationHeatmapSVG, formatSignedFixed } from "./CorrelationHeatmapSVG";
import { formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

const METHODS: { key: CorrelationMethod; label: string }[] = [
  { key: "pearson", label: "Pearson's r" },
  { key: "spearman", label: "Spearman's rho" },
  { key: "kendall", label: "Kendall's tau-b" },
];

const METHOD_LABEL = Object.fromEntries(METHODS.map((m) => [m.key, m.label])) as Record<
  CorrelationMethod,
  string
>;

type SubRow =
  | { kind: "estimate" | "p_value" | "ci"; method: CorrelationMethod; label: string }
  | { kind: "n"; method: null; label: "N" };

function explainCellAttrs(
  pair: CorrelationPair | undefined,
  sub: SubRow,
  rowLabel: string,
  colLabel: string,
  renderedText: string,
): { id: string; label: string; value: string | undefined } {
  const vs = `for ${rowLabel} and ${colLabel}`;
  if (sub.kind === "n") {
    return { id: "correlation.results.n", label: `N ${vs}`, value: pair ? String(pair.n) : undefined };
  }
  const metric = pair && pair.n >= 2 ? pair[sub.method] : null;
  if (sub.kind === "estimate") {
    return {
      id: `correlation.results.${sub.method}`,
      label: `${sub.label} ${vs}`,
      value: metric?.estimate !== null && metric?.estimate !== undefined ? String(metric.estimate) : undefined,
    };
  }
  if (sub.kind === "p_value") {
    return {
      id: `correlation.results.${sub.method}.p`,
      label: `${METHOD_LABEL[sub.method]} p-value ${vs}`,
      value: metric?.p_value !== null && metric?.p_value !== undefined ? String(metric.p_value) : undefined,
    };
  }
  const hasCi = metric?.ci_low !== null && metric?.ci_high !== null && metric?.ci_low !== undefined && metric?.ci_high !== undefined;
  return { id: "correlation.results.ci", label: `95% CI ${vs}`, value: hasCi ? renderedText : undefined };
}

function renderPairValue(
  pair: CorrelationPair | undefined,
  sub: SubRow,
  flagSignificant: boolean,
): { text: string; highlight: boolean } {
  if (!pair) return { text: "NA", highlight: false };
  if (sub.kind === "n") return { text: String(pair.n), highlight: false };
  const metric = pair[sub.method];
  if (!metric) return { text: "NA", highlight: false };
  if (sub.kind === "estimate") {
    if (metric.estimate === null) return { text: "NA", highlight: false };
    return { text: `${formatSignedFixed(metric.estimate, 3)}${flagSignificant ? metric.stars : ""}`, highlight: false };
  }
  if (sub.kind === "p_value") {
    if (metric.p_value === null) return { text: "NA", highlight: false };
    return { text: formatPValue(metric.p_value), highlight: metric.p_value < 0.05 };
  }
  if (metric.ci_low === null || metric.ci_high === null) return { text: "NA", highlight: false };
  return { text: `[${formatSignedFixed(metric.ci_low, 3)}, ${formatSignedFixed(metric.ci_high, 3)}]`, highlight: false };
}

export function CorrelationMatrixPane() {
  const result = useWorkspaceStore((s) => s.correlationResult);
  const columns = useWorkspaceStore((s) => s.columns);
  const datasets = useWorkspaceStore((s) => s.datasets);
  const isLoadingDataset = useWorkspaceStore((s) => s.isLoadingDataset);
  const isRunning = useWorkspaceStore((s) => s.isCorrelationRunning);
  const error = useWorkspaceStore((s) => s.correlationError);
  const selectDataset = useWorkspaceStore((s) => s.selectDataset);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  const isActive = (id: string, label: string) =>
    activeTarget?.id === id && activeTarget?.label === label ? "true" : undefined;

  const numericColumns = columns.filter(isNumericOutcomeColumn);
  const hasStudyHabits = datasets.some((d) => d.id === "study_habits");

  if (error) {
    return (
      <AnalysisErrorAlert
        section="Correlation Matrix Results"
        title="Unable to compute correlation matrix"
        message={error}
      />
    );
  }

  if (!isLoadingDataset && numericColumns.length < 2) {
    return (
      <section
        data-testid="correlation-insufficient-vars"
        data-explain-section="Correlation Matrix Results"
        style={{ borderColor: "var(--border-hairline)", backgroundColor: "var(--bg-subtle)", color: "var(--ink-primary)" }}
        className="space-y-3 rounded-lg border px-6 py-8 text-center"
      >
        <p style={{ color: "var(--accent)" }} className="text-[11px] font-semibold tracking-wider uppercase">
          Correlation Matrix
        </p>
        <h2 className="text-base font-semibold">At least 2 numeric variables required</h2>
        <p style={{ color: "var(--ink-muted)" }} className="mx-auto max-w-md text-xs">
          The active dataset has {numericColumns.length} numeric{" "}
          {numericColumns.length === 1 ? "variable" : "variables"}. Select or upload a
          multi-numeric dataset to compute pairwise correlations.
        </p>
        {hasStudyHabits && (
          <button
            type="button"
            data-testid="load-study-habits-button"
            onClick={(e) => {
              if (!e.ctrlKey && !e.metaKey) void selectDataset("study_habits");
            }}
            style={{ backgroundColor: "var(--btn-primary-bg)", color: "var(--btn-primary-fg)" }}
            className="inline-flex items-center rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-90"
          >
            Load Study Habits (4 numeric vars)
          </button>
        )}
      </section>
    );
  }

  if (!result) {
    return (
      <section data-explain-section="Correlation Matrix Results" className="py-12 text-center">
        <p style={{ color: "var(--accent)" }} className="mb-2 text-[11px] font-semibold tracking-wider uppercase">
          Results Document
        </p>
        <p style={{ color: "var(--ink-muted)" }} className="text-sm">
          {isRunning || isLoadingDataset
            ? "Computing correlation matrix..."
            : "Select at least two numeric variables to compute a correlation matrix."}
        </p>
      </section>
    );
  }

  const { analysis, pairs, diagnostics, notes, heatmap_metric: heatmapMetric } = result;
  const opts = analysis.options;
  const vars = analysis.variables;
  const pairMap = new Map(pairs.map((p) => [`${p.var_x}\0${p.var_y}`, p]));
  const labels = vars.map((v) => formatVariableDisplay(v, columns));
  const nSummary =
    diagnostics.min_pair_n === diagnostics.max_pair_n
      ? String(diagnostics.min_pair_n)
      : `${diagnostics.min_pair_n}-${diagnostics.max_pair_n}`;

  const subRows: SubRow[] = [];
  for (const { key, label } of METHODS) {
    if (!opts[key]) continue;
    subRows.push({ kind: "estimate", method: key, label });
    if (opts.report_significance) subRows.push({ kind: "p_value", method: key, label: "p-value" });
    if (key === "pearson" && opts.ci) subRows.push({ kind: "ci", method: "pearson", label: "95% CI" });
  }
  if (subRows.length > 0 && opts.report_n) subRows.push({ kind: "n", method: null, label: "N" });

  return (
    <article data-testid="correlation-results" data-explain-section="Correlation Matrix Results" className="space-y-8">
      <header style={{ borderColor: "var(--divider-workspace)" }} className="flex flex-wrap items-baseline justify-between gap-3 border-b pb-4">
        <div>
          <p style={{ color: "var(--accent)" }} className="mb-1 text-[11px] font-semibold tracking-wider uppercase">
            Results
          </p>
          <h2 className="text-lg font-semibold tracking-tight">Correlation Matrix</h2>
          <p style={{ color: "var(--ink-muted)" }} className="mt-0.5 text-xs">
            {vars.length} variables · {diagnostics.pair_count} pairs · N = {nSummary}
          </p>
        </div>
        <SyntaxPreviewButton
          isOpen={isSyntaxOpen}
          onToggle={() => setIsSyntaxOpen((open) => !open)}
        />
      </header>

      {isSyntaxOpen && <SyntaxDrawer code={result.python_syntax} />}

      {subRows.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Correlation Matrix</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="correlation-matrix-table">
              <thead>
                <tr>
                  <th>Variable</th>
                  <th className="text-left">Metric</th>
                  {labels.map((label, idx) => (
                    <th key={vars[idx]}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vars.map((rowVar, rowIdx) =>
                  subRows.map((sub, subIdx) => {
                    const isLastGroup = rowIdx === vars.length - 1;
                    const isLastSub = subIdx === subRows.length - 1;
                    const rowBorder =
                      isLastSub && !isLastGroup ? { borderBottom: "1px solid var(--apa-rule-strong)" } : undefined;
                    return (
                      <tr key={`${rowVar}-${sub.method ?? "all"}-${sub.kind}`}>
                        {subIdx === 0 && (
                          <td
                            rowSpan={subRows.length}
                            className="align-top font-medium"
                            style={{ borderBottom: isLastGroup ? "2px solid var(--table-rule)" : "1px solid var(--apa-rule-strong)" }}
                          >
                            {labels[rowIdx]}
                          </td>
                        )}
                        <td className="text-left text-xs whitespace-nowrap" style={{ color: "var(--ink-secondary)", ...rowBorder }}>
                          {sub.label}
                        </td>
                        {vars.map((colVar, colIdx) => {
                          if (colIdx > rowIdx) return <td key={colVar} style={rowBorder} />;
                          if (colIdx === rowIdx) return <td key={colVar} style={rowBorder}>{subIdx === 0 ? "-" : ""}</td>;
                          const pair = pairMap.get(`${rowVar}\0${colVar}`);
                          const cell = renderPairValue(pair, sub, opts.flag_significant);
                          const ex = explainCellAttrs(pair, sub, labels[rowIdx]!, labels[colIdx]!, cell.text);
                          return (
                            <td
                              key={colVar}
                              data-explain-id={ex.id} data-explain-kind="table_cell"
                              data-explain-label={ex.label} data-explain-parent="Correlation Matrix Table"
                              data-explain-var-x={rowVar} data-explain-var-y={colVar}
                              data-explain-value={ex.value} data-explain-active={isActive(ex.id, ex.label)}
                              style={cell.highlight ? { color: "var(--ok-ink)", ...rowBorder } : rowBorder}
                              className={cell.highlight ? "font-semibold" : undefined}
                            >
                              {cell.text}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  }),
                )}
              </tbody>
            </table>
          </div>
          {opts.flag_significant && (
            <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
              Note. * p &lt; .05, ** p &lt; .01, *** p &lt; .001
            </p>
          )}
        </section>
      )}

      {opts.heatmap && heatmapMetric !== null && (
        <CorrelationHeatmapSVG
          variables={vars}
          columns={columns}
          pairs={pairs}
          metric={heatmapMetric}
          flagSignificant={opts.flag_significant}
        />
      )}

      <AnalysisNotes notes={notes} />
    </article>
  );
}
