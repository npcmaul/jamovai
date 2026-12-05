import { create } from "zustand";

export type UiTheme = "light" | "dark";
export type UiContrast = "standard" | "high";
export type UiFontSize = "sm" | "md" | "lg";

export interface UiPrefs {
  theme: UiTheme;
  contrast: UiContrast;
  fontSize: UiFontSize;
}

export interface UiPrefsState extends UiPrefs {
  setTheme: (theme: UiTheme) => void;
  setContrast: (contrast: UiContrast) => void;
  setFontSize: (fontSize: UiFontSize) => void;
  applyToDocument: () => void;
  resetPrefs: () => void;
  resetForTests: () => void;
}

export const UI_PREFS_STORAGE_KEY = "jamovai.ui_prefs.v1";

export const DEFAULT_UI_PREFS: UiPrefs = {
  theme: "light",
  contrast: "standard",
  fontSize: "md",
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
}

const initialPrefs = loadStoredPrefs();
applyUiPrefsToDocument(initialPrefs);

export const useUiPrefsStore = create<UiPrefsState>((set, get) => ({
  ...initialPrefs,

  setTheme: (theme: UiTheme) => {
    const next: UiPrefs = { theme, contrast: get().contrast, fontSize: get().fontSize };
    saveStoredPrefs(next);
    applyUiPrefsToDocument(next);
    set(next);
  },

  setContrast: (contrast: UiContrast) => {
    const next: UiPrefs = { theme: get().theme, contrast, fontSize: get().fontSize };
    saveStoredPrefs(next);
    applyUiPrefsToDocument(next);
    set(next);
  },

  setFontSize: (fontSize: UiFontSize) => {
    const next: UiPrefs = { theme: get().theme, contrast: get().contrast, fontSize };
    saveStoredPrefs(next);
    applyUiPrefsToDocument(next);
    set(next);
  },

  applyToDocument: () => {
    const { theme, contrast, fontSize } = get();
    applyUiPrefsToDocument({ theme, contrast, fontSize });
  },

  resetPrefs: () => {
    const next = { ...DEFAULT_UI_PREFS };
    saveStoredPrefs(next);
    applyUiPrefsToDocument(next);
    set(next);
  },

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
}));
