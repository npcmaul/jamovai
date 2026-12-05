import { create } from "zustand";
import {
  fetchDatasetPreview,
  fetchDatasets,
  fetchDevSettings,
  fetchDevStatus,
  runIndependentTTest,
  updateDevSettings,
  uploadDatasetCsv,
} from "../api/client";
import type {
  ColumnInfo,
  DatasetSummary,
  DevSettingsResponse,
  DevStatusResponse,
  IndependentTTestOptions,
  IndependentTTestResponse,
  PreviewRow,
  SettingsUpdateRequest,
} from "../types/api";

export const DEFAULT_TTEST_OPTIONS: IndependentTTestOptions = {
  student_t: true,
  welch_t: true,
  levene: true,
  shapiro_wilk: true,
  cohens_d: true,
  boxplot: true,
};

function pickDefaultVariables(columns: ColumnInfo[]): {
  dependentVar: string;
  groupingVar: string;
} {
  const numericCol = columns.find((col) => col.kind === "numeric");
  const dependentVar = numericCol?.name ?? "";

  const twoLevelCat = columns.find(
    (col) => col.kind === "categorical" && col.unique_count === 2 && col.name !== dependentVar,
  );
  const anyCat = columns.find(
    (col) => col.kind === "categorical" && col.name !== dependentVar,
  );
  const fallback = columns.find((col) => col.name !== dependentVar);
  const groupingVar = twoLevelCat?.name ?? anyCat?.name ?? fallback?.name ?? "";

  return { dependentVar, groupingVar };
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof DOMException
      ? error.name === "AbortError"
      : error instanceof Error && error.name === "AbortError"
  );
}

let activeAnalyzeController: AbortController | null = null;
let analyzeRequestSeq = 0;
let activeDatasetController: AbortController | null = null;
let datasetRequestSeq = 0;

export interface WorkspaceState {
  datasets: DatasetSummary[];
  activeDatasetId: string | null;
  previewRows: PreviewRow[];
  columns: ColumnInfo[];
  isLoadingDataset: boolean;
  uploadError: string | null;

  dependentVar: string;
  groupingVar: string;
  options: IndependentTTestOptions;

  result: IndependentTTestResponse | null;
  isAnalyzing: boolean;
  analyzeError: string | null;

  isSettingsOpen: boolean;

  devStatus: DevStatusResponse | null;
  devSettings: DevSettingsResponse | null;
  isDevSettingsOpen: boolean;
  isLoadingDevSettings: boolean;
  isSavingDevSettings: boolean;
  devSettingsError: string | null;

  initialize: () => Promise<void>;
  selectDataset: (datasetId: string) => Promise<void>;
  clearDataset: () => void;
  uploadCsv: (file: File) => Promise<void>;
  setDependentVar: (column: string) => void;
  setGroupingVar: (column: string) => void;
  toggleOption: (key: keyof IndependentTTestOptions) => void;
  runAnalysis: () => Promise<void>;
  openSettings: () => void;
  closeSettings: () => void;
  loadDevStatus: () => Promise<DevStatusResponse | null>;
  openDevSettings: () => Promise<void>;
  closeDevSettings: () => void;
  saveDevSettings: (payload: SettingsUpdateRequest) => Promise<boolean>;
  resetForTests: () => void;
}

