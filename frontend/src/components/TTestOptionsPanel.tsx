import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import type { IndependentTTestOptions } from "../types/api";

interface CheckboxSpec {
  key: keyof IndependentTTestOptions;
  label: string;
  hint: string;
  explainId?: string;
  explainLabel?: string;
}

const TEST_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "student_t",
    label: "Student's t",
    hint: "Assumes equal group variances",
    explainId: "ttest.option.student_t",
  },
  {
    key: "welch_t",
    label: "Welch's t",
    hint: "Robust to unequal group variances",
    explainId: "ttest.option.welch_t",
  },
];

const EXTRA_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "cohens_d",
    label: "Effect size (Cohen's d)",
    hint: "Standardized mean difference",
    explainId: "ttest.option.cohens_d",
  },
];

const ASSUMPTION_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "levene",
    label: "Homogeneity test (Levene's)",
    hint: "Checks equality of variances (center = mean)",
    explainId: "ttest.option.levene",
  },
  {
    key: "shapiro_wilk",
    label: "Normality test (Shapiro-Wilk)",
    hint: "Tests within-group & residual normality",
    explainId: "ttest.option.shapiro_wilk",
  },
];

const PLOT_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "boxplot",
    label: "Boxplot",
    hint: "Group spread, median, and whisker plot",
    explainId: "ttest.option.boxplot",
    explainLabel: "Boxplot option",
  },
];

export function TTestOptionsPanel() {
  const columns = useWorkspaceStore((s) => s.columns);
  const dependentVar = useWorkspaceStore((s) => s.dependentVar);
  const groupingVar = useWorkspaceStore((s) => s.groupingVar);
  const options = useWorkspaceStore((s) => s.options);
  const setDependentVar = useWorkspaceStore((s) => s.setDependentVar);
  const setGroupingVar = useWorkspaceStore((s) => s.setGroupingVar);
  const toggleOption = useWorkspaceStore((s) => s.toggleOption);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);

  const numericColumns = columns.filter((col) => col.kind === "numeric");
  const groupingCandidates = columns.filter((col) => col.name !== dependentVar);

  const renderGroup = (
    title: string,
    items: CheckboxSpec[],
    accentVar: "var(--accent-indigo)" | "var(--accent)",
  ) => (
    <fieldset
      style={{
        borderColor: "var(--border-hairline)",
        borderLeftColor: accentVar,
        backgroundColor: "var(--bg-subtle)",
      }}
      className="space-y-1.5 rounded-lg border border-l-2 p-2.5"
    >
      <legend
        style={{ color: accentVar }}
        className="px-1 text-[11px] font-semibold tracking-wide uppercase"
      >
        {title}
      </legend>
      <div className="space-y-1">
        {items.map((item) => (
          <label
            key={item.key}
            data-explain-id={item.explainId}
            data-explain-kind={item.explainId ? "option_control" : undefined}
            data-explain-label={item.explainId ? (item.explainLabel ?? item.label) : undefined}
            data-explain-parent={item.explainId ? "Independent Samples t-Test Options" : undefined}
            data-explain-value={item.explainId ? String(options[item.key]) : undefined}
            data-explain-active={
              item.explainId && activeExplainId === item.explainId ? "true" : undefined
            }
            className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 transition"
          >
            <input
              type="checkbox"
              checked={options[item.key]}
              onChange={() => toggleOption(item.key)}
              style={{ accentColor: "var(--accent)" }}
              className="mt-0.5 h-3.5 w-3.5 rounded"
            />
            <span className="leading-tight">
              <span style={{ color: "var(--ink-primary)" }} className="block text-xs font-medium">
                {item.label}
              </span>
              <span style={{ color: "var(--ink-muted)" }} className="block text-[11px]">
                {item.hint}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <section
      data-explain-section="Independent Samples t-Test Options"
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
          Independent Samples t-Test
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          Every change recomputes APA results reactively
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div>
              <label
                htmlFor="dependent-var-select"
                style={{ color: "var(--ink-secondary)" }}
                className="mb-1 block text-xs font-medium"
              >
                Dependent Variable
              </label>
              <select
                id="dependent-var-select"
                value={dependentVar}
                onChange={(e) => setDependentVar(e.target.value)}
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
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="grouping-var-select"
                style={{ color: "var(--ink-secondary)" }}
                className="mb-1 block text-xs font-medium"
              >
                Grouping Variable (2 levels)
              </label>
              <select
                id="grouping-var-select"
                value={groupingVar}
                onChange={(e) => setGroupingVar(e.target.value)}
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
                      {col.name} ({col.unique_count} levels)
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        </fieldset>

        {renderGroup("Tests", TEST_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("Additional Statistics", EXTRA_CHECKBOXES, "var(--accent)")}
        {renderGroup("Assumption Checks", ASSUMPTION_CHECKBOXES, "var(--accent)")}
        {renderGroup("Plots", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
