import { type TranslationKey, useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  isNumericOutcomeColumn,
  MAX_CORRELATION_VARIABLES,
  type CorrelationMatrixOptions,
} from "../types/api";
import { OptionCheckboxGroup, type OptionSpec } from "./OptionCheckboxGroup";

type CorrSpec = OptionSpec<keyof CorrelationMatrixOptions>;

const COEFFICIENT_CHECKBOXES: CorrSpec[] = [
  { key: "pearson", labelKey: "corr.pearson", hintKey: "corr.pearsonHint", explainId: "correlation.option.pearson" },
  { key: "spearman", labelKey: "corr.spearman", hintKey: "corr.spearmanHint", explainId: "correlation.option.spearman" },
  { key: "kendall", labelKey: "corr.kendall", hintKey: "corr.kendallHint", explainId: "correlation.option.kendall" },
];
const ADDITIONAL_CHECKBOXES: CorrSpec[] = [
  { key: "report_significance", labelKey: "corr.sig", hintKey: "corr.sigHint", explainId: "correlation.option.report_significance" },
  { key: "flag_significant", labelKey: "corr.flag", hintKey: "corr.flagHint", explainId: "correlation.option.flag_significant" },
  { key: "report_n", labelKey: "ws.n", hintKey: "corr.nHint", explainId: "correlation.option.report_n" },
  { key: "ci", labelKey: "corr.ci", hintKey: "corr.ciHint", explainId: "correlation.option.ci" },
];
const PLOT_CHECKBOXES: CorrSpec[] = [
  { key: "heatmap", labelKey: "corr.heatmap", hintKey: "corr.heatmapHint", explainId: "correlation.option.heatmap" },
];

export function CorrelationOptionsPanel() {
  const { t } = useT();
  const columns = useWorkspaceStore((s) => s.columns);
  const variables = useWorkspaceStore((s) => s.correlationVariables);
  const options = useWorkspaceStore((s) => s.correlationOptions);
  const toggleVariable = useWorkspaceStore((s) => s.toggleCorrelationVariable);
  const toggleOption = useWorkspaceStore((s) => s.toggleCorrelationOption);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);

  const numericColumns = columns.filter(isNumericOutcomeColumn);
  const atLimit = variables.length >= MAX_CORRELATION_VARIABLES;

  const renderGroup = (
    titleKey: TranslationKey,
    items: CorrSpec[],
    accentVar: "var(--accent-indigo)" | "var(--accent)",
  ) => (
    <OptionCheckboxGroup
      titleKey={titleKey}
      items={items}
      values={options}
      onToggle={toggleOption}
      accentVar={accentVar}
      explainParentKey="corr.optSection"
      activeExplainId={activeExplainId}
    />
  );

  return (
    <section
      data-testid="correlation-options"
      data-explain-section={t("corr.optSection")}
      data-card-accent="cerulean"
      style={{
        backgroundColor: "var(--bg-control-card)",
        borderColor: "var(--border-hairline)",
        borderLeftColor: "var(--accent)",
        color: "var(--ink-primary)",
      }}
      className="overflow-hidden rounded-xl border border-l-4 shadow-2xs"
    >
      <div
        style={{ borderColor: "var(--border-hairline)", backgroundColor: "var(--card-header-cerulean)" }}
        className="border-b px-4 py-3"
      >
        <h2 style={{ color: "var(--accent)" }} className="text-xs font-semibold tracking-wide uppercase">
          {t("corr.title")}
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          {t("corr.optSubtitle")}
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        <fieldset
          style={{ borderColor: "var(--border-hairline)", borderLeftColor: "var(--accent-indigo)", backgroundColor: "var(--bg-subtle)" }}
          className="space-y-2 rounded-lg border border-l-2 p-2.5"
        >
          <legend style={{ color: "var(--accent-indigo)" }} className="px-1 text-[11px] font-semibold tracking-wide uppercase">
            {t("corr.varsLegend", { selected: variables.length, total: numericColumns.length })}
          </legend>
          {atLimit && (
            <p style={{ color: "var(--warn-ink)" }} className="px-1 text-[11px]">
              {t("corr.maxSelected", { max: MAX_CORRELATION_VARIABLES })}
            </p>
          )}
          <div data-testid="correlation-variable-list" className="max-h-40 space-y-1 overflow-y-auto pr-1">
            {numericColumns.length === 0 ? (
              <p style={{ color: "var(--ink-muted)" }} className="text-xs italic">
                {t("ws.noNumeric")}
              </p>
            ) : (
              numericColumns.map((col) => {
                const checked = variables.includes(col.name);
                const disabled = !checked && atLimit;
                return (
                  <label
                    key={col.name}
                    title={col.label ?? undefined}
                    className={`flex items-center gap-2.5 rounded-lg px-2 py-1 text-xs ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleVariable(col.name)}
                      style={{ accentColor: "var(--accent)" }}
                      className="h-3.5 w-3.5 rounded"
                    />
                    <span style={{ color: "var(--ink-primary)" }} className="font-medium">
                      {col.name}
                      {col.label && (
                        <span style={{ color: "var(--ink-muted)" }} className="ml-1 font-normal">
                          ({col.label})
                        </span>
                      )}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </fieldset>

        {renderGroup("corr.coefGroup", COEFFICIENT_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("corr.addGroup", ADDITIONAL_CHECKBOXES, "var(--accent)")}
        {renderGroup("ws.plot", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