const initialDataState = {
  datasets: [] as DatasetSummary[],
  activeDatasetId: null as string | null,
  previewRows: [] as PreviewRow[],
  columns: [] as ColumnInfo[],
  isLoadingDataset: false,
  uploadError: null as string | null,
  dependentVar: "",
  groupingVar: "",
  options: { ...DEFAULT_TTEST_OPTIONS },
  result: null as IndependentTTestResponse | null,
  isAnalyzing: false,
  analyzeError: null as string | null,
  isSettingsOpen: false,
  devStatus: null as DevStatusResponse | null,
  devSettings: null as DevSettingsResponse | null,
  isDevSettingsOpen: false,
  isLoadingDevSettings: false,
  isSavingDevSettings: false,
  devSettingsError: null as string | null,
};

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  ...initialDataState,

  initialize: async () => {
    set({ isLoadingDataset: true, uploadError: null });
    try {
      const [datasetList, devStatus] = await Promise.all([
        fetchDatasets(),
        fetchDevStatus().catch(() => null),
      ]);
      set({ datasets: datasetList.datasets, devStatus });

      const preferred =
        datasetList.datasets.find((d) => d.id === "study_scores") ?? datasetList.datasets[0];
      if (preferred) {
        await get().selectDataset(preferred.id);
      } else {
        set({ isLoadingDataset: false });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to initialize workspace.";
      set({ isLoadingDataset: false, analyzeError: message });
    }
  },

  clearDataset: () => {
    if (activeDatasetController) {
      activeDatasetController.abort();
      activeDatasetController = null;
    }
    if (activeAnalyzeController) {
      activeAnalyzeController.abort();
      activeAnalyzeController = null;
    }
    datasetRequestSeq += 1;
    analyzeRequestSeq += 1;
    set({
      activeDatasetId: null,
      previewRows: [],
      columns: [],
      dependentVar: "",
      groupingVar: "",
      result: null,
      isLoadingDataset: false,
      isAnalyzing: false,
      analyzeError: null,
      uploadError: null,
    });
  },

  selectDataset: async (datasetId: string) => {
    if (!datasetId) {
      get().clearDataset();
      return;
    }
    if (activeDatasetController) {
      activeDatasetController.abort();
    }
    const controller = new AbortController();
    activeDatasetController = controller;
    const seq = ++datasetRequestSeq;

    set({ isLoadingDataset: true, uploadError: null, analyzeError: null });
    try {
      const preview = await fetchDatasetPreview(datasetId, 15, controller.signal);
      if (seq !== datasetRequestSeq) {
        return;
      }
      const { dependentVar, groupingVar } = pickDefaultVariables(preview.dataset.columns);
      set({
        activeDatasetId: preview.dataset.id,
        columns: preview.dataset.columns,
        previewRows: preview.rows,
        dependentVar,
        groupingVar,
        isLoadingDataset: false,
      });
      await get().runAnalysis();
    } catch (error) {
      if (isAbortError(error) || seq !== datasetRequestSeq) {
        return;
      }
      const message = error instanceof Error ? error.message : "Failed to load dataset preview.";
      set({ isLoadingDataset: false, analyzeError: message, result: null });
    }
  },

  uploadCsv: async (file: File) => {
    set({ isLoadingDataset: true, uploadError: null, analyzeError: null });
    try {
      const preview = await uploadDatasetCsv(file);
      const { dependentVar, groupingVar } = pickDefaultVariables(preview.dataset.columns);
      set((state) => ({
        datasets: [...state.datasets, preview.dataset],
        activeDatasetId: preview.dataset.id,
        columns: preview.dataset.columns,
        previewRows: preview.rows,
        dependentVar,
        groupingVar,
        isLoadingDataset: false,
      }));
      await get().runAnalysis();
    } catch (error) {
      const message = error instanceof Error ? error.message : "CSV upload failed.";
      set({ isLoadingDataset: false, uploadError: message });
    }
  },

  setDependentVar: (column: string) => {
    set({ dependentVar: column });
    void get().runAnalysis();
  },

  setGroupingVar: (column: string) => {
    set({ groupingVar: column });
    void get().runAnalysis();
  },

  toggleOption: (key: keyof IndependentTTestOptions) => {
    set((state) => ({
      options: {
        ...state.options,
        [key]: !state.options[key],
      },
    }));
    void get().runAnalysis();
  },

  runAnalysis: async () => {
    const { activeDatasetId, dependentVar, groupingVar, options } = get();
    if (!activeDatasetId || !dependentVar || !groupingVar) {
      set({
        result: null,
        isAnalyzing: false,
        analyzeError:
          activeDatasetId && (!dependentVar || !groupingVar)
            ? "Select both a numeric dependent variable and a 2-level grouping variable."
            : null,
      });
      return;
    }

    if (activeAnalyzeController) {
      activeAnalyzeController.abort();
    }
    const controller = new AbortController();
    activeAnalyzeController = controller;
    const seq = ++analyzeRequestSeq;

    set({ isAnalyzing: true, analyzeError: null });

    try {
      const response = await runIndependentTTest(
        {
          dataset_id: activeDatasetId,
          dependent_var: dependentVar,
          grouping_var: groupingVar,
          options,
        },
        controller.signal,
      );
      if (seq !== analyzeRequestSeq) {
        return;
      }
      set({ result: response, isAnalyzing: false, analyzeError: null });
    } catch (error) {
      if (isAbortError(error) || seq !== analyzeRequestSeq) {
        return;
      }
      const message = error instanceof Error ? error.message : "Analysis failed.";
      set({ result: null, isAnalyzing: false, analyzeError: message });
    }
  },

  openSettings: () => set({ isSettingsOpen: true }),

  closeSettings: () => set({ isSettingsOpen: false }),

  loadDevStatus: async () => {
    try {
      const status = await fetchDevStatus();
      set({ devStatus: status });
      return status;
    } catch {
      return get().devStatus;
    }
  },

  openDevSettings: async () => {
    set({ isDevSettingsOpen: true, isLoadingDevSettings: true, devSettingsError: null });
    try {
      const status = await fetchDevStatus();
      set({ devStatus: status });
      if (status.dev_settings_enabled) {
        const settings = await fetchDevSettings();
        set({ devSettings: settings, isLoadingDevSettings: false, devSettingsError: null });
      } else {
        set({ devSettings: null, isLoadingDevSettings: false, devSettingsError: null });
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to load developer settings.";
      set({ isLoadingDevSettings: false, devSettingsError: message });
    }
  },

  closeDevSettings: () => set({ isDevSettingsOpen: false, devSettingsError: null }),

  saveDevSettings: async (payload: SettingsUpdateRequest) => {
    set({ isSavingDevSettings: true, devSettingsError: null });
    try {
      const updated = await updateDevSettings(payload);
      const status = await fetchDevStatus().catch(() => get().devStatus);
      set({
        devSettings: updated,
        devStatus: status,
        isSavingDevSettings: false,
        devSettingsError: null,
      });
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to save developer settings.";
      set({ isSavingDevSettings: false, devSettingsError: message });
      return false;
    }
  },

  resetForTests: () => {
    if (activeAnalyzeController) {
      activeAnalyzeController.abort();
      activeAnalyzeController = null;
    }
    if (activeDatasetController) {
      activeDatasetController.abort();
      activeDatasetController = null;
    }
    analyzeRequestSeq = 0;
    datasetRequestSeq = 0;
    set({ ...initialDataState, options: { ...DEFAULT_TTEST_OPTIONS } });
  },
}));
