import { Languages } from "lucide-react";
import { useT } from "../i18n";
import { useUiPrefsStore } from "../store/uiPrefsStore";

export function LanguageToggle() {
  const { language, t } = useT();
  const toggleLanguage = useUiPrefsStore((s) => s.toggleLanguage);

  return (
    <button
      type="button"
      data-testid="language-toggle"
      aria-label={t("lang.toggleAria")}
      aria-pressed={language === "id"}
      title={t("lang.toggleTitle")}
      onClick={(event) => {
        if (!event.ctrlKey && !event.metaKey) {
          toggleLanguage();
        }
      }}
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-hairline)",
        color: "var(--ink-primary)",
      }}
      className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-80"
    >
      <Languages style={{ color: "var(--accent-indigo)" }} className="h-3.5 w-3.5" />
      <span className={language === "en" ? "font-semibold" : "opacity-55"}>EN</span>
      <span aria-hidden="true" className="opacity-40">/</span>
      <span className={language === "id" ? "font-semibold" : "opacity-55"}>ID</span>
    </button>
  );
}
