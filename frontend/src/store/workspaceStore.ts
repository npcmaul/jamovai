import { create } from "zustand";
import {
  fetchDatasetPreview,
  fetchDatasets,
  fetchDevSettings,
  fetchDevStatus,
  patchDatasetCells,
  patchDatasetVariable,
  runDescriptives,
  runIndependentTTest,
  runOneWayAnova,
  runOneSampleTTest,
  runPairedTTest,
  updateDevSettings,
  uploadDatasetCsv,
} from "../api/client";
import {
  isNumericOutcomeColumn,
  type AnalysisId,
  type AnovaOptions,
  type ColumnInfo,
  type DatasetSummary,
  type DescriptivesOptions,
  type DescriptivesResponse,
  type DevSettingsResponse,
  type DevStatusResponse,
  type IndependentTTestOptions,
  type IndependentTTestResponse,
  type OneWayAnovaResponse,
  type OneSampleTTestOptions,
  type OneSampleTTestResponse,
  type PairedTTestOptions,
  type PairedTTestResponse,
  type PreviewCell,
  type PreviewRow,
  type SettingsUpdateRequest,
  type VariableUpdateRequest,
} from "../types/api";

export const DEFAULT_TTEST_OPTIONS: IndependentTTestOptions = {
  student_t: true,
  welch_t: true,
  levene: true,
  shapiro_wilk: true,
  cohens_d: true,
  boxplot: true,
};

export const DEFAULT_PAIRED_OPTIONS: PairedTTestOptions = {
  student_t: true,
  cohens_d: true,
  shapiro_wilk: true,
  descriptives: true,
  boxplot: true,
};

