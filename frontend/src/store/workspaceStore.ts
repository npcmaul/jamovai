import { create } from "zustand";
import {
  fetchDatasetPreview,
  fetchDatasets,
  fetchDevSettings,
  fetchDevStatus,
  patchDatasetCells,
  patchDatasetVariable,
  runChiSquare,
  runCorrelationMatrix,
  runDescriptives,
  runIndependentTTest,
  runOneSampleTTest,
  runOneWayAnova,
  runPairedTTest,
  updateDevSettings,
  uploadDatasetCsv,
} from "../api/client";
import {
  isNumericOutcomeColumn,
  MAX_CONTINGENCY_LEVELS,
  MAX_CORRELATION_VARIABLES,
  type AnalysisId,
  type AnovaOptions,
  type BarPlotLayout,
  type BarPlotMode,
  type ChiSquareOptions,
  type ChiSquareResponse,
  type ColumnInfo,
  type CorrelationMatrixOptions,
  type CorrelationMatrixResponse,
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
  mann_whitney: false,
};

export const DEFAULT_PAIRED_OPTIONS: PairedTTestOptions = {
  student_t: true,
  wilcoxon: false,
  cohens_d: true,
  shapiro_wilk: true,
  descriptives: true,
  boxplot: true,
};

export const DEFAULT_ONE_SAMPLE_OPTIONS: OneSampleTTestOptions = {
  student_t: true,
  wilcoxon: false,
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
  kruskal: false,
  effect_size: true,
  levene: true,
  shapiro_wilk: true,
  tukey: false,
  games_howell: false,
  dscf: false,
  boxplot: false,
};

export const DEFAULT_CORRELATION_OPTIONS: CorrelationMatrixOptions = {
  pearson: true,
  spearman: false,
  kendall: false,
  report_significance: true,
  flag_significant: false,
  report_n: false,
  ci: false,
  heatmap: true,
};

const DEFAULT_DESCRIPTIVES_VARIABLE_LIMIT = 6;
const DEFAULT_CORRELATION_VARIABLE_LIMIT = 4;

export const DEFAULT_CHI_SQUARE_OPTIONS: ChiSquareOptions = {
  chi_squared: true,
  continuity_correction: false,
  likelihood_ratio: false,
  fisher_exact: false,
  phi_cramers_v: true,
  contingency_coefficient: false,
  expected_counts: false,
  row_percentages: false,
  col_percentages: false,
  total_percentages: false,
  bar_plot: true,
  bar_plot_mode: "counts",
  bar_plot_layout: "grouped",
};

export type ChiSquareBooleanOption = Exclude<
  keyof ChiSquareOptions,
  "bar_plot_mode" | "bar_plot_layout"
>;

function isContingencyCandidate(col: ColumnInfo): boolean {
  return col.unique_count >= 2 && col.unique_count <= MAX_CONTINGENCY_LEVELS;
}

function pickChiSquareVariables(columns: ColumnInfo[]): {
  chiSquareRowVar: string;
  chiSquareColVar: string;
} {
  const candidates = columns.filter(isContingencyCandidate);
  return {
    chiSquareRowVar: candidates[0]?.name ?? "",
    chiSquareColVar: candidates[1]?.name ?? "",
  };
}

function pickDefaultDescriptivesVariables(columns: ColumnInfo[]): string[] {
  return columns
    .filter(isNumericOutcomeColumn)
    .slice(0, DEFAULT_DESCRIPTIVES_VARIABLE_LIMIT)
    .map((col) => col.name);
}

