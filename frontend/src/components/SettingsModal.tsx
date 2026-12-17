import { Contrast, Languages, Moon, RotateCcw, Sun, Type, X } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { type TranslationKey, useT } from "../i18n";
import {
  type UiContrast,
  type UiFontSize,
  type UiLanguage,
  type UiTheme,
  useUiPrefsStore,
} from "../store/uiPrefsStore";
import { useWorkspaceStore } from "../store/workspaceStore";

function OptionGroup<T extends string>({
  icon,
  label,
  value,
  options,
  colsClass,
  onChange,
  t,
}: {
  icon: ReactNode;
  label: string;
  value: T;
  options: readonly { value: T; labelKey: TranslationKey }[];
  colsClass: string;
  onChange: (next: T) => void;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {icon}
        <span className="text-xs font-semibold">{label}</span>
      </div>
      <div
        role="group"
        aria-label={label}
        style={{ backgroundColor: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
        className={`grid ${colsClass} gap-1 rounded-xl border p-1`}
      >
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              style={
                active
                  ? {
                      backgroundColor: "var(--bg-surface)",
                      color: "var(--ink-primary)",
                      borderColor: "var(--border-hairline)",
                    }
                  : {
                      backgroundColor: "transparent",
                      color: "var(--ink-muted)",
                      borderColor: "transparent",
                    }
              }
              className="rounded-lg border px-3 py-1.5 text-xs font-medium transition"
            >
              {t(opt.labelKey)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const THEME_OPTIONS: { value: UiTheme; labelKey: TranslationKey }[] = [
  { value: "light", labelKey: "settings.theme.light" },
  { value: "dark", labelKey: "settings.theme.dark" },
];

const FONT_SIZE_OPTIONS: { value: UiFontSize; labelKey: TranslationKey }[] = [
  { value: "sm", labelKey: "settings.font.sm" },
  { value: "md", labelKey: "settings.font.md" },
  { value: "lg", labelKey: "settings.font.lg" },
];

const CONTRAST_OPTIONS: { value: UiContrast; labelKey: TranslationKey }[] = [
  { value: "standard", labelKey: "settings.contrast.standard" },
  { value: "high", labelKey: "settings.contrast.high" },
];

const LANGUAGE_OPTIONS: { value: UiLanguage; labelKey: TranslationKey }[] = [
  { value: "en", labelKey: "settings.lang.en" },
  { value: "id", labelKey: "settings.lang.id" },
];

export function SettingsModal() {
  const { t } = useT();
  const isOpen = useWorkspaceStore((s) => s.isSettingsOpen);
  const closeSettings = useWorkspaceStore((s) => s.closeSettings);

  const theme = useUiPrefsStore((s) => s.theme);
  const fontSize = useUiPrefsStore((s) => s.fontSize);
  const contrast = useUiPrefsStore((s) => s.contrast);
  const language = useUiPrefsStore((s) => s.language);
  const setTheme = useUiPrefsStore((s) => s.setTheme);
  const setFontSize = useUiPrefsStore((s) => s.setFontSize);
  const setContrast = useUiPrefsStore((s) => s.setContrast);
  const setLanguage = useUiPrefsStore((s) => s.setLanguage);
  const resetPrefs = useUiPrefsStore((s) => s.resetPrefs);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeSettings();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, closeSettings]);

  if (!isOpen) {
    return null;
  }

  const iconStyle = { color: "var(--ink-muted)" };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          closeSettings();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
          color: "var(--ink-primary)",
          boxShadow: "var(--bubble-shadow)",
        }}
        className="w-full max-w-md rounded-2xl border"
      >
        <div
          style={{ borderColor: "var(--border-hairline)" }}
          className="flex items-center justify-between border-b px-5 py-4"
        >
          <div>
            <h2 id="settings-modal-title" className="text-sm font-semibold tracking-tight">
              {t("settings.title")}
            </h2>
            <p style={{ color: "var(--ink-muted)" }} className="text-xs">
              {t("settings.subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={closeSettings}
            aria-label={t("settings.close")}
            style={iconStyle}
            className="rounded-full p-1.5 transition hover:opacity-75"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <OptionGroup
            icon={
              theme === "dark" ? (
                <Moon style={iconStyle} className="h-3.5 w-3.5" />
              ) : (
                <Sun style={iconStyle} className="h-3.5 w-3.5" />
              )
            }
            label={t("settings.appearance")}
            value={theme}
            options={THEME_OPTIONS}
            colsClass="grid-cols-2"
            onChange={setTheme}
            t={t}
          />
          <OptionGroup
            icon={<Type style={iconStyle} className="h-3.5 w-3.5" />}
            label={t("settings.fontSize")}
            value={fontSize}
            options={FONT_SIZE_OPTIONS}
            colsClass="grid-cols-3"
            onChange={setFontSize}
            t={t}
          />
          <OptionGroup
            icon={<Contrast style={iconStyle} className="h-3.5 w-3.5" />}
            label={t("settings.contrast")}
            value={contrast}
            options={CONTRAST_OPTIONS}
            colsClass="grid-cols-2"
            onChange={setContrast}
            t={t}
          />
          <OptionGroup
            icon={<Languages style={iconStyle} className="h-3.5 w-3.5" />}
            label={t("settings.language")}
            value={language}
            options={LANGUAGE_OPTIONS}
            colsClass="grid-cols-2"
            onChange={setLanguage}
            t={t}
          />

          <div
            style={{ borderColor: "var(--border-hairline)" }}
            className="flex items-center justify-between border-t pt-4"
          >
            <button
              type="button"
              onClick={resetPrefs}
              style={iconStyle}
              className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-80"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t("settings.reset")}</span>
            </button>

            <button
              type="button"
              onClick={closeSettings}
              style={{
                backgroundColor: "var(--btn-primary-bg)",
                color: "var(--btn-primary-fg)",
              }}
              className="rounded-xl px-4 py-1.5 text-xs font-medium transition hover:opacity-90"
            >
              {t("settings.done")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
