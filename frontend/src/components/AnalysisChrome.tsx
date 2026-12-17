import { AlertTriangle, Code2 } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";

export function AnalysisErrorAlert({
  section,
  title,
  message,
}: {
  section: string;
  title: string;
  message: string;
}) {
  return (
    <section
      data-explain-section={section}
      style={{
        borderColor: "var(--err-border)",
        backgroundColor: "var(--err-bg)",
        color: "var(--err-ink)",
      }}
      className="border-l-4 px-5 py-4"
    >
      <div role="alert" className="flex items-start gap-3">
        <AlertTriangle style={{ color: "var(--err-border)" }} className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="mt-1 text-xs">{message}</p>
        </div>
      </div>
    </section>
  );
}

export function AnalysisEmptyState({
  section,
  accentVar = "var(--accent)",
  message,
}: {
  section: string;
  accentVar?: string;
  message: string;
}) {
  const { t } = useT();
  return (
    <section data-explain-section={section} className="py-12 text-center">
      <p style={{ color: accentVar }} className="mb-2 text-[11px] font-semibold tracking-wider uppercase">
        {t("ws.resultsDoc")}
      </p>
      <p style={{ color: "var(--ink-muted)" }} className="text-sm">
        {message}
      </p>
    </section>
  );
}

export function AnalysisHeader({
  title,
  subtitle,
  accentVar = "var(--accent)",
  syntaxOpen,
  onToggleSyntax,
  actions,
}: {
  title: string;
  subtitle: ReactNode;
  accentVar?: string;
  syntaxOpen: boolean;
  onToggleSyntax: () => void;
  actions?: ReactNode;
}) {
  const { t } = useT();
  return (
    <header
      style={{ borderColor: "var(--divider-workspace)" }}
      className="flex flex-wrap items-baseline justify-between gap-3 border-b pb-4"
    >
      <div>
        <p style={{ color: accentVar }} className="mb-1 text-[11px] font-semibold tracking-wider uppercase">
          {t("ws.results")}
        </p>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p style={{ color: "var(--ink-muted)" }} className="mt-0.5 text-xs">
          {subtitle}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actions}
        <SyntaxPreviewButton isOpen={syntaxOpen} onToggle={onToggleSyntax} />
      </div>
    </header>
  );
}

export function SyntaxPreviewButton({
  isOpen,
  onToggle,
}: {
  isOpen: boolean;
  onToggle: () => void;
}) {
  const { t } = useT();
  const isActive = useExplainStore((s) => (s.activeTarget?.id === "syntax.preview" ? "true" : undefined));
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      data-explain-id="syntax.preview"
      data-explain-kind="option_control"
      data-explain-label={t("code.syntaxPreview")}
      data-explain-parent={t("ws.resultsDoc")}
      data-explain-active={isActive}
      style={
        isOpen
          ? { backgroundColor: "var(--accent)", borderColor: "var(--accent)", color: "var(--accent-fg)" }
          : { backgroundColor: "var(--bg-document)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }
      }
      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-85"
    >
      <Code2 className="h-3.5 w-3.5" />
      <span>{t("code.syntaxPreview")}</span>
    </button>
  );
}

export function AnalysisNotes({
  notes, explainId, explainKind = "diagnostic_badge", explainParent, explainValue,
}: {
  notes: string[]; explainId?: string; explainKind?: "diagnostic_badge" | "ui_text";
  explainParent?: string; explainValue?: string;
}) {
  const { t } = useT();
  const activeTarget = useExplainStore((s) => s.activeTarget);
  if (notes.length === 0) return null;
  return (
    <section className="space-y-1">
      <h3 className="text-sm font-semibold">{t("code.notes")}</h3>
      <ul style={{ color: "var(--ink-muted)" }} className="list-disc space-y-1 pl-5 text-[11px]">
        {notes.map((note) => {
          const label = note.slice(0, 120);
          return (
            <li
              key={note}
              data-explain-id={explainId} data-explain-kind={explainId ? explainKind : undefined}
              data-explain-label={explainId ? label : undefined} data-explain-parent={explainId ? explainParent : undefined}
              data-explain-value={explainId ? explainValue : undefined}
              data-explain-active={explainId && activeTarget?.id === explainId && activeTarget?.label === label ? "true" : undefined}
            >
              {note}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
