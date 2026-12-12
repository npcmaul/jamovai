import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { isNumericOutcomeColumn, type DescriptivesOptions } from "../types/api";
import { OptionCheckboxGroup } from "./OptionCheckboxGroup";

interface CheckboxSpec {
  key: keyof DescriptivesOptions;
  label: string;
  hint: string;
  explainId: string;
  explainLabel?: string;
}

const STATISTIC_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "mean",
    label: "Mean",
    hint: "Average of the valid scores",
    explainId: "descriptives.option.mean",
    explainLabel: "Mean option",
  },
  {
    key: "median",
    label: "Median",
    hint: "Middle score when sorted",
    explainId: "descriptives.option.median",
    explainLabel: "Median option",
  },
  {
    key: "sd",
    label: "Std. deviation",
    hint: "Typical distance from the mean",
    explainId: "descriptives.option.sd",
    explainLabel: "Standard deviation option",
  },
  {
    key: "se",
    label: "Std. error of mean",
    hint: "Precision of the sample mean",
    explainId: "descriptives.option.se",
    explainLabel: "Standard error option",
  },
  {
    key: "minimum",
    label: "Minimum",
    hint: "Smallest valid score",
    explainId: "descriptives.option.minimum",
    explainLabel: "Minimum option",
  },
  {
    key: "maximum",
    label: "Maximum",
    hint: "Largest valid score",
    explainId: "descriptives.option.maximum",
    explainLabel: "Maximum option",
  },
  {
    key: "quartiles",
    label: "Quartiles (Q1, Q3)",
    hint: "25th and 75th percentiles",
    explainId: "descriptives.option.quartiles",
    explainLabel: "Quartiles option",
  },
  {
    key: "iqr",
    label: "IQR",
    hint: "Spread of the middle half",
    explainId: "descriptives.option.iqr",
    explainLabel: "IQR option",
  },
];

const ASSUMPTION_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "shapiro_wilk",
    label: "Normality test (Shapiro-Wilk)",
    hint: "Per variable and group, 3 to 5000 values",
    explainId: "descriptives.option.shapiro_wilk",
    explainLabel: "Shapiro-Wilk normality option",
  },
];

const PLOT_CHECKBOXES: CheckboxSpec[] = [
  {
    key: "boxplot",
    label: "Boxplot",
    hint: "Spread, median, and outliers per group",
    explainId: "descriptives.option.boxplot",
    explainLabel: "Boxplot option",
  },
];

export function DescriptivesOptionsPanel() {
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
      explainParent="Descriptives Options"
      activeExplainId={activeExplainId}
    />
  );

  return (
    <section
      data-testid="descriptives-options"
      data-explain-section="Descriptives Options"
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
          Descriptives
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          Every change recomputes the summary reactively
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
            data-explain-id="descriptives.control.variables"
            data-explain-kind="option_control"
            data-explain-label="Variables"
            data-explain-parent="Descriptives Options"
            data-explain-active={
              activeExplainId === "descriptives.control.variables" ? "true" : undefined
            }
            style={{ color: "var(--accent-indigo)" }}
            className="px-1 text-[11px] font-semibold tracking-wide uppercase"
          >
            Variables
          </legend>

          <div
            data-testid="descriptives-variable-list"
            className="max-h-40 space-y-1 overflow-y-auto pr-1"
          >
            {numericColumns.length === 0 ? (
              <p style={{ color: "var(--ink-muted)" }} className="text-xs italic">
                No numeric columns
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
              data-explain-label="Split by"
              data-explain-parent="Descriptives Options"
              data-explain-value={splitBy || undefined}
              data-explain-active={
                activeExplainId === "descriptives.control.split_by" ? "true" : undefined
              }
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              Split by (optional)
            </label>
            <select
              id="descriptives-split-select"
              value={splitBy}
              onChange={(e) => setSplitBy(e.target.value)}
              disabled={splitCandidates.length === 0}
              style={{
                backgroundColor: "var(--bg-control-card)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none disabled:opacity-50"
            >
              <option value="">None (all rows together)</option>
              {splitCandidates.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name}
                  {col.label ? ` — ${col.label}` : ""} ({col.unique_count} levels)
                </option>
              ))}
            </select>
          </div>
        </fieldset>

        {renderGroup("Statistics", STATISTIC_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("Assumption Checks", ASSUMPTION_CHECKBOXES, "var(--accent)")}
        {renderGroup("Plots", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
