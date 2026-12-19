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
  const oneSampleOptions = useWorkspaceStore((state) => state.oneSampleOptions);
  const toggleOneSampleOption = useWorkspaceStore((state) => state.toggleOneSampleOption);
  const isRunning = useWorkspaceStore((state) => state.isOneSampleRunning);
  const error = useWorkspaceStore((state) => state.oneSampleError);
  const activeTarget = useExplainStore((state) => state.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);
  const isActive = (id: string | undefined, label: string) =>
    activeTarget?.id === id && activeTarget?.label === label ? "true" : undefined;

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
  const row = rows.find((r) => r.test_key === "student");
  const wx = rows.find((r) => r.test_key === "wilcoxon");
  const shapiro = assumptions.shapiro_wilk;
  const showNormalityAlert = diagnostics.normality_violated === true;
  const showEffectOnly = rows.length === 0 && analysis.options.cohens_d && result.cohens_d !== null;
  const hasParametric = row !== undefined;
  const hasWilcoxon = wx !== undefined;
  const hasSmallWxCi = wx !== undefined && wx.ci_low === null;
  const hasEffectSize = rows.some(
    (r) => r.cohens_d !== null || (r.rank_biserial_r !== null && r.rank_biserial_r !== undefined),
  );
  const isRec = (isWx: boolean) =>
    isWx && diagnostics.recommended_test === "wilcoxon" && showNormalityAlert;
  const hasAnySection =
    rows.length > 0 ||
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
  const ex = (id: string, label: string, value: string | undefined, parent = tableParent) => ({
    "data-explain-kind": "table_cell" as const,
    "data-explain-label": label,
    "data-explain-parent": parent,
    ...(value !== undefined ? { "data-explain-value": value } : {}),
    "data-explain-active": isActive(id, label),
  });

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
          data-explain-id="one_sample.assumptions.shapiro.badge"
          data-explain-kind="diagnostic_badge"
          data-explain-label={t("ind.shapiroViolLabel")}
          data-explain-parent={assumpParent}
          data-explain-value={String(diagnostics.shapiro_p ?? "")}
          data-explain-active={isActive("one_sample.assumptions.shapiro.badge", t("ind.shapiroViolLabel"))}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
          style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{t("os.warn")}</p>
          </div>
          {!oneSampleOptions.wilcoxon && !analysis.options.wilcoxon && (
            <button
              type="button"
              data-testid="enable-one-sample-wilcoxon-button"
              data-explain-id="one_sample.option.wilcoxon"
              data-explain-kind="option_control"
              data-explain-label={t("os.wxOpt")}
              data-explain-parent={assumpParent}
              data-explain-value={String(oneSampleOptions.wilcoxon)}
              data-explain-active={isActive("one_sample.option.wilcoxon", t("os.wxOpt"))}
              onClick={(e) => {
                if (!e.ctrlKey && !e.metaKey && !useWorkspaceStore.getState().oneSampleOptions.wilcoxon) {
                  toggleOneSampleOption("wilcoxon");
                }
              }}
              style={{ backgroundColor: "var(--accent-indigo)", color: "var(--accent-fg)" }}
              className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition hover:opacity-90"
            >
              {t("os.enableWx")}
            </button>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("os.title")}</h3>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="one-sample-table">
              <thead>
                <tr>
                  <th>{t("ws.test")}</th>
                  <th>{hasWilcoxon ? (hasParametric ? t("os.statBoth") : "W") : "t"}</th>
                  {hasParametric && <th>df</th>}
                  <th>p</th>
                  <th>{hasWilcoxon ? (hasParametric ? t("os.meanHl") : "HL") : "Mean"}</th>
                  {hasParametric && <th>SD</th>}
                  {hasParametric && <th>SE</th>}
                  <th>95% CI</th>
                  {hasEffectSize && (
                    <th>{hasWilcoxon ? (hasParametric ? t("ws.effectSize") : t("ind.rankBisCol")) : "Cohen's d"}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const isWx = r.test_key === "wilcoxon";
                  const rec = isRec(isWx);
                  const statId = isWx ? "one_sample.results.wilcoxon.w" : "one_sample.results.t";
                  const dfId = isWx ? undefined : "one_sample.results.df";
                  const pId = isWx ? "one_sample.results.wilcoxon.p" : "one_sample.results.p";
                  const locId = isWx ? "one_sample.results.wilcoxon.hl_diff" : "one_sample.results.mean";
                  const ciId = isWx ? "one_sample.results.wilcoxon.ci" : "one_sample.results.ci";
                  const effectId = isWx
                    ? "one_sample.results.wilcoxon.rank_biserial_r"
                    : "one_sample.results.cohens_d";
                  const ciText =
                    r.ci_low !== null && r.ci_high !== null
                      ? `[${formatNum(r.ci_low, 2)}, ${formatNum(r.ci_high, 2)}]`
                      : undefined;
                  const locVal = isWx ? r.hl_diff : r.mean;
                  const locLabel = isWx ? t("os.wxHlLabel") : t("os.meanLabel");
                  const effectVal = isWx ? (r.rank_biserial_r ?? null) : r.cohens_d;
                  const effectLabel = isWx ? t("os.wxRLabel") : dLabel;
                  return (
                    <tr key={r.test_key} style={rec ? { backgroundColor: "var(--warn-bg)" } : undefined}>
                      <td>
                        <span className="inline-flex items-center gap-1.5">
                          <span>{r.test_name}</span>
                          {rec && (
                            <span
                              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-soft-ink)" }}
                              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                            >
                              {t("ind.recommended")}
                            </span>
                          )}
                        </span>
                      </td>
                      <td data-explain-id={statId} {...ex(statId, isWx ? t("os.wxLabel") : t("os.tLabel"), String(r.statistic))}>
                        {formatNum(r.statistic, isWx ? 1 : 3)}
                      </td>
                      {hasParametric && (
                        dfId ? (
                          <td data-explain-id={dfId} {...ex(dfId, t("os.dfLabel"), r.df !== null ? String(r.df) : undefined)}>
                            {r.df !== null ? formatNum(r.df, 0) : "—"}
                          </td>
                        ) : (
                          <td>—</td>
                        )
                      )}
                      <td
                        data-explain-id={pId}
                        {...ex(pId, isWx ? t("os.wxPLabel") : t("os.pLabel"), String(r.p_value))}
                        style={r.p_value < 0.05 ? { color: "var(--ok-ink)" } : undefined}
                        className={r.p_value < 0.05 ? "font-semibold" : undefined}
                      >
                        {formatPValue(r.p_value)}
                      </td>
                      <td data-explain-id={locId} {...ex(locId, locLabel, locVal !== null ? String(locVal) : undefined)}>
                        {locVal !== null ? formatNum(locVal, 3) : "—"}
                      </td>
                      {hasParametric && (
                        isWx ? (
                          <td>—</td>
                        ) : (
                          <td data-explain-id="one_sample.results.sd" {...ex("one_sample.results.sd", t("os.sdLabel"), r.sd !== null ? String(r.sd) : undefined)}>
                            {r.sd !== null ? formatNum(r.sd, 3) : "—"}
                          </td>
                        )
                      )}
                      {hasParametric && (
                        isWx ? (
                          <td>—</td>
                        ) : (
                          <td data-explain-id="one_sample.results.se" {...ex("one_sample.results.se", t("os.seLabel"), r.se !== null ? String(r.se) : undefined)}>
                            {r.se !== null ? formatNum(r.se, 3) : "—"}
                          </td>
                        )
                      )}
                      <td data-explain-id={ciId} {...ex(ciId, isWx ? t("os.wxCiLabel") : ciLabel, ciText)}>
                        {ciText ?? "—"}
                      </td>
                      {hasEffectSize && (
                        <td data-explain-id={effectId} {...ex(effectId, effectLabel, effectVal !== null ? String(effectVal) : undefined)}>
                          {effectVal === null ? "—" : hasWilcoxon && hasParametric ? (
                            isWx ? <>r<sub>rb</sub> = {formatNum(effectVal, 3)}</> : <>d = {formatNum(effectVal, 3)}</>
                          ) : formatNum(effectVal, 3)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {hasParametric && (
            <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
              {t("os.note", { value: formatNum(analysis.test_value, 3) })}
            </p>
          )}
          {wx && (() => {
            const rawPseudo = analysis.test_value + (wx.hl_diff ?? 0);
            const pseudo = rawPseudo === 0 ? 0 : rawPseudo;
            return (
              <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
                {t("os.wxNote", {
                  value: formatNum(analysis.test_value, 3),
                  small: hasSmallWxCi ? t("os.smallCi") : "",
                  pseudo: formatNum(pseudo, 3),
                })}
              </p>
            );
          })()}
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
