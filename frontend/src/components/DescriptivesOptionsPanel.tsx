import { type TranslationKey, useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { isNumericOutcomeColumn, type DescriptivesOptions } from "../types/api";
import { OptionCheckboxGroup, type OptionSpec } from "./OptionCheckboxGroup";

type DescSpec = OptionSpec<keyof DescriptivesOptions>;

const STATISTIC_CHECKBOXES: DescSpec[] = [
  { key: "mean", labelKey: "ws.mean", hintKey: "desc.meanHint", explainId: "descriptives.option.mean", explainLabelKey: "desc.meanOpt" },
  { key: "median", labelKey: "ws.median", hintKey: "desc.medianHint", explainId: "descriptives.option.median", explainLabelKey: "desc.medianOpt" },
  { key: "sd", labelKey: "desc.sd", hintKey: "desc.sdHint", explainId: "descriptives.option.sd", explainLabelKey: "desc.sdOpt" },
  { key: "se", labelKey: "desc.se", hintKey: "desc.seHint", explainId: "descriptives.option.se", explainLabelKey: "desc.seOpt" },
  { key: "minimum", labelKey: "desc.min", hintKey: "desc.minHint", explainId: "descriptives.option.minimum", explainLabelKey: "desc.minOpt" },
  { key: "maximum", labelKey: "desc.max", hintKey: "desc.maxHint", explainId: "descriptives.option.maximum", explainLabelKey: "desc.maxOpt" },
  { key: "quartiles", labelKey: "desc.quartiles", hintKey: "desc.quartilesHint", explainId: "descriptives.option.quartiles", explainLabelKey: "desc.quartilesOpt" },
  { key: "iqr", labelKey: "desc.iqr", hintKey: "desc.iqrHint", explainId: "descriptives.option.iqr", explainLabelKey: "desc.iqrOpt" },
];
const ASSUMPTION_CHECKBOXES: DescSpec[] = [
  { key: "shapiro_wilk", labelKey: "ws.shapiroOpt", hintKey: "desc.shapiroHint", explainId: "descriptives.option.shapiro_wilk", explainLabelKey: "desc.shapiroOpt" },
];
const PLOT_CHECKBOXES: DescSpec[] = [
  { key: "boxplot", labelKey: "ws.boxplot", hintKey: "desc.boxplotHint", explainId: "descriptives.option.boxplot", explainLabelKey: "ws.boxplotOpt" },
];

export function DescriptivesOptionsPanel() {
  const { t } = useT();
  const columns = useWorkspaceStore((s) => s.columns);
  const variables = useWorkspaceStore((s) => s.descriptivesVariables);
  const splitBy = useWorkspaceStore((s) => s.descriptivesSplitBy);
  const options = useWorkspaceStore((s) => s.descriptivesOptions);
  const toggleVariable = useWorkspaceStore((s) => s.toggleDescriptivesVariable);
  const setSplitBy = useWorkspaceStore((s) => s.setDescriptivesSplitBy);
  const toggleOption = useWorkspaceStore((s) => s.toggleDescriptivesOption);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);

  const numericColumns = columns.filter(isNumericOutcomeColumn);
  const splitCandidates = columns.filter((col) => !variables.includes(col.name));
  const sectionLabel = t("desc.optSection");

  const renderGroup = (
    titleKey: TranslationKey,
    items: DescSpec[],
    accentVar: "var(--accent-indigo)" | "var(--accent)",
  ) => (
    <OptionCheckboxGroup
      titleKey={titleKey}
      items={items}
      values={options}
      onToggle={toggleOption}
      accentVar={accentVar}
      explainParentKey="desc.optSection"
      activeExplainId={activeExplainId}
    />
  );

  return (
    <section
      data-testid="descriptives-options"
      data-explain-section={sectionLabel}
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
          {t("ws.descriptives")}
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          {t("desc.optSubtitle")}
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        <fieldset
          style={{ borderColor: "var(--border-hairline)", borderLeftColor: "var(--accent-indigo)", backgroundColor: "var(--bg-subtle)" }}
          className="space-y-3 rounded-lg border border-l-2 p-2.5"
        >
          <legend
            data-explain-id="descriptives.control.variables"
            data-explain-kind="option_control"
            data-explain-label={t("ws.variables")}
            data-explain-parent={sectionLabel}
            data-explain-active={activeExplainId === "descriptives.control.variables" ? "true" : undefined}
            style={{ color: "var(--accent-indigo)" }}
            className="px-1 text-[11px] font-semibold tracking-wide uppercase"
          >
            {t("ws.variables")}
          </legend>

          <div data-testid="descriptives-variable-list" className="max-h-40 space-y-1 overflow-y-auto pr-1">
            {numericColumns.length === 0 ? (
              <p style={{ color: "var(--ink-muted)" }} className="text-xs italic">
                {t("ws.noNumeric")}
              </p>
            ) : (
              numericColumns.map((col) => (
                <label
                  key={col.name}
                  title={col.label ?? undefined}
                  className={`flex items-center gap-2.5 rounded-lg px-2 py-1 text-xs ${
                    col.name === splitBy ? "cursor-not-allowed opacity-50" : "cursor-pointer"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={variables.includes(col.name)}
                    disabled={col.name === splitBy}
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
              ))
            )}
          </div>

          <div>
            <label
              htmlFor="descriptives-split-select"
              data-explain-id="descriptives.control.split_by"
              data-explain-kind="option_control"
              data-explain-label={t("desc.splitBy")}
              data-explain-parent={sectionLabel}
              data-explain-value={splitBy || undefined}
              data-explain-active={activeExplainId === "descriptives.control.split_by" ? "true" : undefined}
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              {t("desc.splitByOpt")}
            </label>
            <select
              id="descriptives-split-select"
              value={splitBy}
              onChange={(e) => setSplitBy(e.target.value)}
              disabled={splitCandidates.length === 0}
              style={{ backgroundColor: "var(--bg-control-card)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none disabled:opacity-50"
            >
              <option value="">{t("desc.splitNone")}</option>
              {splitCandidates.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name}
                  {col.label ? ` — ${col.label}` : ""} ({t("ws.levels", { count: col.unique_count })})
                </option>
              ))}
            </select>
          </div>
        </fieldset>

        {renderGroup("desc.statsGroup", STATISTIC_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("ws.assumptions", ASSUMPTION_CHECKBOXES, "var(--accent)")}
        {renderGroup("ws.plots", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
