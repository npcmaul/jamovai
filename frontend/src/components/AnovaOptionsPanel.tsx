import { type TranslationKey, useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { isNumericOutcomeColumn, type AnovaOptions } from "../types/api";
import { OptionCheckboxGroup, type OptionSpec } from "./OptionCheckboxGroup";

type AnovaSpec = OptionSpec<keyof AnovaOptions>;

const TEST_CHECKBOXES: AnovaSpec[] = [
  { key: "fisher", labelKey: "aov.fisher", hintKey: "aov.fisherHint", explainId: "anova.option.fisher", explainLabelKey: "aov.fisherOpt" },
  { key: "welch", labelKey: "aov.welch", hintKey: "aov.welchHint", explainId: "anova.option.welch", explainLabelKey: "aov.welchOpt" },
  { key: "kruskal", labelKey: "aov.kruskal", hintKey: "aov.kruskalHint", explainId: "anova.option.kruskal", explainLabelKey: "aov.kruskalOpt" },
];
const EFFECT_CHECKBOXES: AnovaSpec[] = [
  { key: "effect_size", labelKey: "aov.effect", hintKey: "aov.effectHint", explainId: "anova.option.effect_size", explainLabelKey: "aov.effectOpt" },
];
const ASSUMPTION_CHECKBOXES: AnovaSpec[] = [
  { key: "levene", labelKey: "aov.levene", hintKey: "aov.leveneHint", explainId: "anova.option.levene", explainLabelKey: "aov.leveneOpt" },
  { key: "shapiro_wilk", labelKey: "ws.shapiroShort", hintKey: "aov.shapiroHint", explainId: "anova.option.shapiro_wilk", explainLabelKey: "aov.shapiroOpt" },
];
const POSTHOC_CHECKBOXES: AnovaSpec[] = [
  { key: "tukey", labelKey: "aov.tukey", hintKey: "aov.tukeyHint", explainId: "anova.option.tukey", explainLabelKey: "aov.tukeyOpt" },
  { key: "games_howell", labelKey: "aov.gh", hintKey: "aov.ghHint", explainId: "anova.option.games_howell", explainLabelKey: "aov.ghOpt" },
  { key: "dscf", labelKey: "aov.dscf", hintKey: "aov.dscfHint", explainId: "anova.option.dscf", explainLabelKey: "aov.dscfOpt" },
];
const PLOT_CHECKBOXES: AnovaSpec[] = [
  { key: "boxplot", labelKey: "ws.boxplot", hintKey: "aov.boxplotHint", explainId: "anova.option.boxplot", explainLabelKey: "ws.boxplotOpt" },
];

export function AnovaOptionsPanel() {
  const { t } = useT();
  const columns = useWorkspaceStore((s) => s.columns);
  const dependentVar = useWorkspaceStore((s) => s.dependentVar);
  const groupingVar = useWorkspaceStore((s) => s.groupingVar);
  const options = useWorkspaceStore((s) => s.anovaOptions);
  const setDependent = useWorkspaceStore((s) => s.setAnovaDependentVar);
  const setGrouping = useWorkspaceStore((s) => s.setAnovaGroupingVar);
  const toggleOption = useWorkspaceStore((s) => s.toggleAnovaOption);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);

  const numericColumns = columns.filter(isNumericOutcomeColumn);
  const groupingCandidates = columns.filter((col) => col.name !== dependentVar);
  const sectionLabel = t("aov.optSection");

  const renderGroup = (
    titleKey: TranslationKey,
    items: AnovaSpec[],
    accentVar: "var(--accent-indigo)" | "var(--accent)",
  ) => (
    <OptionCheckboxGroup
      titleKey={titleKey}
      items={items}
      values={options}
      onToggle={toggleOption}
      accentVar={accentVar}
      explainParentKey="aov.optSection"
      activeExplainId={activeExplainId}
    />
  );

  return (
    <section
      data-testid="anova-options"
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
          {t("aov.title")}
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          {t("aov.optSubtitle")}
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        <fieldset
          style={{ borderColor: "var(--border-hairline)", borderLeftColor: "var(--accent-indigo)", backgroundColor: "var(--bg-subtle)" }}
          className="space-y-3 rounded-lg border border-l-2 p-2.5"
        >
          <legend style={{ color: "var(--accent-indigo)" }} className="px-1 text-[11px] font-semibold tracking-wide uppercase">
            {t("ws.variables")}
          </legend>

          <div>
            <label
              htmlFor="anova-dependent-select"
              data-explain-id="anova.control.dependent"
              data-explain-kind="option_control"
              data-explain-label={t("aov.depOptLabel")}
              data-explain-parent={sectionLabel}
              data-explain-value={dependentVar || undefined}
              data-explain-variable={dependentVar || undefined}
              data-explain-active={activeExplainId === "anova.control.dependent" ? "true" : undefined}
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              {t("aov.depField")}
            </label>
            <select
              id="anova-dependent-select"
              value={dependentVar}
              onChange={(e) => setDependent(e.target.value)}
              disabled={numericColumns.length === 0}
              style={{ backgroundColor: "var(--bg-control-card)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none disabled:opacity-50"
            >
              {numericColumns.length === 0 ? (
                <option value="">{t("ws.noNumeric")}</option>
              ) : (
                numericColumns.map((col) => (
                  <option key={col.name} value={col.name}>
                    {col.name}
                    {col.label ? ` — ${col.label}` : ""}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="anova-grouping-select"
              data-explain-id="anova.control.grouping"
              data-explain-kind="option_control"
              data-explain-label={t("aov.grpOptLabel")}
              data-explain-parent={sectionLabel}
              data-explain-value={groupingVar || undefined}
              data-explain-active={activeExplainId === "anova.control.grouping" ? "true" : undefined}
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              {t("aov.grpField")}
            </label>
            <select
              id="anova-grouping-select"
              value={groupingVar}
              onChange={(e) => setGrouping(e.target.value)}
              disabled={groupingCandidates.length === 0}
              style={{ backgroundColor: "var(--bg-control-card)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none disabled:opacity-50"
            >
              {groupingCandidates.length === 0 ? (
                <option value="">{t("ws.noGrouping")}</option>
              ) : (
                groupingCandidates.map((col) => (
                  <option key={col.name} value={col.name}>
                    {col.name}
                    {col.label ? ` — ${col.label}` : ""} ({t("ws.levels", { count: col.unique_count })})
                  </option>
                ))
              )}
            </select>
          </div>
        </fieldset>

        {renderGroup("aov.overallGroup", TEST_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("ws.effectSize", EFFECT_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("ws.assumptions", ASSUMPTION_CHECKBOXES, "var(--accent)")}
        {renderGroup("aov.posthocGroup", POSTHOC_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("ws.plots", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
