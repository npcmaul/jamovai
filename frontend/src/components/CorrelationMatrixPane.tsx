import { useState } from "react";
import { useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  formatVariableDisplay,
  isNumericOutcomeColumn,
  type CorrelationMethod,
  type CorrelationPair,
} from "../types/api";
import {
  AnalysisEmptyState,
  AnalysisErrorAlert,
  AnalysisHeader,
  AnalysisNotes,
} from "./AnalysisChrome";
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
  t: ReturnType<typeof useT>["t"],
): { id: string; label: string; value: string | undefined } {
  if (sub.kind === "n") {
    return {
      id: "correlation.results.n",
      label: t("corr.forPair", { metric: "N", row: rowLabel, col: colLabel }),
      value: pair ? String(pair.n) : undefined,
    };
  }
  const metric = pair && pair.n >= 2 ? pair[sub.method] : null;
  if (sub.kind === "estimate") {
    return {
      id: `correlation.results.${sub.method}`,
      label: t("corr.forPair", { metric: sub.label, row: rowLabel, col: colLabel }),
      value: metric?.estimate !== null && metric?.estimate !== undefined ? String(metric.estimate) : undefined,
    };
  }
  if (sub.kind === "p_value") {
    return {
      id: `correlation.results.${sub.method}.p`,
      label: t("corr.pPair", { method: METHOD_LABEL[sub.method], row: rowLabel, col: colLabel }),
      value: metric?.p_value !== null && metric?.p_value !== undefined ? String(metric.p_value) : undefined,
    };
  }
  const hasCi = metric?.ci_low !== null && metric?.ci_high !== null && metric?.ci_low !== undefined && metric?.ci_high !== undefined;
  return {
    id: "correlation.results.ci",
    label: t("corr.forPair", { metric: "95% CI", row: rowLabel, col: colLabel }),
    value: hasCi ? renderedText : undefined,
  };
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
  const { t } = useT();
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
  const sectionLabel = t("corr.resSection");

  if (error) {
    return <AnalysisErrorAlert section={sectionLabel} title={t("corr.errTitle")} message={error} />;
  }

  if (!isLoadingDataset && numericColumns.length < 2) {
    return (
      <section
        data-testid="correlation-insufficient-vars"
        data-explain-section={sectionLabel}
        style={{ borderColor: "var(--border-hairline)", backgroundColor: "var(--bg-subtle)", color: "var(--ink-primary)" }}
        className="space-y-3 rounded-lg border px-6 py-8 text-center"
      >
        <p style={{ color: "var(--accent)" }} className="text-[11px] font-semibold tracking-wider uppercase">
          {t("corr.title")}
        </p>
        <h2 className="text-base font-semibold">{t("corr.needTitle")}</h2>
        <p style={{ color: "var(--ink-muted)" }} className="mx-auto max-w-md text-xs">
          {numericColumns.length === 1
            ? t("corr.needBodyOne", { count: 1 })
            : t("corr.needBodyMany", { count: numericColumns.length })}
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
            {t("corr.loadStudyHabits")}
          </button>
        )}
      </section>
    );
  }

  if (!result) {
    return (
      <AnalysisEmptyState
        section={sectionLabel}
        message={isRunning || isLoadingDataset ? t("corr.running") : t("corr.empty")}
      />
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
  const tableParent = t("corr.tableParent");

  const subRows: SubRow[] = [];
  for (const { key, label } of METHODS) {
    if (!opts[key]) continue;
    subRows.push({ kind: "estimate", method: key, label });
    if (opts.report_significance) subRows.push({ kind: "p_value", method: key, label: t("corr.pRow") });
    if (key === "pearson" && opts.ci) subRows.push({ kind: "ci", method: "pearson", label: "95% CI" });
  }
  if (subRows.length > 0 && opts.report_n) subRows.push({ kind: "n", method: null, label: "N" });

  return (
    <article data-testid="correlation-results" data-explain-section={sectionLabel} className="space-y-8">
      <AnalysisHeader
        title={t("corr.title")}
        syntaxOpen={isSyntaxOpen}
        onToggleSyntax={() => setIsSyntaxOpen((open) => !open)}
        subtitle={t("corr.subtitle", { vars: vars.length, pairs: diagnostics.pair_count, n: nSummary })}
      />

      {isSyntaxOpen && <SyntaxDrawer code={result.python_syntax} />}

      {subRows.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("corr.title")}</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="correlation-matrix-table">
              <thead>
                <tr>
                  <th>{t("ws.variable")}</th>
                  <th className="text-left">{t("ws.metric")}</th>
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
                          const ex = explainCellAttrs(pair, sub, labels[rowIdx]!, labels[colIdx]!, cell.text, t);
                          return (
                            <td
                              key={colVar}
                              data-explain-id={ex.id} data-explain-kind="table_cell"
                              data-explain-label={ex.label} data-explain-parent={tableParent}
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
              {t("corr.flagNote")}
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
