import { Check, Code2, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../i18n";

interface SyntaxDrawerProps {
  code: string;
}

export function SyntaxDrawer({ code }: SyntaxDrawerProps) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      data-explain-section={t("code.syntaxSection")}
      aria-label={t("code.syntaxSection")}
      style={{
        backgroundColor: "var(--code-bg)",
        borderColor: "var(--code-border)",
        color: "var(--code-ink)",
      }}
      className="overflow-hidden rounded-lg border"
    >
      <div
        style={{
          backgroundColor: "var(--code-header)",
          borderColor: "var(--code-border)",
        }}
        className="flex items-center justify-between border-b px-4 py-2.5"
      >
        <div className="flex items-center gap-2">
          <Code2 style={{ color: "var(--accent)" }} className="h-4 w-4" />
          <h3 className="text-xs font-semibold tracking-wide uppercase">
            {t("code.syntaxHeading")}
          </h3>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          style={{
            backgroundColor: "var(--code-bg)",
            borderColor: "var(--code-border)",
            color: "var(--code-ink)",
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-85"
        >
          {copied ? (
            <>
              <Check style={{ color: "var(--ok-border)" }} className="h-3.5 w-3.5" />
              <span>{t("code.copied")}</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 opacity-75" />
              <span>{t("code.copyPython")}</span>
            </>
          )}
        </button>
      </div>

      <pre className="max-h-80 overflow-auto p-4 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
    </section>
  );
}
