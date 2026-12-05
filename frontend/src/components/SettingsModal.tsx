import { Contrast, Moon, RotateCcw, Sun, Type, X } from "lucide-react";
import { useEffect } from "react";
import {
  type UiContrast,
  type UiFontSize,
  type UiTheme,
  useUiPrefsStore,
} from "../store/uiPrefsStore";
import { useWorkspaceStore } from "../store/workspaceStore";

const THEME_OPTIONS: { value: UiTheme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const FONT_SIZE_OPTIONS: { value: UiFontSize; label: string }[] = [
  { value: "sm", label: "Small" },
  { value: "md", label: "Medium" },
  { value: "lg", label: "Large" },
];

const CONTRAST_OPTIONS: { value: UiContrast; label: string }[] = [
  { value: "standard", label: "Standard" },
  { value: "high", label: "High" },
];

export function SettingsModal() {
  const isOpen = useWorkspaceStore((s) => s.isSettingsOpen);
  const closeSettings = useWorkspaceStore((s) => s.closeSettings);

  const theme = useUiPrefsStore((s) => s.theme);
  const fontSize = useUiPrefsStore((s) => s.fontSize);
  const contrast = useUiPrefsStore((s) => s.contrast);
  const setTheme = useUiPrefsStore((s) => s.setTheme);
  const setFontSize = useUiPrefsStore((s) => s.setFontSize);
  const setContrast = useUiPrefsStore((s) => s.setContrast);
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
              Display Settings
            </h2>
            <p style={{ color: "var(--ink-muted)" }} className="text-xs">
              Personalize appearance, text size, and contrast
            </p>
          </div>
          <button
            type="button"
            onClick={closeSettings}
            aria-label="Close settings"
            style={{ color: "var(--ink-muted)" }}
            className="rounded-full p-1.5 transition hover:opacity-75"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Appearance (Light / Dark) */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              {theme === "dark" ? (
                <Moon style={{ color: "var(--ink-muted)" }} className="h-3.5 w-3.5" />
              ) : (
                <Sun style={{ color: "var(--ink-muted)" }} className="h-3.5 w-3.5" />
              )}
              <span className="text-xs font-semibold">Appearance</span>
            </div>
            <div
              role="group"
              aria-label="Appearance"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-hairline)",
              }}
              className="grid grid-cols-2 gap-1 rounded-xl border p-1"
            >
              {THEME_OPTIONS.map((opt) => {
                const active = theme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTheme(opt.value)}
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
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font Size (Small / Medium / Large) */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Type style={{ color: "var(--ink-muted)" }} className="h-3.5 w-3.5" />
              <span className="text-xs font-semibold">Font Size</span>
            </div>
            <div
              role="group"
              aria-label="Font Size"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-hairline)",
              }}
              className="grid grid-cols-3 gap-1 rounded-xl border p-1"
            >
              {FONT_SIZE_OPTIONS.map((opt) => {
                const active = fontSize === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFontSize(opt.value)}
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
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Contrast (Standard / High) */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Contrast style={{ color: "var(--ink-muted)" }} className="h-3.5 w-3.5" />
              <span className="text-xs font-semibold">Contrast</span>
            </div>
            <div
              role="group"
              aria-label="Contrast"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-hairline)",
              }}
              className="grid grid-cols-2 gap-1 rounded-xl border p-1"
            >
              {CONTRAST_OPTIONS.map((opt) => {
                const active = contrast === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setContrast(opt.value)}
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
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{ borderColor: "var(--border-hairline)" }}
            className="flex items-center justify-between border-t pt-4"
          >
            <button
              type="button"
              onClick={resetPrefs}
              style={{ color: "var(--ink-muted)" }}
              className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-80"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset defaults</span>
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
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
