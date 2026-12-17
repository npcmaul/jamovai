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

export function OneSampleTTestPane() {
  const { t } = useT();
  const result = useWorkspaceStore((state) => state.oneSampleResult);
  const columns = useWorkspaceStore((state) => state.columns);
  const isRunning = useWorkspaceStore((state) => state.isOneSampleRunning);
  const error = useWorkspaceStore((state) => state.oneSampleError);
  const activeTarget = useExplainStore((state) => state.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);
  const isActive = (id: string, label: string) =>
    activeTarget?.id === id && activeTarget.label === label ? "true" : undefined;

  const sectionLabel = t("os.resSection");

  if (error) {
    return <AnalysisErrorAlert section={sectionLabel} title={t("os.errTitle")} message={error} />;
  }

  if (!result) {
    return (
      <AnalysisEmptyState section={sectionLabel} message={isRunning ? t("os.running") : t("os.empty")} />
    );
  }

  const { analysis, ttest_rows: rows, assumptions, descriptives, diagnostics, notes } = result;
  const display = formatVariableDisplay(analysis.variable, columns);
  const row = rows[0];
  const shapiro = assumptions.shapiro_wilk;
  const showNormalityAlert = diagnostics.normality_violated === true;
  const showEffectOnly = !row && analysis.options.cohens_d && result.cohens_d !== null;
  const hasAnySection =
    Boolean(row) ||
    showEffectOnly ||
    (analysis.options.descriptives && descriptives.length > 0) ||
    Boolean(shapiro) ||
    Boolean(analysis.options.boxplot && result.boxplot_groups && result.boxplot_groups.length > 0);

  const tableParent = t("os.tableParent");
  const effectParent = t("os.effectParent");
  const descParent = t("os.descParent");
  const assumpParent = t("os.assumpParent");
  const ciLabel = t("os.ciLabel");
  const dLabel = t("os.dLabel");
  const shapiroLabel = t("os.shapiroLabel");

  return (
    <article data-testid="one-sample-results" data-explain-section={sectionLabel} className="space-y-8">
      <AnalysisHeader
        title={t("os.title")}
        syntaxOpen={isSyntaxOpen}
        onToggleSyntax={() => setIsSyntaxOpen((open) => !open)}
        subtitle={
          <>
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {display}
            </span>{" "}
            {t("os.against")} {formatNum(analysis.test_value, 3)} ·{" "}
            {t("ws.rowsUsed", { used: analysis.n_used, total: analysis.n_total })}
            {analysis.n_missing > 0 ? t("ws.missingParen", { count: analysis.n_missing }) : ""}
          </>
        }
      />

      {isSyntaxOpen && <SyntaxDrawer code={result.python_syntax} />}

      {showNormalityAlert && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
          style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{t("os.warn")}</p>
        </div>
      )}

      {row && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("os.title")}</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="one-sample-table">
              <thead>
                <tr>
                  <th>{t("ws.test")}</th>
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
                      ["one_sample.results.t", t("os.tLabel"), row.statistic, formatNum(row.statistic, 3)],
                      ["one_sample.results.df", t("os.dfLabel"), row.df, formatNum(row.df, 0)],
                      ["one_sample.results.p", t("os.pLabel"), row.p_value, formatPValue(row.p_value)],
                      ["one_sample.results.mean", t("os.meanLabel"), row.mean, formatNum(row.mean, 3)],
                      ["one_sample.results.sd", t("os.sdLabel"), row.sd, formatNum(row.sd, 3)],
                      ["one_sample.results.se", t("os.seLabel"), row.se, formatNum(row.se, 3)],
                    ] as const
                  ).map(([id, label, value, text]) => (
                    <td
                      key={id}
                      data-explain-id={id}
                      data-explain-kind="table_cell"
                      data-explain-label={label}
                      data-explain-parent={tableParent}
                      data-explain-value={String(value)}
                      data-explain-active={isActive(id, label)}
                      style={id.endsWith(".p") && value < 0.05 ? { color: "var(--ok-ink)" } : undefined}
                      className={id.endsWith(".p") && value < 0.05 ? "font-semibold" : undefined}
                    >
                      {text}
                    </td>
                  ))}
                  <td
                    data-explain-id="one_sample.results.ci"
                    data-explain-kind="table_cell"
                    data-explain-label={ciLabel}
                    data-explain-parent={tableParent}
                    data-explain-value={`[${formatNum(row.ci_low, 2)}, ${formatNum(row.ci_high, 2)}]`}
                    data-explain-active={isActive("one_sample.results.ci", ciLabel)}
                  >
                    [{formatNum(row.ci_low, 2)}, {formatNum(row.ci_high, 2)}]
                  </td>
                  {row.cohens_d !== null && (
                    <td
                      data-explain-id="one_sample.results.cohens_d"
                      data-explain-kind="table_cell"
                      data-explain-label={dLabel}
                      data-explain-parent={tableParent}
                      data-explain-value={String(row.cohens_d)}
                      data-explain-active={isActive("one_sample.results.cohens_d", dLabel)}
                    >
                      {formatNum(row.cohens_d, 3)}
                    </td>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            {t("os.note", { value: formatNum(analysis.test_value, 3) })}
          </p>
        </section>
      )}

      {showEffectOnly && result.cohens_d !== null && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("ws.effectSize")}</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="one-sample-effect-table">
              <thead>
                <tr>
                  <th>{t("ws.variable")}</th>
                  <th>Cohen's d</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{display}</td>
                  <td
                    data-explain-id="one_sample.results.cohens_d"
                    data-explain-kind="table_cell"
                    data-explain-label={dLabel}
                    data-explain-parent={effectParent}
                    data-explain-value={String(result.cohens_d)}
                    data-explain-active={isActive("one_sample.results.cohens_d", dLabel)}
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
          {t("os.noOutput")}
        </p>
      )}

      {analysis.options.descriptives && descriptives.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("ws.descriptives")}</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="one-sample-descriptives-table">
              <thead>
                <tr>
                  <th>{t("ws.variable")}</th>
                  <th>N</th>
                  <th>Mean</th>
                  <th>SD</th>
                  <th>SE</th>
                  <th>Median</th>
                </tr>
              </thead>
              <tbody>
                {descriptives.map((desc) => {
                  const nLabel = t("ws.statOf", { title: "N", scope: display });
                  const meanLabel = t("ws.statOf", { title: "Mean", scope: display });
                  const sdLabel = t("ws.statOf", { title: "SD", scope: display });
                  const seLabel = t("ws.statOf", { title: "SE", scope: display });
                  const medLabel = t("ws.statOf", { title: "Median", scope: display });
                  return (
                    <tr key={desc.name}>
                      <td>{display}</td>
                      <td data-explain-id="one_sample.descriptives.n" data-explain-kind="table_cell" data-explain-label={nLabel} data-explain-parent={descParent} data-explain-value={String(desc.n)} data-explain-active={isActive("one_sample.descriptives.n", nLabel)}>
                        {desc.n}
                      </td>
                      <td data-explain-id="one_sample.descriptives.mean" data-explain-kind="table_cell" data-explain-label={meanLabel} data-explain-parent={descParent} data-explain-value={String(desc.mean)} data-explain-active={isActive("one_sample.descriptives.mean", meanLabel)}>
                        {formatNum(desc.mean, 3)}
                      </td>
                      <td data-explain-id="one_sample.descriptives.sd" data-explain-kind="table_cell" data-explain-label={sdLabel} data-explain-parent={descParent} data-explain-value={String(desc.sd)} data-explain-active={isActive("one_sample.descriptives.sd", sdLabel)}>
                        {formatNum(desc.sd, 3)}
                      </td>
                      <td data-explain-id="one_sample.descriptives.se" data-explain-kind="table_cell" data-explain-label={seLabel} data-explain-parent={descParent} data-explain-value={String(desc.se)} data-explain-active={isActive("one_sample.descriptives.se", seLabel)}>
                        {formatNum(desc.se, 3)}
                      </td>
                      <td data-explain-id="one_sample.descriptives.median" data-explain-kind="table_cell" data-explain-label={medLabel} data-explain-parent={descParent} data-explain-value={String(desc.median)} data-explain-active={isActive("one_sample.descriptives.median", medLabel)}>
                        {formatNum(desc.median, 3)}
                      </td>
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
            {diagnostics.normality_violated ? (
              <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}>
                <AlertTriangle className="h-3 w-3" />
                {t("os.valBad")}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium" style={{ backgroundColor: "var(--ok-bg)", borderColor: "var(--ok-border)", color: "var(--ok-ink)" }}>
                <CheckCircle2 className="h-3 w-3" />
                {t("os.valOk")}
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="one-sample-shapiro-table">
              <thead>
                <tr>
                  <th>{t("ws.variable")}</th>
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
                    data-explain-label={shapiroLabel}
                    data-explain-parent={assumpParent}
                    data-explain-value={String(shapiro.residuals_p_value)}
                    data-explain-active={isActive("one_sample.assumptions.shapiro", shapiroLabel)}
                  >
                    {formatPValue(shapiro.residuals_p_value)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      <AnalysisNotes notes={notes} />

      {analysis.options.boxplot && result.boxplot_groups && result.boxplot_groups.length > 0 && (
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
