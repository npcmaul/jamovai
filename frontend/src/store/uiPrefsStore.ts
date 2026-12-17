import { create } from "zustand";

export type UiTheme = "light" | "dark";
export type UiContrast = "standard" | "high";
export type UiFontSize = "sm" | "md" | "lg";
export type UiLanguage = "en" | "id";

export interface UiPrefs {
  theme: UiTheme;
  contrast: UiContrast;
  fontSize: UiFontSize;
  language: UiLanguage;
}

export interface UiPrefsState extends UiPrefs {
  setTheme: (theme: UiTheme) => void;
  setContrast: (contrast: UiContrast) => void;
  setFontSize: (fontSize: UiFontSize) => void;
  setLanguage: (language: UiLanguage) => void;
  toggleLanguage: () => void;
  applyToDocument: () => void;
  resetPrefs: () => void;
  resetForTests: () => void;
}

export const UI_PREFS_STORAGE_KEY = "jamovai.ui_prefs.v1";

export const DEFAULT_UI_PREFS: UiPrefs = {
  theme: "light",
  contrast: "standard",
  fontSize: "md",
  language: "en",
};

function isUiTheme(value: unknown): value is UiTheme {
  return value === "light" || value === "dark";
}

function isUiContrast(value: unknown): value is UiContrast {
  return value === "standard" || value === "high";
}

function isUiFontSize(value: unknown): value is UiFontSize {
  return value === "sm" || value === "md" || value === "lg";
}

function isUiLanguage(value: unknown): value is UiLanguage {
  return value === "en" || value === "id";
}

function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const storage = window.localStorage;
    if (
      storage &&
      typeof storage.getItem === "function" &&
      typeof storage.setItem === "function" &&
      typeof storage.removeItem === "function"
    ) {
      return storage;
    }
  } catch {
    // Ignore restricted storage access
  }
  return null;
}

function loadStoredPrefs(): UiPrefs {
  const storage = getBrowserStorage();
  if (!storage) {
    return { ...DEFAULT_UI_PREFS };
  }
  try {
    const raw = storage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_UI_PREFS };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      theme: isUiTheme(parsed.theme) ? parsed.theme : DEFAULT_UI_PREFS.theme,
      contrast: isUiContrast(parsed.contrast) ? parsed.contrast : DEFAULT_UI_PREFS.contrast,
      fontSize: isUiFontSize(parsed.fontSize) ? parsed.fontSize : DEFAULT_UI_PREFS.fontSize,
      language: isUiLanguage(parsed.language) ? parsed.language : DEFAULT_UI_PREFS.language,
    };
  } catch {
    return { ...DEFAULT_UI_PREFS };
  }
}

function saveStoredPrefs(prefs: UiPrefs): void {
  const storage = getBrowserStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function applyUiPrefsToDocument(prefs: UiPrefs): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  root.setAttribute("data-theme", prefs.theme);
  root.setAttribute("data-contrast", prefs.contrast);
  root.setAttribute("data-font-size", prefs.fontSize);
  root.setAttribute("data-language", prefs.language);
  root.lang = prefs.language;
}

const initialPrefs = loadStoredPrefs();
applyUiPrefsToDocument(initialPrefs);

export const useUiPrefsStore = create<UiPrefsState>((set, get) => {
  const commit = (patch: Partial<UiPrefs>) => {
    const { theme, contrast, fontSize, language } = get();
    const next: UiPrefs = { theme, contrast, fontSize, language, ...patch };
    saveStoredPrefs(next);
    applyUiPrefsToDocument(next);
    set(next);
  };

  return {
    ...initialPrefs,
    setTheme: (theme) => commit({ theme }),
    setContrast: (contrast) => commit({ contrast }),
    setFontSize: (fontSize) => commit({ fontSize }),
    setLanguage: (language) => commit({ language }),
    toggleLanguage: () => commit({ language: get().language === "en" ? "id" : "en" }),
    applyToDocument: () => {
      const { theme, contrast, fontSize, language } = get();
      applyUiPrefsToDocument({ theme, contrast, fontSize, language });
    },
    resetPrefs: () => commit({ ...DEFAULT_UI_PREFS }),
    resetForTests: () => {
      const storage = getBrowserStorage();
      if (storage) {
        try {
          storage.removeItem(UI_PREFS_STORAGE_KEY);
        } catch {
          // Ignore storage errors in test cleanup
        }
      }
      const next = { ...DEFAULT_UI_PREFS };
      applyUiPrefsToDocument(next);
      set(next);
    },
  };
});
