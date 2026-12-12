import { AlertTriangle, CheckCircle2, Code2 } from "lucide-react";
import { useState } from "react";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { formatVariableDisplay } from "../types/api";
import { BoxplotSVG } from "./BoxplotSVG";
import { formatNum, formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

export function PairedTTestPane() {
  const result = useWorkspaceStore((s) => s.pairedResult);
  const columns = useWorkspaceStore((s) => s.columns);
  const isRunning = useWorkspaceStore((s) => s.isPairedRunning);
  const error = useWorkspaceStore((s) => s.pairedError);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  const isActive = (id: string, label?: string): "true" | undefined =>
    activeTarget?.id === id && (label === undefined || activeTarget.label === label)
      ? "true"
      : undefined;

  if (error) {
    return (
      <section
        data-explain-section="Paired Samples T-Test Results"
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
            <h2 className="text-sm font-semibold">Unable to run paired t-test</h2>
            <p className="mt-1 text-xs">{error}</p>
          </div>
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section
        data-explain-section="Paired Samples T-Test Results"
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
            ? "Running paired t-test..."
            : "Select two numeric measurements taken on the same rows."}
        </p>
      </section>
    );
  }

  const { analysis, ttest_rows, assumptions, descriptives, diagnostics, notes } = result;
  const firstDisplay = formatVariableDisplay(analysis.variable_1, columns);
  const secondDisplay = formatVariableDisplay(analysis.variable_2, columns);
  const shapiro = assumptions.shapiro_wilk;
  const showNormalityAlert = diagnostics.normality_violated === true;
  const hasEffectSize = ttest_rows.some((row) => row.cohens_d !== null);

  return (
    <article
      data-testid="paired-results"
      data-explain-section="Paired Samples T-Test Results"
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
          <h2 className="text-lg font-semibold tracking-tight">Paired Samples T-Test</h2>
          <p style={{ color: "var(--ink-muted)" }} className="mt-0.5 text-xs">
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {firstDisplay}
            </span>{" "}
            vs{" "}
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {secondDisplay}
            </span>{" "}
            · {analysis.n_used} of {analysis.n_total} rows used
            {analysis.n_missing > 0 ? ` (${analysis.n_missing} missing)` : ""}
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

      {isSyntaxOpen && <SyntaxDrawer code={result.python_syntax} />}

      {showNormalityAlert && (
        <div
          role="status"
          style={{
            backgroundColor: "var(--warn-bg)",
            borderColor: "var(--warn-border)",
            color: "var(--warn-ink)",
          }}
          className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
        >
          <AlertTriangle
            style={{ color: "var(--warn-border)" }}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <p>
            The paired differences depart from a bell shape, so the test is a rough guide,
            especially with few pairs.
          </p>
        </div>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Paired Samples T-Test</h3>
        <div className="overflow-x-auto">
          <table className="apa-table" data-testid="paired-table">
            <thead>
              <tr>
                <th>Test</th>
                <th>t</th>
                <th>df</th>
                <th>p</th>
                <th>Mean difference</th>
                <th>95% CI</th>
                {hasEffectSize && <th>Cohen's d_z</th>}
              </tr>
            </thead>
            <tbody>
              {ttest_rows.map((row) => {
                const tLabel = `${row.test_name} paired t statistic`;
                const pLabel = `${row.test_name} paired t p`;
                const dfLabel = `${row.test_name} paired degrees of freedom`;
                const diffLabel = `${row.test_name} mean paired difference`;
                const ciLabel = `${row.test_name} paired confidence interval`;
                const dLabel = `${row.test_name} Cohen's d_z`;
                return (
                  <tr key={row.test_key}>
                    <td>{row.test_name}</td>
                    <td
                      data-explain-id="paired.results.student.t"
                      data-explain-kind="table_cell"
                      data-explain-label={tLabel}
                      data-explain-parent="Paired T-Test Table"
                      data-explain-value={String(row.statistic)}
                      data-explain-active={isActive("paired.results.student.t", tLabel)}
                    >
                      {formatNum(row.statistic, 3)}
                    </td>
                    <td
                      data-explain-id="paired.results.student.df"
                      data-explain-kind="table_cell"
                      data-explain-label={dfLabel}
                      data-explain-parent="Paired T-Test Table"
                      data-explain-value={String(row.df)}
                      data-explain-active={isActive("paired.results.student.df", dfLabel)}
                    >
                      {formatNum(row.df, 0)}
                    </td>
                    <td
                      data-explain-id="paired.results.student.p"
                      data-explain-kind="table_cell"
                      data-explain-label={pLabel}
                      data-explain-parent="Paired T-Test Table"
                      data-explain-value={String(row.p_value)}
                      data-explain-active={isActive("paired.results.student.p", pLabel)}
                      style={row.p_value < 0.05 ? { color: "var(--ok-ink)" } : undefined}
                      className={row.p_value < 0.05 ? "font-semibold" : undefined}
                    >
                      {formatPValue(row.p_value)}
                    </td>
                    <td
                      data-explain-id="paired.results.mean_diff"
                      data-explain-kind="table_cell"
                      data-explain-label={diffLabel}
                      data-explain-parent="Paired T-Test Table"
                      data-explain-value={String(row.mean_diff)}
                      data-explain-active={isActive("paired.results.mean_diff", diffLabel)}
                    >
                      {formatNum(row.mean_diff, 3)}
                    </td>
                    <td
                      data-explain-id="paired.results.ci"
                      data-explain-kind="table_cell"
                      data-explain-label={ciLabel}
                      data-explain-parent="Paired T-Test Table"
                      data-explain-value={`[${formatNum(row.ci_low, 2)}, ${formatNum(row.ci_high, 2)}]`}
                      data-explain-active={isActive("paired.results.ci", ciLabel)}
                    >
                      [{formatNum(row.ci_low, 2)}, {formatNum(row.ci_high, 2)}]
                    </td>
                    {hasEffectSize && (
                      <td
                        data-explain-id="paired.results.cohens_d"
                        data-explain-kind="table_cell"
                        data-explain-label={dLabel}
                        data-explain-parent="Paired T-Test Table"
                        data-explain-value={
                          row.cohens_d !== null ? String(row.cohens_d) : undefined
                        }
                        data-explain-active={isActive(
                          "paired.results.cohens_d",
                          dLabel,
                        )}
                      >
                        {row.cohens_d === null ? "—" : formatNum(row.cohens_d, 3)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          Note. Differences are computed as {firstDisplay} minus {secondDisplay} within each row.
          Cohen's d_z expresses the mean difference in standard deviation units of the
          differences.
        </p>
      </section>

      {analysis.options.descriptives && descriptives.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Descriptives</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="paired-descriptives-table">
              <thead>
                <tr>
                  <th>Measurement</th>
                  <th>N</th>
                  <th>Mean</th>
                  <th>SD</th>
                  <th>SE</th>
                  <th>Median</th>
                </tr>
              </thead>
              <tbody>
                {descriptives.map((desc) => {
                  const display =
                    desc.name === "Difference"
                      ? "Difference"
                      : formatVariableDisplay(desc.name, columns);
                  const nLabel = `N of ${display}`;
                  const meanLabel = `Mean of ${display}`;
                  const sdLabel = `SD of ${display}`;
                  return (
                    <tr key={desc.name}>
                      <td>{display}</td>
                      <td
                        data-explain-id="paired.descriptives.n"
                        data-explain-kind="table_cell"
                        data-explain-label={nLabel}
                        data-explain-parent="Paired Descriptives Table"
                        data-explain-value={String(desc.n)}
                        data-explain-active={isActive("paired.descriptives.n", nLabel)}
                      >
                        {desc.n}
                      </td>
                      <td
                        data-explain-id="paired.descriptives.mean"
                        data-explain-kind="table_cell"
                        data-explain-label={meanLabel}
                        data-explain-parent="Paired Descriptives Table"
                        data-explain-value={String(desc.mean)}
                        data-explain-active={isActive("paired.descriptives.mean", meanLabel)}
                      >
                        {formatNum(desc.mean, 3)}
                      </td>
                      <td
                        data-explain-id="paired.descriptives.sd"
                        data-explain-kind="table_cell"
                        data-explain-label={sdLabel}
                        data-explain-parent="Paired Descriptives Table"
                        data-explain-value={String(desc.sd)}
                        data-explain-active={isActive("paired.descriptives.sd", sdLabel)}
                      >
                        {formatNum(desc.sd, 3)}
                      </td>
                      <td>{formatNum(desc.se, 3)}</td>
                      <td>{formatNum(desc.median, 3)}</td>
                    </tr>
                  );
                })}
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
            {diagnostics.normality_violated === true ? (
              <span
                style={{
                  backgroundColor: "var(--warn-bg)",
                  borderColor: "var(--warn-border)",
                  color: "var(--warn-ink)",
                }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              >
                <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3 w-3" />
                Differences not normal
              </span>
            ) : diagnostics.normality_violated === false ? (
              <span
                style={{
                  backgroundColor: "var(--ok-bg)",
                  borderColor: "var(--ok-border)",
                  color: "var(--ok-ink)",
                }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
              >
                <CheckCircle2 style={{ color: "var(--ok-border)" }} className="h-3 w-3" />
                Differences look normal (p ≥ .05)
              </span>
            ) : null}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold">Normality of Differences (Shapiro-Wilk)</h4>
            <div className="overflow-x-auto">
              <table className="apa-table" data-testid="paired-shapiro-table">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>N</th>
                    <th>W</th>
                    <th>p</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Difference</td>
                    <td>{analysis.n_used}</td>
                    <td>{formatNum(shapiro.residuals_statistic, 3)}</td>
                    <td
                      data-explain-id="paired.assumptions.shapiro"
                      data-explain-kind="table_cell"
                      data-explain-label="Shapiro-Wilk difference normality"
                      data-explain-parent="Paired Assumption Checks"
                      data-explain-value={String(shapiro.residuals_p_value)}
                      data-explain-active={isActive(
                        "paired.assumptions.shapiro",
                        "Shapiro-Wilk difference normality",
                      )}
                      style={
                        shapiro.residuals_violated ? { color: "var(--warn-ink)" } : undefined
                      }
                      className={shapiro.residuals_violated ? "font-semibold" : undefined}
                    >
                      {formatPValue(shapiro.residuals_p_value)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
              Note. The paired t-test assumes the within-row differences are approximately
              normal. With many pairs the test is fairly robust to mild departures.
            </p>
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

      {analysis.options.boxplot && result.boxplot_groups && result.boxplot_groups.length > 0 && (
        <BoxplotSVG
          groups={result.boxplot_groups}
          descriptives={[
            {
              name: "Difference",
              sd: result.difference_sd,
            },
          ]}
          dependentVar="Difference"
          groupingVar={null}
          varianceViolated={false}
          explainPrefix="paired"
        />
      )}
    </article>
  );
}
