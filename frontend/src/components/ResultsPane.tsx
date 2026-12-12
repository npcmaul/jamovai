import { AlertTriangle, CheckCircle2, Code2 } from "lucide-react";
import { useState } from "react";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { formatGroupDisplay, formatVariableDisplay, lookupValueLabel } from "../types/api";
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

export function ResultsPane() {
  const result = useWorkspaceStore((s) => s.result);
  const columns = useWorkspaceStore((s) => s.columns);
  const options = useWorkspaceStore((s) => s.options);
  const isAnalyzing = useWorkspaceStore((s) => s.isAnalyzing);
  const analyzeError = useWorkspaceStore((s) => s.analyzeError);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const activeExplainId = activeTarget?.id ?? null;
  const activeExplainLabel = activeTarget?.label ?? null;
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  if (analyzeError) {
    return (
      <section
        data-explain-section="Statistical Results"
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
            <h2 className="text-sm font-semibold">Unable to run Independent t-Test</h2>
            <p className="mt-1 text-xs">{analyzeError}</p>
          </div>
        </div>
      </section>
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
        </div>
      </header>

      {isSyntaxOpen && <SyntaxDrawer code={python_syntax} />}

      {/* Main Independent Samples T-Test APA Table (direct on document sheet) */}
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Independent Samples T-Test</h3>
          {contrastLabel && (
            <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
              Mean difference = {contrastLabel}
            </p>
          )}
        </div>

        {ttest_rows.length === 0 ? (
          <p style={{ color: "var(--ink-muted)" }} className="py-2 text-xs italic">
            Enable Student&apos;s t or Welch&apos;s t in the left control panel to display test
            statistics.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="apa-table">
              <thead>
                <tr>
                  <th>Test</th>
                  <th>Statistic (t)</th>
                  <th>df</th>
                  <th>p</th>
                  <th>Mean diff</th>
                  <th>SE diff</th>
                  <th>95% CI</th>
                  {showCohensD && <th>Cohen&apos;s d</th>}
                </tr>
              </thead>
              <tbody>
                {ttest_rows.map((row) => {
                  const isRecommendedWelch = varianceViolated && row.test_key === "welch";
                  const tId = `ttest.results.${row.test_key}.t`;
                  const dfId = `ttest.results.${row.test_key}.df`;
                  const pId = `ttest.results.${row.test_key}.p`;
                  const dId = `ttest.results.${row.test_key}.cohens_d`;
                  return (
                    <tr
                      key={row.test_key}
                      style={
                        isRecommendedWelch
                          ? { backgroundColor: "var(--warn-bg)" }
                          : undefined
                      }
                    >
                      <td>
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.test_name}</span>
                          {isRecommendedWelch && (
                            <span
                              style={{
                                backgroundColor: "var(--accent-soft)",
                                color: "var(--accent-soft-ink)",
                              }}
                              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                            >
                              Recommended
                            </span>
                          )}
                        </span>
                      </td>
                      <td
                        data-explain-id={tId}
                        data-explain-kind="table_cell"
                        data-explain-label={`${row.test_name} statistic`}
                        data-explain-parent="Independent Samples T-Test Results Table"
                        data-explain-value={String(row.statistic)}
                        data-explain-active={activeExplainId === tId ? "true" : undefined}
                      >
                        {formatNum(row.statistic, 3)}
                      </td>
                      <td
                        data-explain-id={dfId}
                        data-explain-kind="table_cell"
                        data-explain-label={`${row.test_name} degrees of freedom`}
                        data-explain-parent="Independent Samples T-Test Results Table"
                        data-explain-value={String(row.df)}
                        data-explain-active={activeExplainId === dfId ? "true" : undefined}
                      >
                        {row.test_key === "student"
                          ? formatNum(row.df, 0)
                          : formatNum(row.df, 2)}
                      </td>
                      <td
                        data-explain-id={pId}
                        data-explain-kind="table_cell"
                        data-explain-label={`${row.test_name} p-value`}
                        data-explain-parent="Independent Samples T-Test Results Table"
                        data-explain-value={String(row.p_value)}
                        data-explain-active={activeExplainId === pId ? "true" : undefined}
                        className={row.p_value < 0.05 ? "font-semibold" : undefined}
                      >
                        {formatPValue(row.p_value)}
                      </td>
                      <td>{formatNum(row.mean_diff, 3)}</td>
                      <td>{formatNum(row.se_diff, 3)}</td>
                      <td>
                        [{formatNum(row.ci_low, 2)}, {formatNum(row.ci_high, 2)}]
                      </td>
                      {showCohensD && (
                        <td
                          data-explain-id={dId}
                          data-explain-kind="table_cell"
                          data-explain-label={`${row.test_name} Cohen's d`}
                          data-explain-parent="Independent Samples T-Test Results Table"
                          data-explain-value={row.cohens_d !== null ? String(row.cohens_d) : ""}
                          data-explain-active={activeExplainId === dId ? "true" : undefined}
                        >
                          {row.cohens_d !== null ? formatNum(row.cohens_d, 3) : "—"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
                {assumptions.levene.violated ? (
                  <span
                    data-explain-id="ttest.assumptions.levene.badge"
                    data-explain-kind="diagnostic_badge"
                    data-explain-label="Variance Violation Badge (Levene's Test)"
                    data-explain-parent="Homogeneity of Variances Table"
                    data-explain-value={String(assumptions.levene.p_value)}
                    data-explain-active={
                      activeExplainId === "ttest.assumptions.levene.badge" ? "true" : undefined
                    }
                    style={{
                      backgroundColor: "var(--warn-bg)",
                      borderColor: "var(--warn-border)",
                      color: "var(--warn-ink)",
                    }}
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                  >
                    <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3 w-3" />
                    Variance Violation — Use Welch&apos;s t
                  </span>
                ) : (
                  <span
                    data-explain-id="ttest.assumptions.levene.badge"
                    data-explain-kind="diagnostic_badge"
                    data-explain-label="Homogeneity Status Badge (Levene's Test)"
                    data-explain-parent="Homogeneity of Variances Table"
                    data-explain-value={String(assumptions.levene.p_value)}
                    data-explain-active={
                      activeExplainId === "ttest.assumptions.levene.badge" ? "true" : undefined
                    }
                    style={{
                      backgroundColor: "var(--ok-bg)",
                      borderColor: "var(--ok-border)",
                      color: "var(--ok-ink)",
                    }}
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                  >
                    <CheckCircle2 style={{ color: "var(--ok-border)" }} className="h-3 w-3" />
                    Equal variances plausible
                  </span>
                )}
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
                {assumptions.shapiro_wilk.violated ? (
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
                ) : (
                  <span
                    style={{
                      backgroundColor: "var(--ok-bg)",
                      borderColor: "var(--ok-border)",
                      color: "var(--ok-ink)",
                    }}
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                  >
                    <CheckCircle2 style={{ color: "var(--ok-border)" }} className="h-3 w-3" />
                    Normality plausible (p &ge; .05)
                  </span>
                )}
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
