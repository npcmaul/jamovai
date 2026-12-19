import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  formatGroupDisplay,
  formatVariableDisplay,
  type AnovaTestRow,
  type PostHocRow,
} from "../types/api";
import {
  AnalysisEmptyState,
  AnalysisErrorAlert,
  AnalysisHeader,
  AnalysisNotes,
} from "./AnalysisChrome";
import { BoxplotSVG } from "./BoxplotSVG";
import { formatNum, formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

function methodTitle(method: PostHocRow["method"]): string {
  if (method === "tukey") return "Tukey HSD";
  return method === "games_howell" ? "Games-Howell" : "DSCF";
}

function methodExplainKey(method: PostHocRow["method"]): string {
  return method === "tukey" ? "tukey" : method === "games_howell" ? "games_howell" : "dscf";
}

function explainCellProps(
  id: string,
  label: string,
  parent: string,
  value: string | number | null | undefined,
  active?: "true",
  variable?: string,
) {
  return {
    "data-explain-id": id,
    "data-explain-kind": "table_cell",
    "data-explain-label": label,
    "data-explain-parent": parent,
    "data-explain-value": value == null ? undefined : String(value),
    "data-explain-active": active,
    "data-explain-variable": variable,
  };
}

export function AnovaPane() {
  const { t } = useT();
  const result = useWorkspaceStore((s) => s.anovaResult);
  const columns = useWorkspaceStore((s) => s.columns);
  const isRunning = useWorkspaceStore((s) => s.isAnovaRunning);
  const error = useWorkspaceStore((s) => s.anovaError);
  const anovaOptions = useWorkspaceStore((s) => s.anovaOptions);
  const toggleAnovaOption = useWorkspaceStore((s) => s.toggleAnovaOption);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  const isActive = (id: string, label?: string): "true" | undefined =>
    activeTarget?.id === id && (label === undefined || activeTarget.label === label) ? "true" : undefined;

  const sectionLabel = t("aov.resSection");

  if (error) {
    return <AnalysisErrorAlert section={sectionLabel} title={t("aov.errTitle")} message={error} />;
  }

  if (!result) {
    return (
      <AnalysisEmptyState section={sectionLabel} message={isRunning ? t("aov.running") : t("aov.empty")} />
    );
  }

  const { analysis, anova_rows, assumptions, descriptives, diagnostics, post_hoc, notes } = result;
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
  const dscfRows = postHocByMethod("dscf");
  const hasKruskal = anova_rows.some((row) => row.test_key === "kruskal");
  const hasEffectSize = anova_rows.some((row) => row.eta_sq !== null);
  const hasEpsilonSq = hasKruskal && anova_rows.some((row) => row.epsilon_sq !== null && row.epsilon_sq !== undefined);
  const levene = assumptions.levene;
  const shapiro = assumptions.shapiro_wilk;
  const showSummaryAlert =
    diagnostics.equal_variance_violated === true || diagnostics.normality_violated === true;
  const normalityViolated = diagnostics.normality_violated === true;

  const tableParent = t("aov.tableParent");
  const descParent = t("aov.descParent");
  const assumpParent = t("aov.assumpParent");
  const posthocParent = t("aov.posthocParent");
  const etaLabel = t("aov.etaLabel");
  const omegaLabel = t("aov.omegaLabel");
  const epsilonLabel = t("aov.epsilonLabel");
  const hLabel = t("aov.hLabel");
  const kruskalDfLabel = t("aov.kruskalDfLabel");
  const kruskalPLabel = t("aov.kruskalPLabel");
  const shapiroViolLabel = t("aov.shapiroViolLabel");
  const leveneLabel = t("aov.leveneLabel");
  const shapiroLabel = t("aov.shapiroColLabel");

  return (
    <article data-testid="anova-results" data-explain-section={sectionLabel} className="space-y-8">
      <AnalysisHeader
        title={t("aov.title")}
        syntaxOpen={isSyntaxOpen}
        onToggleSyntax={() => setIsSyntaxOpen((prev) => !prev)}
        subtitle={
          <>
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {dependentDisplay}
            </span>{" "}
            {t("ws.by")}{" "}
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {groupingDisplay}
            </span>{" "}
            · {t("ws.rowsUsed", { used: analysis.n_used, total: analysis.n_total })}
            {analysis.n_missing > 0 ? t("ws.missingParen", { count: analysis.n_missing }) : ""}
          </>
        }
      />

      {isSyntaxOpen && <SyntaxDrawer code={result.python_syntax} />}

      {showSummaryAlert &&
        (normalityViolated ? (
          <div
            role="status"
            data-explain-id="anova.assumptions.shapiro.badge"
            data-explain-kind="diagnostic_badge"
            data-explain-label={shapiroViolLabel}
            data-explain-parent={assumpParent}
            data-explain-value={String(diagnostics.shapiro_p_min ?? "")}
            data-explain-active={isActive("anova.assumptions.shapiro.badge", shapiroViolLabel)}
            style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle style={{ color: "var(--warn-border)" }} className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{t("aov.shapiroWarn")}</p>
            </div>
            {!anovaOptions.kruskal && !analysis.options.kruskal && (
              <button
                type="button"
                data-testid="enable-kruskal-wallis-button"
                data-explain-id="anova.option.kruskal"
                data-explain-kind="option_control"
                data-explain-label={t("aov.kruskalOpt")}
                data-explain-parent={assumpParent}
                data-explain-value={String(anovaOptions.kruskal)}
                data-explain-active={isActive("anova.option.kruskal", t("aov.kruskalOpt"))}
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !useWorkspaceStore.getState().anovaOptions.kruskal) {
                    toggleAnovaOption("kruskal");
                  }
                }}
                style={{ backgroundColor: "var(--accent-indigo)", color: "var(--accent-fg)" }}
                className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition hover:opacity-90"
              >
                {t("aov.enableKruskal")}
              </button>
            )}
          </div>
        ) : (
          <div
            role="status"
            style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
            className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
          >
            <AlertTriangle style={{ color: "var(--warn-border)" }} className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              {diagnostics.equal_variance_violated === true && diagnostics.recommended_test === "welch"
                ? t("aov.welchWarn")
                : t("aov.genericWarn")}
            </p>
          </div>
        ))}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">{t("aov.summaryTitle")}</h3>
        <div className="overflow-x-auto">
          <table className="apa-table" data-testid="anova-table">
            <thead>
              <tr>
                <th>{t("ws.test")}</th>
                <th>{hasKruskal ? "F / H" : "F"}</th>
                <th>{hasKruskal ? "df1 / df" : "df1"}</th>
                <th>df2</th>
                <th>p</th>
                {hasEffectSize && <th>η²</th>}
                {hasEffectSize && <th>ω²</th>}
                {hasEpsilonSq && <th>ε²</th>}
              </tr>
            </thead>
            <tbody>
              {anova_rows.map((row: AnovaTestRow) => {
                const isKruskal = row.test_key === "kruskal";
                const prefix = `anova.results.${row.test_key}`;
                const isRecKruskal =
                  isKruskal &&
                  diagnostics.recommended_test === "kruskal" &&
                  diagnostics.normality_violated === true;
                const fLabel = t("aov.fLabel", { name: row.test_name });
                const pLabel = isKruskal
                  ? kruskalPLabel
                  : t("aov.pLabel", { name: row.test_name });
                const df1Label = isKruskal
                  ? kruskalDfLabel
                  : t("aov.df1Label", { name: row.test_name });
                const df2Label = t("aov.df2Label", { name: row.test_name });
                const statId = isKruskal ? "anova.results.kruskal.h" : `${prefix}.f`;
                const statLabel = isKruskal ? hLabel : fLabel;
                const statValue = isKruskal ? row.h : row.f;
                const df1Id = isKruskal ? "anova.results.kruskal.df" : `${prefix}.df1`;
                const df1Value = isKruskal ? row.df : row.df1;
                const pId = isKruskal ? "anova.results.kruskal.p" : `${prefix}.p`;
                const df2Id =
                  row.test_key === "welch" ? "anova.results.welch.df2" : `${prefix}.df2`;
                return (
                  <tr
                    key={row.test_key}
                    style={isRecKruskal ? { backgroundColor: "var(--warn-bg)" } : undefined}
                  >
                    <td>
                      <span className="inline-flex items-center gap-1.5">
                        <span>{row.test_name}</span>
                        {isRecKruskal && (
                          <span
                            style={{
                              backgroundColor: "var(--accent-soft)",
                              color: "var(--accent-soft-ink)",
                            }}
                            className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                          >
                            {t("ind.recommended")}
                          </span>
                        )}
                      </span>
                    </td>
                    <td {...explainCellProps(statId, statLabel, tableParent, statValue, isActive(statId, statLabel))}>
                      {statValue !== null && statValue !== undefined ? formatNum(statValue, 3) : "—"}
                    </td>
                    <td {...explainCellProps(df1Id, df1Label, tableParent, df1Value, isActive(df1Id, df1Label))}>
                      {df1Value !== null && df1Value !== undefined ? formatNum(df1Value, 0) : "—"}
                    </td>
                    {isKruskal ? (
                      <td>—</td>
                    ) : (
                      <td {...explainCellProps(df2Id, df2Label, tableParent, row.df2, isActive(df2Id, df2Label))}>
                        {row.df2 !== null && row.df2 !== undefined
                          ? formatNum(row.df2, row.test_key === "welch" ? 2 : 0)
                          : "—"}
                      </td>
                    )}
                    <td
                      {...explainCellProps(pId, pLabel, tableParent, row.p_value, isActive(pId, pLabel))}
                      style={row.p_value < 0.05 ? { color: "var(--ok-ink)" } : undefined}
                      className={row.p_value < 0.05 ? "font-semibold" : undefined}
                    >
                      {formatPValue(row.p_value)}
                    </td>
                    {hasEffectSize &&
                      (isKruskal ? (
                        <td>—</td>
                      ) : (
                        <td {...explainCellProps("anova.results.eta_sq", etaLabel, tableParent, row.eta_sq, isActive("anova.results.eta_sq", etaLabel))}>
                          {row.eta_sq !== null && row.eta_sq !== undefined
                            ? formatNum(row.eta_sq, 3)
                            : "—"}
                        </td>
                      ))}
                    {hasEffectSize &&
                      (isKruskal ? (
                        <td>—</td>
                      ) : (
                        <td {...explainCellProps("anova.results.omega_sq", omegaLabel, tableParent, row.omega_sq, isActive("anova.results.omega_sq", omegaLabel))}>
                          {row.omega_sq !== null && row.omega_sq !== undefined
                            ? formatNum(row.omega_sq, 3)
                            : "—"}
                        </td>
                      ))}
                    {hasEpsilonSq &&
                      (isKruskal ? (
                        <td {...explainCellProps("anova.results.kruskal.epsilon_sq", epsilonLabel, tableParent, row.epsilon_sq, isActive("anova.results.kruskal.epsilon_sq", epsilonLabel))}>
                          {row.epsilon_sq !== null && row.epsilon_sq !== undefined
                            ? formatNum(row.epsilon_sq, 3)
                            : "—"}
                        </td>
                      ) : (
                        <td>—</td>
                      ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          {t("aov.summaryNote")}
        </p>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">{t("ws.groupDescriptives")}</h3>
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
                const scope = `${dependentDisplay} (${name})`;
                const meanLabel = t("ws.statOf", { title: "Mean", scope });
                const sdLabel = t("ws.statOf", { title: "SD", scope });
                const nLabel = t("ws.statOf", { title: "N", scope });
                return (
                  <tr key={desc.name}>
                    <td>{name}</td>
                    <td {...explainCellProps("anova.descriptives.n", nLabel, descParent, desc.n, isActive("anova.descriptives.n", nLabel), analysis.dependent_var)}>
                      {desc.n}
                    </td>
                    <td {...explainCellProps("anova.descriptives.mean", meanLabel, descParent, desc.mean, isActive("anova.descriptives.mean", meanLabel), analysis.dependent_var)}>
                      {formatNum(desc.mean, 2)}
                    </td>
                    <td {...explainCellProps("anova.descriptives.sd", sdLabel, descParent, desc.sd, isActive("anova.descriptives.sd", sdLabel), analysis.dependent_var)}>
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
        <section style={{ borderColor: "var(--divider-workspace)" }} className="space-y-5 border-t pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t("ws.assumptions")}</h3>
            {diagnostics.equal_variance_violated === true ? (
              <span
                style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              >
                <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3 w-3" />
                {t("aov.spreadBad")}
              </span>
            ) : diagnostics.equal_variance_violated === false ? (
              <span
                style={{ backgroundColor: "var(--ok-bg)", borderColor: "var(--ok-border)", color: "var(--ok-ink)" }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
              >
                <CheckCircle2 style={{ color: "var(--ok-border)" }} className="h-3 w-3" />
                {t("aov.spreadOk")}
              </span>
            ) : null}
          </div>

          {levene && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold">{t("aov.leveneTitle")}</h4>
              <div className="overflow-x-auto">
                <table className="apa-table" data-testid="anova-levene-table">
                  <thead>
                    <tr>
                      <th>{t("ws.test")}</th>
                      <th>F</th>
                      <th>df1</th>
                      <th>df2</th>
                      <th>p</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{t("aov.leveneRow")}</td>
                      <td>{formatNum(levene.statistic, 3)}</td>
                      <td>{formatNum(levene.df1, 0)}</td>
                      <td>{formatNum(levene.df2, 0)}</td>
                      <td
                        {...explainCellProps(
                          "anova.assumptions.levene",
                          leveneLabel,
                          assumpParent,
                          levene.p_value,
                          isActive("anova.assumptions.levene", leveneLabel),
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
              <h4 className="text-xs font-semibold">{t("ws.shapiroShort")}</h4>
              <div className="overflow-x-auto">
                <table className="apa-table" data-testid="anova-shapiro-table">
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
                      <td>{t("aov.residuals")}</td>
                      <td>{analysis.n_used}</td>
                      <td>{formatNum(shapiro.residuals_statistic, 3)}</td>
                      <td
                        {...explainCellProps(
                          "anova.assumptions.shapiro",
                          shapiroLabel,
                          assumpParent,
                          shapiro.residuals_p_value,
                          isActive("anova.assumptions.shapiro", shapiroLabel),
                        )}
                        style={shapiro.residuals_violated ? { color: "var(--warn-ink)" } : undefined}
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
                          {...explainCellProps(
                            "anova.assumptions.shapiro.group",
                            t("aov.shapiroGrpLabel", { group: groupDisplay(group.group) }),
                            assumpParent,
                            group.p_value,
                          )}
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
                {t("aov.shapiroNote")}
              </p>
            </div>
          )}
        </section>
      )}

      {(tukeyRows.length > 0 || gamesHowellRows.length > 0 || dscfRows.length > 0) && (
        <section style={{ borderColor: "var(--divider-workspace)" }} className="space-y-5 border-t pt-6">
          <h3 className="text-sm font-semibold">{t("aov.posthocTitle")}</h3>
          {(
            [
              ["tukey", tukeyRows],
              ["games_howell", gamesHowellRows],
              ["dscf", dscfRows],
            ] as const
          ).map(
            ([method, rows]) =>
              rows.length > 0 && (
                <div key={method} className="space-y-2">
                  <h4 className="text-xs font-semibold">{methodTitle(method)}</h4>
                  <div className="overflow-x-auto">
                    {method === "dscf" ? (
                      <table className="apa-table" data-testid="anova-posthoc-dscf-table">
                        <thead>
                          <tr>
                            <th>{t("aov.comparison")}</th>
                            <th>W</th>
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
                                <td>
                                  {row.w !== null && row.w !== undefined
                                    ? formatNum(row.w, 3)
                                    : "—"}
                                </td>
                                <td
                                  {...explainCellProps(
                                    explainId,
                                    label,
                                    posthocParent,
                                    row.p_value,
                                    isActive(explainId, label),
                                  )}
                                  style={row.p_value < 0.05 ? { color: "var(--ok-ink)" } : undefined}
                                  className={row.p_value < 0.05 ? "font-semibold" : undefined}
                                >
                                  {formatPValue(row.p_value)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : (
                      <table className="apa-table" data-testid={`anova-posthoc-${method}-table`}>
                        <thead>
                          <tr>
                            <th>{t("aov.comparison")}</th>
                            <th>{t("aov.meanDiff")}</th>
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
                                <td>
                                  {row.mean_diff !== null && row.mean_diff !== undefined
                                    ? formatNum(row.mean_diff, 2)
                                    : "—"}
                                </td>
                                <td>
                                  {row.se !== null && row.se !== undefined
                                    ? formatNum(row.se, 3)
                                    : "—"}
                                </td>
                                <td>
                                  {row.t !== null && row.t !== undefined
                                    ? formatNum(row.t, 3)
                                    : "—"}
                                </td>
                                <td>
                                  {row.df !== null && row.df !== undefined
                                    ? formatNum(row.df, 2)
                                    : "—"}
                                </td>
                                <td
                                  {...explainCellProps(
                                    explainId,
                                    label,
                                    posthocParent,
                                    row.p_value,
                                    isActive(explainId, label),
                                  )}
                                  style={row.p_value < 0.05 ? { color: "var(--ok-ink)" } : undefined}
                                  className={row.p_value < 0.05 ? "font-semibold" : undefined}
                                >
                                  {formatPValue(row.p_value)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              ),
          )}
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            {t("aov.posthocNote")}
          </p>
        </section>
      )}

      <AnalysisNotes notes={notes} />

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
