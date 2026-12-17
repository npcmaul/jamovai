import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { formatGroupDisplay, formatVariableDisplay, lookupValueLabel } from "../types/api";
import { AnalysisErrorAlert, SyntaxPreviewButton } from "./AnalysisChrome";
import { BoxplotSVG } from "./BoxplotSVG";
import { SyntaxDrawer } from "./SyntaxDrawer";

export function formatPValue(p: number): string {
  if (p < 0.001) {
    return "< .001";
  }
  return p.toFixed(3);
}

export function formatNum(value: number, digits = 3): string {
  return value.toFixed(digits);
}

function cellEx(
  id: string | undefined,
  label: string,
  value: string,
  activeId: string | null,
) {
  if (!id) return {};
  return {
    "data-explain-kind": "table_cell" as const,
    "data-explain-label": label,
    "data-explain-parent": "Independent Samples T-Test Results Table",
    "data-explain-value": value,
    "data-explain-active": activeId === id ? ("true" as const) : undefined,
  };
}

function AssumptionStatusBadge({
  explainId,
  label,
  value,
  parent,
  violated,
  activeId,
  text,
}: {
  explainId: string;
  label: string;
  value: number;
  parent: string;
  violated: boolean;
  activeId: string | null;
  text: string;
}) {
  const tone = violated ? "warn" : "ok";
  return (
    <span
      data-explain-id={explainId}
      data-explain-kind="diagnostic_badge"
      data-explain-label={label}
      data-explain-parent={parent}
      data-explain-value={String(value)}
      data-explain-active={activeId === explainId ? "true" : undefined}
      style={{
        backgroundColor: `var(--${tone}-bg)`,
        borderColor: `var(--${tone}-border)`,
        color: `var(--${tone}-ink)`,
      }}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] ${violated ? "font-semibold" : "font-medium"}`}
    >
      {violated ? (
        <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3 w-3" />
      ) : (
        <CheckCircle2 style={{ color: "var(--ok-border)" }} className="h-3 w-3" />
      )}
      {text}
    </span>
  );
}

export function ResultsPane() {
  const result = useWorkspaceStore((s) => s.result);
  const columns = useWorkspaceStore((s) => s.columns);
  const options = useWorkspaceStore((s) => s.options);
  const toggleOption = useWorkspaceStore((s) => s.toggleOption);
  const isAnalyzing = useWorkspaceStore((s) => s.isAnalyzing);
  const analyzeError = useWorkspaceStore((s) => s.analyzeError);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const activeExplainId = activeTarget?.id ?? null;
  const activeExplainLabel = activeTarget?.label ?? null;
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  if (analyzeError) {
    return (
      <AnalysisErrorAlert
        section="Statistical Results"
        title="Unable to run Independent t-Test"
        message={analyzeError}
      />
    );
  }

  if (!result) {
    return (
      <section
        data-explain-section="Statistical Results"
        className="py-12 text-center"
      >
        <p
          style={{ color: "var(--accent-indigo)" }}
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
        >
          Results Document
        </p>
        <p style={{ color: "var(--ink-muted)" }} className="text-sm">
          {isAnalyzing
            ? "Running statistical analysis..."
            : "Select a dataset and variables on the left to view APA results."}
        </p>
      </section>
    );
  }

  const {
    analysis,
    ttest_rows,
    assumptions,
    descriptives,
    diagnostics,
    boxplot_groups,
    python_syntax,
  } = result;
  const depCol = columns.find((col) => col.name === analysis.dependent_var) ?? null;
  const grpCol = columns.find((col) => col.name === analysis.grouping_var) ?? null;
  const showCohensD = analysis.options.cohens_d;
  const varianceViolated = diagnostics.equal_variance_violated === true;
  const normalityViolated = diagnostics.normality_violated === true;
  const hasMannWhitney = ttest_rows.some((row) => row.test_key === "mann_whitney");
  const hasParametric = ttest_rows.some((row) => row.test_key !== "mann_whitney");
  const hasSmallMwCi = ttest_rows.some(
    (row) => row.test_key === "mann_whitney" && row.ci_low === null,
  );
  const contrastLabel =
    analysis.group_order.length === 2
      ? `${formatGroupDisplay(analysis.group_order[0]!, grpCol)} − ${formatGroupDisplay(analysis.group_order[1]!, grpCol)}`
      : "";

  return (
    <article data-explain-section="Statistical Results" className="space-y-8">
      {/* Document Sheet Header */}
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
          <h2 className="text-lg font-semibold tracking-tight">Independent Samples T-Test</h2>
          <p style={{ color: "var(--ink-muted)" }} className="mt-0.5 text-xs">
            Outcome:{" "}
            <span
              style={{ color: "var(--ink-primary)" }}
              className="font-medium"
              title={depCol?.label ? `${analysis.dependent_var}: ${depCol.label}` : undefined}
            >
              {formatVariableDisplay(analysis.dependent_var, columns)}
            </span>{" "}
            by{" "}
            <span
              style={{ color: "var(--ink-primary)" }}
              className="font-medium"
              title={grpCol?.label ? `${analysis.grouping_var}: ${grpCol.label}` : undefined}
            >
              {formatVariableDisplay(analysis.grouping_var, columns)}
            </span>{" "}
            · N = <span className="tabular-nums">{analysis.n_used}</span>
            {analysis.n_missing > 0 ? ` (${analysis.n_missing} missing dropped)` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {varianceViolated && (
            <div
              role="status"
              data-explain-id="ttest.assumptions.levene.badge"
              data-explain-kind="diagnostic_badge"
              data-explain-label="Variance Violation Badge (Levene's Test)"
              data-explain-parent="Independent Samples T-Test Header"
              data-explain-value={String(diagnostics.levene_p ?? "")}
              data-explain-active={
                activeExplainId === "ttest.assumptions.levene.badge" ? "true" : undefined
              }
              style={{
                backgroundColor: "var(--warn-bg)",
                borderColor: "var(--warn-border)",
                color: "var(--warn-ink)",
              }}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
            >
              <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3.5 w-3.5" />
              <span>
                Variance Violation (Levene p = {formatPValue(diagnostics.levene_p ?? 0)}) — prefer
                Welch&apos;s t
              </span>
            </div>
          )}

          {normalityViolated && (
            <div
              role="status"
              data-explain-id="ttest.assumptions.shapiro.badge"
              data-explain-kind="diagnostic_badge"
              data-explain-label="Normality Violation Badge (Shapiro-Wilk)"
              data-explain-parent="Independent Samples T-Test Header"
              data-explain-value={String(diagnostics.shapiro_p_min ?? "")}
              data-explain-active={activeExplainId === "ttest.assumptions.shapiro.badge" ? "true" : undefined}
              style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
              className="inline-flex flex-wrap items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
            >
              <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3.5 w-3.5" />
              <span>
                Normality Violation (Shapiro-Wilk p = {formatPValue(diagnostics.shapiro_p_min ?? 0)})
                — prefer Mann-Whitney U
              </span>
              {!options.mann_whitney && (
                <button
                  type="button"
                  data-testid="enable-mann-whitney-button"
                  data-explain-id="ttest.option.mann_whitney"
                  data-explain-kind="option_control"
                  data-explain-label="Enable Mann-Whitney U"
                  data-explain-parent="Independent Samples T-Test Header"
                  data-explain-value={String(options.mann_whitney)}
                  data-explain-active={activeExplainId === "ttest.option.mann_whitney" ? "true" : undefined}
                  onClick={(e) => {
                    if (!e.ctrlKey && !e.metaKey && !useWorkspaceStore.getState().options.mann_whitney) {
                      toggleOption("mann_whitney");
                    }
                  }}
                  style={{ backgroundColor: "var(--accent-indigo)", color: "var(--accent-fg)" }}
                  className="ml-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition hover:opacity-90"
                >
                  Enable Mann-Whitney U
                </button>
              )}
            </div>
          )}

          <SyntaxPreviewButton
            isOpen={isSyntaxOpen}
            onToggle={() => setIsSyntaxOpen((prev) => !prev)}
          />
        </div>
      </header>

      {isSyntaxOpen && <SyntaxDrawer code={python_syntax} />}

      {/* Main Independent Samples T-Test APA Table (direct on document sheet) */}
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Independent Samples T-Test</h3>
          {contrastLabel && (
            <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
              {hasMannWhitney
                ? `Difference = ${contrastLabel} (mean difference for t-tests; Hodges-Lehmann shift for Mann-Whitney U)`
                : `Mean difference = ${contrastLabel}`}
            </p>
          )}
        </div>

        {ttest_rows.length === 0 ? (
          <p style={{ color: "var(--ink-muted)" }} className="py-2 text-xs italic">
            Enable Student&apos;s t, Welch&apos;s t, or Mann-Whitney U in the left control panel to
            display test statistics.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="apa-table">
              <thead>
                <tr>
                  <th>Test</th>
                  <th>{hasMannWhitney ? (hasParametric ? "Statistic (t / U)" : "Statistic (U)") : "Statistic (t)"}</th>
                  <th>df</th>
                  <th>p</th>
                  <th>{hasMannWhitney ? (hasParametric ? "Difference" : "Hodges-Lehmann Δ") : "Mean diff"}</th>
                  <th>SE diff</th>
                  <th>95% CI</th>
                  {showCohensD && (
                    <th>{hasMannWhitney ? (hasParametric ? "Effect Size" : "Rank-Biserial r") : "Cohen's d"}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {ttest_rows.map((row) => {
                  const isMw = row.test_key === "mann_whitney";
                  const isRecommended =
                    diagnostics.recommended_test === row.test_key &&
                    (varianceViolated || normalityViolated);
                  const statId = isMw ? "ttest.results.mann_whitney.u" : `ttest.results.${row.test_key}.t`;
                  const dfId = isMw ? undefined : `ttest.results.${row.test_key}.df`;
                  const pId = `ttest.results.${row.test_key}.p`;
                  const diffId = isMw ? "ttest.results.mann_whitney.hl_diff" : undefined;
                  const ciId = isMw ? "ttest.results.mann_whitney.ci" : undefined;
                  const effectId = isMw
                    ? "ttest.results.mann_whitney.rank_biserial_r"
                    : `ttest.results.${row.test_key}.cohens_d`;
                  const ciText =
                    row.ci_low !== null && row.ci_high !== null
                      ? `[${formatNum(row.ci_low, 2)}, ${formatNum(row.ci_high, 2)}]`
                      : null;
                  const effectVal = isMw ? (row.rank_biserial_r ?? null) : row.cohens_d;
                  return (
                    <tr key={row.test_key} style={isRecommended ? { backgroundColor: "var(--warn-bg)" } : undefined}>
                      <td>
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.test_name}</span>
                          {isRecommended && (
                            <span
                              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-soft-ink)" }}
                              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                            >
                              Recommended
                            </span>
                          )}
                        </span>
                      </td>
                      <td data-explain-id={statId} {...cellEx(statId, `${row.test_name} statistic`, String(row.statistic), activeExplainId)}>
                        {formatNum(row.statistic, isMw ? 1 : 3)}
                      </td>
                      <td data-explain-id={dfId} {...cellEx(dfId, `${row.test_name} degrees of freedom`, String(row.df ?? ""), activeExplainId)}>
                        {row.df !== null ? formatNum(row.df, row.test_key === "student" ? 0 : 2) : "—"}
                      </td>
                      <td data-explain-id={pId} {...cellEx(pId, `${row.test_name} p-value`, String(row.p_value), activeExplainId)} className={row.p_value < 0.05 ? "font-semibold" : undefined}>
                        {formatPValue(row.p_value)}
                      </td>
                      <td data-explain-id={diffId} {...cellEx(diffId, "Hodges-Lehmann location shift", String(row.mean_diff), activeExplainId)}>
                        {formatNum(row.mean_diff, 3)}
                      </td>
                      <td>{row.se_diff !== null ? formatNum(row.se_diff, 3) : "—"}</td>
                      <td data-explain-id={ciId} {...cellEx(ciId, "Mann-Whitney 95% confidence interval", ciText ?? "", activeExplainId)}>
                        {ciText ?? "—"}
                      </td>
                      {showCohensD && (
                        <td
                          data-explain-id={effectId}
                          {...cellEx(effectId, isMw ? "Mann-Whitney U Rank-Biserial r" : `${row.test_name} Cohen's d`, effectVal !== null ? String(effectVal) : "", activeExplainId)}
                        >
                          {effectVal === null ? "—" : hasMannWhitney && hasParametric ? (
                            isMw ? <>r<sub>rb</sub> = {formatNum(effectVal, 3)}</> : `d = ${formatNum(effectVal, 3)}`
                          ) : formatNum(effectVal, 3)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {hasMannWhitney && (
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            Note. Mann-Whitney U reports the Hodges-Lehmann location shift, distribution-free 95%
            CI{hasSmallMwCi ? " (unavailable for very small groups)" : ""}, and Rank-Biserial r.
          </p>
        )}
      </section>

      {/* Assumption Checks (direct on document sheet) */}
      {(assumptions.levene !== null || assumptions.shapiro_wilk !== null) && (
        <section
          style={{ borderColor: "var(--divider-workspace)" }}
          className="space-y-5 border-t pt-6"
        >
          <h3 className="text-sm font-semibold">Assumption Checks</h3>

          {assumptions.levene !== null && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 style={{ color: "var(--ink-secondary)" }} className="text-xs font-semibold">
                  Homogeneity of Variances Test (Levene&apos;s, center = mean)
                </h4>
                <AssumptionStatusBadge
                  explainId="ttest.assumptions.levene.badge"
                  label={
                    assumptions.levene.violated
                      ? "Variance Violation Badge (Levene's Test)"
                      : "Homogeneity Status Badge (Levene's Test)"
                  }
                  value={assumptions.levene.p_value}
                  parent="Homogeneity of Variances Table"
                  violated={assumptions.levene.violated}
                  activeId={activeExplainId}
                  text={
                    assumptions.levene.violated
                      ? "Variance Violation — Use Welch's t"
                      : "Equal variances plausible"
                  }
                />
              </div>

              <div className="overflow-x-auto">
                <table className="apa-table">
                  <thead>
                    <tr>
                      <th>Variable</th>
                      <th>F</th>
                      <th>df1</th>
                      <th>df2</th>
                      <th>p</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td
                        title={
                          depCol?.label ? `${analysis.dependent_var}: ${depCol.label}` : undefined
                        }
                      >
                        {formatVariableDisplay(analysis.dependent_var, columns)}
                      </td>
                      <td>{formatNum(assumptions.levene.statistic, 3)}</td>
                      <td>{assumptions.levene.df1}</td>
                      <td>{assumptions.levene.df2}</td>
                      <td
                        data-explain-id="ttest.assumptions.levene.p"
                        data-explain-kind="table_cell"
                        data-explain-label="Levene's test p-value"
                        data-explain-parent="Homogeneity of Variances Table"
                        data-explain-value={String(assumptions.levene.p_value)}
                        data-explain-active={
                          activeExplainId === "ttest.assumptions.levene.p" ? "true" : undefined
                        }
                        style={
                          assumptions.levene.violated ? { color: "var(--warn-ink)" } : undefined
                        }
                        className={assumptions.levene.violated ? "font-semibold" : undefined}
                      >
                        {formatPValue(assumptions.levene.p_value)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
                Note. A low p-value (&lt; .05) suggests a violation of the assumption of equal
                variances.
              </p>
            </div>
          )}

          {assumptions.shapiro_wilk !== null && (
            <div className="space-y-2 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 style={{ color: "var(--ink-secondary)" }} className="text-xs font-semibold">
                  Normality Test (Shapiro-Wilk)
                </h4>
                <AssumptionStatusBadge
                  explainId="ttest.assumptions.shapiro.badge"
                  label={
                    assumptions.shapiro_wilk.violated
                      ? "Normality Departure Badge (Shapiro-Wilk)"
                      : "Normality Status Badge (Shapiro-Wilk)"
                  }
                  value={assumptions.shapiro_wilk.p_min}
                  parent="Normality Test Table"
                  violated={assumptions.shapiro_wilk.violated}
                  activeId={activeExplainId}
                  text={
                    assumptions.shapiro_wilk.violated
                      ? "Normality departure detected"
                      : "Normality plausible (p ≥ .05)"
                  }
                />
              </div>

              <div className="overflow-x-auto">
                <table className="apa-table">
                  <thead>
                    <tr>
                      <th>Subset</th>
                      <th>N</th>
                      <th>W</th>
                      <th>p</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Pooled Residuals</td>
                      <td>{analysis.n_used}</td>
                      <td>{formatNum(assumptions.shapiro_wilk.residuals_statistic, 3)}</td>
                      <td
                        data-explain-id="ttest.assumptions.shapiro.p"
                        data-explain-kind="table_cell"
                        data-explain-label="Shapiro-Wilk p-value (Pooled Residuals)"
                        data-explain-parent="Normality Test Table"
                        data-explain-value={String(assumptions.shapiro_wilk.residuals_p_value)}
                        data-explain-active={
                          activeExplainId === "ttest.assumptions.shapiro.p" &&
                          activeExplainLabel === "Shapiro-Wilk p-value (Pooled Residuals)"
                            ? "true"
                            : undefined
                        }
                      >
                        {formatPValue(assumptions.shapiro_wilk.residuals_p_value)}
                      </td>
                    </tr>
                    {assumptions.shapiro_wilk.groups.map((grp) => {
                      const groupDisplay = formatGroupDisplay(grp.group, grpCol);
                      const grpLabel = `Shapiro-Wilk p-value (${groupDisplay})`;
                      const mappedLabel = lookupValueLabel(
                        grp.group,
                        grpCol?.value_labels,
                        grpCol?.kind === "numeric",
                      );
                      return (
                        <tr key={grp.group}>
                          <td title={mappedLabel ? `${grp.group}: ${mappedLabel}` : undefined}>
                            Group: {groupDisplay}
                          </td>
                          <td>{grp.n}</td>
                          <td>{formatNum(grp.statistic, 3)}</td>
                          <td
                            data-explain-id="ttest.assumptions.shapiro.p"
                            data-explain-kind="table_cell"
                            data-explain-label={grpLabel}
                            data-explain-parent="Normality Test Table"
                            data-explain-value={String(grp.p_value)}
                            data-explain-active={
                              activeExplainId === "ttest.assumptions.shapiro.p" &&
                              activeExplainLabel === grpLabel
                                ? "true"
                                : undefined
                            }
                          >
                            {formatPValue(grp.p_value)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
                Note. A low p-value (&lt; .05) suggests a deviation from normality.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Group Descriptives Table (direct on document sheet) */}
      <section
        style={{ borderColor: "var(--divider-workspace)" }}
        className="space-y-3 border-t pt-6"
      >
        <h3 className="text-sm font-semibold">Group Descriptives</h3>
        <div className="overflow-x-auto">
          <table className="apa-table">
            <thead>
              <tr>
                <th>Group</th>
                <th>N</th>
                <th>Mean</th>
                <th>Median</th>
                <th>SD</th>
                <th>SE</th>
              </tr>
            </thead>
            <tbody>
              {descriptives.map((desc) => {
                const mappedLabel = lookupValueLabel(
                  desc.name,
                  grpCol?.value_labels,
                  grpCol?.kind === "numeric",
                );
                return (
                  <tr key={desc.name}>
                    <td title={mappedLabel ? `${desc.name}: ${mappedLabel}` : undefined}>
                      {formatGroupDisplay(desc.name, grpCol)}
                    </td>
                    <td>{desc.n}</td>
                    <td>{formatNum(desc.mean, 2)}</td>
                    <td>{formatNum(desc.median, 2)}</td>
                    <td>{formatNum(desc.sd, 2)}</td>
                    <td>{formatNum(desc.se, 2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive SVG Boxplot (direct on document sheet) */}
      {options.boxplot && boxplot_groups && boxplot_groups.length > 0 && (
        <BoxplotSVG
          groups={boxplot_groups}
          descriptives={descriptives}
          dependentVar={analysis.dependent_var}
          groupingVar={analysis.grouping_var}
          dependentLabel={depCol?.label ?? undefined}
          groupingLabel={grpCol?.label ?? undefined}
          groupLabels={grpCol?.value_labels}
          groupingIsNumeric={grpCol?.kind === "numeric"}
          varianceViolated={varianceViolated}
        />
      )}
    </article>
  );
}
