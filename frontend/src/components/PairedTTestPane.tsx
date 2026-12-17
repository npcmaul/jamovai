import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { formatVariableDisplay } from "../types/api";
import {
  AnalysisEmptyState,
  AnalysisErrorAlert,
  AnalysisHeader,
  AnalysisNotes,
} from "./AnalysisChrome";
import { BoxplotSVG } from "./BoxplotSVG";
import { formatNum, formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

export function PairedTTestPane() {
  const { t } = useT();
  const result = useWorkspaceStore((s) => s.pairedResult);
  const columns = useWorkspaceStore((s) => s.columns);
  const isRunning = useWorkspaceStore((s) => s.isPairedRunning);
  const error = useWorkspaceStore((s) => s.pairedError);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  const isActive = (id: string, label?: string): "true" | undefined =>
    activeTarget?.id === id && (label === undefined || activeTarget.label === label) ? "true" : undefined;

  const sectionLabel = t("pair.resSection");

  if (error) {
    return <AnalysisErrorAlert section={sectionLabel} title={t("pair.errTitle")} message={error} />;
  }

  if (!result) {
    return (
      <AnalysisEmptyState section={sectionLabel} message={isRunning ? t("pair.running") : t("pair.empty")} />
    );
  }

  const { analysis, ttest_rows, assumptions, descriptives, diagnostics, notes } = result;
  const firstDisplay = formatVariableDisplay(analysis.variable_1, columns);
  const secondDisplay = formatVariableDisplay(analysis.variable_2, columns);
  const shapiro = assumptions.shapiro_wilk;
  const showNormalityAlert = diagnostics.normality_violated === true;
  const hasEffectSize = ttest_rows.some((row) => row.cohens_d !== null);
  const tableParent = t("pair.tableParent");
  const descParent = t("pair.descParent");
  const assumpParent = t("pair.assumpParent");
  const shapiroLabel = t("pair.shapiroLabel");

  return (
    <article data-testid="paired-results" data-explain-section={sectionLabel} className="space-y-8">
      <AnalysisHeader
        title={t("pair.title")}
        syntaxOpen={isSyntaxOpen}
        onToggleSyntax={() => setIsSyntaxOpen((prev) => !prev)}
        subtitle={
          <>
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {firstDisplay}
            </span>{" "}
            vs{" "}
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {secondDisplay}
            </span>{" "}
            · {t("ws.rowsUsed", { used: analysis.n_used, total: analysis.n_total })}
            {analysis.n_missing > 0 ? t("ws.missingParen", { count: analysis.n_missing }) : ""}
          </>
        }
      />

      {isSyntaxOpen && <SyntaxDrawer code={result.python_syntax} />}

      {showNormalityAlert && (
        <div
          role="status"
          style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
          className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
        >
          <AlertTriangle style={{ color: "var(--warn-border)" }} className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{t("pair.warn")}</p>
        </div>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">{t("pair.title")}</h3>
        <div className="overflow-x-auto">
          <table className="apa-table" data-testid="paired-table">
            <thead>
              <tr>
                <th>{t("ws.test")}</th>
                <th>t</th>
                <th>df</th>
                <th>p</th>
                <th>{t("aov.meanDiff")}</th>
                <th>95% CI</th>
                {hasEffectSize && <th>Cohen's d_z</th>}
              </tr>
            </thead>
            <tbody>
              {ttest_rows.map((row) => {
                const tLabel = t("pair.tLabel", { name: row.test_name });
                const pLabel = t("pair.pLabel", { name: row.test_name });
                const dfLabel = t("pair.dfLabel", { name: row.test_name });
                const diffLabel = t("pair.diffLabel", { name: row.test_name });
                const ciLabel = t("pair.ciLabel", { name: row.test_name });
                const dLabel = t("pair.dLabel", { name: row.test_name });
                return (
                  <tr key={row.test_key}>
                    <td>{row.test_name}</td>
                    <td
                      data-explain-id="paired.results.student.t"
                      data-explain-kind="table_cell"
                      data-explain-label={tLabel}
                      data-explain-parent={tableParent}
                      data-explain-value={String(row.statistic)}
                      data-explain-active={isActive("paired.results.student.t", tLabel)}
                    >
                      {formatNum(row.statistic, 3)}
                    </td>
                    <td
                      data-explain-id="paired.results.student.df"
                      data-explain-kind="table_cell"
                      data-explain-label={dfLabel}
                      data-explain-parent={tableParent}
                      data-explain-value={String(row.df)}
                      data-explain-active={isActive("paired.results.student.df", dfLabel)}
                    >
                      {formatNum(row.df, 0)}
                    </td>
                    <td
                      data-explain-id="paired.results.student.p"
                      data-explain-kind="table_cell"
                      data-explain-label={pLabel}
                      data-explain-parent={tableParent}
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
                      data-explain-parent={tableParent}
                      data-explain-value={String(row.mean_diff)}
                      data-explain-active={isActive("paired.results.mean_diff", diffLabel)}
                    >
                      {formatNum(row.mean_diff, 3)}
                    </td>
                    <td
                      data-explain-id="paired.results.ci"
                      data-explain-kind="table_cell"
                      data-explain-label={ciLabel}
                      data-explain-parent={tableParent}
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
                        data-explain-parent={tableParent}
                        data-explain-value={row.cohens_d !== null ? String(row.cohens_d) : undefined}
                        data-explain-active={isActive("paired.results.cohens_d", dLabel)}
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
          {t("pair.note", { first: firstDisplay, second: secondDisplay })}
        </p>
      </section>

      {analysis.options.descriptives && descriptives.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("ws.descriptives")}</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="paired-descriptives-table">
              <thead>
                <tr>
                  <th>{t("pair.measurement")}</th>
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
                    desc.name === "Difference" ? t("pair.difference") : formatVariableDisplay(desc.name, columns);
                  const nLabel = t("ws.statOf", { title: "N", scope: display });
                  const meanLabel = t("ws.statOf", { title: "Mean", scope: display });
                  const sdLabel = t("ws.statOf", { title: "SD", scope: display });
                  return (
                    <tr key={desc.name}>
                      <td>{display}</td>
                      <td
                        data-explain-id="paired.descriptives.n"
                        data-explain-kind="table_cell"
                        data-explain-label={nLabel}
                        data-explain-parent={descParent}
                        data-explain-value={String(desc.n)}
                        data-explain-active={isActive("paired.descriptives.n", nLabel)}
                      >
                        {desc.n}
                      </td>
                      <td
                        data-explain-id="paired.descriptives.mean"
                        data-explain-kind="table_cell"
                        data-explain-label={meanLabel}
                        data-explain-parent={descParent}
                        data-explain-value={String(desc.mean)}
                        data-explain-active={isActive("paired.descriptives.mean", meanLabel)}
                      >
                        {formatNum(desc.mean, 3)}
                      </td>
                      <td
                        data-explain-id="paired.descriptives.sd"
                        data-explain-kind="table_cell"
                        data-explain-label={sdLabel}
                        data-explain-parent={descParent}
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
        <section style={{ borderColor: "var(--divider-workspace)" }} className="space-y-3 border-t pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t("ws.assumptions")}</h3>
            {diagnostics.normality_violated === true ? (
              <span
                style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              >
                <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3 w-3" />
                {t("pair.diffBad")}
              </span>
            ) : diagnostics.normality_violated === false ? (
              <span
                style={{ backgroundColor: "var(--ok-bg)", borderColor: "var(--ok-border)", color: "var(--ok-ink)" }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
              >
                <CheckCircle2 style={{ color: "var(--ok-border)" }} className="h-3 w-3" />
                {t("pair.diffOk")}
              </span>
            ) : null}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold">{t("pair.shapiroTitle")}</h4>
            <div className="overflow-x-auto">
              <table className="apa-table" data-testid="paired-shapiro-table">
                <thead>
                  <tr>
                    <th>{t("ws.source")}</th>
                    <th>N</th>
                    <th>W</th>
                    <th>p</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{t("pair.difference")}</td>
                    <td>{analysis.n_used}</td>
                    <td>{formatNum(shapiro.residuals_statistic, 3)}</td>
                    <td
                      data-explain-id="paired.assumptions.shapiro"
                      data-explain-kind="table_cell"
                      data-explain-label={shapiroLabel}
                      data-explain-parent={assumpParent}
                      data-explain-value={String(shapiro.residuals_p_value)}
                      data-explain-active={isActive("paired.assumptions.shapiro", shapiroLabel)}
                      style={shapiro.residuals_violated ? { color: "var(--warn-ink)" } : undefined}
                      className={shapiro.residuals_violated ? "font-semibold" : undefined}
                    >
                      {formatPValue(shapiro.residuals_p_value)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
              {t("pair.shapiroNote")}
            </p>
          </div>
        </section>
      )}

      <AnalysisNotes notes={notes} />

      {analysis.options.boxplot && result.boxplot_groups && result.boxplot_groups.length > 0 && (
        <BoxplotSVG
          groups={result.boxplot_groups}
          descriptives={[{ name: "Difference", sd: result.difference_sd }]}
          dependentVar="Difference"
          groupingVar={null}
          varianceViolated={false}
          explainPrefix="paired"
        />
      )}
    </article>
  );
}
