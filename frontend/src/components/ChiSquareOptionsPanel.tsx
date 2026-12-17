import { ArrowLeftRight } from "lucide-react";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import type { ChiSquareBooleanOption } from "../store/workspaceStore";
import {
  MAX_CONTINGENCY_LEVELS,
  type BarPlotLayout,
  type BarPlotMode,
} from "../types/api";
import { OptionCheckboxGroup } from "./OptionCheckboxGroup";

interface CheckboxSpec {
  key: ChiSquareBooleanOption;
  label: string;
  hint: string;
  explainId: string;
}

const TEST_CHECKBOXES: CheckboxSpec[] = [
  { key: "chi_squared", label: "Pearson chi-square", hint: "χ² test of association", explainId: "chi_square.option.chi_squared" },
  { key: "continuity_correction", label: "Continuity correction", hint: "Yates' correction for 2x2 tables", explainId: "chi_square.option.continuity_correction" },
  { key: "likelihood_ratio", label: "Likelihood ratio", hint: "G-test of association", explainId: "chi_square.option.likelihood_ratio" },
  { key: "fisher_exact", label: "Fisher's exact test", hint: "Exact p-value for 2x2 tables", explainId: "chi_square.option.fisher_exact" },
];

const NOMINAL_CHECKBOXES: CheckboxSpec[] = [
  { key: "phi_cramers_v", label: "Phi and Cramér's V", hint: "Phi for 2x2, Cramér's V for any table", explainId: "chi_square.option.phi_cramers_v" },
  { key: "contingency_coefficient", label: "Contingency coefficient", hint: "Nominal association strength", explainId: "chi_square.option.contingency_coefficient" },
];

const CELL_CHECKBOXES: CheckboxSpec[] = [
  { key: "expected_counts", label: "Expected counts", hint: "Counts under independence", explainId: "chi_square.option.expected_counts" },
  { key: "row_percentages", label: "% within row", hint: "Share of each row total", explainId: "chi_square.option.row_percentages" },
  { key: "col_percentages", label: "% within column", hint: "Share of each column total", explainId: "chi_square.option.col_percentages" },
  { key: "total_percentages", label: "% within total", hint: "Share of the grand total", explainId: "chi_square.option.total_percentages" },
];

const PLOT_CHECKBOXES: CheckboxSpec[] = [
  { key: "bar_plot", label: "Bar plot", hint: "Levels on the x-axis, series by row level", explainId: "chi_square.option.bar_plot" },
];

const optEx = (id: string, label: string, activeId: string | null, value?: string) => ({
  "data-explain-id": id,
  "data-explain-kind": "option_control" as const,
  "data-explain-label": label,
  "data-explain-parent": "Contingency Tables Options",
  "data-explain-value": value || undefined,
  "data-explain-active": activeId === id ? "true" : undefined,
});

