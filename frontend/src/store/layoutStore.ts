import { create } from "zustand";

export const LAYOUT_STORAGE_KEY = "jamovai.layout.v1";
export const DEFAULT_SIDEBAR_WIDTH = 410;
export const MIN_SIDEBAR_WIDTH = 300;
export const MAX_SIDEBAR_WIDTH = 680;
export const MIN_RESULTS_WIDTH = 360;
export const DIVIDER_WIDTH = 8;

export interface LayoutPrefs {
  sidebarWidth: number;
  sidebarCollapsed: boolean;
}

export interface LayoutState extends LayoutPrefs {
  setSidebarWidth: (width: number, containerWidth?: number) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  resetSidebarWidth: () => void;
  hydrateFromStorage: () => void;
  resetForTests: () => void;
}

export function clampSidebarWidth(width: number, containerWidth?: number): number {
  if (!Number.isFinite(width)) {
    return DEFAULT_SIDEBAR_WIDTH;
  }
  const dynamicMax =
    containerWidth !== undefined && Number.isFinite(containerWidth) && containerWidth > 0
      ? Math.max(
          MIN_SIDEBAR_WIDTH,
          Math.min(
            MAX_SIDEBAR_WIDTH,
            Math.floor(containerWidth - MIN_RESULTS_WIDTH - DIVIDER_WIDTH),
          ),
        )
      : MAX_SIDEBAR_WIDTH;
  return Math.min(dynamicMax, Math.max(MIN_SIDEBAR_WIDTH, Math.round(width)));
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
    return null;
  }
  return null;
}

function loadStoredLayout(): LayoutPrefs {
  const storage = getBrowserStorage();
  if (!storage) {
    return { sidebarWidth: DEFAULT_SIDEBAR_WIDTH, sidebarCollapsed: false };
  }
  try {
    const raw = storage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) {
      return { sidebarWidth: DEFAULT_SIDEBAR_WIDTH, sidebarCollapsed: false };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      sidebarWidth:
        typeof parsed.sidebarWidth === "number"
          ? clampSidebarWidth(parsed.sidebarWidth)
          : DEFAULT_SIDEBAR_WIDTH,
      sidebarCollapsed:
        typeof parsed.sidebarCollapsed === "boolean" ? parsed.sidebarCollapsed : false,
    };
  } catch {
    return { sidebarWidth: DEFAULT_SIDEBAR_WIDTH, sidebarCollapsed: false };
  }
}

function saveStoredLayout(prefs: LayoutPrefs): void {
  const storage = getBrowserStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    return;
  }
}

const initialLayout = loadStoredLayout();

export const useLayoutStore = create<LayoutState>((set, get) => ({
  ...initialLayout,

  setSidebarWidth: (width: number, containerWidth?: number) => {
    const clamped = clampSidebarWidth(width, containerWidth);
    if (clamped === get().sidebarWidth) {
      return;
    }
    const next: LayoutPrefs = {
      sidebarWidth: clamped,
      sidebarCollapsed: get().sidebarCollapsed,
    };
    saveStoredLayout(next);
    set(next);
  },

  setSidebarCollapsed: (collapsed: boolean) => {
    const next: LayoutPrefs = {
      sidebarWidth: get().sidebarWidth,
      sidebarCollapsed: collapsed,
    };
    saveStoredLayout(next);
    set(next);
  },

  toggleSidebar: () => {
    const next: LayoutPrefs = {
      sidebarWidth: get().sidebarWidth,
      sidebarCollapsed: !get().sidebarCollapsed,
    };
    saveStoredLayout(next);
    set(next);
  },

  resetSidebarWidth: () => {
    const next: LayoutPrefs = {
      sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
      sidebarCollapsed: get().sidebarCollapsed,
    };
    saveStoredLayout(next);
    set(next);
  },

  hydrateFromStorage: () => {
    set(loadStoredLayout());
  },

  resetForTests: () => {
    const storage = getBrowserStorage();
    if (storage) {
      try {
        storage.removeItem(LAYOUT_STORAGE_KEY);
      } catch {
        set({ sidebarWidth: DEFAULT_SIDEBAR_WIDTH, sidebarCollapsed: false });
        return;
      }
    }
    set({ sidebarWidth: DEFAULT_SIDEBAR_WIDTH, sidebarCollapsed: false });
  },
}));
