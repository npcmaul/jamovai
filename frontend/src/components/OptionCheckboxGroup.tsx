import { type TranslationKey, useT } from "../i18n";

export interface OptionSpec<K extends string> {
  key: K;
  labelKey: TranslationKey;
  hintKey: TranslationKey;
  explainId?: string;
  explainLabelKey?: TranslationKey;
}

interface OptionCheckboxGroupProps<K extends string> {
  titleKey: TranslationKey;
  items: readonly OptionSpec<K>[];
  values: Record<K, boolean>;
  onToggle: (key: K) => void;
  accentVar: "var(--accent-indigo)" | "var(--accent)";
  explainParentKey: TranslationKey;
  activeExplainId: string | null;
}

export function OptionCheckboxGroup<K extends string>({
  titleKey,
  items,
  values,
  onToggle,
  accentVar,
  explainParentKey,
  activeExplainId,
}: OptionCheckboxGroupProps<K>) {
  const { t } = useT();
  const explainParent = t(explainParentKey);

  return (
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
        {t(titleKey)}
      </legend>
      <div className="space-y-1">
        {items.map((item) => (
          <label
            key={item.key}
            data-explain-id={item.explainId}
            data-explain-kind={item.explainId ? "option_control" : undefined}
            data-explain-label={item.explainId ? t(item.explainLabelKey ?? item.labelKey) : undefined}
            data-explain-parent={item.explainId ? explainParent : undefined}
            data-explain-value={item.explainId ? String(values[item.key]) : undefined}
            data-explain-active={
              item.explainId && activeExplainId === item.explainId ? "true" : undefined
            }
            className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 transition"
          >
            <input
              type="checkbox"
              checked={values[item.key]}
              onChange={() => onToggle(item.key)}
              style={{ accentColor: "var(--accent)" }}
              className="mt-0.5 h-3.5 w-3.5 rounded"
            />
            <span className="leading-tight">
              <span style={{ color: "var(--ink-primary)" }} className="block text-xs font-medium">
                {t(item.labelKey)}
              </span>
              <span style={{ color: "var(--ink-muted)" }} className="block text-[11px]">
                {t(item.hintKey)}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
