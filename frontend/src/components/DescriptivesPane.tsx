import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { type TranslationKey, useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  formatGroupDisplay,
  formatVariableDisplay,
  lookupValueLabel,
  type ColumnInfo,
  type DescriptivesOptions,
  type DescriptivesRow,
} from "../types/api";
import { AnalysisEmptyState, AnalysisErrorAlert, AnalysisHeader } from "./AnalysisChrome";
import { BoxplotSVG } from "./BoxplotSVG";
import { formatNum, formatPValue } from "./ResultsPane";
import { SyntaxDrawer } from "./SyntaxDrawer";

interface StatColumn {
  explainKey: string;
  header: string;
  titleKey?: TranslationKey;
  option: keyof DescriptivesOptions | null;
  digits: number;
  read: (row: DescriptivesRow) => number | null;
}

const STAT_COLUMNS: StatColumn[] = [
  { explainKey: "n", header: "N", option: null, digits: 0, read: (r) => r.n },
  { explainKey: "missing", header: "Missing", option: null, digits: 0, read: (r) => r.missing },
  { explainKey: "mean", header: "Mean", option: "mean", digits: 2, read: (r) => r.mean },
  { explainKey: "median", header: "Median", option: "median", digits: 2, read: (r) => r.median },
  { explainKey: "sd", header: "SD", option: "sd", digits: 2, read: (r) => r.sd },
  { explainKey: "se", header: "SE", option: "se", digits: 2, read: (r) => r.se },
  { explainKey: "min", header: "Min", titleKey: "desc.min", option: "minimum", digits: 2, read: (r) => r.minimum },
  { explainKey: "max", header: "Max", titleKey: "desc.max", option: "maximum", digits: 2, read: (r) => r.maximum },
  { explainKey: "q1", header: "Q1", titleKey: "desc.colFirstQ", option: "quartiles", digits: 2, read: (r) => r.q1 },
  { explainKey: "q3", header: "Q3", titleKey: "desc.colThirdQ", option: "quartiles", digits: 2, read: (r) => r.q3 },
  { explainKey: "iqr", header: "IQR", option: "iqr", digits: 2, read: (r) => r.iqr },
];

function rowScope(row: DescriptivesRow, columns: ColumnInfo[], splitCol?: ColumnInfo): string {
  const varName = formatVariableDisplay(row.variable, columns);
  return row.group === null ? varName : `${varName} (${formatGroupDisplay(row.group, splitCol)})`;
}

