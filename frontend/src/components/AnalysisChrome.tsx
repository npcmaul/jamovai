import { AlertTriangle, Code2 } from "lucide-react";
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

export function SyntaxPreviewButton({
  isOpen,
  onToggle,
}: {
  isOpen: boolean;
  onToggle: () => void;
}) {
  const isActive = useExplainStore((s) => (s.activeTarget?.id === "syntax.preview" ? "true" : undefined));
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      data-explain-id="syntax.preview"
      data-explain-kind="option_control"
      data-explain-label="Syntax Preview"
      data-explain-parent="Results Document"
      data-explain-active={isActive}
      style={
        isOpen
          ? { backgroundColor: "var(--accent)", borderColor: "var(--accent)", color: "var(--accent-fg)" }
          : { backgroundColor: "var(--bg-document)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }
      }
      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-85"
    >
      <Code2 className="h-3.5 w-3.5" />
      <span>Syntax Preview</span>
    </button>
  );
}

export function AnalysisNotes({
  notes, explainId, explainKind = "diagnostic_badge", explainParent, explainValue,
}: {
  notes: string[]; explainId?: string; explainKind?: "diagnostic_badge" | "ui_text";
  explainParent?: string; explainValue?: string;
}) {
  const activeTarget = useExplainStore((s) => s.activeTarget);
  if (notes.length === 0) return null;
  return (
    <section className="space-y-1">
      <h3 className="text-sm font-semibold">Notes</h3>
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
