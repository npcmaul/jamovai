import { useState } from "react";
import { type TranslationKey, useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { isNumericOutcomeColumn, type OneSampleTTestOptions } from "../types/api";
import { OptionCheckboxGroup, type OptionSpec } from "./OptionCheckboxGroup";

const GROUPS: { titleKey: TranslationKey; items: OptionSpec<keyof OneSampleTTestOptions>[] }[] = [
  {
    titleKey: "ws.test",
    items: [
      { key: "student_t", labelKey: "ws.studentT", hintKey: "os.tHint", explainId: "one_sample.option.student_t" },
      { key: "wilcoxon", labelKey: "os.wx", hintKey: "os.wxHint", explainId: "one_sample.option.wilcoxon", explainLabelKey: "os.wxOpt" },
    ],
  },
  { titleKey: "ws.effectSize", items: [{ key: "cohens_d", labelKey: "os.d", hintKey: "os.dHint", explainId: "one_sample.option.cohens_d" }] },
  { titleKey: "ws.assumptions", items: [{ key: "shapiro_wilk", labelKey: "ws.shapiroShort", hintKey: "os.shapiroHint", explainId: "one_sample.option.shapiro_wilk" }] },
  { titleKey: "ws.descriptives", items: [{ key: "descriptives", labelKey: "ws.descriptives", hintKey: "os.descHint", explainId: "one_sample.option.descriptives" }] },
  { titleKey: "ws.plots", items: [{ key: "boxplot", labelKey: "ws.boxplot", hintKey: "os.boxplotHint", explainId: "one_sample.option.boxplot" }] },
];

export function OneSampleTTestOptionsPanel() {
  const { t } = useT();
  const columns = useWorkspaceStore((s) => s.columns);
  const variable = useWorkspaceStore((s) => s.oneSampleVariable);
  const testValue = useWorkspaceStore((s) => s.oneSampleTestValue);
  const options = useWorkspaceStore((s) => s.oneSampleOptions);
  const setVariable = useWorkspaceStore((s) => s.setOneSampleVariable);
  const setTestValue = useWorkspaceStore((s) => s.setOneSampleTestValue);
  const toggleOption = useWorkspaceStore((s) => s.toggleOneSampleOption);
  const activeExplainId = useExplainStore((s) => s.activeTarget?.id ?? null);
  const numericColumns = columns.filter(isNumericOutcomeColumn);
  const sectionLabel = t("os.optSection");
  const [testValueDraft, setTestValueDraft] = useState<{ synced: number; text: string }>(() => ({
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
          {t("os.title")}
        </h2>
        <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
          {t("os.optSubtitle")}
        </p>
      </div>

      <div className="space-y-3.5 p-4">
        <fieldset
          style={{ borderColor: "var(--border-hairline)", borderLeftColor: "var(--accent-indigo)", backgroundColor: "var(--bg-subtle)" }}
          className="space-y-3 rounded-lg border border-l-2 p-2.5"
        >
          <legend style={{ color: "var(--accent-indigo)" }} className="px-1 text-[11px] font-semibold tracking-wide uppercase">
            {t("os.legend")}
          </legend>
          <div>
            <label
              htmlFor="one-sample-variable"
              data-explain-id="one_sample.control.variable"
              data-explain-kind="option_control"
              data-explain-label={t("os.varOptLabel")}
              data-explain-parent={sectionLabel}
              data-explain-value={variable || undefined}
              data-explain-variable={variable || undefined}
              data-explain-active={activeExplainId === "one_sample.control.variable" ? "true" : undefined}
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              {t("os.varField")}
            </label>
            <select
              id="one-sample-variable"
              value={variable}
              onChange={(event) => setVariable(event.target.value)}
              disabled={numericColumns.length === 0}
              style={{ backgroundColor: "var(--bg-control-card)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none disabled:opacity-50"
            >
              {numericColumns.length === 0 ? (
                <option value="">{t("ws.noNumeric")}</option>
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
              data-explain-label={t("os.valOptLabel")}
              data-explain-parent={sectionLabel}
              data-explain-value={Number.isFinite(testValue) ? String(testValue) : undefined}
              data-explain-active={activeExplainId === "one_sample.control.test_value" ? "true" : undefined}
              style={{ color: "var(--ink-secondary)" }}
              className="mb-1 block text-xs font-medium"
            >
              {t("os.valField")}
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
              style={{ backgroundColor: "var(--bg-control-card)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
            />
          </div>
        </fieldset>

        {GROUPS.map((group) => (
          <OptionCheckboxGroup
            key={group.titleKey}
            titleKey={group.titleKey}
            items={group.items}
            values={options}
            onToggle={toggleOption}
            accentVar={
              group.titleKey === "ws.test" || group.titleKey === "ws.effectSize"
                ? "var(--accent-indigo)"
                : "var(--accent)"
            }
            explainParentKey="os.optSection"
            activeExplainId={activeExplainId}
          />
        ))}
      </div>
    </section>
  );
}
