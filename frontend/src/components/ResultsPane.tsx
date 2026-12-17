import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { formatGroupDisplay, formatVariableDisplay, lookupValueLabel } from "../types/api";
import { AnalysisEmptyState, AnalysisErrorAlert, AnalysisHeader } from "./AnalysisChrome";
import { BoxplotSVG } from "./BoxplotSVG";
import { SyntaxDrawer } from "./SyntaxDrawer";

export function formatPValue(p: number): string {
  return p < 0.001 ? "< .001" : p.toFixed(3);
}

export function formatNum(value: number, digits = 3): string {
  return value.toFixed(digits);
}

function cellEx(
  id: string | undefined,
  label: string,
  value: string,
  activeId: string | null,
  parent: string,
) {
  if (!id) return {};
  return {
    "data-explain-kind": "table_cell" as const,
    "data-explain-label": label,
    "data-explain-parent": parent,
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
  const { t } = useT();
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

  const sectionLabel = t("ind.resSection");

  if (analyzeError) {
    return (
      <AnalysisErrorAlert
        section={sectionLabel}
        title={t("ind.errTitle")}
        message={analyzeError}
      />
    );
  }

  if (!result) {
    return (
      <AnalysisEmptyState
        section={sectionLabel}
        accentVar="var(--accent-indigo)"
        message={isAnalyzing ? t("ind.running") : t("ind.empty")}
      />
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
  const tableParent = t("ind.tableParent");
  const headerParent = t("ind.headerParent");
  const shapiroParent = t("ws.shapiroParent");
  const leveneParent = t("ind.leveneParent");
  const pooledLabel = t("ind.shapiroP", { scope: t("ind.pooled") });

  return (
    <article data-explain-section={sectionLabel} className="space-y-8">
      <AnalysisHeader
        title={t("ind.title")}
        accentVar="var(--accent-indigo)"
        syntaxOpen={isSyntaxOpen}
        onToggleSyntax={() => setIsSyntaxOpen((prev) => !prev)}
        subtitle={
          <>
            {t("ind.outcome")}{" "}
            <span
              style={{ color: "var(--ink-primary)" }}
              className="font-medium"
              title={depCol?.label ? `${analysis.dependent_var}: ${depCol.label}` : undefined}
            >
              {formatVariableDisplay(analysis.dependent_var, columns)}
            </span>{" "}
            {t("ws.by")}{" "}
            <span
              style={{ color: "var(--ink-primary)" }}
              className="font-medium"
              title={grpCol?.label ? `${analysis.grouping_var}: ${grpCol.label}` : undefined}
            >
              {formatVariableDisplay(analysis.grouping_var, columns)}
            </span>{" "}
            · N = <span className="tabular-nums">{analysis.n_used}</span>
            {analysis.n_missing > 0 ? t("ind.missingDropped", { count: analysis.n_missing }) : ""}
          </>
        }
        actions={
          <>
            {varianceViolated && (
              <div
                role="status"
                data-explain-id="ttest.assumptions.levene.badge"
                data-explain-kind="diagnostic_badge"
                data-explain-label={t("ind.leveneViolLabel")}
                data-explain-parent={headerParent}
                data-explain-value={String(diagnostics.levene_p ?? "")}
                data-explain-active={activeExplainId === "ttest.assumptions.levene.badge" ? "true" : undefined}
                style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
              >
                <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3.5 w-3.5" />
                <span>{t("ind.leveneBadge", { p: formatPValue(diagnostics.levene_p ?? 0) })}</span>
              </div>
            )}
            {normalityViolated && (
              <div
                role="status"
                data-explain-id="ttest.assumptions.shapiro.badge"
                data-explain-kind="diagnostic_badge"
                data-explain-label={t("ind.shapiroViolLabel")}
                data-explain-parent={headerParent}
                data-explain-value={String(diagnostics.shapiro_p_min ?? "")}
                data-explain-active={activeExplainId === "ttest.assumptions.shapiro.badge" ? "true" : undefined}
                style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
                className="inline-flex flex-wrap items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
              >
                <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3.5 w-3.5" />
                <span>{t("ind.shapiroBadge", { p: formatPValue(diagnostics.shapiro_p_min ?? 0) })}</span>
                {!options.mann_whitney && (
                  <button
                    type="button"
                    data-testid="enable-mann-whitney-button"
                    data-explain-id="ttest.option.mann_whitney"
                    data-explain-kind="option_control"
                    data-explain-label={t("ind.enableMw")}
                    data-explain-parent={headerParent}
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
                    {t("ind.enableMw")}
                  </button>
                )}
              </div>
            )}
          </>
        }
      />

      {isSyntaxOpen && <SyntaxDrawer code={python_syntax} />}

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">{t("ind.title")}</h3>
          {contrastLabel && (
            <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
              {hasMannWhitney
                ? t("ind.diffBoth", { contrast: contrastLabel })
                : t("ind.diffMean", { contrast: contrastLabel })}
            </p>
          )}
        </div>

        {ttest_rows.length === 0 ? (
          <p style={{ color: "var(--ink-muted)" }} className="py-2 text-xs italic">
            {t("ind.noTests")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="apa-table">
              <thead>
                <tr>
                  <th>{t("ws.test")}</th>
                  <th>{hasMannWhitney ? (hasParametric ? t("ind.statBoth") : t("ind.statU")) : t("ind.statT")}</th>
                  <th>df</th>
                  <th>p</th>
                  <th>{hasMannWhitney ? (hasParametric ? t("ind.diffCol") : t("ind.hlCol")) : t("ind.meanDiffCol")}</th>
                  <th>{t("ind.seDiffCol")}</th>
                  <th>95% CI</th>
                  {showCohensD && (
                    <th>{hasMannWhitney ? (hasParametric ? t("ws.effectSize") : t("ind.rankBisCol")) : t("ind.cohensDCol")}</th>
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
                              {t("ind.recommended")}
                            </span>
                          )}
                        </span>
                      </td>
                      <td data-explain-id={statId} {...cellEx(statId, t("ws.statLabel", { name: row.test_name }), String(row.statistic), activeExplainId, tableParent)}>
                        {formatNum(row.statistic, isMw ? 1 : 3)}
                      </td>
                      <td data-explain-id={dfId} {...cellEx(dfId, t("ws.dfLabel", { name: row.test_name }), String(row.df ?? ""), activeExplainId, tableParent)}>
                        {row.df !== null ? formatNum(row.df, row.test_key === "student" ? 0 : 2) : "—"}
                      </td>
                      <td data-explain-id={pId} {...cellEx(pId, t("ws.pLabel", { name: row.test_name }), String(row.p_value), activeExplainId, tableParent)} className={row.p_value < 0.05 ? "font-semibold" : undefined}>
                        {formatPValue(row.p_value)}
                      </td>
                      <td data-explain-id={diffId} {...cellEx(diffId, t("ind.hlLabel"), String(row.mean_diff), activeExplainId, tableParent)}>
                        {formatNum(row.mean_diff, 3)}
                      </td>
                      <td>{row.se_diff !== null ? formatNum(row.se_diff, 3) : "—"}</td>
                      <td data-explain-id={ciId} {...cellEx(ciId, t("ind.mwCiLabel"), ciText ?? "", activeExplainId, tableParent)}>
                        {ciText ?? "—"}
                      </td>
                      {showCohensD && (
                        <td
                          data-explain-id={effectId}
                          {...cellEx(effectId, isMw ? t("ind.mwRLabel") : t("ind.cohensDLabel", { name: row.test_name }), effectVal !== null ? String(effectVal) : "", activeExplainId, tableParent)}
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
            {t("ind.mwNote", { small: hasSmallMwCi ? t("ind.mwSmallCi") : "" })}
          </p>
        )}
      </section>

      {(assumptions.levene !== null || assumptions.shapiro_wilk !== null) && (
        <section style={{ borderColor: "var(--divider-workspace)" }} className="space-y-5 border-t pt-6">
          <h3 className="text-sm font-semibold">{t("ws.assumptions")}</h3>

          {assumptions.levene !== null && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 style={{ color: "var(--ink-secondary)" }} className="text-xs font-semibold">
                  {t("ind.leveneTitle")}
                </h4>
                <AssumptionStatusBadge
                  explainId="ttest.assumptions.levene.badge"
                  label={assumptions.levene.violated ? t("ind.leveneViolLabel") : t("ind.leveneOkLabel")}
                  value={assumptions.levene.p_value}
                  parent={leveneParent}
                  violated={assumptions.levene.violated}
                  activeId={activeExplainId}
                  text={assumptions.levene.violated ? t("ind.leveneWarn") : t("ind.leveneOk")}
                />
              </div>

              <div className="overflow-x-auto">
                <table className="apa-table">
                  <thead>
                    <tr>
                      <th>{t("ws.variable")}</th>
                      <th>F</th>
                      <th>df1</th>
                      <th>df2</th>
                      <th>p</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td title={depCol?.label ? `${analysis.dependent_var}: ${depCol.label}` : undefined}>
                        {formatVariableDisplay(analysis.dependent_var, columns)}
                      </td>
                      <td>{formatNum(assumptions.levene.statistic, 3)}</td>
                      <td>{assumptions.levene.df1}</td>
                      <td>{assumptions.levene.df2}</td>
                      <td
                        data-explain-id="ttest.assumptions.levene.p"
                        data-explain-kind="table_cell"
                        data-explain-label={t("ind.leveneP")}
                        data-explain-parent={leveneParent}
                        data-explain-value={String(assumptions.levene.p_value)}
                        data-explain-active={activeExplainId === "ttest.assumptions.levene.p" ? "true" : undefined}
                        style={assumptions.levene.violated ? { color: "var(--warn-ink)" } : undefined}
                        className={assumptions.levene.violated ? "font-semibold" : undefined}
                      >
                        {formatPValue(assumptions.levene.p_value)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
                {t("ind.leveneNote")}
              </p>
            </div>
          )}

          {assumptions.shapiro_wilk !== null && (
            <div className="space-y-2 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 style={{ color: "var(--ink-secondary)" }} className="text-xs font-semibold">
                  {t("ws.shapiroTitle")}
                </h4>
                <AssumptionStatusBadge
                  explainId="ttest.assumptions.shapiro.badge"
                  label={assumptions.shapiro_wilk.violated ? t("ind.shapiroDepLabel") : t("ind.shapiroOkLabel")}
                  value={assumptions.shapiro_wilk.p_min}
                  parent={shapiroParent}
                  violated={assumptions.shapiro_wilk.violated}
                  activeId={activeExplainId}
                  text={assumptions.shapiro_wilk.violated ? t("ws.normalityBad") : t("ws.normalityOk")}
                />
              </div>

              <div className="overflow-x-auto">
                <table className="apa-table">
                  <thead>
                    <tr>
                      <th>{t("ind.subset")}</th>
                      <th>N</th>
                      <th>W</th>
                      <th>p</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{t("ind.pooled")}</td>
                      <td>{analysis.n_used}</td>
                      <td>{formatNum(assumptions.shapiro_wilk.residuals_statistic, 3)}</td>
                      <td
                        data-explain-id="ttest.assumptions.shapiro.p"
                        data-explain-kind="table_cell"
                        data-explain-label={pooledLabel}
                        data-explain-parent={shapiroParent}
                        data-explain-value={String(assumptions.shapiro_wilk.residuals_p_value)}
                        data-explain-active={
                          activeExplainId === "ttest.assumptions.shapiro.p" &&
                          activeExplainLabel === pooledLabel
                            ? "true"
                            : undefined
                        }
                      >
                        {formatPValue(assumptions.shapiro_wilk.residuals_p_value)}
                      </td>
                    </tr>
                    {assumptions.shapiro_wilk.groups.map((grp) => {
                      const groupDisplay = formatGroupDisplay(grp.group, grpCol);
                      const grpLabel = t("ind.shapiroP", { scope: groupDisplay });
                      const mappedLabel = lookupValueLabel(grp.group, grpCol?.value_labels, grpCol?.kind === "numeric");
                      return (
                        <tr key={grp.group}>
                          <td title={mappedLabel ? `${grp.group}: ${mappedLabel}` : undefined}>
                            {t("ind.groupPrefix")} {groupDisplay}
                          </td>
                          <td>{grp.n}</td>
                          <td>{formatNum(grp.statistic, 3)}</td>
                          <td
                            data-explain-id="ttest.assumptions.shapiro.p"
                            data-explain-kind="table_cell"
                            data-explain-label={grpLabel}
                            data-explain-parent={shapiroParent}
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
                {t("ws.shapiroLowNote")}
              </p>
            </div>
          )}
        </section>
      )}

      <section style={{ borderColor: "var(--divider-workspace)" }} className="space-y-3 border-t pt-6">
        <h3 className="text-sm font-semibold">{t("ws.groupDescriptives")}</h3>
        <div className="overflow-x-auto">
          <table className="apa-table">
            <thead>
              <tr>
                <th>{t("ind.groupCol")}</th>
                <th>N</th>
                <th>Mean</th>
                <th>Median</th>
                <th>SD</th>
                <th>SE</th>
              </tr>
            </thead>
            <tbody>
              {descriptives.map((desc) => {
                const mappedLabel = lookupValueLabel(desc.name, grpCol?.value_labels, grpCol?.kind === "numeric");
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
