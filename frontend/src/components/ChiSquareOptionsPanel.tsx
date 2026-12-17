import { ArrowLeftRight } from "lucide-react";
import { type TranslationKey, useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore, type ChiSquareBooleanOption } from "../store/workspaceStore";
import { MAX_CONTINGENCY_LEVELS, type BarPlotLayout, type BarPlotMode } from "../types/api";
import { OptionCheckboxGroup, type OptionSpec } from "./OptionCheckboxGroup";

type ChiSpec = OptionSpec<ChiSquareBooleanOption>;

const TEST_CHECKBOXES: ChiSpec[] = [
  { key: "chi_squared", labelKey: "chi.pearson", hintKey: "chi.pearsonHint", explainId: "chi_square.option.chi_squared" },
  { key: "continuity_correction", labelKey: "chi.yates", hintKey: "chi.yatesHint", explainId: "chi_square.option.continuity_correction" },
  { key: "likelihood_ratio", labelKey: "chi.lr", hintKey: "chi.lrHint", explainId: "chi_square.option.likelihood_ratio" },
  { key: "fisher_exact", labelKey: "chi.fisher", hintKey: "chi.fisherHint", explainId: "chi_square.option.fisher_exact" },
];
const NOMINAL_CHECKBOXES: ChiSpec[] = [
  { key: "phi_cramers_v", labelKey: "chi.phiCramer", hintKey: "chi.phiCramerHint", explainId: "chi_square.option.phi_cramers_v" },
  { key: "contingency_coefficient", labelKey: "chi.contCoef", hintKey: "chi.contCoefHint", explainId: "chi_square.option.contingency_coefficient" },
];
const CELL_CHECKBOXES: ChiSpec[] = [
  { key: "expected_counts", labelKey: "chi.expected", hintKey: "chi.expectedHint", explainId: "chi_square.option.expected_counts" },
  { key: "row_percentages", labelKey: "chi.rowPct", hintKey: "chi.rowPctHint", explainId: "chi_square.option.row_percentages" },
  { key: "col_percentages", labelKey: "chi.colPct", hintKey: "chi.colPctHint", explainId: "chi_square.option.col_percentages" },
  { key: "total_percentages", labelKey: "chi.totalPct", hintKey: "chi.totalPctHint", explainId: "chi_square.option.total_percentages" },
];
const PLOT_CHECKBOXES: ChiSpec[] = [
  { key: "bar_plot", labelKey: "chi.barPlot", hintKey: "chi.barPlotHint", explainId: "chi_square.option.bar_plot" },
];

const optEx = (id: string, label: string, activeId: string | null, parent: string, value?: string) => ({
  "data-explain-id": id,
  "data-explain-kind": "option_control" as const,
  "data-explain-label": label,
  "data-explain-parent": parent,
  "data-explain-value": value || undefined,
  "data-explain-active": activeId === id ? "true" : undefined,
});

function Segmented<T extends string>({
  label, value, options, onChange, explainId, activeExplainId, explainParent,
}: {
  label: string; value: T; options: { value: T; label: string }[];
  onChange: (next: T) => void; explainId: string; activeExplainId: string | null; explainParent: string;
}) {
  return (
    <div {...optEx(explainId, label, activeExplainId, explainParent, value)} className="space-y-1 px-2">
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
  const { t } = useT();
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
  const sectionLabel = t("chi.optSection");

  const renderGroup = (titleKey: TranslationKey, items: ChiSpec[], accentVar: "var(--accent-indigo)" | "var(--accent)") => (
    <OptionCheckboxGroup
      titleKey={titleKey}
      items={items}
      values={options as unknown as Record<ChiSquareBooleanOption, boolean>}
      onToggle={toggleOption}
      accentVar={accentVar}
      explainParentKey="chi.optSection"
      activeExplainId={activeExplainId}
    />
  );

  const renderSelect = (label: string, value: string, onChange: (next: string) => void, testId: string, explainId: string) => (
    <label {...optEx(explainId, label, activeExplainId, sectionLabel, value)} className="space-y-1">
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
        <option value="">{t("chi.selectPlaceholder")}</option>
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
      data-explain-section={sectionLabel}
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
          {t("chi.title")}
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          {t("chi.optSubtitle")}
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        <fieldset
          style={{ borderColor: "var(--border-hairline)", borderLeftColor: "var(--accent-indigo)", backgroundColor: "var(--bg-subtle)" }}
          className="space-y-2 rounded-lg border border-l-2 p-2.5"
        >
          <legend style={{ color: "var(--accent-indigo)" }} className="px-1 text-[11px] font-semibold uppercase tracking-wide">
            {t("chi.cellsLegend", { count: candidates.length })}
          </legend>
          <div className="flex items-end gap-2">
            <div className="flex-1">{renderSelect(t("chi.rows"), rowVar, setRowVar, "chi-square-row-var", "chi_square.control.rows")}</div>
            <button
              type="button"
              aria-label={t("chi.swapAria")}
              {...optEx("chi_square.control.swap", t("chi.swapAria"), activeExplainId, sectionLabel)}
              disabled={!rowVar || !colVar}
              onClick={(event) => {
                if (!event.ctrlKey && !event.metaKey) swapVariables();
              }}
              style={{ borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              className="mb-0.5 inline-flex h-7 w-7 items-center justify-center rounded-md border transition hover:opacity-80 disabled:opacity-40"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
            <div className="flex-1">{renderSelect(t("chi.columns"), colVar, setColVar, "chi-square-col-var", "chi_square.control.columns")}</div>
          </div>
          {rowVar && rowVar === colVar && (
            <p role="alert" style={{ color: "var(--err-ink)" }} className="px-1 text-[11px]">
              {t("chi.sameVarsErr")}
            </p>
          )}
          <p style={{ color: "var(--ink-muted)" }} className="px-1 text-[10px]">
            {t("chi.levelLimit", { max: MAX_CONTINGENCY_LEVELS })}
          </p>
        </fieldset>

        {renderGroup("chi.testsGroup", TEST_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("chi.nominalGroup", NOMINAL_CHECKBOXES, "var(--accent)")}
        {renderGroup("chi.cellsGroup", CELL_CHECKBOXES, "var(--accent)")}
        {renderGroup("ws.plot", PLOT_CHECKBOXES, "var(--accent)")}
        {options.bar_plot && (
          <div className="space-y-2">
            <Segmented<BarPlotMode>
              label={t("chi.barValues")}
              value={options.bar_plot_mode}
              options={[
                { value: "counts", label: t("chi.counts") },
                { value: "row_percent", label: t("chi.rowPct") },
              ]}
              onChange={setBarMode}
              explainId="chi_square.option.bar_plot_mode"
              activeExplainId={activeExplainId}
              explainParent={sectionLabel}
            />
            <Segmented<BarPlotLayout>
              label={t("chi.layout")}
              value={options.bar_plot_layout}
              options={[
                { value: "grouped", label: t("chi.grouped") },
                { value: "stacked", label: t("chi.stacked") },
              ]}
              onChange={setBarLayout}
              explainId="chi_square.option.bar_plot_layout"
              activeExplainId={activeExplainId}
              explainParent={sectionLabel}
            />
          </div>
        )}
      </div>
    </section>
  );
}
