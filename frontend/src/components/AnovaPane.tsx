import { AlertTriangle, CheckCircle2, Code2 } from "lucide-react";
import { useState } from "react";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  formatGroupDisplay,
  formatVariableDisplay,
  type AnovaTestRow,
  type PostHocRow,
} from "../types/api";
import { BoxplotSVG } from "./BoxplotSVG";
import { formatNum, formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

function methodTitle(method: PostHocRow["method"]): string {
  return method === "tukey" ? "Tukey HSD" : "Games-Howell";
}

function methodExplainKey(method: PostHocRow["method"]): string {
  return method === "tukey" ? "tukey" : "games_howell";
}

export function AnovaPane() {
  const result = useWorkspaceStore((s) => s.anovaResult);
  const columns = useWorkspaceStore((s) => s.columns);
  const isRunning = useWorkspaceStore((s) => s.isAnovaRunning);
  const error = useWorkspaceStore((s) => s.anovaError);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  const isActive = (id: string, label?: string): "true" | undefined =>
    activeTarget?.id === id && (label === undefined || activeTarget.label === label)
      ? "true"
      : undefined;

  if (error) {
    return (
      <section
        data-explain-section="One-Way ANOVA Results"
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
            <h2 className="text-sm font-semibold">Unable to run One-Way ANOVA</h2>
            <p className="mt-1 text-xs">{error}</p>
          </div>
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section data-explain-section="One-Way ANOVA Results" className="py-12 text-center">
        <p
          style={{ color: "var(--accent)" }}
          className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
        >
          Results Document
        </p>
        <p style={{ color: "var(--ink-muted)" }} className="text-sm">
          {isRunning
            ? "Running One-Way ANOVA..."
            : "Select a numeric outcome and a grouping variable to compare group means."}
        </p>
      </section>
    );
  }

  const { analysis, anova_rows, assumptions, descriptives, diagnostics, post_hoc, notes } =
    result;
  const colByName = new Map(columns.map((col) => [col.name, col]));
  const groupingCol = colByName.get(analysis.grouping_var);
  const dependentCol = colByName.get(analysis.dependent_var);
  const dependentDisplay = formatVariableDisplay(analysis.dependent_var, columns);
  const groupingDisplay = formatVariableDisplay(analysis.grouping_var, columns);
  const groupDisplay = (key: string): string => formatGroupDisplay(key, groupingCol);
  const postHocByMethod = (method: PostHocRow["method"]): PostHocRow[] =>
    post_hoc.filter((row) => row.method === method);
  const tukeyRows = postHocByMethod("tukey");
  const gamesHowellRows = postHocByMethod("games_howell");
  const hasEffectSize = anova_rows.some((row) => row.eta_sq !== null);
  const levene = assumptions.levene;
  const shapiro = assumptions.shapiro_wilk;
  const showSummaryAlert =
    diagnostics.equal_variance_violated === true || diagnostics.normality_violated === true;

  return (
    <article
      data-testid="anova-results"
      data-explain-section="One-Way ANOVA Results"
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
          <h2 className="text-lg font-semibold tracking-tight">One-Way ANOVA</h2>
          <p style={{ color: "var(--ink-muted)" }} className="mt-0.5 text-xs">
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {dependentDisplay}
            </span>{" "}
            by{" "}
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {groupingDisplay}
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

      {showSummaryAlert && (
        <div
          role="status"
          style={{
            backgroundColor: "var(--warn-bg)",
            borderColor: "var(--warn-border)",
            color: "var(--warn-ink)",
          }}
          className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
        >
          <AlertTriangle style={{ color: "var(--warn-border)" }} className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {diagnostics.equal_variance_violated === true && diagnostics.recommended_test === "welch"
              ? "Group spreads differ, so Welch's F is the safer overall test."
              : "Some assumption checks flagged a departure; read the notes below."}
          </p>
        </div>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">ANOVA Summary</h3>
        <div className="overflow-x-auto">
          <table className="apa-table" data-testid="anova-table">
            <thead>
              <tr>
                <th>Test</th>
                <th>F</th>
                <th>df1</th>
                <th>df2</th>
                <th>p</th>
                {hasEffectSize && <th>η²</th>}
                {hasEffectSize && <th>ω²</th>}
              </tr>
            </thead>
            <tbody>
              {anova_rows.map((row: AnovaTestRow) => {
                const prefix = `anova.results.${row.test_key}`;
                const fLabel = `${row.test_name} F statistic`;
                const pLabel = `${row.test_name} ANOVA p`;
                const df1Label = `${row.test_name} numerator degrees of freedom`;
                const df2Label = `${row.test_name} denominator degrees of freedom`;
                return (
                  <tr key={row.test_key}>
                    <td>{row.test_name}</td>
                    <td
                      data-explain-id={`${prefix}.f`}
                      data-explain-kind="table_cell"
                      data-explain-label={fLabel}
                      data-explain-parent="One-Way ANOVA Table"
                      data-explain-value={String(row.f)}
                      data-explain-active={isActive(`${prefix}.f`, fLabel)}
                    >
                      {formatNum(row.f, 3)}
                    </td>
                    <td
                      data-explain-id={`${prefix}.df1`}
                      data-explain-kind="table_cell"
                      data-explain-label={df1Label}
                      data-explain-parent="One-Way ANOVA Table"
                      data-explain-value={String(row.df1)}
                      data-explain-active={isActive(`${prefix}.df1`, df1Label)}
                    >
                      {formatNum(row.df1, 0)}
                    </td>
                    <td
                      data-explain-id={
                        row.test_key === "welch" ? "anova.results.welch.df2" : `${prefix}.df2`
                      }
                      data-explain-kind="table_cell"
                      data-explain-label={df2Label}
                      data-explain-parent="One-Way ANOVA Table"
                      data-explain-value={String(row.df2)}
                      data-explain-active={isActive(
                        row.test_key === "welch" ? "anova.results.welch.df2" : `${prefix}.df2`,
                        df2Label,
                      )}
                    >
                      {formatNum(row.df2, row.test_key === "welch" ? 2 : 0)}
                    </td>
                    <td
                      data-explain-id={`${prefix}.p`}
                      data-explain-kind="table_cell"
                      data-explain-label={pLabel}
                      data-explain-parent="One-Way ANOVA Table"
                      data-explain-value={String(row.p_value)}
                      data-explain-active={isActive(`${prefix}.p`, pLabel)}
                      style={
                        row.p_value < 0.05 ? { color: "var(--ok-ink)" } : undefined
                      }
                      className={row.p_value < 0.05 ? "font-semibold" : undefined}
                    >
                      {formatPValue(row.p_value)}
                    </td>
                    {hasEffectSize && (
                      <td
                        data-explain-id="anova.results.eta_sq"
                        data-explain-kind="table_cell"
                        data-explain-label="Eta squared effect size"
                        data-explain-parent="One-Way ANOVA Table"
                        data-explain-value={
                          row.eta_sq !== null ? String(row.eta_sq) : undefined
                        }
                        data-explain-active={isActive(
                          "anova.results.eta_sq",
                          "Eta squared effect size",
                        )}
                      >
                        {row.eta_sq === null ? "—" : formatNum(row.eta_sq, 3)}
                      </td>
                    )}
                    {hasEffectSize && (
                      <td
                        data-explain-id="anova.results.omega_sq"
                        data-explain-kind="table_cell"
                        data-explain-label="Omega squared effect size"
                        data-explain-parent="One-Way ANOVA Table"
                        data-explain-value={
                          row.omega_sq !== null ? String(row.omega_sq) : undefined
                        }
                        data-explain-active={isActive(
                          "anova.results.omega_sq",
                          "Omega squared effect size",
                        )}
                      >
                        {row.omega_sq === null ? "—" : formatNum(row.omega_sq, 3)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          Note. F = between-group to within-group mean square ratio; η² = eta squared; ω² =
          omega squared. Welch's F does not assume equal group spreads.
        </p>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Group Descriptives</h3>
        <div className="overflow-x-auto">
          <table className="apa-table" data-testid="anova-descriptives-table">
            <thead>
              <tr>
                <th>{groupingDisplay}</th>
                <th>N</th>
                <th>Mean</th>
                <th>SD</th>
                <th>Median</th>
              </tr>
            </thead>
            <tbody>
              {descriptives.map((desc) => {
                const name = groupDisplay(desc.name);
                const meanLabel = `Mean of ${dependentDisplay} (${name})`;
                const sdLabel = `SD of ${dependentDisplay} (${name})`;
                const nLabel = `N of ${dependentDisplay} (${name})`;
                return (
                  <tr key={desc.name}>
                    <td>{name}</td>
                    <td
                      data-explain-id="anova.descriptives.n"
                      data-explain-kind="table_cell"
                      data-explain-label={nLabel}
                      data-explain-parent="ANOVA Group Descriptives Table"
                      data-explain-variable={analysis.dependent_var}
                      data-explain-value={String(desc.n)}
                      data-explain-active={isActive("anova.descriptives.n", nLabel)}
                    >
                      {desc.n}
                    </td>
                    <td
                      data-explain-id="anova.descriptives.mean"
                      data-explain-kind="table_cell"
                      data-explain-label={meanLabel}
                      data-explain-parent="ANOVA Group Descriptives Table"
                      data-explain-variable={analysis.dependent_var}
                      data-explain-value={String(desc.mean)}
                      data-explain-active={isActive("anova.descriptives.mean", meanLabel)}
                    >
                      {formatNum(desc.mean, 2)}
                    </td>
                    <td
                      data-explain-id="anova.descriptives.sd"
                      data-explain-kind="table_cell"
                      data-explain-label={sdLabel}
                      data-explain-parent="ANOVA Group Descriptives Table"
                      data-explain-variable={analysis.dependent_var}
                      data-explain-value={String(desc.sd)}
                      data-explain-active={isActive("anova.descriptives.sd", sdLabel)}
                    >
                      {formatNum(desc.sd, 2)}
                    </td>
                    <td>{formatNum(desc.median, 2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {(levene || shapiro) && (
        <section
          style={{ borderColor: "var(--divider-workspace)" }}
          className="space-y-5 border-t pt-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Assumption Checks</h3>
            {diagnostics.equal_variance_violated === true ? (
              <span
                style={{
                  backgroundColor: "var(--warn-bg)",
                  borderColor: "var(--warn-border)",
                  color: "var(--warn-ink)",
                }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              >
                <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3 w-3" />
                Unequal spreads detected
              </span>
            ) : diagnostics.equal_variance_violated === false ? (
              <span
                style={{
                  backgroundColor: "var(--ok-bg)",
                  borderColor: "var(--ok-border)",
                  color: "var(--ok-ink)",
                }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
              >
                <CheckCircle2 style={{ color: "var(--ok-border)" }} className="h-3 w-3" />
                Spreads look similar (p ≥ .05)
              </span>
            ) : null}
          </div>

          {levene && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold">Homogeneity of Spread (Levene)</h4>
              <div className="overflow-x-auto">
                <table className="apa-table" data-testid="anova-levene-table">
                  <thead>
                    <tr>
                      <th>Test</th>
                      <th>F</th>
                      <th>df1</th>
                      <th>df2</th>
                      <th>p</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Levene (mean)</td>
                      <td>{formatNum(levene.statistic, 3)}</td>
                      <td>{formatNum(levene.df1, 0)}</td>
                      <td>{formatNum(levene.df2, 0)}</td>
                      <td
                        data-explain-id="anova.assumptions.levene"
                        data-explain-kind="table_cell"
                        data-explain-label="Levene's equality of spreads"
                        data-explain-parent="ANOVA Assumption Checks"
                        data-explain-value={String(levene.p_value)}
                        data-explain-active={isActive(
                          "anova.assumptions.levene",
                          "Levene's equality of spreads",
                        )}
                        style={levene.violated ? { color: "var(--warn-ink)" } : undefined}
                        className={levene.violated ? "font-semibold" : undefined}
                      >
                        {formatPValue(levene.p_value)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {shapiro && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold">Normality (Shapiro-Wilk)</h4>
              <div className="overflow-x-auto">
                <table className="apa-table" data-testid="anova-shapiro-table">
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
                      <td>Residuals</td>
                      <td>{analysis.n_used}</td>
                      <td>{formatNum(shapiro.residuals_statistic, 3)}</td>
                      <td
                        data-explain-id="anova.assumptions.shapiro"
                        data-explain-kind="table_cell"
                        data-explain-label="Shapiro-Wilk normality"
                        data-explain-parent="ANOVA Assumption Checks"
                        data-explain-value={String(shapiro.residuals_p_value)}
                        data-explain-active={isActive(
                          "anova.assumptions.shapiro",
                          "Shapiro-Wilk normality",
                        )}
                        style={
                          shapiro.residuals_violated ? { color: "var(--warn-ink)" } : undefined
                        }
                        className={shapiro.residuals_violated ? "font-semibold" : undefined}
                      >
                        {formatPValue(shapiro.residuals_p_value)}
                      </td>
                    </tr>
                    {shapiro.groups.map((group) => (
                      <tr key={group.group}>
                        <td>{groupDisplay(group.group)}</td>
                        <td>{group.n}</td>
                        <td>{formatNum(group.statistic, 3)}</td>
                        <td
                          data-explain-id="anova.assumptions.shapiro.group"
                          data-explain-kind="table_cell"
                          data-explain-label={`Shapiro-Wilk normality (${groupDisplay(group.group)})`}
                          data-explain-parent="ANOVA Assumption Checks"
                          data-explain-value={String(group.p_value)}
                          style={group.violated ? { color: "var(--warn-ink)" } : undefined}
                          className={group.violated ? "font-semibold" : undefined}
                        >
                          {formatPValue(group.p_value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
                Note. The pooled residual row checks the leftover score pattern; per-group rows
                appear only when a group has 3 to 5000 valid values.
              </p>
            </div>
          )}
        </section>
      )}

      {(tukeyRows.length > 0 || gamesHowellRows.length > 0) && (
        <section
          style={{ borderColor: "var(--divider-workspace)" }}
          className="space-y-5 border-t pt-6"
        >
          <h3 className="text-sm font-semibold">Post-Hoc Comparisons</h3>
          {[["tukey", tukeyRows] as const, ["games_howell", gamesHowellRows] as const].map(
            ([method, rows]) =>
              rows.length > 0 && (
                <div key={method} className="space-y-2">
                  <h4 className="text-xs font-semibold">{methodTitle(method)}</h4>
                  <div className="overflow-x-auto">
                    <table className="apa-table" data-testid={`anova-posthoc-${method}-table`}>
                      <thead>
                        <tr>
                          <th>Comparison</th>
                          <th>Mean difference</th>
                          <th>SE</th>
                          <th>t</th>
                          <th>df</th>
                          <th>p</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => {
                          const pair = `${groupDisplay(row.group_a)} − ${groupDisplay(row.group_b)}`;
                          const label = `${methodTitle(method)} ${groupDisplay(row.group_a)} - ${groupDisplay(row.group_b)} p`;
                          const explainId = `anova.posthoc.${methodExplainKey(method)}.p`;
                          return (
                            <tr key={`${row.group_a}-${row.group_b}`}>
                              <td>{pair}</td>
                              <td>{formatNum(row.mean_diff, 2)}</td>
                              <td>{formatNum(row.se, 3)}</td>
                              <td>{formatNum(row.t, 3)}</td>
                              <td>{formatNum(row.df, 2)}</td>
                              <td
                                data-explain-id={explainId}
                                data-explain-kind="table_cell"
                                data-explain-label={label}
                                data-explain-parent="ANOVA Post-Hoc Table"
                                data-explain-value={String(row.p_value)}
                                data-explain-active={isActive(explainId, label)}
                                style={
                                  row.p_value < 0.05 ? { color: "var(--ok-ink)" } : undefined
                                }
                                className={row.p_value < 0.05 ? "font-semibold" : undefined}
                              >
                                {formatPValue(row.p_value)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ),
          )}
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            Note. Pairwise p-values are adjusted across all comparisons. Tukey HSD assumes equal
            group spreads; Games-Howell allows them to differ.
          </p>
        </section>
      )}

      {notes.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold">Notes</h3>
          <ul style={{ color: "var(--ink-muted)" }} className="list-disc space-y-1 pl-5 text-[11px]">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      )}

      {analysis.options.boxplot && result.boxplot_groups && result.boxplot_groups.length > 0 && (
        <BoxplotSVG
          groups={result.boxplot_groups}
          descriptives={descriptives.map((desc) => ({ name: desc.name, sd: desc.sd }))}
          dependentVar={analysis.dependent_var}
          groupingVar={analysis.grouping_var}
          dependentLabel={dependentCol?.label ?? undefined}
          groupingLabel={groupingCol?.label ?? undefined}
          groupLabels={groupingCol?.value_labels}
          groupingIsNumeric={groupingCol?.kind === "numeric"}
          varianceViolated={diagnostics.equal_variance_violated === true}
          explainPrefix="anova"
        />
      )}
    </article>
  );
}
