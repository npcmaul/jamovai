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
  const pairedOptions = useWorkspaceStore((s) => s.pairedOptions);
  const togglePairedOption = useWorkspaceStore((s) => s.togglePairedOption);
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
  const hasWilcoxon = ttest_rows.some((row) => row.test_key === "wilcoxon");
  const hasParametric = ttest_rows.some((row) => row.test_key === "student");
  const hasSmallWxCi = ttest_rows.some((row) => row.test_key === "wilcoxon" && row.ci_low === null);
  const hasEffectSize = ttest_rows.some(
    (row) => row.cohens_d !== null || (row.rank_biserial_r !== null && row.rank_biserial_r !== undefined),
  );
  const showEffectOnly =
    ttest_rows.length === 0 && analysis.options.cohens_d && result.cohens_d !== null && result.cohens_d !== undefined;
  const tableParent = t("pair.tableParent");
  const descParent = t("pair.descParent");
  const assumpParent = t("pair.assumpParent");
  const shapiroLabel = t("pair.shapiroLabel");

  const ex = (id: string | undefined, label: string, value: string | undefined, parent = tableParent) =>
    id ? {
      "data-explain-kind": "table_cell" as const,
      "data-explain-label": label,
      "data-explain-parent": parent,
      ...(value !== undefined ? { "data-explain-value": value } : {}),
      "data-explain-active": isActive(id, label),
    } : {};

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
          data-explain-id="paired.assumptions.shapiro.badge"
          data-explain-kind="diagnostic_badge"
          data-explain-label={t("ind.shapiroViolLabel")}
          data-explain-parent={assumpParent}
          data-explain-value={String(diagnostics.shapiro_p ?? "")}
          data-explain-active={isActive("paired.assumptions.shapiro.badge")}
          style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle style={{ color: "var(--warn-border)" }} className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{t("pair.warn")}</p>
          </div>
          {!pairedOptions.wilcoxon && (
            <button
              type="button"
              data-testid="enable-paired-wilcoxon-button"
              data-explain-id="paired.option.wilcoxon"
              data-explain-kind="option_control"
              data-explain-label={t("pair.enableWx")}
              data-explain-parent={assumpParent}
              data-explain-value={String(pairedOptions.wilcoxon)}
              data-explain-active={isActive("paired.option.wilcoxon")}
              onClick={(e) => {
                if (!e.ctrlKey && !e.metaKey && !useWorkspaceStore.getState().pairedOptions.wilcoxon) {
                  togglePairedOption("wilcoxon");
                }
              }}
              style={{ backgroundColor: "var(--accent-indigo)", color: "var(--accent-fg)" }}
              className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition hover:opacity-90"
            >
              {t("pair.enableWx")}
            </button>
          )}
        </div>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">{t("pair.title")}</h3>
        {ttest_rows.length === 0 ? (
          showEffectOnly && result.cohens_d !== null && result.cohens_d !== undefined ? (
            <div className="overflow-x-auto">
              <table className="apa-table" data-testid="paired-effect-table">
                <thead><tr><th>{t("pair.varsLegend")}</th><th>Cohen's d_z</th></tr></thead>
                <tbody>
                  <tr>
                    <td>{firstDisplay} vs {secondDisplay}</td>
                    <td data-explain-id="paired.results.cohens_d" {...ex("paired.results.cohens_d", t("pair.dLabel", { name: "Student's" }), String(result.cohens_d), t("pair.effectParent"))}>
                      {formatNum(result.cohens_d, 3)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <p style={{ color: "var(--ink-muted)" }} className="py-2 text-xs italic">{t("pair.noTests")}</p>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="paired-table">
              <thead>
                <tr>
                  <th>{t("ws.test")}</th>
                  <th>{hasWilcoxon ? (hasParametric ? t("pair.statBoth") : "W") : "t"}</th>
                  <th>df</th>
                  <th>p</th>
                  <th>{hasWilcoxon ? (hasParametric ? t("ind.diffCol") : t("ind.hlCol")) : t("aov.meanDiff")}</th>
                  <th>95% CI</th>
                  {hasEffectSize && (
                    <th>{hasWilcoxon ? (hasParametric ? t("ws.effectSize") : t("ind.rankBisCol")) : "Cohen's d_z"}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {ttest_rows.map((row) => {
                  const isWx = row.test_key === "wilcoxon";
                  const isRec = diagnostics.recommended_test === "wilcoxon" && showNormalityAlert && isWx;
                  const statId = isWx ? "paired.results.wilcoxon.w" : "paired.results.student.t";
                  const dfId = isWx ? undefined : "paired.results.student.df";
                  const pId = isWx ? "paired.results.wilcoxon.p" : "paired.results.student.p";
                  const diffId = isWx ? "paired.results.wilcoxon.hl_diff" : "paired.results.mean_diff";
                  const ciId = isWx ? "paired.results.wilcoxon.ci" : "paired.results.ci";
                  const effectId = isWx ? "paired.results.wilcoxon.rank_biserial_r" : "paired.results.cohens_d";
                  const ciText = row.ci_low !== null && row.ci_high !== null
                    ? `[${formatNum(row.ci_low, 2)}, ${formatNum(row.ci_high, 2)}]` : undefined;
                  const effectVal = isWx ? (row.rank_biserial_r ?? null) : row.cohens_d;
                  return (
                    <tr key={row.test_key} style={isRec ? { backgroundColor: "var(--warn-bg)" } : undefined}>
                      <td>
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.test_name}</span>
                          {isRec && (
                            <span style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-soft-ink)" }} className="rounded px-1.5 py-0.5 text-[10px] font-semibold">
                              {t("ind.recommended")}
                            </span>
                          )}
                        </span>
                      </td>
                      <td data-explain-id={statId} {...ex(statId, isWx ? t("pair.wxLabel") : t("pair.tLabel", { name: row.test_name }), String(row.statistic))}>
                        {formatNum(row.statistic, isWx ? 1 : 3)}
                      </td>
                      <td data-explain-id={dfId} {...ex(dfId, t("pair.dfLabel", { name: row.test_name }), row.df !== null ? String(row.df) : undefined)}>
                        {row.df !== null ? formatNum(row.df, 0) : "—"}
                      </td>
                      <td data-explain-id={pId} {...ex(pId, isWx ? t("pair.wxPLabel") : t("pair.pLabel", { name: row.test_name }), String(row.p_value))} style={row.p_value < 0.05 ? { color: "var(--ok-ink)" } : undefined} className={row.p_value < 0.05 ? "font-semibold" : undefined}>
                        {formatPValue(row.p_value)}
                      </td>
                      <td data-explain-id={diffId} {...ex(diffId, isWx ? t("pair.wxHlLabel") : t("pair.diffLabel", { name: row.test_name }), String(row.mean_diff))}>
                        {formatNum(row.mean_diff, 3)}
                      </td>
                      <td data-explain-id={ciId} {...ex(ciId, isWx ? t("pair.wxCiLabel") : t("pair.ciLabel", { name: row.test_name }), ciText)}>
                        {ciText ?? "—"}
                      </td>
                      {hasEffectSize && (
                        <td data-explain-id={effectId} {...ex(effectId, isWx ? t("pair.wxRLabel") : t("pair.dLabel", { name: row.test_name }), effectVal !== null ? String(effectVal) : undefined)}>
                          {effectVal === null ? "—" : hasWilcoxon && hasParametric ? (
                            isWx ? <>r<sub>rb</sub> = {formatNum(effectVal, 3)}</> : <>d<sub>z</sub> = {formatNum(effectVal, 3)}</>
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
        {hasParametric && (
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">{t("pair.note", { first: firstDisplay, second: secondDisplay })}</p>
        )}
        {hasWilcoxon && (
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">{t("pair.wxNote", { first: firstDisplay, second: secondDisplay, small: hasSmallWxCi ? t("ind.mwSmallCi") : "" })}</p>
        )}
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
