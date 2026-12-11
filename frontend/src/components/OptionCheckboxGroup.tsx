interface OptionSpec<K extends string> {
  key: K;
  label: string;
  hint: string;
  explainId?: string;
  explainLabel?: string;
}

interface OptionCheckboxGroupProps<K extends string> {
  title: string;
  items: OptionSpec<K>[];
  values: Record<K, boolean>;
  onToggle: (key: K) => void;
  accentVar: "var(--accent-indigo)" | "var(--accent)";
  explainParent: string;
  activeExplainId: string | null;
}

export function OptionCheckboxGroup<K extends string>({
  title,
  items,
  values,
  onToggle,
  accentVar,
  explainParent,
  activeExplainId,
}: OptionCheckboxGroupProps<K>) {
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
        {title}
      </legend>
      <div className="space-y-1">
        {items.map((item) => (
          <label
            key={item.key}
            data-explain-id={item.explainId}
            data-explain-kind={item.explainId ? "option_control" : undefined}
            data-explain-label={item.explainId ? (item.explainLabel ?? item.label) : undefined}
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
}
