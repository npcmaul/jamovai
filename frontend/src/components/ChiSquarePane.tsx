import { useState } from "react";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  formatGroupDisplay,
  formatVariableDisplay,
  MAX_CONTINGENCY_LEVELS,
  type ChiSquareOptions,
  type ContingencyCell,
} from "../types/api";
import { AnalysisErrorAlert, AnalysisNotes, SyntaxPreviewButton } from "./AnalysisChrome";
import { ChiSquareBarSVG } from "./ChiSquareBarSVG";
import { formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

type CellMetric = "observed" | "expected" | "row_percent" | "col_percent" | "total_percent";

const METRIC_LABELS: Record<CellMetric, string> = {
  observed: "Observed",
  expected: "Expected",
  row_percent: "% within row",
  col_percent: "% within column",
  total_percent: "% within total",
};

function cellText(cell: ContingencyCell, metric: CellMetric): string {
  if (metric === "observed") return String(cell.observed);
  if (metric === "expected") return cell.expected === null ? "NA" : cell.expected.toFixed(1);
  const value = cell[metric];
  return value === null ? "NA" : `${value.toFixed(1)}%`;
}

function formatStat(value: number | null): string {
  return value === null ? "NA" : value.toFixed(3);
}

function activeMetrics(options: ChiSquareOptions): CellMetric[] {
  const metrics: CellMetric[] = ["observed"];
  if (options.expected_counts) metrics.push("expected");
  if (options.row_percentages) metrics.push("row_percent");
  if (options.col_percentages) metrics.push("col_percent");
  if (options.total_percentages) metrics.push("total_percent");
  return metrics;
}

export function ChiSquarePane() {
  const result = useWorkspaceStore((s) => s.chiSquareResult);
  const columns = useWorkspaceStore((s) => s.columns);
  const datasets = useWorkspaceStore((s) => s.datasets);
  const isLoadingDataset = useWorkspaceStore((s) => s.isLoadingDataset);
  const isRunning = useWorkspaceStore((s) => s.isChiSquareRunning);
  const error = useWorkspaceStore((s) => s.chiSquareError);
  const selectDataset = useWorkspaceStore((s) => s.selectDataset);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  const candidates = columns.filter(
    (col) => col.unique_count >= 2 && col.unique_count <= MAX_CONTINGENCY_LEVELS,
  );
  const hasCourseOutcomes = datasets.some((d) => d.id === "course_outcomes");

  if (error) {
    return (
      <AnalysisErrorAlert
        section="Contingency Tables Results"
        title="Unable to compute contingency table"
        message={error}
      />
    );
  }

  if (!isLoadingDataset && candidates.length < 2) {
    return (
      <section
        data-testid="chi-square-insufficient-vars"
        data-explain-section="Contingency Tables Results"
        style={{ borderColor: "var(--border-hairline)", backgroundColor: "var(--bg-subtle)", color: "var(--ink-primary)" }}
        className="space-y-3 rounded-lg border px-6 py-8 text-center"
      >
        <p style={{ color: "var(--accent)" }} className="text-[11px] font-semibold uppercase tracking-wider">
          Contingency Tables
        </p>
        <h2 className="text-base font-semibold">At least 2 categorical variables required</h2>
        <p style={{ color: "var(--ink-muted)" }} className="mx-auto max-w-md text-xs">
          The active dataset has {candidates.length} categorical{" "}
          {candidates.length === 1 ? "variable" : "variables"} with 2–{MAX_CONTINGENCY_LEVELS} levels.
          Select or upload a dataset with two categorical columns to run a chi-square test.
        </p>
        {hasCourseOutcomes && (
          <button
            type="button"
            data-testid="load-course-outcomes-button"
            onClick={(event) => {
              if (!event.ctrlKey && !event.metaKey) void selectDataset("course_outcomes");
            }}
            style={{ backgroundColor: "var(--btn-primary-bg)", color: "var(--btn-primary-fg)" }}
            className="inline-flex items-center rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-90"
          >
            Load Course Outcomes (3 categorical vars)
          </button>
        )}
      </section>
    );
  }

  if (!result) {
    return (
      <section data-explain-section="Contingency Tables Results" className="py-12 text-center">
        <p style={{ color: "var(--accent)" }} className="mb-2 text-[11px] font-semibold uppercase tracking-wider">
          Results Document
        </p>
        <p style={{ color: "var(--ink-muted)" }} className="text-sm">
          {isRunning || isLoadingDataset
            ? "Computing contingency table..."
            : "Select a row and a column variable to compute a contingency table."}
        </p>
      </section>
    );
  }

  const { analysis, contingency_table: table, tests, nominal, diagnostics, notes } = result;
  const opts = analysis.options;
  const rowColumn = columns.find((col) => col.name === analysis.row_var) ?? null;
  const colColumn = columns.find((col) => col.name === analysis.col_var) ?? null;
  const rowLabel = formatVariableDisplay(analysis.row_var, columns);
  const colLabel = formatVariableDisplay(analysis.col_var, columns);
  const rowLabels = table.row_levels.map((level) => formatGroupDisplay(level, rowColumn));
  const colLabels = table.col_levels.map((level) => formatGroupDisplay(level, colColumn));
  const metrics = activeMetrics(opts);
  const nominalRows = nominal
    ? [
        { label: "Phi", value: nominal.phi },
        { label: "Cramér's V", value: nominal.cramers_v },
        { label: "Contingency coefficient", value: nominal.contingency_coefficient },
      ].filter((row) => row.value !== null)
    : [];
  const hasTestNotes = tests.some((row) => row.note !== null);

  return (
    <article data-testid="chi-square-results" data-explain-section="Contingency Tables Results" className="space-y-8">
      <header style={{ borderColor: "var(--divider-workspace)" }} className="flex flex-wrap items-baseline justify-between gap-3 border-b pb-4">
        <div>
          <p style={{ color: "var(--accent)" }} className="mb-1 text-[11px] font-semibold uppercase tracking-wider">
            Results
          </p>
          <h2 className="text-lg font-semibold tracking-tight">Contingency Tables</h2>
          <p style={{ color: "var(--ink-muted)" }} className="mt-0.5 text-xs">
            {rowLabel} x {colLabel} · {diagnostics.n_rows} x {diagnostics.n_cols} table · N = {analysis.n_used}
            {analysis.n_missing > 0 ? ` (${analysis.n_missing} missing)` : ""}
          </p>
        </div>
        <SyntaxPreviewButton isOpen={isSyntaxOpen} onToggle={() => setIsSyntaxOpen((open) => !open)} />
      </header>

      {isSyntaxOpen && <SyntaxDrawer code={result.python_syntax} />}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Contingency Table</h3>
        <div className="overflow-x-auto">
          <table className="apa-table" data-testid="chi-square-contingency-table">
            <thead>
              <tr>
                <th>{rowLabel}</th>
                <th>Metric</th>
                {colLabels.map((label) => (
                  <th key={label}>{label}</th>
                ))}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, rowIdx) =>
                metrics.map((metric, metricIdx) => (
                  <tr key={`${row.row_level}-${metric}`}>
                    {metricIdx === 0 && (
                      <th
                        scope="row"
                        rowSpan={metrics.length}
                        className="text-left align-top font-medium"
                        style={{ borderBottom: rowIdx === table.rows.length - 1 ? "2px solid var(--table-rule)" : "1px solid var(--apa-rule-strong)" }}
                      >
                        {rowLabels[rowIdx]}
                      </th>
                    )}
                    <td className="text-left text-xs whitespace-nowrap" style={{ color: "var(--ink-secondary)" }}>
                      {METRIC_LABELS[metric]}
                    </td>
                    {row.cells.map((cell, colIdx) => (
                      <td key={`${row.row_level}-${colIdx}-${metric}`} className={metric === "observed" ? "font-medium" : undefined}>
                        {cellText(cell, metric)}
                      </td>
                    ))}
                    <td style={{ color: "var(--ink-secondary)" }}>
                      {metric === "observed" ? row.total : metric === "total_percent" ? `${row.total_percent.toFixed(1)}%` : ""}
                    </td>
                  </tr>
                )),
              )}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="text-left">
                  Total
                </th>
                <th />
                {table.col_totals.map((count, idx) => (
                  <td key={table.col_levels[idx]} className="font-medium">
                    {count}
                  </td>
                ))}
                <td className="font-semibold">{table.grand_total}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {tests.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">χ² Tests</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="chi-square-tests-table">
              <thead>
                <tr>
                  <th>Test</th>
                  <th>Value</th>
                  <th>df</th>
                  <th>p</th>
                  {hasTestNotes && <th>Note</th>}
                </tr>
              </thead>
              <tbody>
                {tests.map((row) => (
                  <tr key={row.test_key}>
                    <td className="text-left">{row.test_name}</td>
                    <td>{formatStat(row.statistic)}</td>
                    <td>{row.df ?? "-"}</td>
                    <td className={row.p_value !== null && row.p_value < 0.05 ? "font-semibold" : undefined}>
                      {row.p_value === null ? "NA" : formatPValue(row.p_value)}
                    </td>
                    {hasTestNotes && (
                      <td className="text-left text-[11px]" style={{ color: "var(--ink-muted)" }}>
                        {row.note ?? ""}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {nominalRows.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Nominal Association</h3>
          <table className="apa-table" data-testid="chi-square-nominal-table">
            <thead>
              <tr>
                <th>Measure</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {nominalRows.map((row) => (
                <tr key={row.label}>
                  <td className="text-left">{row.label}</td>
                  <td>{formatStat(row.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {opts.bar_plot && (
        <ChiSquareBarSVG
          rowLabels={rowLabels}
          colLabels={colLabels}
          values={table.rows.map((row) =>
            row.cells.map((cell) => (opts.bar_plot_mode === "counts" ? cell.observed : (cell.row_percent ?? 0))),
          )}
          mode={opts.bar_plot_mode}
          layout={opts.bar_plot_layout}
        />
      )}

      <AnalysisNotes notes={notes} />
    </article>
  );
}
