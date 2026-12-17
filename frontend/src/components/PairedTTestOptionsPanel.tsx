import { type TranslationKey, useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { isNumericOutcomeColumn, type PairedTTestOptions } from "../types/api";
import { OptionCheckboxGroup, type OptionSpec } from "./OptionCheckboxGroup";

type PairedSpec = OptionSpec<keyof PairedTTestOptions>;

const TEST_CHECKBOXES: PairedSpec[] = [
  { key: "student_t", labelKey: "ws.studentT", hintKey: "pair.tHint", explainId: "paired.option.student_t", explainLabelKey: "pair.tOpt" },
  { key: "wilcoxon", labelKey: "pair.wx", hintKey: "pair.wxHint", explainId: "paired.option.wilcoxon", explainLabelKey: "pair.wxOpt" },
];
const EFFECT_CHECKBOXES: PairedSpec[] = [
  { key: "cohens_d", labelKey: "pair.d", hintKey: "pair.dHint", explainId: "paired.option.cohens_d", explainLabelKey: "pair.dOpt" },
];
const ASSUMPTION_CHECKBOXES: PairedSpec[] = [
  { key: "shapiro_wilk", labelKey: "ws.shapiroShort", hintKey: "pair.shapiroHint", explainId: "paired.option.shapiro_wilk", explainLabelKey: "pair.shapiroOpt" },
];
const TABLE_CHECKBOXES: PairedSpec[] = [
  { key: "descriptives", labelKey: "ws.descriptives", hintKey: "pair.descHint", explainId: "paired.option.descriptives", explainLabelKey: "pair.descOpt" },
];
const PLOT_CHECKBOXES: PairedSpec[] = [
  { key: "boxplot", labelKey: "pair.boxplot", hintKey: "pair.boxplotHint", explainId: "paired.option.boxplot", explainLabelKey: "pair.boxplotOpt" },
];

export function PairedTTestOptionsPanel() {
  const { t } = useT();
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
  const sectionLabel = t("pair.optSection");

  const renderGroup = (
    titleKey: TranslationKey,
    items: PairedSpec[],
    accentVar: "var(--accent-indigo)" | "var(--accent)",
  ) => (
    <OptionCheckboxGroup
      titleKey={titleKey}
      items={items}
      values={options}
      onToggle={toggleOption}
      accentVar={accentVar}
      explainParentKey="pair.optSection"
      activeExplainId={activeExplainId}
    />
  );

  return (
    <section
      data-testid="paired-options"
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
          {t("pair.title")}
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          {t("pair.optSubtitle")}
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        <fieldset
          style={{ borderColor: "var(--border-hairline)", borderLeftColor: "var(--accent-indigo)", backgroundColor: "var(--bg-subtle)" }}
          className="space-y-3 rounded-lg border border-l-2 p-2.5"
        >
          <legend style={{ color: "var(--accent-indigo)" }} className="px-1 text-[11px] font-semibold tracking-wide uppercase">
            {t("pair.varsLegend")}
          </legend>

          <div>
            <label
              htmlFor="paired-variable-1"
              data-explain-id="paired.control.variable_1"
              data-explain-kind="option_control"
              data-explain-label={t("pair.var1OptLabel")}
              data-explain-parent={sectionLabel}
              data-explain-value={variable1 || undefined}
              data-explain-variable={variable1 || undefined}
              data-explain-active={activeExplainId === "paired.control.variable_1" ? "true" : undefined}
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              {t("pair.var1Field")}
            </label>
            <select
              id="paired-variable-1"
              value={variable1}
              onChange={(e) => setVariable1(e.target.value)}
              disabled={numericColumns.length < 2}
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
              htmlFor="paired-variable-2"
              data-explain-id="paired.control.variable_2"
              data-explain-kind="option_control"
              data-explain-label={t("pair.var2OptLabel")}
              data-explain-parent={sectionLabel}
              data-explain-value={variable2 || undefined}
              data-explain-variable={variable2 || undefined}
              data-explain-active={activeExplainId === "paired.control.variable_2" ? "true" : undefined}
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              {t("pair.var2Field")}
            </label>
            <select
              id="paired-variable-2"
              value={variable2}
              onChange={(e) => setVariable2(e.target.value)}
              disabled={secondCandidates.length === 0}
              style={{ backgroundColor: "var(--bg-control-card)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none disabled:opacity-50"
            >
              {secondCandidates.length === 0 ? (
                <option value="">{t("pair.needSecond")}</option>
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

        {renderGroup("ws.test", TEST_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("ws.effectSize", EFFECT_CHECKBOXES, "var(--accent-indigo)")}
        {renderGroup("ws.assumptions", ASSUMPTION_CHECKBOXES, "var(--accent)")}
        {renderGroup("ws.descriptives", TABLE_CHECKBOXES, "var(--accent)")}
        {renderGroup("ws.plots", PLOT_CHECKBOXES, "var(--accent)")}
      </div>
    </section>
  );
}
