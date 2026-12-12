import { AlertTriangle, CheckCircle2, Code2 } from "lucide-react";
import { useState } from "react";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  formatGroupDisplay,
  formatVariableDisplay,
  lookupValueLabel,
  type ColumnInfo,
  type DescriptivesOptions,
  type DescriptivesRow,
} from "../types/api";
import { BoxplotSVG } from "./BoxplotSVG";
import { formatNum, formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

interface StatColumn {
  explainKey: string;
  header: string;
  title: string;
  option: keyof DescriptivesOptions | null;
  digits: number;
  read: (row: DescriptivesRow) => number | null;
}

const STAT_COLUMNS: StatColumn[] = [
  { explainKey: "n", header: "N", title: "N", option: null, digits: 0, read: (r) => r.n },
  {
    explainKey: "missing",
    header: "Missing",
    title: "Missing",
    option: null,
    digits: 0,
    read: (r) => r.missing,
  },
  { explainKey: "mean", header: "Mean", title: "Mean", option: "mean", digits: 2, read: (r) => r.mean },
  {
    explainKey: "median",
    header: "Median",
    title: "Median",
    option: "median",
    digits: 2,
    read: (r) => r.median,
  },
  { explainKey: "sd", header: "SD", title: "SD", option: "sd", digits: 2, read: (r) => r.sd },
  { explainKey: "se", header: "SE", title: "SE", option: "se", digits: 2, read: (r) => r.se },
  {
    explainKey: "min",
    header: "Min",
    title: "Minimum",
    option: "minimum",
    digits: 2,
    read: (r) => r.minimum,
  },
  {
    explainKey: "max",
    header: "Max",
    title: "Maximum",
    option: "maximum",
    digits: 2,
    read: (r) => r.maximum,
  },
  {
    explainKey: "q1",
    header: "Q1",
    title: "First quartile",
    option: "quartiles",
    digits: 2,
    read: (r) => r.q1,
  },
  {
    explainKey: "q3",
    header: "Q3",
    title: "Third quartile",
    option: "quartiles",
    digits: 2,
    read: (r) => r.q3,
  },
  { explainKey: "iqr", header: "IQR", title: "IQR", option: "iqr", digits: 2, read: (r) => r.iqr },
];

function rowScope(
  row: DescriptivesRow,
  columns: ColumnInfo[],
  splitCol?: ColumnInfo,
): string {
  const varName = formatVariableDisplay(row.variable, columns);
  if (row.group === null) {
    return varName;
  }
  return `${varName} (${formatGroupDisplay(row.group, splitCol)})`;
}

export function DescriptivesPane() {
  const result = useWorkspaceStore((s) => s.descriptivesResult);
  const columns = useWorkspaceStore((s) => s.columns);
  const isDescribing = useWorkspaceStore((s) => s.isDescribing);
  const descriptivesError = useWorkspaceStore((s) => s.descriptivesError);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  const isActive = (id: string, label?: string): "true" | undefined =>
    activeTarget?.id === id && (label === undefined || activeTarget.label === label)
      ? "true"
      : undefined;

  if (descriptivesError) {
    return (
      <section
        data-explain-section="Descriptives Results"
        style={{
          borderColor: "var(--err-border)",
          backgroundColor: "var(--err-bg)",
          color: "var(--err-ink)",
        }}
        className="border-l-4 px-5 py-4"
      >
        <div role="alert" className="flex items-start gap-3">
          <AlertTriangle
            style={{ color: "var(--err-border)" }}
            className="mt-0.5 h-5 w-5 shrink-0"
          />
          <div>
            <h2 className="text-sm font-semibold">Unable to run Descriptives</h2>
            <p className="mt-1 text-xs">{descriptivesError}</p>
          </div>
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section data-explain-section="Descriptives Results" className="py-12 text-center">
        <p
          style={{ color: "var(--accent-indigo)" }}
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
        >
          Results Document
        </p>
        <p style={{ color: "var(--ink-muted)" }} className="text-sm">
          {isDescribing
            ? "Computing descriptive statistics..."
            : "Select a dataset and variables on the left to view descriptive statistics."}
        </p>
      </section>
    );
  }

  const { analysis, rows, boxplots, python_syntax } = result;
  const colByName = new Map(columns.map((col) => [col.name, col]));
  const splitCol = analysis.split_by ? colByName.get(analysis.split_by) : undefined;
  const hasSplit = analysis.split_by !== null;
  const visibleColumns = STAT_COLUMNS.filter(
    (col) => col.option === null || analysis.options[col.option],
  );
  const anyNormalityTested = rows.some((row) => row.shapiro_p !== null);
  const anyNormalityViolation = rows.some((row) => row.shapiro_violated === true);

  return (
    <article
      data-testid="descriptives-results"
      data-explain-section="Descriptives Results"
      className="space-y-8"
    >
      <header
        style={{ borderColor: "var(--divider-workspace)" }}
        className="flex flex-wrap items-baseline justify-between gap-3 border-b pb-4"
      >
        <div>
          <p
            style={{ color: "var(--accent-indigo)" }}
            className="mb-1 text-[11px] font-semibold tracking-wider uppercase"
          >
            Results
          </p>
          <h2 className="text-lg font-semibold tracking-tight">Descriptives</h2>
          <p style={{ color: "var(--ink-muted)" }} className="mt-0.5 text-xs">
            Variables:{" "}
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {analysis.variables.map((v) => formatVariableDisplay(v, columns)).join(", ")}
            </span>
            {hasSplit && (
              <>
                {" "}
                split by{" "}
                <span style={{ color: "var(--ink-primary)" }} className="font-medium">
                  {formatVariableDisplay(analysis.split_by!, columns)}
                </span>
              </>
            )}{" "}
            · {analysis.n_total} rows
            {analysis.n_ungrouped > 0
              ? ` (${analysis.n_ungrouped} without a group value excluded)`
              : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsSyntaxOpen((prev) => !prev)}
          aria-expanded={isSyntaxOpen}
          style={
            isSyntaxOpen
              ? {
                  backgroundColor: "var(--accent)",
                  borderColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }
              : {
                  backgroundColor: "var(--bg-document)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }
          }
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-85"
        >
          <Code2 className="h-3.5 w-3.5" />
          <span>Syntax Preview</span>
        </button>
      </header>

      {isSyntaxOpen && <SyntaxDrawer code={python_syntax} />}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Descriptive Statistics</h3>
        <div className="overflow-x-auto">
          <table className="apa-table" data-testid="descriptives-table">
            <thead>
              <tr>
                <th>Variable</th>
                {hasSplit && <th>{formatVariableDisplay(analysis.split_by!, columns)}</th>}
                {visibleColumns.map((col) => {
                  const id = `descriptives.stat.${col.explainKey}`;
                  const label = `${col.title} column`;
                  return (
                    <th
                      key={col.explainKey}
                      data-explain-id={id}
                      data-explain-kind="table_cell"
                      data-explain-label={label}
                      data-explain-parent="Descriptives Table"
                      data-explain-active={isActive(id, label)}
                    >
                      {col.header}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const varCol = colByName.get(row.variable);
                const scope = rowScope(row, columns, splitCol);
                const groupMappedLabel = row.group
                  ? lookupValueLabel(row.group, splitCol?.value_labels, splitCol?.kind === "numeric")
                  : null;
                return (
                  <tr key={`${row.variable}::${row.group ?? ""}`}>
                    <td title={varCol?.label ? `${row.variable}: ${varCol.label}` : undefined}>
                      {formatVariableDisplay(row.variable, columns)}
                    </td>
                    {hasSplit && (
                      <td
                        title={
                          row.group && groupMappedLabel
                            ? `${row.group}: ${groupMappedLabel}`
                            : undefined
                        }
                      >
                        {row.group === null ? null : formatGroupDisplay(row.group, splitCol)}
                      </td>
                    )}
                    {visibleColumns.map((col) => {
                      const id = `descriptives.stat.${col.explainKey}`;
                      const label = `${col.title} of ${scope}`;
                      const value = col.read(row);
                      const explainValue =
                        value !== null &&
                        (col.explainKey === "n" || col.explainKey === "missing" || row.n >= 2)
                          ? String(value)
                          : undefined;
                      return (
                        <td
                          key={col.explainKey}
                          data-explain-id={id}
                          data-explain-kind="table_cell"
                          data-explain-label={label}
                          data-explain-parent="Descriptives Table"
                          data-explain-variable={row.variable}
                          data-explain-value={explainValue}
                          data-explain-active={isActive(id, label)}
                        >
                          {value === null ? "—" : formatNum(value, col.digits)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          Note. N = valid observations; Missing = blank or non-numeric entries; SD = standard
          deviation; SE = standard error of the mean.
        </p>
      </section>

      {analysis.options.shapiro_wilk && (
        <section
          style={{ borderColor: "var(--divider-workspace)" }}
          className="space-y-3 border-t pt-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Normality Test (Shapiro-Wilk)</h3>
            {anyNormalityViolation ? (
              <span
                style={{
                  backgroundColor: "var(--warn-bg)",
                  borderColor: "var(--warn-border)",
                  color: "var(--warn-ink)",
                }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              >
                <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3 w-3" />
                Normality departure detected
              </span>
            ) : anyNormalityTested ? (
              <span
                style={{
                  backgroundColor: "var(--ok-bg)",
                  borderColor: "var(--ok-border)",
                  color: "var(--ok-ink)",
                }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
              >
                <CheckCircle2 style={{ color: "var(--ok-border)" }} className="h-3 w-3" />
                Normality plausible (p ≥ .05)
              </span>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="descriptives-shapiro-table">
              <thead>
                <tr>
                  <th>Variable</th>
                  {hasSplit && <th>{formatVariableDisplay(analysis.split_by!, columns)}</th>}
                  <th>N</th>
                  <th>W</th>
                  <th>p</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const scope = rowScope(row, columns, splitCol);
                  const wLabel = `Shapiro-Wilk W of ${scope}`;
                  const pLabel = `Shapiro-Wilk p of ${scope}`;
                  const varCol = colByName.get(row.variable);
                  const groupMappedLabel = row.group
                    ? lookupValueLabel(
                        row.group,
                        splitCol?.value_labels,
                        splitCol?.kind === "numeric",
                      )
                    : null;
                  return (
                    <tr key={`sw::${row.variable}::${row.group ?? ""}`}>
                      <td title={varCol?.label ? `${row.variable}: ${varCol.label}` : undefined}>
                        {formatVariableDisplay(row.variable, columns)}
                      </td>
                      {hasSplit && (
                        <td
                          title={
                            row.group && groupMappedLabel
                              ? `${row.group}: ${groupMappedLabel}`
                              : undefined
                          }
                        >
                          {row.group === null ? null : formatGroupDisplay(row.group, splitCol)}
                        </td>
                      )}
                      <td>{row.n}</td>
                      <td
                        data-explain-id="descriptives.shapiro.w"
                        data-explain-kind="table_cell"
                        data-explain-label={wLabel}
                        data-explain-parent="Normality Test Table"
                        data-explain-variable={row.variable}
                        data-explain-value={row.shapiro_w !== null ? String(row.shapiro_w) : undefined}
                        data-explain-active={isActive("descriptives.shapiro.w", wLabel)}
                      >
                        {row.shapiro_w === null ? "—" : formatNum(row.shapiro_w, 3)}
                      </td>
                      <td
                        data-explain-id="descriptives.shapiro.p"
                        data-explain-kind="table_cell"
                        data-explain-label={pLabel}
                        data-explain-parent="Normality Test Table"
                        data-explain-variable={row.variable}
                        data-explain-value={row.shapiro_p !== null ? String(row.shapiro_p) : undefined}
                        data-explain-active={isActive("descriptives.shapiro.p", pLabel)}
                        style={row.shapiro_violated ? { color: "var(--warn-ink)" } : undefined}
                        className={row.shapiro_violated ? "font-semibold" : undefined}
                      >
                        {row.shapiro_p === null ? "—" : formatPValue(row.shapiro_p)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            Note. A low p-value (&lt; .05) suggests a deviation from normality. Groups need 3 to
            5000 valid values; otherwise the test is not shown (—).
          </p>
        </section>
      )}

      {analysis.options.boxplot &&
        boxplots?.map((plot) =>
          plot.groups.length > 0 ? (
            <BoxplotSVG
              key={plot.variable}
              groups={plot.groups}
              descriptives={rows
                .filter((row) => row.variable === plot.variable)
                .map((row) => ({ name: row.group ?? "All", sd: row.sd ?? 0 }))}
              dependentVar={plot.variable}
              groupingVar={analysis.split_by}
              dependentLabel={colByName.get(plot.variable)?.label ?? undefined}
              groupingLabel={splitCol?.label ?? undefined}
              groupLabels={splitCol?.value_labels}
              groupingIsNumeric={splitCol?.kind === "numeric"}
              varianceViolated={false}
              explainPrefix="descriptives"
            />
          ) : null,
        )}
    </article>
  );
}
