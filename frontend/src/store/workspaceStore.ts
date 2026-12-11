import { create } from "zustand";
import {
  fetchDatasetPreview,
  fetchDatasets,
  fetchDevSettings,
  fetchDevStatus,
  patchDatasetCells,
  runDescriptives,
  runIndependentTTest,
  updateDevSettings,
  uploadDatasetCsv,
} from "../api/client";
import type {
  AnalysisId,
  ColumnInfo,
  DatasetSummary,
  DescriptivesOptions,
  DescriptivesResponse,
  DevSettingsResponse,
  DevStatusResponse,
  IndependentTTestOptions,
  IndependentTTestResponse,
  PreviewCell,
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

export const DEFAULT_DESCRIPTIVES_OPTIONS: DescriptivesOptions = {
  mean: true,
  median: true,
  sd: true,
  se: true,
  minimum: true,
  maximum: true,
  quartiles: false,
  iqr: false,
  shapiro_wilk: true,
  boxplot: true,
};

const DEFAULT_DESCRIPTIVES_VARIABLE_LIMIT = 6;

function pickDefaultDescriptivesVariables(columns: ColumnInfo[]): string[] {
  return columns
    .filter((col) => col.kind === "numeric")
    .slice(0, DEFAULT_DESCRIPTIVES_VARIABLE_LIMIT)
    .map((col) => col.name);
}

function pickGroupingCandidate(columns: ColumnInfo[], dependentVar: string): string {
  const twoLevelCat = columns.find(
    (col) => col.kind === "categorical" && col.unique_count === 2 && col.name !== dependentVar,
  );
  const anyCat = columns.find(
    (col) => col.kind === "categorical" && col.name !== dependentVar,
  );
  const fallback = columns.find((col) => col.name !== dependentVar);
  return twoLevelCat?.name ?? anyCat?.name ?? fallback?.name ?? "";
}

function pickDefaultVariables(columns: ColumnInfo[]): {
  dependentVar: string;
  groupingVar: string;
} {
  const numericCol = columns.find((col) => col.kind === "numeric");
  const dependentVar = numericCol?.name ?? "";
  return { dependentVar, groupingVar: pickGroupingCandidate(columns, dependentVar) };
}

function reconcileSelectionsForColumns(
  columns: ColumnInfo[],
  state: {
    dependentVar: string;
    groupingVar: string;
    descriptivesVariables: string[];
    descriptivesSplitBy: string;
  },
): {
  dependentVar: string;
  groupingVar: string;
  descriptivesVariables: string[];
  descriptivesSplitBy: string;
} {
  const colByName = new Map(columns.map((col) => [col.name, col]));
  const numericCols = columns.filter((col) => col.kind === "numeric");
  const numericNames = new Set(numericCols.map((col) => col.name));

  const descriptivesVariables = state.descriptivesVariables.filter((name) =>
    numericNames.has(name),
  );
  const descriptivesSplitBy =
    state.descriptivesSplitBy &&
    colByName.has(state.descriptivesSplitBy) &&
    !descriptivesVariables.includes(state.descriptivesSplitBy)
      ? state.descriptivesSplitBy
      : "";

  const dependentVar = numericNames.has(state.dependentVar)
    ? state.dependentVar
    : (numericCols.find((col) => col.name !== state.groupingVar)?.name ??
      numericCols[0]?.name ??
      "");
  const groupingVar =
    state.groupingVar && colByName.has(state.groupingVar) && state.groupingVar !== dependentVar
      ? state.groupingVar
      : pickGroupingCandidate(columns, dependentVar);

  return { dependentVar, groupingVar, descriptivesVariables, descriptivesSplitBy };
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
let activeDescriptivesController: AbortController | null = null;
let descriptivesRequestSeq = 0;
let activeCellEditController: AbortController | null = null;
let cellEditQueue: Promise<void> = Promise.resolve();
let pendingCellEditCount = 0;
let cellEditDatasetGen = 0;

function cancelInFlightAnalyses(): void {
  if (activeAnalyzeController) {
    activeAnalyzeController.abort();
    activeAnalyzeController = null;
  }
  if (activeDescriptivesController) {
    activeDescriptivesController.abort();
    activeDescriptivesController = null;
  }
  if (activeCellEditController) {
    activeCellEditController.abort();
    activeCellEditController = null;
  }
  analyzeRequestSeq += 1;
  descriptivesRequestSeq += 1;
  cellEditDatasetGen += 1;
  pendingCellEditCount = 0;
  cellEditQueue = Promise.resolve();
}

export interface WorkspaceState {
  datasets: DatasetSummary[];
  activeDatasetId: string | null;
  previewRows: PreviewRow[];
  columns: ColumnInfo[];
  isLoadingDataset: boolean;
  uploadError: string | null;
  isSavingCell: boolean;
  editError: string | null;

  dependentVar: string;
  groupingVar: string;
  options: IndependentTTestOptions;

  result: IndependentTTestResponse | null;
  isAnalyzing: boolean;
  analyzeError: string | null;

  activeAnalysis: AnalysisId;
  descriptivesVariables: string[];
  descriptivesSplitBy: string;
  descriptivesOptions: DescriptivesOptions;
  descriptivesResult: DescriptivesResponse | null;
  isDescribing: boolean;
  descriptivesError: string | null;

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
  editDatasetCell: (rowIndex: number, column: string, value: PreviewCell) => Promise<boolean>;
  setDependentVar: (column: string) => void;
  setGroupingVar: (column: string) => void;
  toggleOption: (key: keyof IndependentTTestOptions) => void;
  runAnalysis: () => Promise<void>;
  setActiveAnalysis: (analysis: AnalysisId) => void;
  toggleDescriptivesVariable: (column: string) => void;
  setDescriptivesSplitBy: (column: string) => void;
  toggleDescriptivesOption: (key: keyof DescriptivesOptions) => void;
  runDescriptivesAnalysis: () => Promise<void>;
  runActiveAnalysis: () => Promise<void>;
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
  isSavingCell: false,
  editError: null as string | null,
  dependentVar: "",
  groupingVar: "",
  options: { ...DEFAULT_TTEST_OPTIONS },
  result: null as IndependentTTestResponse | null,
  isAnalyzing: false,
  analyzeError: null as string | null,
  activeAnalysis: "independent_ttest" as AnalysisId,
  descriptivesVariables: [] as string[],
  descriptivesSplitBy: "",
  descriptivesOptions: { ...DEFAULT_DESCRIPTIVES_OPTIONS },
  descriptivesResult: null as DescriptivesResponse | null,
  isDescribing: false,
  descriptivesError: null as string | null,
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
    datasetRequestSeq += 1;
    cancelInFlightAnalyses();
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
      descriptivesVariables: [],
      descriptivesSplitBy: "",
      descriptivesResult: null,
      isDescribing: false,
      descriptivesError: null,
      uploadError: null,
      isSavingCell: false,
      editError: null,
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
    cancelInFlightAnalyses();

    set({
      isLoadingDataset: true,
      uploadError: null,
      isSavingCell: false,
      editError: null,
      result: null,
      isAnalyzing: false,
      analyzeError: null,
      descriptivesResult: null,
      isDescribing: false,
      descriptivesError: null,
    });
    try {
      const preview = await fetchDatasetPreview(datasetId, 5000, controller.signal);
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
        descriptivesVariables: pickDefaultDescriptivesVariables(preview.dataset.columns),
        descriptivesSplitBy: "",
        descriptivesResult: null,
        descriptivesError: null,
        isLoadingDataset: false,
      });
      await get().runActiveAnalysis();
    } catch (error) {
      if (isAbortError(error) || seq !== datasetRequestSeq) {
        return;
      }
      const message = error instanceof Error ? error.message : "Failed to load dataset preview.";
      set({
        isLoadingDataset: false,
        analyzeError: message,
        result: null,
        descriptivesError: message,
        descriptivesResult: null,
      });
    }
  },

  uploadCsv: async (file: File) => {
    set({ isLoadingDataset: true, uploadError: null, analyzeError: null, descriptivesError: null });
    try {
      const preview = await uploadDatasetCsv(file);
      if (activeDatasetController) {
        activeDatasetController.abort();
        activeDatasetController = null;
      }
      datasetRequestSeq += 1;
      cancelInFlightAnalyses();
      const { dependentVar, groupingVar } = pickDefaultVariables(preview.dataset.columns);
      set((state) => ({
        datasets: [...state.datasets, preview.dataset],
        activeDatasetId: preview.dataset.id,
        columns: preview.dataset.columns,
        previewRows: preview.rows,
        dependentVar,
        groupingVar,
        result: null,
        isAnalyzing: false,
        analyzeError: null,
        descriptivesVariables: pickDefaultDescriptivesVariables(preview.dataset.columns),
        descriptivesSplitBy: "",
        descriptivesResult: null,
        isDescribing: false,
        descriptivesError: null,
        isSavingCell: false,
        editError: null,
        isLoadingDataset: false,
      }));
      await get().runActiveAnalysis();
    } catch (error) {
      const message = error instanceof Error ? error.message : "CSV upload failed.";
      set({ isLoadingDataset: false, uploadError: message });
    }
  },

  editDatasetCell: async (rowIndex: number, column: string, value: PreviewCell) => {
    const datasetId = get().activeDatasetId;
    if (!datasetId) {
      return false;
    }
    const datasetGen = cellEditDatasetGen;
    pendingCellEditCount += 1;
    set({ isSavingCell: true, editError: null });

    const runPatch = async (): Promise<boolean> => {
      if (datasetGen !== cellEditDatasetGen || get().activeDatasetId !== datasetId) {
        return false;
      }
      const controller = new AbortController();
      activeCellEditController = controller;
      try {
        const response = await patchDatasetCells(
          datasetId,
          [{ row_index: rowIndex, column, value }],
          controller.signal,
        );
        if (datasetGen !== cellEditDatasetGen || get().activeDatasetId !== datasetId) {
          return false;
        }
        set((state) => {
          const nextRows = state.previewRows.slice();
          for (const [idxKey, rowData] of Object.entries(response.updated_rows)) {
            const idx = Number(idxKey);
            if (Number.isInteger(idx) && idx >= 0 && idx < nextRows.length) {
              nextRows[idx] = rowData;
            }
          }
          const reconciled = reconcileSelectionsForColumns(response.dataset.columns, state);
          return {
            previewRows: nextRows,
            columns: response.dataset.columns,
            datasets: state.datasets.map((ds) =>
              ds.id === response.dataset.id ? response.dataset : ds,
            ),
            ...reconciled,
            result: state.activeAnalysis === "descriptives" ? null : state.result,
            descriptivesResult:
              state.activeAnalysis === "independent_ttest" ? null : state.descriptivesResult,
            editError: null,
          };
        });
        return true;
      } catch (error) {
        if (isAbortError(error) || datasetGen !== cellEditDatasetGen) {
          return false;
        }
        const message = error instanceof Error ? error.message : "Failed to update cell.";
        set({ editError: message });
        return false;
      } finally {
        if (activeCellEditController === controller) {
          activeCellEditController = null;
        }
        if (datasetGen === cellEditDatasetGen) {
          pendingCellEditCount = Math.max(0, pendingCellEditCount - 1);
          if (pendingCellEditCount === 0) {
            set({ isSavingCell: false });
          }
        }
      }
    };

    const patchPromise = cellEditQueue.then(runPatch, runPatch);
    cellEditQueue = patchPromise.then(
      () => undefined,
      () => undefined,
    );
    const applied = await patchPromise;
    if (applied && datasetGen === cellEditDatasetGen && get().activeDatasetId === datasetId) {
      await get().runActiveAnalysis();
    }
    return applied;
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

  setActiveAnalysis: (analysis: AnalysisId) => {
    if (get().activeAnalysis === analysis) {
      return;
    }
    set({ activeAnalysis: analysis });
    const state = get();
    if (!state.activeDatasetId) {
      return;
    }
    if (analysis === "descriptives" && state.descriptivesResult === null && !state.isDescribing) {
      void state.runDescriptivesAnalysis();
    }
    if (analysis === "independent_ttest" && state.result === null && !state.isAnalyzing) {
      void state.runAnalysis();
    }
  },

  toggleDescriptivesVariable: (column: string) => {
    set((state) => ({
      descriptivesVariables: state.descriptivesVariables.includes(column)
        ? state.descriptivesVariables.filter((name) => name !== column)
        : [...state.descriptivesVariables, column],
    }));
    void get().runDescriptivesAnalysis();
  },

  setDescriptivesSplitBy: (column: string) => {
    set((state) => ({
      descriptivesSplitBy: column,
      descriptivesVariables: state.descriptivesVariables.filter((name) => name !== column),
    }));
    void get().runDescriptivesAnalysis();
  },

  toggleDescriptivesOption: (key: keyof DescriptivesOptions) => {
    set((state) => ({
      descriptivesOptions: {
        ...state.descriptivesOptions,
        [key]: !state.descriptivesOptions[key],
      },
    }));
    void get().runDescriptivesAnalysis();
  },

  runDescriptivesAnalysis: async () => {
    const { activeDatasetId, descriptivesVariables, descriptivesSplitBy, descriptivesOptions } =
      get();
    if (!activeDatasetId || descriptivesVariables.length === 0) {
      if (activeDescriptivesController) {
        activeDescriptivesController.abort();
        activeDescriptivesController = null;
      }
      descriptivesRequestSeq += 1;
      set({
        descriptivesResult: null,
        isDescribing: false,
        descriptivesError: activeDatasetId ? "Select at least one numeric variable." : null,
      });
      return;
    }

    if (activeDescriptivesController) {
      activeDescriptivesController.abort();
    }
    const controller = new AbortController();
    activeDescriptivesController = controller;
    const seq = ++descriptivesRequestSeq;

    set({ isDescribing: true, descriptivesError: null });

    try {
      const response = await runDescriptives(
        {
          dataset_id: activeDatasetId,
          variables: descriptivesVariables,
          split_by: descriptivesSplitBy || null,
          options: descriptivesOptions,
        },
        controller.signal,
      );
      if (seq !== descriptivesRequestSeq) {
        return;
      }
      set({ descriptivesResult: response, isDescribing: false, descriptivesError: null });
    } catch (error) {
      if (isAbortError(error) || seq !== descriptivesRequestSeq) {
        return;
      }
      const message = error instanceof Error ? error.message : "Descriptives failed.";
      set({ descriptivesResult: null, isDescribing: false, descriptivesError: message });
    }
  },

  runActiveAnalysis: async () => {
    if (get().activeAnalysis === "descriptives") {
      set({ result: null });
      await get().runDescriptivesAnalysis();
      return;
    }
    await get().runAnalysis();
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
    if (activeDatasetController) {
      activeDatasetController.abort();
      activeDatasetController = null;
    }
    datasetRequestSeq = 0;
    cancelInFlightAnalyses();
    analyzeRequestSeq = 0;
    descriptivesRequestSeq = 0;
    cellEditDatasetGen = 0;
    pendingCellEditCount = 0;
    cellEditQueue = Promise.resolve();
    set({
      ...initialDataState,
      options: { ...DEFAULT_TTEST_OPTIONS },
      descriptivesOptions: { ...DEFAULT_DESCRIPTIVES_OPTIONS },
    });
  },
}));