export const DEFAULT_ONE_SAMPLE_OPTIONS: OneSampleTTestOptions = {
  student_t: true,
  cohens_d: true,
  shapiro_wilk: true,
  descriptives: true,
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

export const DEFAULT_ANOVA_OPTIONS: AnovaOptions = {
  fisher: true,
  welch: true,
  effect_size: true,
  levene: true,
  shapiro_wilk: true,
  tukey: false,
  games_howell: false,
  boxplot: false,
};

const DEFAULT_DESCRIPTIVES_VARIABLE_LIMIT = 6;

function pickDefaultDescriptivesVariables(columns: ColumnInfo[]): string[] {
  return columns
    .filter(isNumericOutcomeColumn)
    .slice(0, DEFAULT_DESCRIPTIVES_VARIABLE_LIMIT)
    .map((col) => col.name);
}

function pickGroupingCandidate(
  columns: ColumnInfo[],
  dependentVar: string,
): string {
  const twoLevelCat = columns.find(
    (col) =>
      col.kind === "categorical" &&
      col.unique_count === 2 &&
      col.name !== dependentVar,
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
  const numericCol = columns.find(isNumericOutcomeColumn);
  const dependentVar = numericCol?.name ?? "";
  return {
    dependentVar,
    groupingVar: pickGroupingCandidate(columns, dependentVar),
  };
}

function pickPairedVariables(columns: ColumnInfo[]): {
  pairedVariable1: string;
  pairedVariable2: string;
} {
  const numeric = columns.filter(isNumericOutcomeColumn);
  return {
    pairedVariable1: numeric[0]?.name ?? "",
    pairedVariable2: numeric[1]?.name ?? "",
  };
}

function reconcileSelectionsForColumns(
  columns: ColumnInfo[],
  state: {
    dependentVar: string;
    groupingVar: string;
    descriptivesVariables: string[];
    descriptivesSplitBy: string;
    pairedVariable1: string;
    pairedVariable2: string;
    oneSampleVariable: string;
  },
): {
  dependentVar: string;
  groupingVar: string;
  descriptivesVariables: string[];
  descriptivesSplitBy: string;
  pairedVariable1: string;
  pairedVariable2: string;
  oneSampleVariable: string;
} {
  const colByName = new Map(columns.map((col) => [col.name, col]));
  const numericCols = columns.filter(isNumericOutcomeColumn);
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
    state.groupingVar &&
    colByName.has(state.groupingVar) &&
    state.groupingVar !== dependentVar
      ? state.groupingVar
      : pickGroupingCandidate(columns, dependentVar);

  const pairedVariable1 = numericNames.has(state.pairedVariable1)
    ? state.pairedVariable1
    : (numericCols.find((col) => col.name !== state.pairedVariable2)?.name ??
      numericCols[0]?.name ??
      "");
  const pairedVariable2 =
    state.pairedVariable2 &&
    numericNames.has(state.pairedVariable2) &&
    state.pairedVariable2 !== pairedVariable1
      ? state.pairedVariable2
      : (numericCols.find((col) => col.name !== pairedVariable1)?.name ?? "");
  const oneSampleVariable = numericNames.has(state.oneSampleVariable)
    ? state.oneSampleVariable
    : (numericCols[0]?.name ?? "");

  return {
    dependentVar,
    groupingVar,
    descriptivesVariables,
    descriptivesSplitBy,
    pairedVariable1,
    pairedVariable2,
    oneSampleVariable,
  };
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

let activeAnalyzeController: AbortController | null = null;
let analyzeRequestSeq = 0;
let activeDatasetController: AbortController | null = null;
let datasetRequestSeq = 0;
let activeDescriptivesController: AbortController | null = null;
let descriptivesRequestSeq = 0;
let activeAnovaController: AbortController | null = null;
let anovaRequestSeq = 0;
let activePairedController: AbortController | null = null;
let pairedRequestSeq = 0;
let activeOneSampleController: AbortController | null = null;
let oneSampleRequestSeq = 0;
let activeDatasetMutationController: AbortController | null = null;
let datasetMutationQueue: Promise<void> = Promise.resolve();
let pendingCellMutationCount = 0;
let pendingVariableMutationCount = 0;
let datasetMutationGen = 0;

function cancelInFlightAnalyses(): void {
  if (activeAnalyzeController) {
    activeAnalyzeController.abort();
    activeAnalyzeController = null;
  }
  if (activeDescriptivesController) {
    activeDescriptivesController.abort();
    activeDescriptivesController = null;
  }
  if (activeAnovaController) {
    activeAnovaController.abort();
    activeAnovaController = null;
  }
  if (activePairedController) {
    activePairedController.abort();
    activePairedController = null;
  }
  if (activeOneSampleController) {
    activeOneSampleController.abort();
    activeOneSampleController = null;
  }
  if (activeDatasetMutationController) {
    activeDatasetMutationController.abort();
    activeDatasetMutationController = null;
  }
  analyzeRequestSeq += 1;
  descriptivesRequestSeq += 1;
  anovaRequestSeq += 1;
  pairedRequestSeq += 1;
  oneSampleRequestSeq += 1;
  datasetMutationGen += 1;
  pendingCellMutationCount = 0;
  pendingVariableMutationCount = 0;
  datasetMutationQueue = Promise.resolve();
}

async function runInDatasetMutationQueue(
  datasetId: string,
  execute: (signal: AbortSignal, isCurrent: () => boolean) => Promise<boolean>,
  onError: (message: string) => void,
  fallbackError: string,
  onFinally: (isCurrent: () => boolean) => void,
): Promise<boolean> {
  const mutationGen = datasetMutationGen;
  const isCurrent = () =>
    mutationGen === datasetMutationGen &&
    useWorkspaceStore.getState().activeDatasetId === datasetId;

  const runStep = async (): Promise<boolean> => {
    if (!isCurrent()) {
      return false;
    }
    const controller = new AbortController();
    activeDatasetMutationController = controller;
    try {
      return await execute(controller.signal, isCurrent);
    } catch (error) {
      if (isAbortError(error) || !isCurrent()) {
        return false;
      }
      onError(error instanceof Error ? error.message : fallbackError);
      return false;
    } finally {
      if (activeDatasetMutationController === controller) {
        activeDatasetMutationController = null;
      }
      onFinally(isCurrent);
    }
  };

  const queued = datasetMutationQueue.then(runStep, runStep);
  datasetMutationQueue = queued.then(
    () => undefined,
    () => undefined,
  );
  const applied = await queued;
  if (applied && isCurrent()) {
    await useWorkspaceStore.getState().runActiveAnalysis();
  }
  return applied;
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
  editingVariableColumn: string | null;
  isSavingVariable: boolean;
  variableError: string | null;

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

  anovaOptions: AnovaOptions;
  anovaResult: OneWayAnovaResponse | null;
  isAnovaRunning: boolean;
  anovaError: string | null;

  pairedVariable1: string;
  pairedVariable2: string;
  pairedOptions: PairedTTestOptions;
  pairedResult: PairedTTestResponse | null;
  isPairedRunning: boolean;
  pairedError: string | null;

  oneSampleVariable: string;
  oneSampleTestValue: number;
  oneSampleOptions: OneSampleTTestOptions;
  oneSampleResult: OneSampleTTestResponse | null;
  isOneSampleRunning: boolean;
  oneSampleError: string | null;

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
  editDatasetCell: (
    rowIndex: number,
    column: string,
    value: PreviewCell,
  ) => Promise<boolean>;
  openVariableEditor: (columnName: string) => void;
  closeVariableEditor: () => void;
  updateVariableMetadata: (
    columnName: string,
    update: VariableUpdateRequest,
  ) => Promise<boolean>;
  setDependentVar: (column: string) => void;
  setGroupingVar: (column: string) => void;
  toggleOption: (key: keyof IndependentTTestOptions) => void;
  runAnalysis: () => Promise<void>;
  setActiveAnalysis: (analysis: AnalysisId) => void;
  toggleDescriptivesVariable: (column: string) => void;
  setDescriptivesSplitBy: (column: string) => void;
  toggleDescriptivesOption: (key: keyof DescriptivesOptions) => void;
  runDescriptivesAnalysis: () => Promise<void>;
  setAnovaDependentVar: (column: string) => void;
  setAnovaGroupingVar: (column: string) => void;
  toggleAnovaOption: (key: keyof AnovaOptions) => void;
  runAnovaAnalysis: () => Promise<void>;
  setPairedVariable1: (column: string) => void;
  setPairedVariable2: (column: string) => void;
  togglePairedOption: (key: keyof PairedTTestOptions) => void;
  runPairedAnalysis: () => Promise<void>;
  setOneSampleVariable: (column: string) => void;
  setOneSampleTestValue: (value: number) => void;
  toggleOneSampleOption: (key: keyof OneSampleTTestOptions) => void;
  runOneSampleAnalysis: () => Promise<void>;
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
  editingVariableColumn: null as string | null,
  isSavingVariable: false,
  variableError: null as string | null,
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
  anovaOptions: { ...DEFAULT_ANOVA_OPTIONS },
  anovaResult: null as OneWayAnovaResponse | null,
  isAnovaRunning: false,
  anovaError: null as string | null,
  pairedVariable1: "",
  pairedVariable2: "",
  pairedOptions: { ...DEFAULT_PAIRED_OPTIONS },
  pairedResult: null as PairedTTestResponse | null,
  isPairedRunning: false,
  pairedError: null as string | null,
  oneSampleVariable: "",
  oneSampleTestValue: 0,
  oneSampleOptions: { ...DEFAULT_ONE_SAMPLE_OPTIONS },
  oneSampleResult: null as OneSampleTTestResponse | null,
  isOneSampleRunning: false,
  oneSampleError: null as string | null,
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
        datasetList.datasets.find((d) => d.id === "study_scores") ??
        datasetList.datasets[0];
      if (preferred) {
        await get().selectDataset(preferred.id);
      } else {
        set({ isLoadingDataset: false });
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to initialize workspace.";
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
      anovaResult: null,
      isAnovaRunning: false,
      anovaError: null,
      pairedVariable1: "",
      pairedVariable2: "",
      pairedResult: null,
      isPairedRunning: false,
      pairedError: null,
      oneSampleVariable: "",
      oneSampleTestValue: 0,
      oneSampleResult: null,
      isOneSampleRunning: false,
      oneSampleError: null,
      uploadError: null,
      isSavingCell: false,
      editError: null,
      editingVariableColumn: null,
      isSavingVariable: false,
      variableError: null,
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
      editingVariableColumn: null,
      isSavingVariable: false,
      variableError: null,
      result: null,
      isAnalyzing: false,
      analyzeError: null,
      descriptivesResult: null,
      isDescribing: false,
      descriptivesError: null,
      anovaResult: null,
      isAnovaRunning: false,
      anovaError: null,
      pairedResult: null,
      isPairedRunning: false,
      pairedError: null,
      oneSampleResult: null,
      isOneSampleRunning: false,
      oneSampleError: null,
    });
    try {
      const preview = await fetchDatasetPreview(
        datasetId,
        5000,
        controller.signal,
      );
      if (seq !== datasetRequestSeq) {
        return;
      }
      const { dependentVar, groupingVar } = pickDefaultVariables(
        preview.dataset.columns,
      );
      const pairedDefaults = pickPairedVariables(preview.dataset.columns);
      set({
        activeDatasetId: preview.dataset.id,
        columns: preview.dataset.columns,
        previewRows: preview.rows,
        dependentVar,
        groupingVar,
        descriptivesVariables: pickDefaultDescriptivesVariables(
          preview.dataset.columns,
        ),
        descriptivesSplitBy: "",
        descriptivesResult: null,
        descriptivesError: null,
        anovaResult: null,
        anovaError: null,
        ...pairedDefaults,
        oneSampleVariable: dependentVar,
        oneSampleTestValue: 0,
        pairedResult: null,
        pairedError: null,
        oneSampleResult: null,
        oneSampleError: null,
        isLoadingDataset: false,
      });
      await get().runActiveAnalysis();
    } catch (error) {
      if (isAbortError(error) || seq !== datasetRequestSeq) {
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : "Failed to load dataset preview.";
      set({
        isLoadingDataset: false,
        analyzeError: message,
        result: null,
        descriptivesError: message,
        descriptivesResult: null,
        anovaError: message,
        anovaResult: null,
        pairedError: message,
        pairedResult: null,
        oneSampleError: message,
        oneSampleResult: null,
      });
    }
  },

  uploadCsv: async (file: File) => {
    set({
      isLoadingDataset: true,
      uploadError: null,
      analyzeError: null,
      descriptivesError: null,
      anovaError: null,
      pairedError: null,
      oneSampleError: null,
    });
    try {
      const preview = await uploadDatasetCsv(file);
      if (activeDatasetController) {
        activeDatasetController.abort();
        activeDatasetController = null;
      }
      datasetRequestSeq += 1;
      cancelInFlightAnalyses();
      const { dependentVar, groupingVar } = pickDefaultVariables(
        preview.dataset.columns,
      );
      const pairedDefaults = pickPairedVariables(preview.dataset.columns);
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
        descriptivesVariables: pickDefaultDescriptivesVariables(
          preview.dataset.columns,
        ),
        descriptivesSplitBy: "",
        descriptivesResult: null,
        isDescribing: false,
        descriptivesError: null,
        anovaResult: null,
        isAnovaRunning: false,
        anovaError: null,
        ...pairedDefaults,
        oneSampleVariable: dependentVar,
        oneSampleTestValue: 0,
        pairedResult: null,
        isPairedRunning: false,
        pairedError: null,
        oneSampleResult: null,
        isOneSampleRunning: false,
        oneSampleError: null,
        isSavingCell: false,
        editError: null,
        editingVariableColumn: null,
        isSavingVariable: false,
        variableError: null,
        isLoadingDataset: false,
      }));
      await get().runActiveAnalysis();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "CSV upload failed.";
      set({ isLoadingDataset: false, uploadError: message });
    }
  },

  editDatasetCell: async (
    rowIndex: number,
    column: string,
    value: PreviewCell,
  ) => {
    const datasetId = get().activeDatasetId;
    if (!datasetId) {
      return false;
    }
    pendingCellMutationCount += 1;
    set({ isSavingCell: true, editError: null });

    return runInDatasetMutationQueue(
      datasetId,
      async (signal, isCurrent) => {
        const response = await patchDatasetCells(
          datasetId,
          [{ row_index: rowIndex, column, value }],
          signal,
        );
        if (!isCurrent()) {
          return false;
        }
        set((state) => {
          const nextRows = state.previewRows.slice();
          for (const [idxKey, rowData] of Object.entries(
            response.updated_rows,
          )) {
            const idx = Number(idxKey);
            if (Number.isInteger(idx) && idx >= 0 && idx < nextRows.length) {
              nextRows[idx] = rowData;
            }
          }
          const reconciled = reconcileSelectionsForColumns(
            response.dataset.columns,
            state,
          );
          return {
            previewRows: nextRows,
            columns: response.dataset.columns,
            datasets: state.datasets.map((ds) =>
              ds.id === response.dataset.id ? response.dataset : ds,
            ),
            ...reconciled,
            result:
              state.activeAnalysis === "independent_ttest"
                ? state.result
                : null,
            descriptivesResult:
              state.activeAnalysis === "descriptives"
                ? state.descriptivesResult
                : null,
            anovaResult:
              state.activeAnalysis === "one_way_anova"
                ? state.anovaResult
                : null,
            pairedResult:
              state.activeAnalysis === "paired_ttest"
                ? state.pairedResult
                : null,
            oneSampleResult:
              state.activeAnalysis === "one_sample_ttest"
                ? state.oneSampleResult
                : null,
            editError: null,
          };
        });
        return true;
      },
      (message) => set({ editError: message }),
      "Failed to update cell.",
      (isCurrent) => {
        if (isCurrent()) {
          pendingCellMutationCount = Math.max(0, pendingCellMutationCount - 1);
          if (pendingCellMutationCount === 0) {
            set({ isSavingCell: false });
          }
        }
      },
    );
  },

  openVariableEditor: (columnName: string) =>
    set({ editingVariableColumn: columnName, variableError: null }),

  closeVariableEditor: () =>
    set({ editingVariableColumn: null, variableError: null }),

  updateVariableMetadata: async (
    columnName: string,
    update: VariableUpdateRequest,
  ) => {
    const datasetId = get().activeDatasetId;
    if (!datasetId) {
      return false;
    }
    pendingVariableMutationCount += 1;
    set({ isSavingVariable: true, variableError: null });

    return runInDatasetMutationQueue(
      datasetId,
      async (signal, isCurrent) => {
        const response = await patchDatasetVariable(
          datasetId,
          columnName,
          update,
          signal,
        );
        if (!isCurrent()) {
          return false;
        }
        set((state) => {
          const prevName = response.previous_name;
          const nextName = response.updated_column.name;
          const renamedRows =
            prevName === nextName
              ? state.previewRows
              : state.previewRows.map((row) => {
                  const nextRow: PreviewRow = {};
                  for (const [key, val] of Object.entries(row)) {
                    nextRow[key === prevName ? nextName : key] = val;
                  }
                  return nextRow;
                });
          const renamedState = {
            dependentVar:
              state.dependentVar === prevName ? nextName : state.dependentVar,
            groupingVar:
              state.groupingVar === prevName ? nextName : state.groupingVar,
            descriptivesVariables: state.descriptivesVariables.map((name) =>
              name === prevName ? nextName : name,
            ),
            descriptivesSplitBy:
              state.descriptivesSplitBy === prevName
                ? nextName
                : state.descriptivesSplitBy,
            pairedVariable1:
              state.pairedVariable1 === prevName
                ? nextName
                : state.pairedVariable1,
            pairedVariable2:
              state.pairedVariable2 === prevName
                ? nextName
                : state.pairedVariable2,
            oneSampleVariable:
              state.oneSampleVariable === prevName
                ? nextName
                : state.oneSampleVariable,
          };
          const reconciled = reconcileSelectionsForColumns(
            response.dataset.columns,
            renamedState,
          );
          return {
            previewRows: renamedRows,
            columns: response.dataset.columns,
            datasets: state.datasets.map((ds) =>
              ds.id === response.dataset.id ? response.dataset : ds,
            ),
            ...reconciled,
            editingVariableColumn:
              state.editingVariableColumn === prevName
                ? null
                : state.editingVariableColumn,
            result:
              state.activeAnalysis === "independent_ttest"
                ? state.result
                : null,
            descriptivesResult:
              state.activeAnalysis === "descriptives"
                ? state.descriptivesResult
                : null,
            anovaResult:
              state.activeAnalysis === "one_way_anova"
                ? state.anovaResult
                : null,
            pairedResult:
              state.activeAnalysis === "paired_ttest"
                ? state.pairedResult
                : null,
            oneSampleResult:
              state.activeAnalysis === "one_sample_ttest"
                ? state.oneSampleResult
                : null,
            variableError: null,
          };
        });
        return true;
      },
      (message) =>
        set((state) =>
          state.editingVariableColumn === columnName
            ? { variableError: message }
            : {},
        ),
      "Failed to update variable.",
      (isCurrent) => {
        if (isCurrent()) {
          pendingVariableMutationCount = Math.max(
            0,
            pendingVariableMutationCount - 1,
          );
          if (pendingVariableMutationCount === 0) {
            set({ isSavingVariable: false });
          }
        }
      },
    );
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
      if (activeAnalyzeController) {
        activeAnalyzeController.abort();
        activeAnalyzeController = null;
      }
      analyzeRequestSeq += 1;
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
      const message =
        error instanceof Error ? error.message : "Analysis failed.";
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
    if (
      analysis === "descriptives" &&
      state.descriptivesResult === null &&
      !state.isDescribing
    ) {
      void state.runDescriptivesAnalysis();
    }
    if (
      analysis === "independent_ttest" &&
      state.result === null &&
      !state.isAnalyzing
    ) {
      void state.runAnalysis();
    }
    if (
      analysis === "one_way_anova" &&
      state.anovaResult === null &&
      !state.isAnovaRunning
    ) {
      void state.runAnovaAnalysis();
    }
    if (
      analysis === "paired_ttest" &&
      state.pairedResult === null &&
      !state.isPairedRunning
    ) {
      void state.runPairedAnalysis();
    }
    if (
      analysis === "one_sample_ttest" &&
      state.oneSampleResult === null &&
      !state.isOneSampleRunning
    ) {
      void state.runOneSampleAnalysis();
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
      descriptivesVariables: state.descriptivesVariables.filter(
        (name) => name !== column,
      ),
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
    const {
      activeDatasetId,
      descriptivesVariables,
      descriptivesSplitBy,
      descriptivesOptions,
    } = get();
    if (!activeDatasetId || descriptivesVariables.length === 0) {
      if (activeDescriptivesController) {
        activeDescriptivesController.abort();
        activeDescriptivesController = null;
      }
      descriptivesRequestSeq += 1;
      set({
        descriptivesResult: null,
        isDescribing: false,
        descriptivesError: activeDatasetId
          ? "Select at least one numeric variable."
          : null,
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
      set({
        descriptivesResult: response,
        isDescribing: false,
        descriptivesError: null,
      });
    } catch (error) {
      if (isAbortError(error) || seq !== descriptivesRequestSeq) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "Descriptives failed.";
      set({
        descriptivesResult: null,
        isDescribing: false,
        descriptivesError: message,
      });
    }
  },

  setAnovaDependentVar: (column: string) => {
    set({ dependentVar: column });
    void get().runAnovaAnalysis();
  },

  setAnovaGroupingVar: (column: string) => {
    set({ groupingVar: column });
    void get().runAnovaAnalysis();
  },

  toggleAnovaOption: (key: keyof AnovaOptions) => {
    set((state) => ({
      anovaOptions: {
        ...state.anovaOptions,
        [key]: !state.anovaOptions[key],
      },
    }));
    void get().runAnovaAnalysis();
  },

  runAnovaAnalysis: async () => {
    const { activeDatasetId, dependentVar, groupingVar, anovaOptions } = get();
    if (!activeDatasetId || !dependentVar || !groupingVar) {
      if (activeAnovaController) {
        activeAnovaController.abort();
        activeAnovaController = null;
      }
      anovaRequestSeq += 1;
      set({
        anovaResult: null,
        isAnovaRunning: false,
        anovaError:
          activeDatasetId && (!dependentVar || !groupingVar)
            ? "Select a numeric dependent variable and a grouping variable."
            : null,
      });
      return;
    }

    if (activeAnovaController) {
      activeAnovaController.abort();
    }
    const controller = new AbortController();
    activeAnovaController = controller;
    const seq = ++anovaRequestSeq;

    set({ isAnovaRunning: true, anovaError: null });

    try {
      const response = await runOneWayAnova(
        {
          dataset_id: activeDatasetId,
          dependent_var: dependentVar,
          grouping_var: groupingVar,
          options: anovaOptions,
        },
        controller.signal,
      );
      if (seq !== anovaRequestSeq) {
        return;
      }
      set({ anovaResult: response, isAnovaRunning: false, anovaError: null });
    } catch (error) {
      if (isAbortError(error) || seq !== anovaRequestSeq) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "One-Way ANOVA failed.";
      set({ anovaResult: null, isAnovaRunning: false, anovaError: message });
    }
  },

  setPairedVariable1: (column: string) => {
    set({ pairedVariable1: column });
    void get().runPairedAnalysis();
  },

  setPairedVariable2: (column: string) => {
    set({ pairedVariable2: column });
    void get().runPairedAnalysis();
  },

  togglePairedOption: (key: keyof PairedTTestOptions) => {
    set((state) => ({
      pairedOptions: {
        ...state.pairedOptions,
        [key]: !state.pairedOptions[key],
      },
    }));
    void get().runPairedAnalysis();
  },

  runPairedAnalysis: async () => {
    const { activeDatasetId, pairedVariable1, pairedVariable2, pairedOptions } =
      get();
    if (!activeDatasetId || !pairedVariable1 || !pairedVariable2) {
      if (activePairedController) {
        activePairedController.abort();
        activePairedController = null;
      }
      pairedRequestSeq += 1;
      set({
        pairedResult: null,
        isPairedRunning: false,
        pairedError:
          activeDatasetId && (!pairedVariable1 || !pairedVariable2)
            ? "Select two different numeric variables to pair, or upload a dataset with two numeric measurements."
            : null,
      });
      return;
    }

    if (activePairedController) {
      activePairedController.abort();
    }
    const controller = new AbortController();
    activePairedController = controller;
    const seq = ++pairedRequestSeq;

    set({ isPairedRunning: true, pairedError: null });

    try {
      const response = await runPairedTTest(
        {
          dataset_id: activeDatasetId,
          variable_1: pairedVariable1,
          variable_2: pairedVariable2,
          options: pairedOptions,
        },
        controller.signal,
      );
      if (seq !== pairedRequestSeq) {
        return;
      }
      set({
        pairedResult: response,
        isPairedRunning: false,
        pairedError: null,
      });
    } catch (error) {
      if (isAbortError(error) || seq !== pairedRequestSeq) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "Paired t-test failed.";
      set({ pairedResult: null, isPairedRunning: false, pairedError: message });
    }
  },

  setOneSampleVariable: (column: string) => {
    set({ oneSampleVariable: column });
    void get().runOneSampleAnalysis();
  },

  setOneSampleTestValue: (value: number) => {
    const state = get();
    if (
      Object.is(state.oneSampleTestValue, value) &&
      (state.oneSampleResult !== null || state.oneSampleError !== null)
    ) {
      return;
    }
    set({ oneSampleTestValue: value });
    void get().runOneSampleAnalysis();
  },

  toggleOneSampleOption: (key: keyof OneSampleTTestOptions) => {
    set((state) => ({
      oneSampleOptions: {
        ...state.oneSampleOptions,
        [key]: !state.oneSampleOptions[key],
      },
    }));
    void get().runOneSampleAnalysis();
  },

  runOneSampleAnalysis: async () => {
    const {
      activeDatasetId,
      oneSampleVariable,
      oneSampleTestValue,
      oneSampleOptions,
    } = get();
    if (
      !activeDatasetId ||
      !oneSampleVariable ||
      !Number.isFinite(oneSampleTestValue)
    ) {
      if (activeOneSampleController) {
        activeOneSampleController.abort();
        activeOneSampleController = null;
      }
      oneSampleRequestSeq += 1;
      set({
        oneSampleResult: null,
        isOneSampleRunning: false,
        oneSampleError:
          activeDatasetId && !oneSampleVariable
            ? "Select a numeric variable to compare with the test value."
            : activeDatasetId
              ? "Enter a finite test value."
              : null,
      });
      return;
    }

    if (activeOneSampleController) {
      activeOneSampleController.abort();
    }
    const controller = new AbortController();
    activeOneSampleController = controller;
    const seq = ++oneSampleRequestSeq;

    set({ isOneSampleRunning: true, oneSampleError: null });
    try {
      const response = await runOneSampleTTest(
        {
          dataset_id: activeDatasetId,
          variable: oneSampleVariable,
          test_value: oneSampleTestValue,
          options: oneSampleOptions,
        },
        controller.signal,
      );
      if (seq !== oneSampleRequestSeq) {
        return;
      }
      set({
        oneSampleResult: response,
        isOneSampleRunning: false,
        oneSampleError: null,
      });
    } catch (error) {
      if (isAbortError(error) || seq !== oneSampleRequestSeq) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "One-sample t-test failed.";
      set({
        oneSampleResult: null,
        isOneSampleRunning: false,
        oneSampleError: message,
      });
    }
  },

  runActiveAnalysis: async () => {
    if (get().activeAnalysis === "descriptives") {
      set({ result: null });
      await get().runDescriptivesAnalysis();
      return;
    }
    if (get().activeAnalysis === "one_way_anova") {
      set({ result: null });
      await get().runAnovaAnalysis();
      return;
    }
    if (get().activeAnalysis === "paired_ttest") {
      set({ result: null });
      await get().runPairedAnalysis();
      return;
    }
    if (get().activeAnalysis === "one_sample_ttest") {
      set({ result: null });
      await get().runOneSampleAnalysis();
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
    set({
      isDevSettingsOpen: true,
      isLoadingDevSettings: true,
      devSettingsError: null,
    });
    try {
      const status = await fetchDevStatus();
      set({ devStatus: status });
      if (status.dev_settings_enabled) {
        const settings = await fetchDevSettings();
        set({
          devSettings: settings,
          isLoadingDevSettings: false,
          devSettingsError: null,
        });
      } else {
        set({
          devSettings: null,
          isLoadingDevSettings: false,
          devSettingsError: null,
        });
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to load developer settings.";
      set({ isLoadingDevSettings: false, devSettingsError: message });
    }
  },

  closeDevSettings: () =>
    set({ isDevSettingsOpen: false, devSettingsError: null }),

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
        error instanceof Error
          ? error.message
          : "Failed to save developer settings.";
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
    anovaRequestSeq = 0;
    pairedRequestSeq = 0;
    oneSampleRequestSeq = 0;
    datasetMutationGen = 0;
    pendingCellMutationCount = 0;
    pendingVariableMutationCount = 0;
    datasetMutationQueue = Promise.resolve();
    set({
      ...initialDataState,
      options: { ...DEFAULT_TTEST_OPTIONS },
      descriptivesOptions: { ...DEFAULT_DESCRIPTIVES_OPTIONS },
      anovaOptions: { ...DEFAULT_ANOVA_OPTIONS },
      pairedOptions: { ...DEFAULT_PAIRED_OPTIONS },
      oneSampleOptions: { ...DEFAULT_ONE_SAMPLE_OPTIONS },
    });
  },
}));
