import { useState } from "react";
import { useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  formatGroupDisplay,
  formatVariableDisplay,
  MAX_CONTINGENCY_LEVELS,
  type ChiSquareOptions,
  type ContingencyCell,
} from "../types/api";
import {
  AnalysisEmptyState,
  AnalysisErrorAlert,
  AnalysisHeader,
  AnalysisNotes,
} from "./AnalysisChrome";
import { ChiSquareBarSVG } from "./ChiSquareBarSVG";
import { formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

type CellMetric = "observed" | "expected" | "row_percent" | "col_percent" | "total_percent";

function cellText(cell: ContingencyCell, metric: CellMetric): string {
  if (metric === "observed") return String(cell.observed);
  if (metric === "expected") return cell.expected === null ? "NA" : cell.expected.toFixed(1);
  const value = cell[metric];
  return value === null ? "NA" : `${value.toFixed(1)}%`;
}

function formatStat(value: number | null): string {
  return value === null ? "NA" : value.toFixed(3);
}

function cellExplainValue(cell: ContingencyCell, metric: CellMetric): string | undefined {
  if (cell.observed < 2) return undefined;
  const val = cell[metric];
  return val === null ? undefined : String(val);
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
  const { t } = useT();
  const result = useWorkspaceStore((s) => s.chiSquareResult);
  const columns = useWorkspaceStore((s) => s.columns);
  const datasets = useWorkspaceStore((s) => s.datasets);
  const isLoadingDataset = useWorkspaceStore((s) => s.isLoadingDataset);
  const isRunning = useWorkspaceStore((s) => s.isChiSquareRunning);
  const error = useWorkspaceStore((s) => s.chiSquareError);
  const selectDataset = useWorkspaceStore((s) => s.selectDataset);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  const tableParent = t("chi.tableTitle");
  const testsParent = t("chi.testsTableParent");
  const nominalParent = t("chi.nominalTableParent");

  const ex = (
    id: string, label: string, parent: string, value?: string | number | null, pair?: readonly [string, string],
  ) => ({
    "data-explain-id": id, "data-explain-kind": "table_cell" as const, "data-explain-label": label,
    "data-explain-parent": parent, "data-explain-value": value !== undefined && value !== null ? String(value) : undefined,
    "data-explain-var-x": pair?.[0], "data-explain-var-y": pair?.[1],
    "data-explain-active": activeTarget?.id === id && activeTarget?.label === label ? "true" : undefined,
  });
  const totalEx = (label: string, count: number, val = count) =>
    ex("chi_square.results.total", label, tableParent, count >= 2 ? val : undefined);

  const candidates = columns.filter(
    (col) => col.unique_count >= 2 && col.unique_count <= MAX_CONTINGENCY_LEVELS,
  );
  const hasCourseOutcomes = datasets.some((d) => d.id === "course_outcomes");
  const sectionLabel = t("chi.resSection");

  if (error) {
    return <AnalysisErrorAlert section={sectionLabel} title={t("chi.errTitle")} message={error} />;
  }

  if (!isLoadingDataset && candidates.length < 2) {
    return (
      <section
        data-testid="chi-square-insufficient-vars"
        data-explain-section={sectionLabel}
        style={{ borderColor: "var(--border-hairline)", backgroundColor: "var(--bg-subtle)", color: "var(--ink-primary)" }}
        className="space-y-3 rounded-lg border px-6 py-8 text-center"
      >
        <p style={{ color: "var(--accent)" }} className="text-[11px] font-semibold uppercase tracking-wider">
          {t("chi.title")}
        </p>
        <h2 className="text-base font-semibold">{t("chi.needTitle")}</h2>
        <p style={{ color: "var(--ink-muted)" }} className="mx-auto max-w-md text-xs">
          {candidates.length === 1
            ? t("chi.needBodyOne", { count: 1, max: MAX_CONTINGENCY_LEVELS })
            : t("chi.needBodyMany", { count: candidates.length, max: MAX_CONTINGENCY_LEVELS })}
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
            {t("chi.loadCourseOutcomes")}
          </button>
        )}
      </section>
    );
  }

  if (!result) {
    return (
      <AnalysisEmptyState
        section={sectionLabel}
        message={isRunning || isLoadingDataset ? t("chi.running") : t("chi.empty")}
      />
    );
  }

  const metricLabels: Record<CellMetric, string> = {
    observed: t("chi.observed"),
    expected: t("chi.expectedCell"),
    row_percent: t("chi.rowPct"),
    col_percent: t("chi.colPct"),
    total_percent: t("chi.totalPct"),
  };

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
        { key: "phi", label: "Phi", value: nominal.phi },
        { key: "cramers_v", label: "Cramér's V", value: nominal.cramers_v },
        { key: "contingency_coefficient", label: t("chi.contCoef"), value: nominal.contingency_coefficient },
      ].filter((row) => row.value !== null)
    : [];
  const hasTestNotes = tests.some((row) => row.note !== null);

  return (
    <article data-testid="chi-square-results" data-explain-section={sectionLabel} className="space-y-8">
      <AnalysisHeader
        title={t("chi.title")}
        syntaxOpen={isSyntaxOpen}
        onToggleSyntax={() => setIsSyntaxOpen((open) => !open)}
        subtitle={
          <>
            {t("chi.subtitle", {
              row: rowLabel,
              col: colLabel,
              nRows: diagnostics.n_rows,
              nCols: diagnostics.n_cols,
              n: analysis.n_used,
            })}
            {analysis.n_missing > 0 ? t("ws.missingParen", { count: analysis.n_missing }) : ""}
          </>
        }
      />

      {isSyntaxOpen && <SyntaxDrawer code={result.python_syntax} />}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">{tableParent}</h3>
        <div className="overflow-x-auto">
          <table className="apa-table" data-testid="chi-square-contingency-table">
            <thead>
              <tr>
                <th>{rowLabel}</th>
                <th>{t("ws.metric")}</th>
                {colLabels.map((label) => (
                  <th key={label}>{label}</th>
                ))}
                <th>{t("chi.total")}</th>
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
                      {metricLabels[metric]}
                    </td>
                    {row.cells.map((cell, colIdx) => (
                      <td
                        key={`${row.row_level}-${colIdx}-${metric}`}
                        className={metric === "observed" ? "font-medium" : undefined}
                        {...ex(
                          `chi_square.results.${metric}`,
                          t("chi.forCell", { metric: metricLabels[metric], row: rowLabels[rowIdx]!, col: colLabels[colIdx]! }),
                          tableParent,
                          cellExplainValue(cell, metric),
                          [row.row_level, cell.col_level],
                        )}
                      >
                        {cellText(cell, metric)}
                      </td>
                    ))}
                    <td
                      style={{ color: "var(--ink-secondary)" }}
                      {...(metric === "observed"
                        ? totalEx(t("chi.rowTotal", { row: rowLabels[rowIdx]! }), row.total)
                        : metric === "total_percent"
                          ? totalEx(t("chi.rowTotalPct", { row: rowLabels[rowIdx]! }), row.total, row.total_percent)
                          : {})}
                    >
                      {metric === "observed" ? row.total : metric === "total_percent" ? `${row.total_percent.toFixed(1)}%` : ""}
                    </td>
                  </tr>
                )),
              )}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="text-left">
                  {t("chi.total")}
                </th>
                <th />
                {table.col_totals.map((count, idx) => (
                  <td key={table.col_levels[idx]} className="font-medium" {...totalEx(t("chi.colTotal", { col: colLabels[idx]! }), count)}>
                    {count}
                  </td>
                ))}
                <td className="font-semibold" {...totalEx(t("chi.grandTotal"), table.grand_total)}>
                  {table.grand_total}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {tests.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("chi.testsTitle")}</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="chi-square-tests-table">
              <thead>
                <tr>
                  <th>{t("ws.test")}</th>
                  <th>{t("ws.value")}</th>
                  <th>df</th>
                  <th>p</th>
                  {hasTestNotes && <th>{t("ws.noteCol")}</th>}
                </tr>
              </thead>
              <tbody>
                {tests.map((row) => (
                  <tr key={row.test_key}>
                    <td className="text-left" {...ex(`chi_square.tests.${row.test_key}`, row.test_name, testsParent)}>
                      {row.test_name}
                    </td>
                    <td {...ex(`chi_square.tests.${row.test_key}`, t("ws.statLabel", { name: row.test_name }), testsParent, row.statistic)}>
                      {formatStat(row.statistic)}
                    </td>
                    <td {...ex("chi_square.tests.df", t("chi.dfCell", { name: row.test_name }), testsParent, row.df)}>
                      {row.df ?? "-"}
                    </td>
                    <td
                      className={row.p_value !== null && row.p_value < 0.05 ? "font-semibold" : undefined}
                      {...ex(`chi_square.tests.${row.test_key}.p`, t("ws.pLabel", { name: row.test_name }), testsParent, row.p_value)}
                    >
                      {row.p_value === null ? "NA" : formatPValue(row.p_value)}
                    </td>
                    {hasTestNotes && (
                      <td
                        className="text-left text-[11px]"
                        style={{ color: "var(--ink-muted)" }}
                        {...(row.note ? ex(`chi_square.tests.${row.test_key}`, t("chi.noteCell", { name: row.test_name }), testsParent, row.note) : {})}
                      >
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
          <h3 className="text-sm font-semibold">{t("chi.nominalGroup")}</h3>
          <table className="apa-table" data-testid="chi-square-nominal-table">
            <thead>
              <tr>
                <th>{t("ws.measure")}</th>
                <th>{t("ws.value")}</th>
              </tr>
            </thead>
            <tbody>
              {nominalRows.map((row) => (
                <tr key={row.key}>
                  <td className="text-left" {...ex(`chi_square.nominal.${row.key}`, row.label, nominalParent)}>
                    {row.label}
                  </td>
                  <td {...ex(`chi_square.nominal.${row.key}`, t("chi.valCell", { name: row.label }), nominalParent, row.value)}>
                    {formatStat(row.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {opts.bar_plot && (
        <ChiSquareBarSVG
          rowLabels={rowLabels} colLabels={colLabels} rowLevels={table.row_levels} colLevels={table.col_levels}
          observedCounts={table.rows.map((row) => row.cells.map((cell) => cell.observed))}
          values={table.rows.map((row) => row.cells.map((cell) => (opts.bar_plot_mode === "counts" ? cell.observed : cell.row_percent)))}
          mode={opts.bar_plot_mode} layout={opts.bar_plot_layout}
        />
      )}
      <AnalysisNotes
        notes={notes} explainId="chi_square.diagnostics.cochran" explainKind="diagnostic_badge"
        explainParent={t("chi.notesParent")} explainValue={String(diagnostics.cochran_violated)}
      />
    </article>
  );
}
