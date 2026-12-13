import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import {
  isNumericOutcomeColumn,
  MAX_CORRELATION_VARIABLES,
  type CorrelationMatrixOptions,
} from "../types/api";
import { OptionCheckboxGroup } from "./OptionCheckboxGroup";

interface CheckboxSpec {
  key: keyof CorrelationMatrixOptions;
  label: string;
  hint: string;
  explainId: string;
}

const COEFFICIENT_CHECKBOXES: CheckboxSpec[] = [
  { key: "pearson", label: "Pearson's r", hint: "Linear association", explainId: "correlation.option.pearson" },
  { key: "spearman", label: "Spearman's rho", hint: "Rank-order monotonic", explainId: "correlation.option.spearman" },
  { key: "kendall", label: "Kendall's tau-b", hint: "Rank concordance with ties", explainId: "correlation.option.kendall" },
];

const ADDITIONAL_CHECKBOXES: CheckboxSpec[] = [
  { key: "report_significance", label: "Report significance", hint: "Two-sided p-value per pair", explainId: "correlation.option.report_significance" },
  {
    key: "flag_significant",
    label: "Flag significant correlations",
    hint: "* p < .05, ** p < .01, *** p < .001",
    explainId: "correlation.option.flag_significant",
  },
  { key: "report_n", label: "N", hint: "Pairwise complete count", explainId: "correlation.option.report_n" },
  { key: "ci", label: "Confidence intervals (95%)", hint: "Fisher-z interval for Pearson's r", explainId: "correlation.option.ci" },
];

const PLOT_CHECKBOXES: CheckboxSpec[] = [
  { key: "heatmap", label: "Correlation heatmap", hint: "Lower-triangle Citrus color matrix", explainId: "correlation.option.heatmap" },
];

export function CorrelationOptionsPanel() {
  const columns = useWorkspaceStore((s) => s.columns);
  const variables = useWorkspaceStore((s) => s.correlationVariables);
  const options = useWorkspaceStore((s) => s.correlationOptions);
  const toggleVariable = useWorkspaceStore((s) => s.toggleCorrelationVariable);
  const toggleOption = useWorkspaceStore((s) => s.toggleCorrelationOption);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);

  const numericColumns = columns.filter(isNumericOutcomeColumn);
  const atLimit = variables.length >= MAX_CORRELATION_VARIABLES;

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
      explainParent="Correlation Matrix Options"
      activeExplainId={activeExplainId}
    />
  );

  return (
    <section
      data-testid="correlation-options"
      data-explain-section="Correlation Matrix Options"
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
          Correlation Matrix
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          Every change recomputes the matrix reactively
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        <fieldset
          style={{
            borderColor: "var(--border-hairline)",
            borderLeftColor: "var(--accent-indigo)",
            backgroundColor: "var(--bg-subtle)",
          }}
          className="space-y-2 rounded-lg border border-l-2 p-2.5"
        >
          <legend style={{ color: "var(--accent-indigo)" }} className="px-1 text-[11px] font-semibold tracking-wide uppercase">
            Variables ({variables.length} / {numericColumns.length})
          </legend>
          {atLimit && (
            <p style={{ color: "var(--warn-ink)" }} className="px-1 text-[11px]">
              Maximum of {MAX_CORRELATION_VARIABLES} variables selected.
            </p>
          )}
          <div data-testid="correlation-variable-list" className="max-h-40 space-y-1 overflow-y-auto pr-1">
            {numericColumns.length === 0 ? (
              <p style={{ color: "var(--ink-muted)" }} className="text-xs italic">
                No numeric columns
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

        {renderGroup("Correlation Coefficients", COEFFICIENT_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("Additional Options", ADDITIONAL_CHECKBOXES, "var(--accent)")}
        {renderGroup("Plot", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
