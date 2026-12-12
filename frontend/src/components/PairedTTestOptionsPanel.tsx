import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { isNumericOutcomeColumn, type PairedTTestOptions } from "../types/api";
import { OptionCheckboxGroup } from "./OptionCheckboxGroup";

interface CheckboxSpec {
  key: keyof PairedTTestOptions;
  label: string;
  hint: string;
  explainId: string;
  explainLabel?: string;
}

const TEST_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "student_t",
    label: "Student's t",
    hint: "Tests whether the average paired change is zero",
    explainId: "paired.option.student_t",
    explainLabel: "Paired Student's t option",
  },
];

const EFFECT_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "cohens_d",
    label: "Effect size (Cohen's d_z)",
    hint: "Average change in standard deviation units",
    explainId: "paired.option.cohens_d",
    explainLabel: "Paired effect size option",
  },
];

const ASSUMPTION_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "shapiro_wilk",
    label: "Normality (Shapiro-Wilk)",
    hint: "Checks the shape of the paired differences",
    explainId: "paired.option.shapiro_wilk",
    explainLabel: "Paired normality option",
  },
];

const TABLE_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "descriptives",
    label: "Descriptives",
    hint: "Summary of each measurement and the difference",
    explainId: "paired.option.descriptives",
    explainLabel: "Paired descriptives option",
  },
];

const PLOT_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "boxplot",
    label: "Boxplot of differences",
    hint: "Spread, middle, and unusual changes",
    explainId: "paired.option.boxplot",
    explainLabel: "Paired boxplot option",
  },
];

export function PairedTTestOptionsPanel() {
  const columns = useWorkspaceStore((s) => s.columns);
  const variable1 = useWorkspaceStore((s) => s.pairedVariable1);
  const variable2 = useWorkspaceStore((s) => s.pairedVariable2);
  const options = useWorkspaceStore((s) => s.pairedOptions);
  const setVariable1 = useWorkspaceStore((s) => s.setPairedVariable1);
  const setVariable2 = useWorkspaceStore((s) => s.setPairedVariable2);
  const toggleOption = useWorkspaceStore((s) => s.togglePairedOption);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);

  const numericColumns = columns.filter(isNumericOutcomeColumn);
  const secondCandidates = numericColumns.filter((col) => col.name !== variable1);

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
      explainParent="Paired Samples T-Test Options"
      activeExplainId={activeExplainId}
    />
  );

  return (
    <section
      data-testid="paired-options"
      data-explain-section="Paired Samples T-Test Options"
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
          Paired Samples T-Test
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          Compare two numeric measurements taken on the same rows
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
            Paired Variables
          </legend>

          <div>
            <label
              htmlFor="paired-variable-1"
              data-explain-id="paired.control.variable_1"
              data-explain-kind="option_control"
              data-explain-label="First paired variable"
              data-explain-parent="Paired Samples T-Test Options"
              data-explain-value={variable1 || undefined}
              data-explain-variable={variable1 || undefined}
              data-explain-active={
                activeExplainId === "paired.control.variable_1" ? "true" : undefined
              }
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              Measurement 1 (numeric)
            </label>
            <select
              id="paired-variable-1"
              value={variable1}
              onChange={(e) => setVariable1(e.target.value)}
              disabled={numericColumns.length < 2}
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
              htmlFor="paired-variable-2"
              data-explain-id="paired.control.variable_2"
              data-explain-kind="option_control"
              data-explain-label="Second paired variable"
              data-explain-parent="Paired Samples T-Test Options"
              data-explain-value={variable2 || undefined}
              data-explain-variable={variable2 || undefined}
              data-explain-active={
                activeExplainId === "paired.control.variable_2" ? "true" : undefined
              }
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              Measurement 2 (numeric)
            </label>
            <select
              id="paired-variable-2"
              value={variable2}
              onChange={(e) => setVariable2(e.target.value)}
              disabled={secondCandidates.length === 0}
              style={{
                backgroundColor: "var(--bg-control-card)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none disabled:opacity-50"
            >
              {secondCandidates.length === 0 ? (
                <option value="">Need a second numeric column</option>
              ) : (
                secondCandidates.map((col) => (
                  <option key={col.name} value={col.name}>
                    {col.name}
                    {col.label ? ` — ${col.label}` : ""}
                  </option>
                ))
              )}
            </select>
          </div>
        </fieldset>

        {renderGroup("Test", TEST_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("Effect Size", EFFECT_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("Assumption Checks", ASSUMPTION_CHECKBOXES, "var(--accent)")}
        {renderGroup("Descriptives", TABLE_CHECKBOXES, "var(--accent)")}
        {renderGroup("Plots", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
