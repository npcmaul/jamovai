import { type TranslationKey, useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { isNumericOutcomeColumn, type IndependentTTestOptions } from "../types/api";
import { OptionCheckboxGroup, type OptionSpec } from "./OptionCheckboxGroup";

type TTestSpec = OptionSpec<keyof IndependentTTestOptions>;

const TEST_CHECKBOXES: TTestSpec[] = [
  { key: "student_t", labelKey: "ws.studentT", hintKey: "ind.studentHint", explainId: "ttest.option.student_t" },
  { key: "welch_t", labelKey: "ws.welchT", hintKey: "ind.welchHint", explainId: "ttest.option.welch_t" },
  { key: "mann_whitney", labelKey: "ws.mannWhitney", hintKey: "ind.mwHint", explainId: "ttest.option.mann_whitney" },
];
const EXTRA_CHECKBOXES: TTestSpec[] = [
  { key: "cohens_d", labelKey: "ind.effectOpt", hintKey: "ind.effectHint", explainId: "ttest.option.cohens_d" },
];
const ASSUMPTION_CHECKBOXES: TTestSpec[] = [
  { key: "levene", labelKey: "ws.leveneOpt", hintKey: "ind.leveneHint", explainId: "ttest.option.levene" },
  { key: "shapiro_wilk", labelKey: "ws.shapiroOpt", hintKey: "ind.shapiroHint", explainId: "ttest.option.shapiro_wilk" },
];
const PLOT_CHECKBOXES: TTestSpec[] = [
  { key: "boxplot", labelKey: "ws.boxplot", hintKey: "ind.boxplotHint", explainId: "ttest.option.boxplot", explainLabelKey: "ws.boxplotOpt" },
];

export function TTestOptionsPanel() {
  const { t } = useT();
  const columns = useWorkspaceStore((s) => s.columns);
  const dependentVar = useWorkspaceStore((s) => s.dependentVar);
  const groupingVar = useWorkspaceStore((s) => s.groupingVar);
  const options = useWorkspaceStore((s) => s.options);
  const setDependentVar = useWorkspaceStore((s) => s.setDependentVar);
  const setGroupingVar = useWorkspaceStore((s) => s.setGroupingVar);
  const toggleOption = useWorkspaceStore((s) => s.toggleOption);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);

  const numericColumns = columns.filter(isNumericOutcomeColumn);
  const groupingCandidates = columns.filter((col) => col.name !== dependentVar);

  const renderGroup = (
    titleKey: TranslationKey,
    items: TTestSpec[],
    accentVar: "var(--accent-indigo)" | "var(--accent)",
  ) => (
    <OptionCheckboxGroup
      titleKey={titleKey}
      items={items}
      values={options}
      onToggle={toggleOption}
      accentVar={accentVar}
      explainParentKey="ind.optSection"
      activeExplainId={activeExplainId}
    />
  );

  return (
    <section
      data-explain-section={t("ind.optSection")}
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
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--card-header-cerulean)",
        }}
        className="border-b px-4 py-3"
      >
        <h2 style={{ color: "var(--accent)" }} className="text-xs font-semibold tracking-wide uppercase">
          {t("ind.optTitle")}
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          {t("ind.optSubtitle")}
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        <fieldset
          style={{
            borderColor: "var(--border-hairline)",
            borderLeftColor: "var(--accent-indigo)",
            backgroundColor: "var(--bg-subtle)",
          }}
          className="space-y-3 rounded-lg border border-l-2 p-2.5"
        >
          <legend style={{ color: "var(--accent-indigo)" }} className="px-1 text-[11px] font-semibold tracking-wide uppercase">
            {t("ws.variables")}
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div>
              <label htmlFor="dependent-var-select" style={{ color: "var(--ink-secondary)" }} className="mb-1 block text-xs font-medium">
                {t("ind.depVar")}
              </label>
              <select
                id="dependent-var-select"
                value={dependentVar}
                onChange={(e) => setDependentVar(e.target.value)}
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
              <label htmlFor="grouping-var-select" style={{ color: "var(--ink-secondary)" }} className="mb-1 block text-xs font-medium">
                {t("ind.grpVar")}
              </label>
              <select
                id="grouping-var-select"
                value={groupingVar}
                onChange={(e) => setGroupingVar(e.target.value)}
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
          </div>
        </fieldset>

        {renderGroup("ws.tests", TEST_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("ws.extraStats", EXTRA_CHECKBOXES, "var(--accent)")}
        {renderGroup("ws.assumptions", ASSUMPTION_CHECKBOXES, "var(--accent)")}
        {renderGroup("ws.plots", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
