import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { isNumericOutcomeColumn, type AnovaOptions } from "../types/api";
import { OptionCheckboxGroup } from "./OptionCheckboxGroup";

interface CheckboxSpec {
  key: keyof AnovaOptions;
  label: string;
  hint: string;
  explainId: string;
  explainLabel?: string;
}

const TEST_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "fisher",
    label: "Fisher's F",
    hint: "Classic overall test assuming equal group spreads",
    explainId: "anova.option.fisher",
    explainLabel: "Fisher's F option",
  },
  {
    key: "welch",
    label: "Welch's F",
    hint: "Robust overall test when spreads differ",
    explainId: "anova.option.welch",
    explainLabel: "Welch's F option",
  },
];

const EFFECT_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "effect_size",
    label: "Eta squared / Omega squared",
    hint: "How much score variation goes with group membership",
    explainId: "anova.option.effect_size",
    explainLabel: "Effect size option",
  },
];

const ASSUMPTION_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "levene",
    label: "Homogeneity (Levene's)",
    hint: "Checks whether groups spread out equally",
    explainId: "anova.option.levene",
    explainLabel: "Levene's homogeneity option",
  },
  {
    key: "shapiro_wilk",
    label: "Normality (Shapiro-Wilk)",
    hint: "Pooled and per-group shape check, 3 to 5000 values",
    explainId: "anova.option.shapiro_wilk",
    explainLabel: "Shapiro-Wilk normality option",
  },
];

const POSTHOC_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "tukey",
    label: "Tukey HSD",
    hint: "Adjusted pairwise checks with equal spreads",
    explainId: "anova.option.tukey",
    explainLabel: "Tukey HSD option",
  },
  {
    key: "games_howell",
    label: "Games-Howell",
    hint: "Adjusted pairwise checks without equal spreads",
    explainId: "anova.option.games_howell",
    explainLabel: "Games-Howell option",
  },
];

const PLOT_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "boxplot",
    label: "Boxplot",
    hint: "Spread, middle, and unusual scores per group",
    explainId: "anova.option.boxplot",
    explainLabel: "Boxplot option",
  },
];

export function AnovaOptionsPanel() {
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

  const renderGroup = (
    title: string,
    items: CheckboxSpec[],
    accentVar: "var(--accent-indigo)" | "var(--accent)",
  ) => (
    <OptionCheckboxGroup
      title={title}
      items={items}
      values={options}
      onToggle={toggleOption}
      accentVar={accentVar}
      explainParent="One-Way ANOVA Options"
      activeExplainId={activeExplainId}
    />
  );

  return (
    <section
      data-testid="anova-options"
      data-explain-section="One-Way ANOVA Options"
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
        <h2
          style={{ color: "var(--accent)" }}
          className="text-xs font-semibold tracking-wide uppercase"
        >
          One-Way ANOVA
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          Compare one numeric score across two or more groups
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
          <legend
            style={{ color: "var(--accent-indigo)" }}
            className="px-1 text-[11px] font-semibold tracking-wide uppercase"
          >
            Variables
          </legend>

          <div>
            <label
              htmlFor="anova-dependent-select"
              data-explain-id="anova.control.dependent"
              data-explain-kind="option_control"
              data-explain-label="Dependent variable"
              data-explain-parent="One-Way ANOVA Options"
              data-explain-value={dependentVar || undefined}
              data-explain-variable={dependentVar || undefined}
              data-explain-active={
                activeExplainId === "anova.control.dependent" ? "true" : undefined
              }
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              Dependent variable (numeric)
            </label>
            <select
              id="anova-dependent-select"
              value={dependentVar}
              onChange={(e) => setDependent(e.target.value)}
              disabled={numericColumns.length === 0}
              style={{
                backgroundColor: "var(--bg-control-card)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none disabled:opacity-50"
            >
              {numericColumns.length === 0 ? (
                <option value="">No numeric columns</option>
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
              data-explain-label="Grouping variable"
              data-explain-parent="One-Way ANOVA Options"
              data-explain-value={groupingVar || undefined}
              data-explain-active={
                activeExplainId === "anova.control.grouping" ? "true" : undefined
              }
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              Grouping variable (2 to 20 groups)
            </label>
            <select
              id="anova-grouping-select"
              value={groupingVar}
              onChange={(e) => setGrouping(e.target.value)}
              disabled={groupingCandidates.length === 0}
              style={{
                backgroundColor: "var(--bg-control-card)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none disabled:opacity-50"
            >
              {groupingCandidates.length === 0 ? (
                <option value="">No grouping columns</option>
              ) : (
                groupingCandidates.map((col) => (
                  <option key={col.name} value={col.name}>
                    {col.name}
                    {col.label ? ` — ${col.label}` : ""} ({col.unique_count} levels)
                  </option>
                ))
              )}
            </select>
          </div>
        </fieldset>

        {renderGroup("Overall Tests", TEST_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("Effect Size", EFFECT_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("Assumption Checks", ASSUMPTION_CHECKBOXES, "var(--accent)")}
        {renderGroup("Post-Hoc Tests", POSTHOC_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("Plots", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
