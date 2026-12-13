import { AlertTriangle, CheckCircle2, Code2 } from "lucide-react";
import { useState } from "react";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { formatVariableDisplay } from "../types/api";
import { BoxplotSVG } from "./BoxplotSVG";
import { formatNum, formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

export function OneSampleTTestPane() {
  const result = useWorkspaceStore((state) => state.oneSampleResult);
  const columns = useWorkspaceStore((state) => state.columns);
  const isRunning = useWorkspaceStore((state) => state.isOneSampleRunning);
  const error = useWorkspaceStore((state) => state.oneSampleError);
  const activeTarget = useExplainStore((state) => state.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);
  const isActive = (id: string, label: string) =>
    activeTarget?.id === id && activeTarget.label === label
      ? "true"
      : undefined;

  if (error) {
    return (
      <section
        data-explain-section="One-Sample T-Test Results"
        className="border-l-4 px-5 py-4"
        style={{
          borderColor: "var(--err-border)",
          backgroundColor: "var(--err-bg)",
          color: "var(--err-ink)",
        }}
      >
        <div role="alert" className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold">
              Unable to run one-sample t-test
            </h2>
            <p className="mt-1 text-xs">{error}</p>
          </div>
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section
        data-explain-section="One-Sample T-Test Results"
        className="py-12 text-center"
      >
        <p
          style={{ color: "var(--accent)" }}
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
        >
          Results Document
        </p>
        <p style={{ color: "var(--ink-muted)" }} className="text-sm">
          {isRunning
            ? "Running one-sample t-test..."
            : "Select one numeric variable and a test value."}
        </p>
      </section>
    );
  }

  const {
    analysis,
    ttest_rows: rows,
    assumptions,
    descriptives,
    diagnostics,
    notes,
  } = result;
  const display = formatVariableDisplay(analysis.variable, columns);
  const row = rows[0];
  const shapiro = assumptions.shapiro_wilk;
  const showNormalityAlert = diagnostics.normality_violated === true;
  const showEffectOnly =
    !row && analysis.options.cohens_d && result.cohens_d !== null;
  const hasAnySection =
    Boolean(row) ||
    showEffectOnly ||
    (analysis.options.descriptives && descriptives.length > 0) ||
    Boolean(shapiro) ||
    Boolean(
      analysis.options.boxplot &&
        result.boxplot_groups &&
        result.boxplot_groups.length > 0,
    );

  return (
    <article
      data-testid="one-sample-results"
      data-explain-section="One-Sample T-Test Results"
      className="space-y-8"
    >
      <header
        style={{ borderColor: "var(--divider-workspace)" }}
        className="flex flex-wrap items-baseline justify-between gap-3 border-b pb-4"
      >
        <div>
          <p
            style={{ color: "var(--accent)" }}
            className="mb-1 text-[11px] font-semibold tracking-wider uppercase"
          >
            Results
          </p>
          <h2 className="text-lg font-semibold tracking-tight">
            One-Sample T-Test
          </h2>
          <p style={{ color: "var(--ink-muted)" }} className="mt-0.5 text-xs">
            <span
              style={{ color: "var(--ink-primary)" }}
              className="font-medium"
            >
              {display}
            </span>{" "}
            against {formatNum(analysis.test_value, 3)} · {analysis.n_used} of{" "}
            {analysis.n_total} rows used
            {analysis.n_missing > 0 ? ` (${analysis.n_missing} missing)` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsSyntaxOpen((open) => !open)}
          aria-expanded={isSyntaxOpen}
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-85"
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
        >
          <Code2 className="h-3.5 w-3.5" />
          <span>Syntax Preview</span>
        </button>
      </header>

      {isSyntaxOpen && <SyntaxDrawer code={result.python_syntax} />}

      {showNormalityAlert && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
          style={{
            backgroundColor: "var(--warn-bg)",
            borderColor: "var(--warn-border)",
            color: "var(--warn-ink)",
          }}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            The values depart from a bell shape, so the test is a rough guide,
            especially with few observations.
          </p>
        </div>
      )}

      {row && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">One-Sample T-Test</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="one-sample-table">
              <thead>
                <tr>
                  <th>Test</th>
                  <th>t</th>
                  <th>df</th>
                  <th>p</th>
                  <th>Mean</th>
                  <th>SD</th>
                  <th>SE</th>
                  <th>95% CI</th>
                  {row.cohens_d !== null && <th>Cohen's d</th>}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{row.test_name}</td>
                  {(
                    [
                      [
                        "one_sample.results.t",
                        "One-sample t statistic",
                        row.statistic,
                        formatNum(row.statistic, 3),
                      ],
                      [
                        "one_sample.results.df",
                        "One-sample degrees of freedom",
                        row.df,
                        formatNum(row.df, 0),
                      ],
                      [
                        "one_sample.results.p",
                        "One-sample t p",
                        row.p_value,
                        formatPValue(row.p_value),
                      ],
                      [
                        "one_sample.results.mean",
                        "One-sample mean",
                        row.mean,
                        formatNum(row.mean, 3),
                      ],
                      [
                        "one_sample.results.sd",
                        "One-sample standard deviation",
                        row.sd,
                        formatNum(row.sd, 3),
                      ],
                      [
                        "one_sample.results.se",
                        "One-sample standard error",
                        row.se,
                        formatNum(row.se, 3),
                      ],
                    ] as const
                  ).map(([id, label, value, text]) => (
                    <td
                      key={id}
                      data-explain-id={id}
                      data-explain-kind="table_cell"
                      data-explain-label={label}
                      data-explain-parent="One-Sample T-Test Table"
                      data-explain-value={String(value)}
                      data-explain-active={isActive(id, label)}
                      style={
                        id.endsWith(".p") && value < 0.05
                          ? { color: "var(--ok-ink)" }
                          : undefined
                      }
                      className={
                        id.endsWith(".p") && value < 0.05
                          ? "font-semibold"
                          : undefined
                      }
                    >
                      {text}
                    </td>
                  ))}
                  <td
                    data-explain-id="one_sample.results.ci"
                    data-explain-kind="table_cell"
                    data-explain-label="One-sample confidence interval"
                    data-explain-parent="One-Sample T-Test Table"
                    data-explain-value={`[${formatNum(row.ci_low, 2)}, ${formatNum(row.ci_high, 2)}]`}
                    data-explain-active={isActive(
                      "one_sample.results.ci",
                      "One-sample confidence interval",
                    )}
                  >
                    [{formatNum(row.ci_low, 2)}, {formatNum(row.ci_high, 2)}]
                  </td>
                  {row.cohens_d !== null && (
                    <td
                      data-explain-id="one_sample.results.cohens_d"
                      data-explain-kind="table_cell"
                      data-explain-label="One-sample Cohen's d"
                      data-explain-parent="One-Sample T-Test Table"
                      data-explain-value={String(row.cohens_d)}
                      data-explain-active={isActive(
                        "one_sample.results.cohens_d",
                        "One-sample Cohen's d",
                      )}
                    >
                      {formatNum(row.cohens_d, 3)}
                    </td>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            Note. The test compares the sample mean with{" "}
            {formatNum(analysis.test_value, 3)}. Cohen's d expresses that gap in
            standard deviation units.
          </p>
        </section>
      )}

      {showEffectOnly && result.cohens_d !== null && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Effect Size</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="one-sample-effect-table">
              <thead>
                <tr>
                  <th>Variable</th>
                  <th>Cohen's d</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{display}</td>
                  <td
                    data-explain-id="one_sample.results.cohens_d"
                    data-explain-kind="table_cell"
                    data-explain-label="One-sample Cohen's d"
                    data-explain-parent="One-Sample Effect Size Table"
                    data-explain-value={String(result.cohens_d)}
                    data-explain-active={isActive(
                      "one_sample.results.cohens_d",
                      "One-sample Cohen's d",
                    )}
                  >
                    {formatNum(result.cohens_d, 3)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!hasAnySection && notes.length === 0 && (
        <p style={{ color: "var(--ink-muted)" }} className="text-xs">
          Enable at least one output option on the left.
        </p>
      )}

      {analysis.options.descriptives && descriptives.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Descriptives</h3>
          <div className="overflow-x-auto">
            <table
              className="apa-table"
              data-testid="one-sample-descriptives-table"
            >
              <thead>
                <tr>
                  <th>Variable</th>
                  <th>N</th>
                  <th>Mean</th>
                  <th>SD</th>
                  <th>SE</th>
                  <th>Median</th>
                </tr>
              </thead>
              <tbody>
                {descriptives.map((desc) => (
                  <tr key={desc.name}>
                    <td>{display}</td>
                    <td
                      data-explain-id="one_sample.descriptives.n"
                      data-explain-kind="table_cell"
                      data-explain-label={`N of ${display}`}
                      data-explain-parent="One-Sample Descriptives Table"
                      data-explain-value={String(desc.n)}
                      data-explain-active={isActive(
                        "one_sample.descriptives.n",
                        `N of ${display}`,
                      )}
                    >
                      {desc.n}
                    </td>
                    <td
                      data-explain-id="one_sample.descriptives.mean"
                      data-explain-kind="table_cell"
                      data-explain-label={`Mean of ${display}`}
                      data-explain-parent="One-Sample Descriptives Table"
                      data-explain-value={String(desc.mean)}
                      data-explain-active={isActive(
                        "one_sample.descriptives.mean",
                        `Mean of ${display}`,
                      )}
                    >
                      {formatNum(desc.mean, 3)}
                    </td>
                    <td
                      data-explain-id="one_sample.descriptives.sd"
                      data-explain-kind="table_cell"
                      data-explain-label={`SD of ${display}`}
                      data-explain-parent="One-Sample Descriptives Table"
                      data-explain-value={String(desc.sd)}
                      data-explain-active={isActive(
                        "one_sample.descriptives.sd",
                        `SD of ${display}`,
                      )}
                    >
                      {formatNum(desc.sd, 3)}
                    </td>
                    <td
                      data-explain-id="one_sample.descriptives.se"
                      data-explain-kind="table_cell"
                      data-explain-label={`SE of ${display}`}
                      data-explain-parent="One-Sample Descriptives Table"
                      data-explain-value={String(desc.se)}
                      data-explain-active={isActive(
                        "one_sample.descriptives.se",
                        `SE of ${display}`,
                      )}
                    >
                      {formatNum(desc.se, 3)}
                    </td>
                    <td
                      data-explain-id="one_sample.descriptives.median"
                      data-explain-kind="table_cell"
                      data-explain-label={`Median of ${display}`}
                      data-explain-parent="One-Sample Descriptives Table"
                      data-explain-value={String(desc.median)}
                      data-explain-active={isActive(
                        "one_sample.descriptives.median",
                        `Median of ${display}`,
                      )}
                    >
                      {formatNum(desc.median, 3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {shapiro && (
        <section
          style={{ borderColor: "var(--divider-workspace)" }}
          className="space-y-3 border-t pt-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Assumption Checks</h3>
            {diagnostics.normality_violated ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: "var(--warn-bg)",
                  borderColor: "var(--warn-border)",
                  color: "var(--warn-ink)",
                }}
              >
                <AlertTriangle className="h-3 w-3" />
                Values not normal
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--ok-bg)",
                  borderColor: "var(--ok-border)",
                  color: "var(--ok-ink)",
                }}
              >
                <CheckCircle2 className="h-3 w-3" />
                Values look normal (p ≥ .05)
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="one-sample-shapiro-table">
              <thead>
                <tr>
                  <th>Variable</th>
                  <th>N</th>
                  <th>W</th>
                  <th>p</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{display}</td>
                  <td>{analysis.n_used}</td>
                  <td>{formatNum(shapiro.residuals_statistic, 3)}</td>
                  <td
                    data-explain-id="one_sample.assumptions.shapiro"
                    data-explain-kind="table_cell"
                    data-explain-label="One-sample Shapiro-Wilk normality"
                    data-explain-parent="One-Sample Assumption Checks"
                    data-explain-value={String(shapiro.residuals_p_value)}
                    data-explain-active={isActive(
                      "one_sample.assumptions.shapiro",
                      "One-sample Shapiro-Wilk normality",
                    )}
                  >
                    {formatPValue(shapiro.residuals_p_value)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {notes.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold">Notes</h3>
          <ul
            style={{ color: "var(--ink-muted)" }}
            className="list-disc space-y-1 pl-5 text-[11px]"
          >
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      )}

      {analysis.options.boxplot &&
        result.boxplot_groups &&
        result.boxplot_groups.length > 0 && (
          <BoxplotSVG
            groups={result.boxplot_groups}
            descriptives={[{ name: analysis.variable, sd: result.variable_sd }]}
            dependentVar={analysis.variable}
            dependentLabel={display}
            groupingVar={null}
            varianceViolated={false}
            explainPrefix="one_sample"
          />
        )}
    </article>
  );
}