function pickDefaultCorrelationVariables(columns: ColumnInfo[]): string[] {
  const numeric = columns.filter(isNumericOutcomeColumn);
  return numeric.length >= 2
    ? numeric.slice(0, DEFAULT_CORRELATION_VARIABLE_LIMIT).map((col) => col.name)
    : [];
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
    correlationVariables: string[];
    chiSquareRowVar: string;
    chiSquareColVar: string;
  },
): {
  dependentVar: string;
  groupingVar: string;
  descriptivesVariables: string[];
  descriptivesSplitBy: string;
  pairedVariable1: string;
  pairedVariable2: string;
  oneSampleVariable: string;
  correlationVariables: string[];
  chiSquareRowVar: string;
  chiSquareColVar: string;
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
  const correlationVariables = state.correlationVariables.filter((name) =>
    numericNames.has(name),
  );

  const contingencyNames = new Set(
    columns.filter(isContingencyCandidate).map((col) => col.name),
  );
  const chiSquareRowVar = contingencyNames.has(state.chiSquareRowVar)
    ? state.chiSquareRowVar
    : (columns.find(
        (col) => contingencyNames.has(col.name) && col.name !== state.chiSquareColVar,
      )?.name ?? "");
  const chiSquareColVar =
    contingencyNames.has(state.chiSquareColVar) &&
    state.chiSquareColVar !== chiSquareRowVar
      ? state.chiSquareColVar
      : (columns.find(
          (col) => contingencyNames.has(col.name) && col.name !== chiSquareRowVar,
        )?.name ?? "");

  return {
    dependentVar,
    groupingVar,
    descriptivesVariables,
    descriptivesSplitBy,
    pairedVariable1,
    pairedVariable2,
    oneSampleVariable,
    correlationVariables,
    chiSquareRowVar,
    chiSquareColVar,
  };
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

const ANALYSIS_REGISTRY = {
  descriptives: true,
  independent_ttest: true,
  one_way_anova: true,
  paired_ttest: true,
  one_sample_ttest: true,
  correlation_matrix: true,
  chi_square: true,
} as const satisfies Record<AnalysisId, true>;

export const ALL_ANALYSES = Object.keys(ANALYSIS_REGISTRY) as AnalysisId[];

const analysisControllers: Partial<Record<AnalysisId, AbortController>> = {};
const analysisSeqs: Record<AnalysisId, number> = {
  descriptives: 0,
  independent_ttest: 0,
  one_way_anova: 0,
  paired_ttest: 0,
  one_sample_ttest: 0,
  correlation_matrix: 0,
  chi_square: 0,
};

let activeDatasetController: AbortController | null = null;
let datasetRequestSeq = 0;
let activeDatasetMutationController: AbortController | null = null;
let datasetMutationQueue: Promise<void> = Promise.resolve();
let pendingCellMutationCount = 0;
let pendingVariableMutationCount = 0;
let datasetMutationGen = 0;

function abortAnalysis(id: AnalysisId): number {
  const active = analysisControllers[id];
  if (active) {
    active.abort();
    delete analysisControllers[id];
  }
  analysisSeqs[id] += 1;
  return analysisSeqs[id];
}

function cancelInFlightAnalyses(): void {
  for (const id of ALL_ANALYSES) {
    abortAnalysis(id);
  }
  if (activeDatasetMutationController) {
    activeDatasetMutationController.abort();
    activeDatasetMutationController = null;
  }
  datasetMutationGen += 1;
  pendingCellMutationCount = 0;
  pendingVariableMutationCount = 0;
  datasetMutationQueue = Promise.resolve();
}

async function executeAnalysis<R, T>(
  id: AnalysisId,
  set: (partial: Partial<WorkspaceState>) => void,
  onStart: () => Partial<WorkspaceState>,
  onDone: (response: T | null, error: string | null) => Partial<WorkspaceState>,
  request: R | null,
  invalidError: string | null,
  run: (request: R, signal: AbortSignal) => Promise<T>,
  fallbackError: string,
): Promise<void> {
  if (!request) {
    abortAnalysis(id);
    set(onDone(null, invalidError));
    return;
  }
  const seq = abortAnalysis(id);
  const controller = new AbortController();
  analysisControllers[id] = controller;
  set(onStart());
  try {
    const response = await run(request, controller.signal);
    if (seq !== analysisSeqs[id]) {
      return;
    }
    set(onDone(response, null));
  } catch (error) {
    if (isAbortError(error) || seq !== analysisSeqs[id]) {
      return;
    }
    set(onDone(null, error instanceof Error ? error.message : fallbackError));
  }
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

  correlationVariables: string[];
  correlationOptions: CorrelationMatrixOptions;
  correlationResult: CorrelationMatrixResponse | null;
  isCorrelationRunning: boolean;
  correlationError: string | null;

  chiSquareRowVar: string;
  chiSquareColVar: string;
  chiSquareOptions: ChiSquareOptions;
  chiSquareResult: ChiSquareResponse | null;
  isChiSquareRunning: boolean;
  chiSquareError: string | null;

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
  toggleCorrelationVariable: (column: string) => void;
  toggleCorrelationOption: (key: keyof CorrelationMatrixOptions) => void;
  runCorrelationAnalysis: () => Promise<void>;
  setChiSquareRowVar: (column: string) => void;
  setChiSquareColVar: (column: string) => void;
  swapChiSquareVariables: () => void;
  toggleChiSquareOption: (key: ChiSquareBooleanOption) => void;
  setChiSquareBarPlotMode: (mode: BarPlotMode) => void;
  setChiSquareBarPlotLayout: (layout: BarPlotLayout) => void;
  runChiSquareAnalysis: () => Promise<void>;
  runActiveAnalysis: () => Promise<void>;
  openSettings: () => void;
  closeSettings: () => void;
  loadDevStatus: () => Promise<DevStatusResponse | null>;
  openDevSettings: () => Promise<void>;
  closeDevSettings: () => void;
  saveDevSettings: (payload: SettingsUpdateRequest) => Promise<boolean>;
  resetForTests: () => void;
}

const EMPTY_ANALYSIS_RESULTS = {
  result: null as IndependentTTestResponse | null,
  isAnalyzing: false,
  analyzeError: null as string | null,
  descriptivesResult: null as DescriptivesResponse | null,
  isDescribing: false,
  descriptivesError: null as string | null,
  anovaResult: null as OneWayAnovaResponse | null,
  isAnovaRunning: false,
  anovaError: null as string | null,
  pairedResult: null as PairedTTestResponse | null,
  isPairedRunning: false,
  pairedError: null as string | null,
  oneSampleResult: null as OneSampleTTestResponse | null,
  isOneSampleRunning: false,
  oneSampleError: null as string | null,
  correlationResult: null as CorrelationMatrixResponse | null,
  isCorrelationRunning: false,
  correlationError: null as string | null,
  chiSquareResult: null as ChiSquareResponse | null,
  isChiSquareRunning: false,
  chiSquareError: null as string | null,
};

function analysisErrors(message: string | null) {
  return {
    analyzeError: message,
    descriptivesError: message,
    anovaError: message,
    pairedError: message,
    oneSampleError: message,
    correlationError: message,
    chiSquareError: message,
  };
}

function buildLoadedDatasetDefaults(columns: ColumnInfo[]) {
  const { dependentVar, groupingVar } = pickDefaultVariables(columns);
  return {
    dependentVar,
    groupingVar,
    descriptivesVariables: pickDefaultDescriptivesVariables(columns),
    descriptivesSplitBy: "",
    ...pickPairedVariables(columns),
    oneSampleVariable: dependentVar,
    oneSampleTestValue: 0,
    correlationVariables: pickDefaultCorrelationVariables(columns),
    ...pickChiSquareVariables(columns),
  };
}

function keepActiveResultOnly(state: WorkspaceState) {
  const a = state.activeAnalysis;
  return {
    result: a === "independent_ttest" ? state.result : null,
    descriptivesResult: a === "descriptives" ? state.descriptivesResult : null,
    anovaResult: a === "one_way_anova" ? state.anovaResult : null,
    pairedResult: a === "paired_ttest" ? state.pairedResult : null,
    oneSampleResult: a === "one_sample_ttest" ? state.oneSampleResult : null,
    correlationResult: a === "correlation_matrix" ? state.correlationResult : null,
    chiSquareResult: a === "chi_square" ? state.chiSquareResult : null,
  };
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
  activeAnalysis: "independent_ttest" as AnalysisId,
  descriptivesVariables: [] as string[],
  descriptivesSplitBy: "",
  descriptivesOptions: { ...DEFAULT_DESCRIPTIVES_OPTIONS },
  anovaOptions: { ...DEFAULT_ANOVA_OPTIONS },
  pairedVariable1: "",
  pairedVariable2: "",
  pairedOptions: { ...DEFAULT_PAIRED_OPTIONS },
  oneSampleVariable: "",
  oneSampleTestValue: 0,
  oneSampleOptions: { ...DEFAULT_ONE_SAMPLE_OPTIONS },
  correlationVariables: [] as string[],
  correlationOptions: { ...DEFAULT_CORRELATION_OPTIONS },
  chiSquareRowVar: "",
  chiSquareColVar: "",
  chiSquareOptions: { ...DEFAULT_CHI_SQUARE_OPTIONS },
  ...EMPTY_ANALYSIS_RESULTS,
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
      descriptivesVariables: [],
      descriptivesSplitBy: "",
      pairedVariable1: "",
      pairedVariable2: "",
      oneSampleVariable: "",
      oneSampleTestValue: 0,
      correlationVariables: [],
      chiSquareRowVar: "",
      chiSquareColVar: "",
      ...EMPTY_ANALYSIS_RESULTS,
      isLoadingDataset: false,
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
      ...EMPTY_ANALYSIS_RESULTS,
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
      set({
        activeDatasetId: preview.dataset.id,
        columns: preview.dataset.columns,
        previewRows: preview.rows,
        ...buildLoadedDatasetDefaults(preview.dataset.columns),
        ...EMPTY_ANALYSIS_RESULTS,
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
        ...EMPTY_ANALYSIS_RESULTS,
        ...analysisErrors(message),
      });
    }
  },

  uploadCsv: async (file: File) => {
    set({
      isLoadingDataset: true,
      uploadError: null,
      ...analysisErrors(null),
    });
    try {
      const preview = await uploadDatasetCsv(file);
      if (activeDatasetController) {
        activeDatasetController.abort();
        activeDatasetController = null;
      }
      datasetRequestSeq += 1;
      cancelInFlightAnalyses();
      set((state) => ({
        datasets: [...state.datasets, preview.dataset],
        activeDatasetId: preview.dataset.id,
        columns: preview.dataset.columns,
        previewRows: preview.rows,
        ...buildLoadedDatasetDefaults(preview.dataset.columns),
        ...EMPTY_ANALYSIS_RESULTS,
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
            ...keepActiveResultOnly(state),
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
            correlationVariables: state.correlationVariables.map((name) =>
              name === prevName ? nextName : name,
            ),
            chiSquareRowVar:
              state.chiSquareRowVar === prevName
                ? nextName
                : state.chiSquareRowVar,
            chiSquareColVar:
              state.chiSquareColVar === prevName
                ? nextName
                : state.chiSquareColVar,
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
            ...keepActiveResultOnly(state),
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

  runAnalysis: () => {
    const { activeDatasetId, dependentVar, groupingVar, options } = get();
    const req =
      activeDatasetId && dependentVar && groupingVar
        ? { dataset_id: activeDatasetId, dependent_var: dependentVar, grouping_var: groupingVar, options }
        : null;
    return executeAnalysis(
      "independent_ttest",
      set,
      () => ({ isAnalyzing: true, analyzeError: null }),
      (result, analyzeError) => ({ result, isAnalyzing: false, analyzeError }),
      req,
      activeDatasetId
        ? "Select both a numeric dependent variable and a 2-level grouping variable."
        : null,
      runIndependentTTest,
      "Analysis failed.",
    );
  },

  setActiveAnalysis: (analysis: AnalysisId) => {
    if (get().activeAnalysis === analysis) {
      return;
    }
    set({ activeAnalysis: analysis });
    const s = get();
    if (!s.activeDatasetId) {
      return;
    }
    const triggers: Record<AnalysisId, [unknown, boolean, () => Promise<void>]> = {
      descriptives: [s.descriptivesResult, s.isDescribing, s.runDescriptivesAnalysis],
      independent_ttest: [s.result, s.isAnalyzing, s.runAnalysis],
      one_way_anova: [s.anovaResult, s.isAnovaRunning, s.runAnovaAnalysis],
      paired_ttest: [s.pairedResult, s.isPairedRunning, s.runPairedAnalysis],
      one_sample_ttest: [s.oneSampleResult, s.isOneSampleRunning, s.runOneSampleAnalysis],
      correlation_matrix: [s.correlationResult, s.isCorrelationRunning, s.runCorrelationAnalysis],
      chi_square: [s.chiSquareResult, s.isChiSquareRunning, s.runChiSquareAnalysis],
    };
    const [res, running, run] = triggers[analysis];
    if (res === null && !running) {
      void run();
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

  runDescriptivesAnalysis: () => {
    const { activeDatasetId, descriptivesVariables, descriptivesSplitBy, descriptivesOptions } =
      get();
    const req =
      activeDatasetId && descriptivesVariables.length > 0
        ? {
            dataset_id: activeDatasetId,
            variables: descriptivesVariables,
            split_by: descriptivesSplitBy || null,
            options: descriptivesOptions,
          }
        : null;
    return executeAnalysis(
      "descriptives",
      set,
      () => ({ isDescribing: true, descriptivesError: null }),
      (descriptivesResult, descriptivesError) => ({
        descriptivesResult,
        isDescribing: false,
        descriptivesError,
      }),
      req,
      activeDatasetId ? "Select at least one numeric variable." : null,
      runDescriptives,
      "Descriptives failed.",
    );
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

  runAnovaAnalysis: () => {
    const { activeDatasetId, dependentVar, groupingVar, anovaOptions } = get();
    const req =
      activeDatasetId && dependentVar && groupingVar
        ? { dataset_id: activeDatasetId, dependent_var: dependentVar, grouping_var: groupingVar, options: anovaOptions }
        : null;
    return executeAnalysis(
      "one_way_anova",
      set,
      () => ({ isAnovaRunning: true, anovaError: null }),
      (anovaResult, anovaError) => ({ anovaResult, isAnovaRunning: false, anovaError }),
      req,
      activeDatasetId ? "Select a numeric dependent variable and a grouping variable." : null,
      runOneWayAnova,
      "One-Way ANOVA failed.",
    );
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

  runPairedAnalysis: () => {
    const { activeDatasetId, pairedVariable1, pairedVariable2, pairedOptions } = get();
    const req =
      activeDatasetId && pairedVariable1 && pairedVariable2
        ? { dataset_id: activeDatasetId, variable_1: pairedVariable1, variable_2: pairedVariable2, options: pairedOptions }
        : null;
    return executeAnalysis(
      "paired_ttest",
      set,
      () => ({ isPairedRunning: true, pairedError: null }),
      (pairedResult, pairedError) => ({ pairedResult, isPairedRunning: false, pairedError }),
      req,
      activeDatasetId
        ? "Select two different numeric variables to pair, or upload a dataset with two numeric measurements."
        : null,
      runPairedTTest,
      "Paired t-test failed.",
    );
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

  runOneSampleAnalysis: () => {
    const { activeDatasetId, oneSampleVariable, oneSampleTestValue, oneSampleOptions } = get();
    const req =
      activeDatasetId && oneSampleVariable && Number.isFinite(oneSampleTestValue)
        ? {
            dataset_id: activeDatasetId,
            variable: oneSampleVariable,
            test_value: oneSampleTestValue,
            options: oneSampleOptions,
          }
        : null;
    return executeAnalysis(
      "one_sample_ttest",
      set,
      () => ({ isOneSampleRunning: true, oneSampleError: null }),
      (oneSampleResult, oneSampleError) => ({
        oneSampleResult,
        isOneSampleRunning: false,
        oneSampleError,
      }),
      req,
      activeDatasetId && !oneSampleVariable
        ? "Select a numeric variable to compare with the test value."
        : activeDatasetId
          ? "Enter a finite test value."
          : null,
      runOneSampleTTest,
      "One-sample t-test failed.",
    );
  },

  toggleCorrelationVariable: (column: string) => {
    let changed = false;
    set((state) => {
      if (state.correlationVariables.includes(column)) {
        changed = true;
        return {
          correlationVariables: state.correlationVariables.filter(
            (name) => name !== column,
          ),
        };
      }
      if (state.correlationVariables.length >= MAX_CORRELATION_VARIABLES) {
        return {};
      }
      changed = true;
      return { correlationVariables: [...state.correlationVariables, column] };
    });
    if (changed) {
      void get().runCorrelationAnalysis();
    }
  },

  toggleCorrelationOption: (key: keyof CorrelationMatrixOptions) => {
    set((state) => ({
      correlationOptions: {
        ...state.correlationOptions,
        [key]: !state.correlationOptions[key],
      },
    }));
    void get().runCorrelationAnalysis();
  },

  runCorrelationAnalysis: () => {
    const { activeDatasetId, correlationVariables, correlationOptions } = get();
    const req =
      activeDatasetId && correlationVariables.length >= 2
        ? { dataset_id: activeDatasetId, variables: correlationVariables, options: correlationOptions }
        : null;
    return executeAnalysis(
      "correlation_matrix",
      set,
      () => ({ isCorrelationRunning: true, correlationError: null }),
      (correlationResult, correlationError) => ({
        correlationResult,
        isCorrelationRunning: false,
        correlationError,
      }),
      req,
      null,
      runCorrelationMatrix,
      "Correlation matrix failed.",
    );
  },

  setChiSquareRowVar: (column: string) => {
    set({ chiSquareRowVar: column });
    void get().runChiSquareAnalysis();
  },

  setChiSquareColVar: (column: string) => {
    set({ chiSquareColVar: column });
    void get().runChiSquareAnalysis();
  },

  swapChiSquareVariables: () => {
    const { chiSquareRowVar, chiSquareColVar } = get();
    set({ chiSquareRowVar: chiSquareColVar, chiSquareColVar: chiSquareRowVar });
    void get().runChiSquareAnalysis();
  },

  toggleChiSquareOption: (key: ChiSquareBooleanOption) => {
    set((state) => ({
      chiSquareOptions: {
        ...state.chiSquareOptions,
        [key]: !state.chiSquareOptions[key],
      },
    }));
    void get().runChiSquareAnalysis();
  },

  setChiSquareBarPlotMode: (mode: BarPlotMode) => {
    if (get().chiSquareOptions.bar_plot_mode === mode) {
      return;
    }
    set((state) => ({
      chiSquareOptions: { ...state.chiSquareOptions, bar_plot_mode: mode },
    }));
    void get().runChiSquareAnalysis();
  },

  setChiSquareBarPlotLayout: (layout: BarPlotLayout) => {
    if (get().chiSquareOptions.bar_plot_layout === layout) {
      return;
    }
    set((state) => ({
      chiSquareOptions: { ...state.chiSquareOptions, bar_plot_layout: layout },
    }));
    void get().runChiSquareAnalysis();
  },

  runChiSquareAnalysis: () => {
    const { activeDatasetId, chiSquareRowVar, chiSquareColVar, chiSquareOptions } =
      get();
    const req =
      activeDatasetId &&
      chiSquareRowVar &&
      chiSquareColVar &&
      chiSquareRowVar !== chiSquareColVar
        ? {
            dataset_id: activeDatasetId,
            row_var: chiSquareRowVar,
            col_var: chiSquareColVar,
            options: chiSquareOptions,
          }
        : null;
    return executeAnalysis(
      "chi_square",
      set,
      () => ({ isChiSquareRunning: true, chiSquareError: null }),
      (chiSquareResult, chiSquareError) => ({
        chiSquareResult,
        isChiSquareRunning: false,
        chiSquareError,
      }),
      req,
      chiSquareRowVar && chiSquareRowVar === chiSquareColVar
        ? "Rows and columns must be different variables."
        : null,
      runChiSquare,
      "Chi-square analysis failed.",
    );
  },

  runActiveAnalysis: async () => {
    const active = get().activeAnalysis;
    if (active === "independent_ttest") {
      await get().runAnalysis();
      return;
    }
    set({ result: null });
    const runners = {
      descriptives: get().runDescriptivesAnalysis,
      one_way_anova: get().runAnovaAnalysis,
      paired_ttest: get().runPairedAnalysis,
      one_sample_ttest: get().runOneSampleAnalysis,
      correlation_matrix: get().runCorrelationAnalysis,
      chi_square: get().runChiSquareAnalysis,
    };
    await runners[active]();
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
    for (const id of ALL_ANALYSES) {
      analysisSeqs[id] = 0;
    }
    datasetMutationGen = 0;
    pendingCellMutationCount = 0;
    pendingVariableMutationCount = 0;
    datasetMutationQueue = Promise.resolve();
    set({
      ...INITIAL_WORKSPACE_STATE,
      ...initialDataState,
      options: { ...DEFAULT_TTEST_OPTIONS },
      descriptivesOptions: { ...DEFAULT_DESCRIPTIVES_OPTIONS },
      anovaOptions: { ...DEFAULT_ANOVA_OPTIONS },
      pairedOptions: { ...DEFAULT_PAIRED_OPTIONS },
      oneSampleOptions: { ...DEFAULT_ONE_SAMPLE_OPTIONS },
      correlationOptions: { ...DEFAULT_CORRELATION_OPTIONS },
      chiSquareOptions: { ...DEFAULT_CHI_SQUARE_OPTIONS },
    });
  },
}));

const INITIAL_WORKSPACE_STATE = useWorkspaceStore.getState();