export function DescriptivesPane() {
  const { t } = useT();
  const result = useWorkspaceStore((s) => s.descriptivesResult);
  const columns = useWorkspaceStore((s) => s.columns);
  const isDescribing = useWorkspaceStore((s) => s.isDescribing);
  const descriptivesError = useWorkspaceStore((s) => s.descriptivesError);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);

  const isActive = (id: string, label?: string): "true" | undefined =>
    activeTarget?.id === id && (label === undefined || activeTarget.label === label) ? "true" : undefined;

  const sectionLabel = t("desc.resSection");

  if (descriptivesError) {
    return (
      <AnalysisErrorAlert section={sectionLabel} title={t("desc.errTitle")} message={descriptivesError} />
    );
  }

  if (!result) {
    return (
      <AnalysisEmptyState
        section={sectionLabel}
        message={isDescribing ? t("desc.running") : t("desc.empty")}
      />
    );
  }

  const { analysis, rows, boxplots, python_syntax } = result;
  const colByName = new Map(columns.map((col) => [col.name, col]));
  const splitCol = analysis.split_by ? colByName.get(analysis.split_by) : undefined;
  const hasSplit = analysis.split_by !== null;
  const visibleColumns = STAT_COLUMNS.filter((col) => col.option === null || analysis.options[col.option]);
  const anyNormalityTested = rows.some((row) => row.shapiro_p !== null);
  const anyNormalityViolation = rows.some((row) => row.shapiro_violated === true);
  const tableParent = t("desc.tableParent");
  const shapiroParent = t("ws.shapiroParent");

  return (
    <article data-testid="descriptives-results" data-explain-section={sectionLabel} className="space-y-8">
      <AnalysisHeader
        title={t("ws.descriptives")}
        syntaxOpen={isSyntaxOpen}
        onToggleSyntax={() => setIsSyntaxOpen((prev) => !prev)}
        subtitle={
          <>
            {t("ws.variables")}:{" "}
            <span style={{ color: "var(--ink-primary)" }} className="font-medium">
              {analysis.variables.map((v) => formatVariableDisplay(v, columns)).join(", ")}
            </span>
            {hasSplit && (
              <>
                {t("desc.splitClause")}
                <span style={{ color: "var(--ink-primary)" }} className="font-medium">
                  {formatVariableDisplay(analysis.split_by!, columns)}
                </span>
              </>
            )}{" "}
            · {analysis.n_total} {t("topbar.rows")}
            {analysis.n_ungrouped > 0 ? t("desc.ungrouped", { count: analysis.n_ungrouped }) : ""}
          </>
        }
      />

      {isSyntaxOpen && <SyntaxDrawer code={python_syntax} />}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">{t("desc.tableTitle")}</h3>
        <div className="overflow-x-auto">
          <table className="apa-table" data-testid="descriptives-table">
            <thead>
              <tr>
                <th>{t("ws.variable")}</th>
                {hasSplit && <th>{formatVariableDisplay(analysis.split_by!, columns)}</th>}
                {visibleColumns.map((col) => {
                  const id = `descriptives.stat.${col.explainKey}`;
                  const titleText = col.titleKey ? t(col.titleKey) : col.header;
                  const label = t("ws.statCol", { title: titleText });
                  return (
                    <th
                      key={col.explainKey}
                      data-explain-id={id}
                      data-explain-kind="table_cell"
                      data-explain-label={label}
                      data-explain-parent={tableParent}
                      data-explain-active={isActive(id, label)}
                    >
                      {col.header}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const varCol = colByName.get(row.variable);
                const scope = rowScope(row, columns, splitCol);
                const groupMappedLabel = row.group
                  ? lookupValueLabel(row.group, splitCol?.value_labels, splitCol?.kind === "numeric")
                  : null;
                return (
                  <tr key={`${row.variable}::${row.group ?? ""}`}>
                    <td title={varCol?.label ? `${row.variable}: ${varCol.label}` : undefined}>
                      {formatVariableDisplay(row.variable, columns)}
                    </td>
                    {hasSplit && (
                      <td title={row.group && groupMappedLabel ? `${row.group}: ${groupMappedLabel}` : undefined}>
                        {row.group === null ? null : formatGroupDisplay(row.group, splitCol)}
                      </td>
                    )}
                    {visibleColumns.map((col) => {
                      const id = `descriptives.stat.${col.explainKey}`;
                      const titleText = col.titleKey ? t(col.titleKey) : col.header;
                      const label = t("ws.statOf", { title: titleText, scope });
                      const value = col.read(row);
                      const explainValue =
                        value !== null && (col.explainKey === "n" || col.explainKey === "missing" || row.n >= 2)
                          ? String(value)
                          : undefined;
                      return (
                        <td
                          key={col.explainKey}
                          data-explain-id={id}
                          data-explain-kind="table_cell"
                          data-explain-label={label}
                          data-explain-parent={tableParent}
                          data-explain-variable={row.variable}
                          data-explain-value={explainValue}
                          data-explain-active={isActive(id, label)}
                        >
                          {value === null ? "—" : formatNum(value, col.digits)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          {t("desc.note")}
        </p>
      </section>

      {analysis.options.shapiro_wilk && (
        <section style={{ borderColor: "var(--divider-workspace)" }} className="space-y-3 border-t pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t("ws.shapiroTitle")}</h3>
            {anyNormalityViolation ? (
              <span
                style={{ backgroundColor: "var(--warn-bg)", borderColor: "var(--warn-border)", color: "var(--warn-ink)" }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              >
                <AlertTriangle style={{ color: "var(--warn-border)" }} className="h-3 w-3" />
                {t("ws.normalityBad")}
              </span>
            ) : anyNormalityTested ? (
              <span
                style={{ backgroundColor: "var(--ok-bg)", borderColor: "var(--ok-border)", color: "var(--ok-ink)" }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
              >
                <CheckCircle2 style={{ color: "var(--ok-border)" }} className="h-3 w-3" />
                {t("ws.normalityOk")}
              </span>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="apa-table" data-testid="descriptives-shapiro-table">
              <thead>
                <tr>
                  <th>{t("ws.variable")}</th>
                  {hasSplit && <th>{formatVariableDisplay(analysis.split_by!, columns)}</th>}
                  <th>N</th>
                  <th>W</th>
                  <th>p</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const scope = rowScope(row, columns, splitCol);
                  const wLabel = t("desc.shapiroW", { scope });
                  const pLabel = t("desc.shapiroP", { scope });
                  const varCol = colByName.get(row.variable);
                  const groupMappedLabel = row.group
                    ? lookupValueLabel(row.group, splitCol?.value_labels, splitCol?.kind === "numeric")
                    : null;
                  return (
                    <tr key={`sw::${row.variable}::${row.group ?? ""}`}>
                      <td title={varCol?.label ? `${row.variable}: ${varCol.label}` : undefined}>
                        {formatVariableDisplay(row.variable, columns)}
                      </td>
                      {hasSplit && (
                        <td title={row.group && groupMappedLabel ? `${row.group}: ${groupMappedLabel}` : undefined}>
                          {row.group === null ? null : formatGroupDisplay(row.group, splitCol)}
                        </td>
                      )}
                      <td>{row.n}</td>
                      <td
                        data-explain-id="descriptives.shapiro.w"
                        data-explain-kind="table_cell"
                        data-explain-label={wLabel}
                        data-explain-parent={shapiroParent}
                        data-explain-variable={row.variable}
                        data-explain-value={row.shapiro_w !== null ? String(row.shapiro_w) : undefined}
                        data-explain-active={isActive("descriptives.shapiro.w", wLabel)}
                      >
                        {row.shapiro_w === null ? "—" : formatNum(row.shapiro_w, 3)}
                      </td>
                      <td
                        data-explain-id="descriptives.shapiro.p"
                        data-explain-kind="table_cell"
                        data-explain-label={pLabel}
                        data-explain-parent={shapiroParent}
                        data-explain-variable={row.variable}
                        data-explain-value={row.shapiro_p !== null ? String(row.shapiro_p) : undefined}
                        data-explain-active={isActive("descriptives.shapiro.p", pLabel)}
                        style={row.shapiro_violated ? { color: "var(--warn-ink)" } : undefined}
                        className={row.shapiro_violated ? "font-semibold" : undefined}
                      >
                        {row.shapiro_p === null ? "—" : formatPValue(row.shapiro_p)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            {t("desc.shapiroNote")}
          </p>
        </section>
      )}

      {analysis.options.boxplot &&
        boxplots?.map((plot) =>
          plot.groups.length > 0 ? (
            <BoxplotSVG
              key={plot.variable}
              groups={plot.groups}
              descriptives={rows
                .filter((row) => row.variable === plot.variable)
                .map((row) => ({ name: row.group ?? "All", sd: row.sd ?? 0 }))}
              dependentVar={plot.variable}
              groupingVar={analysis.split_by}
              dependentLabel={colByName.get(plot.variable)?.label ?? undefined}
              groupingLabel={splitCol?.label ?? undefined}
              groupLabels={splitCol?.value_labels}
              groupingIsNumeric={splitCol?.kind === "numeric"}
              varianceViolated={false}
              explainPrefix="descriptives"
            />
          ) : null,
        )}
    </article>
  );
}