function Segmented<T extends string>({
  label, value, options, onChange, explainId, activeExplainId,
}: {
  label: string; value: T; options: { value: T; label: string }[];
  onChange: (next: T) => void; explainId: string; activeExplainId: string | null;
}) {
  return (
    <div {...optEx(explainId, label, activeExplainId, value)} className="space-y-1 px-2">
      <span style={{ color: "var(--ink-muted)" }} className="block text-[10px] uppercase tracking-wide">
        {label}
      </span>
      <div role="group" aria-label={label} className="flex gap-1">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            aria-pressed={value === opt.value}
            onClick={(event) => {
              if (!event.ctrlKey && !event.metaKey) onChange(opt.value);
            }}
            style={
              value === opt.value
                ? { backgroundColor: "var(--accent)", borderColor: "var(--accent)", color: "var(--accent-fg)" }
                : { backgroundColor: "var(--bg-document)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }
            }
            className="flex-1 rounded-md border px-2 py-1 text-[11px] font-medium transition hover:opacity-85"
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ChiSquareOptionsPanel() {
  const columns = useWorkspaceStore((s) => s.columns);
  const rowVar = useWorkspaceStore((s) => s.chiSquareRowVar);
  const colVar = useWorkspaceStore((s) => s.chiSquareColVar);
  const options = useWorkspaceStore((s) => s.chiSquareOptions);
  const setRowVar = useWorkspaceStore((s) => s.setChiSquareRowVar);
  const setColVar = useWorkspaceStore((s) => s.setChiSquareColVar);
  const swapVariables = useWorkspaceStore((s) => s.swapChiSquareVariables);
  const toggleOption = useWorkspaceStore((s) => s.toggleChiSquareOption);
  const setBarMode = useWorkspaceStore((s) => s.setChiSquareBarPlotMode);
  const setBarLayout = useWorkspaceStore((s) => s.setChiSquareBarPlotLayout);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);

  const candidates = columns.filter(
    (col) => col.unique_count >= 2 && col.unique_count <= MAX_CONTINGENCY_LEVELS,
  );

  const renderGroup = (title: string, items: CheckboxSpec[], accentVar: "var(--accent-indigo)" | "var(--accent)") => (
    <OptionCheckboxGroup
      title={title}
      items={items}
      values={options as unknown as Record<ChiSquareBooleanOption, boolean>}
      onToggle={toggleOption}
      accentVar={accentVar}
      explainParent="Contingency Tables Options"
      activeExplainId={activeExplainId}
    />
  );

  const renderSelect = (label: string, value: string, onChange: (next: string) => void, testId: string, explainId: string) => (
    <label {...optEx(explainId, label, activeExplainId, value)} className="space-y-1">
      <span style={{ color: "var(--accent-indigo)" }} className="block text-[10px] font-semibold uppercase tracking-wide">
        {label}
      </span>
      <select
        data-testid={testId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        style={{ backgroundColor: "var(--bg-document)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
        className="w-full rounded-md border px-2 py-1 text-xs"
      >
        <option value="">Select...</option>
        {candidates.map((col) => (
          <option key={col.name} value={col.name}>
            {col.name}
            {col.label ? ` (${col.label})` : ""}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section
      data-testid="chi-square-options"
      data-explain-section="Contingency Tables Options"
      style={{
        backgroundColor: "var(--bg-control-card)",
        borderColor: "var(--border-hairline)",
        borderLeftColor: "var(--accent-citrus-bright)",
        color: "var(--ink-primary)",
      }}
      className="overflow-hidden rounded-xl border border-l-4 shadow-2xs"
    >
      <div
        style={{ borderColor: "var(--border-hairline)", backgroundColor: "var(--card-header-cerulean)" }}
        className="border-b px-4 py-3"
      >
        <h2 style={{ color: "var(--ink-primary)" }} className="text-xs font-semibold uppercase tracking-wide">
          Contingency Tables
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          χ² association between two categorical variables
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        <fieldset
          style={{ borderColor: "var(--border-hairline)", borderLeftColor: "var(--accent-indigo)", backgroundColor: "var(--bg-subtle)" }}
          className="space-y-2 rounded-lg border border-l-2 p-2.5"
        >
          <legend style={{ color: "var(--accent-indigo)" }} className="px-1 text-[11px] font-semibold uppercase tracking-wide">
            Cells ({candidates.length} eligible columns)
          </legend>
          <div className="flex items-end gap-2">
            <div className="flex-1">{renderSelect("Rows", rowVar, setRowVar, "chi-square-row-var", "chi_square.control.rows")}</div>
            <button
              type="button"
              aria-label="Swap rows and columns"
              {...optEx("chi_square.control.swap", "Swap rows and columns", activeExplainId)}
              disabled={!rowVar || !colVar}
              onClick={(event) => {
                if (!event.ctrlKey && !event.metaKey) swapVariables();
              }}
              style={{ borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              className="mb-0.5 inline-flex h-7 w-7 items-center justify-center rounded-md border transition hover:opacity-80 disabled:opacity-40"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
            <div className="flex-1">{renderSelect("Columns", colVar, setColVar, "chi-square-col-var", "chi_square.control.columns")}</div>
          </div>
          {rowVar && rowVar === colVar && (
            <p role="alert" style={{ color: "var(--err-ink)" }} className="px-1 text-[11px]">
              Rows and columns must be different variables.
            </p>
          )}
          <p style={{ color: "var(--ink-muted)" }} className="px-1 text-[10px]">
            Only columns with 2–{MAX_CONTINGENCY_LEVELS} levels are listed.
          </p>
        </fieldset>

        {renderGroup("Chi-square Tests", TEST_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("Nominal Association", NOMINAL_CHECKBOXES, "var(--accent)")}
        {renderGroup("Cells", CELL_CHECKBOXES, "var(--accent)")}
        {renderGroup("Plot", PLOT_CHECKBOXES, "var(--accent)")}
        {options.bar_plot && (
          <div className="space-y-2">
            <Segmented<BarPlotMode>
              label="Bar values"
              value={options.bar_plot_mode}
              options={[
                { value: "counts", label: "Counts" },
                { value: "row_percent", label: "% within row" },
              ]}
              onChange={setBarMode}
              explainId="chi_square.option.bar_plot_mode"
              activeExplainId={activeExplainId}
            />
            <Segmented<BarPlotLayout>
              label="Layout"
              value={options.bar_plot_layout}
              options={[
                { value: "grouped", label: "Grouped" },
                { value: "stacked", label: "Stacked" },
              ]}
              onChange={setBarLayout}
              explainId="chi_square.option.bar_plot_layout"
              activeExplainId={activeExplainId}
            />
          </div>
        )}
      </div>
    </section>
  );
}
