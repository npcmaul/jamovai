import { useState } from "react";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  isNumericOutcomeColumn,
  type OneSampleTTestOptions,
} from "../types/api";
import { OptionCheckboxGroup } from "./OptionCheckboxGroup";

interface CheckboxSpec {
  key: keyof OneSampleTTestOptions;
  label: string;
  hint: string;
  explainId: string;
}

const GROUPS: { title: string; items: CheckboxSpec[] }[] = [
  {
    title: "Test",
    items: [
      {
        key: "student_t",
        label: "Student's t",
        hint: "Compares the average with the test value",
        explainId: "one_sample.option.student_t",
      },
    ],
  },
  {
    title: "Effect Size",
    items: [
      {
        key: "cohens_d",
        label: "Effect size (Cohen's d)",
        hint: "Difference from the test value in spread units",
        explainId: "one_sample.option.cohens_d",
      },
    ],
  },
  {
    title: "Assumption Checks",
    items: [
      {
        key: "shapiro_wilk",
        label: "Normality (Shapiro-Wilk)",
        hint: "Checks the shape of the selected values",
        explainId: "one_sample.option.shapiro_wilk",
      },
    ],
  },
  {
    title: "Descriptives",
    items: [
      {
        key: "descriptives",
        label: "Descriptives",
        hint: "Shows the selected column summary",
        explainId: "one_sample.option.descriptives",
      },
    ],
  },
  {
    title: "Plots",
    items: [
      {
        key: "boxplot",
        label: "Boxplot",
        hint: "Shows spread, middle, and unusual values",
        explainId: "one_sample.option.boxplot",
      },
    ],
  },
];

export function OneSampleTTestOptionsPanel() {
  const columns = useWorkspaceStore((s) => s.columns);
  const variable = useWorkspaceStore((s) => s.oneSampleVariable);
  const testValue = useWorkspaceStore((s) => s.oneSampleTestValue);
  const options = useWorkspaceStore((s) => s.oneSampleOptions);
  const setVariable = useWorkspaceStore((s) => s.setOneSampleVariable);
  const setTestValue = useWorkspaceStore((s) => s.setOneSampleTestValue);
  const toggleOption = useWorkspaceStore((s) => s.toggleOneSampleOption);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);
  const numericColumns = columns.filter(isNumericOutcomeColumn);
  const [testValueDraft, setTestValueDraft] = useState<{
    synced: number;
    text: string;
  }>(() => ({
    synced: testValue,
    text: Number.isFinite(testValue) ? String(testValue) : "",
  }));
  const testValueText = Object.is(testValueDraft.synced, testValue)
    ? testValueDraft.text
    : Number.isFinite(testValue)
      ? String(testValue)
      : "";

  return (
    <section
      data-testid="one-sample-options"
      data-explain-section="One-Sample T-Test Options"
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
          One-Sample T-Test
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          Compare one numeric average with a chosen test value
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
            Sample and benchmark
          </legend>
          <div>
            <label
              htmlFor="one-sample-variable"
              data-explain-id="one_sample.control.variable"
              data-explain-kind="option_control"
              data-explain-label="One-sample variable"
              data-explain-parent="One-Sample T-Test Options"
              data-explain-value={variable || undefined}
              data-explain-variable={variable || undefined}
              data-explain-active={
                activeExplainId === "one_sample.control.variable"
                  ? "true"
                  : undefined
              }
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              Variable (numeric)
            </label>
            <select
              id="one-sample-variable"
              value={variable}
              onChange={(event) => setVariable(event.target.value)}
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
                numericColumns.map((column) => (
                  <option key={column.name} value={column.name}>
                    {column.name}
                    {column.label ? ` - ${column.label}` : ""}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label
              htmlFor="one-sample-test-value"
              data-explain-id="one_sample.control.test_value"
              data-explain-kind="option_control"
              data-explain-label="One-sample test value"
              data-explain-parent="One-Sample T-Test Options"
              data-explain-value={
                Number.isFinite(testValue) ? String(testValue) : undefined
              }
              data-explain-active={
                activeExplainId === "one_sample.control.test_value"
                  ? "true"
                  : undefined
              }
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              Test value
            </label>
            <input
              id="one-sample-test-value"
              type="text"
              inputMode="decimal"
              value={testValueText}
              onChange={(event) => {
                const raw = event.target.value;
                const trimmed = raw.trim();
                const parsed = trimmed === "" ? Number.NaN : Number(trimmed);
                setTestValueDraft({ synced: parsed, text: raw });
                setTestValue(parsed);
              }}
              style={{
                backgroundColor: "var(--bg-control-card)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
            />
          </div>
        </fieldset>

        {GROUPS.map((group) => (
          <OptionCheckboxGroup
            key={group.title}
            title={group.title}
            items={group.items}
            values={options}
            onToggle={toggleOption}
            accentVar={
              group.title === "Test" || group.title === "Effect Size"
                ? "var(--accent-indigo)"
                : "var(--accent)"
            }
            explainParent="One-Sample T-Test Options"
            activeExplainId={activeExplainId}
          />
        ))}
      </div>
    </section>
  );
}
