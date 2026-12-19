export type ColumnKind = "numeric" | "categorical";
export type MeasureType = "nominal" | "ordinal" | "continuous";

export interface ColumnInfo {
  name: string;
  kind: ColumnKind;
  measure_type?: MeasureType;
  label?: string | null;
  value_labels?: Record<string, string>;
  unique_count: number;
  missing_count: number;
}

export function getColumnMeasureType(col: ColumnInfo): MeasureType {
  if (col.measure_type) {
    return col.measure_type;
  }
  return col.kind === "numeric" ? "continuous" : "nominal";
}

export function isNumericOutcomeColumn(col: ColumnInfo): boolean {
  return col.kind === "numeric" && getColumnMeasureType(col) !== "nominal";
}

export function getMeasureBadge(col: ColumnInfo): "nom" | "ord" | "cont" {
  const measure = getColumnMeasureType(col);
  if (measure === "nominal") return "nom";
  if (measure === "ordinal") return "ord";
  return "cont";
}

function parseFiniteNumber(value: PreviewCell | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return null;
    }
    return Object.is(value, -0) || value === 0 ? 0 : value;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return Object.is(parsed, -0) || parsed === 0 ? 0 : parsed;
}

export function normalizeLevelKey(
  value: PreviewCell | undefined,
  isNumeric: boolean,
): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (isNumeric) {
    const parsed = parseFiniteNumber(value);
    if (parsed !== null) {
      return String(parsed);
    }
  }
  if (typeof value === "number") {
    return Object.is(value, -0) || value === 0 ? "0" : String(value);
  }
  return value.trim();
}

export function lookupValueLabel(
  value: PreviewCell | undefined,
  valueLabels: Record<string, string> | undefined,
  isNumeric: boolean,
): string | null {
  if (value === null || value === undefined || !valueLabels) {
    return null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    if (Object.hasOwn(valueLabels, trimmed)) {
      return valueLabels[trimmed]!;
    }
  }
  const key = normalizeLevelKey(value, isNumeric);
  if (!key) {
    return null;
  }
  if (Object.hasOwn(valueLabels, key)) {
    return valueLabels[key]!;
  }
  if (isNumeric) {
    const targetNum = parseFiniteNumber(value);
    if (targetNum !== null) {
      for (const [labelKey, labelText] of Object.entries(valueLabels)) {
        const candidateNum = parseFiniteNumber(labelKey);
        if (candidateNum !== null && candidateNum === targetNum) {
          return labelText;
        }
      }
    }
  }
  return null;
}

export function formatVariableDisplay(
  name: string,
  columns: ColumnInfo[],
): string {
  const col = columns.find((item) => item.name === name);
  return col?.label || name;
}

export function formatGroupDisplay(
  groupKey: string,
  col?: ColumnInfo | null,
): string {
  return (
    lookupValueLabel(groupKey, col?.value_labels, col?.kind === "numeric") ??
    groupKey
  );
}

export function formatCellValueLabel(
  value: PreviewCell | undefined,
  col: ColumnInfo,
): string | null {
  return lookupValueLabel(value, col.value_labels, col.kind === "numeric");
}

export interface VariableUpdateRequest {
  name?: string;
  measure_type?: MeasureType;
  label?: string | null;
  value_labels?: Record<string, string>;
}

export interface VariableUpdateResponse {
  dataset: DatasetSummary;
  updated_column: ColumnInfo;
  previous_name: string;
  compute_ms: number;
}

export interface DatasetSummary {
  id: string;
  name: string;
  row_count: number;
  columns: ColumnInfo[];
}

export interface DatasetListResponse {
  datasets: DatasetSummary[];
}

export type PreviewCell = string | number | null;
export type PreviewRow = Record<string, PreviewCell>;

export interface DatasetPreviewResponse {
  dataset: DatasetSummary;
  rows: PreviewRow[];
  preview_limit: number;
}

export interface CellEdit {
  row_index: number;
  column: string;
  value: PreviewCell;
}

export interface DatasetCellUpdateRequest {
  edits: CellEdit[];
}

export interface DatasetCellUpdateResponse {
  dataset: DatasetSummary;
  updated_rows: Record<string, PreviewRow>;
  compute_ms: number;
}

export interface IndependentTTestOptions {
  student_t: boolean;
  welch_t: boolean;
  levene: boolean;
  shapiro_wilk: boolean;
  cohens_d: boolean;
  boxplot: boolean;
  mann_whitney: boolean;
}

export interface IndependentTTestRequest {
  dataset_id: string;
  dependent_var: string;
  grouping_var: string;
  options: IndependentTTestOptions;
  group_order?: string[] | null;
}

export interface TTestRow {
  test_key: "student" | "welch" | "mann_whitney";
  test_name: string;
  statistic: number;
  df: number | null;
  p_value: number;
  mean_diff: number;
  se_diff: number | null;
  ci_low: number | null;
  ci_high: number | null;
  cohens_d: number | null;
  rank_biserial_r?: number | null;
}

export interface LeveneResult {
  statistic: number;
  df1: number;
  df2: number;
  p_value: number;
  center: "mean";
  violated: boolean;
}

export interface ShapiroGroupResult {
  group: string;
  n: number;
  statistic: number;
  p_value: number;
  violated: boolean;
}

export interface ShapiroResult {
  residuals_statistic: number;
  residuals_p_value: number;
  residuals_violated: boolean;
  groups: ShapiroGroupResult[];
  p_min: number;
  violated: boolean;
}

export interface AssumptionsResult {
  levene: LeveneResult | null;
  shapiro_wilk: ShapiroResult | null;
}

export interface GroupDescriptives {
  name: string;
  n: number;
  mean: number;
  sd: number;
  se: number;
  median: number;
  q1: number;
  q3: number;
  min: number;
  max: number;
  iqr: number;
  whisker_low: number;
  whisker_high: number;
  outlier_count: number;
}

export interface BoxplotGroupData {
  name: string;
  n: number;
  q1: number;
  median: number;
  q3: number;
  mean: number;
  whisker_low: number;
  whisker_high: number;
  outliers: number[];
}

export interface DiagnosticsResult {
  levene_p: number | null;
  equal_variance_violated: boolean | null;
  shapiro_p_min: number | null;
  normality_violated: boolean | null;
  recommended_test: "student" | "welch" | "mann_whitney" | null;
}

export interface AnalysisMetadata {
  test_id: "independent_ttest";
  dataset_id: string;
  dataset_name: string;
  dependent_var: string;
  grouping_var: string;
  group_order: string[];
  n_total: number;
  n_used: number;
  n_missing: number;
  options: IndependentTTestOptions;
}

export interface IndependentTTestResponse {
  analysis: AnalysisMetadata;
  ttest_rows: TTestRow[];
  assumptions: AssumptionsResult;
  descriptives: GroupDescriptives[];
  diagnostics: DiagnosticsResult;
  boxplot_groups: BoxplotGroupData[] | null;
  python_syntax: string;
  compute_ms: number;
}

export type AnalysisId =
  | "descriptives"
  | "independent_ttest"
  | "one_way_anova"
  | "paired_ttest"
  | "one_sample_ttest"
  | "correlation_matrix"
  | "chi_square";

export interface DescriptivesOptions {
  mean: boolean;
  median: boolean;
  sd: boolean;
  se: boolean;
  minimum: boolean;
  maximum: boolean;
  quartiles: boolean;
  iqr: boolean;
  shapiro_wilk: boolean;
  boxplot: boolean;
}

export interface DescriptivesRequest {
  dataset_id: string;
  variables: string[];
  split_by?: string | null;
  options: DescriptivesOptions;
}

export interface DescriptivesRow {
  variable: string;
  group: string | null;
  n: number;
  missing: number;
  mean: number | null;
  median: number | null;
  sd: number | null;
  se: number | null;
  minimum: number | null;
  maximum: number | null;
  q1: number | null;
  q3: number | null;
  iqr: number | null;
  shapiro_w: number | null;
  shapiro_p: number | null;
  shapiro_violated: boolean | null;
}

export interface DescriptivesBoxplot {
  variable: string;
  groups: BoxplotGroupData[];
}

export interface DescriptivesAnalysisMetadata {
  dataset_id: string;
  dataset_name: string;
  variables: string[];
  split_by: string | null;
  group_order: string[];
  n_total: number;
  n_ungrouped: number;
  options: DescriptivesOptions;
}

export interface DescriptivesResponse {
  analysis: DescriptivesAnalysisMetadata;
  rows: DescriptivesRow[];
  boxplots: DescriptivesBoxplot[] | null;
  python_syntax: string;
  compute_ms: number;
}

export interface AnovaOptions {
  fisher: boolean;
  welch: boolean;
  kruskal: boolean;
  effect_size: boolean;
  levene: boolean;
  shapiro_wilk: boolean;
  tukey: boolean;
  games_howell: boolean;
  dscf: boolean;
  boxplot: boolean;
}

export interface OneWayAnovaRequest {
  dataset_id: string;
  dependent_var: string;
  grouping_var: string;
  options: AnovaOptions;
}

export interface AnovaTestRow {
  test_key: "fisher" | "welch" | "kruskal";
  test_name: string;
  f?: number | null;
  df1?: number | null;
  df2?: number | null;
  h?: number | null;
  df?: number | null;
  p_value: number;
  eta_sq: number | null;
  omega_sq: number | null;
  epsilon_sq?: number | null;
}

export interface PostHocRow {
  method: "tukey" | "games_howell" | "dscf";
  group_a: string;
  group_b: string;
  mean_diff?: number | null;
  se?: number | null;
  df?: number | null;
  t?: number | null;
  w?: number | null;
  p_value: number;
}

export interface AnovaDiagnosticsResult {
  levene_p: number | null;
  equal_variance_violated: boolean | null;
  shapiro_p_min: number | null;
  normality_violated: boolean | null;
  recommended_test: "fisher" | "welch" | "kruskal" | null;
}

export interface AnovaAnalysisMetadata {
  test_id: "one_way_anova";
  dataset_id: string;
  dataset_name: string;
  dependent_var: string;
  grouping_var: string;
  group_order: string[];
  n_total: number;
  n_used: number;
  n_missing: number;
  options: AnovaOptions;
}

export interface OneWayAnovaResponse {
  analysis: AnovaAnalysisMetadata;
  anova_rows: AnovaTestRow[];
  assumptions: AssumptionsResult;
  descriptives: GroupDescriptives[];
  diagnostics: AnovaDiagnosticsResult;
  post_hoc: PostHocRow[];
  boxplot_groups: BoxplotGroupData[] | null;
  notes: string[];
  python_syntax: string;
  compute_ms: number;
}

export interface PairedTTestOptions {
  student_t: boolean;
  wilcoxon: boolean;
  cohens_d: boolean;
  shapiro_wilk: boolean;
  descriptives: boolean;
  boxplot: boolean;
}

export interface PairedTTestRequest {
  dataset_id: string;
  variable_1: string;
  variable_2: string;
  options: PairedTTestOptions;
}

export interface PairedTTestRow {
  test_key: "student" | "wilcoxon";
  test_name: string;
  statistic: number;
  df: number | null;
  p_value: number;
  mean_diff: number;
  sd_diff: number | null;
  se_diff: number | null;
  ci_low: number | null;
  ci_high: number | null;
  cohens_d: number | null;
  rank_biserial_r?: number | null;
}

export interface PairedTTestDiagnosticsResult {
  shapiro_p: number | null;
  normality_violated: boolean | null;
  recommended_test?: "student" | "wilcoxon";
}

export interface PairedTTestAnalysisMetadata {
  test_id: "paired_ttest";
  dataset_id: string;
  dataset_name: string;
  variable_1: string;
  variable_2: string;
  n_total: number;
  n_used: number;
  n_missing: number;
  options: PairedTTestOptions;
}

export interface PairedTTestResponse {
  analysis: PairedTTestAnalysisMetadata;
  ttest_rows: PairedTTestRow[];
  cohens_d?: number | null;
  assumptions: AssumptionsResult;
  descriptives: GroupDescriptives[];
  difference_sd: number;
  diagnostics: PairedTTestDiagnosticsResult;
  boxplot_groups: BoxplotGroupData[] | null;
  notes: string[];
  python_syntax: string;
  compute_ms: number;
}

export interface OneSampleTTestOptions {
  student_t: boolean;
  wilcoxon: boolean;
  cohens_d: boolean;
  shapiro_wilk: boolean;
  descriptives: boolean;
  boxplot: boolean;
}

export interface OneSampleTTestRequest {
  dataset_id: string;
  variable: string;
  test_value: number;
  options: OneSampleTTestOptions;
}

export interface OneSampleTTestRow {
  test_key: "student" | "wilcoxon";
  test_name: string;
  statistic: number;
  df: number | null;
  p_value: number;
  mean: number | null;
  sd: number | null;
  se: number | null;
  ci_low: number | null;
  ci_high: number | null;
  cohens_d: number | null;
  hl_diff: number | null;
  rank_biserial_r: number | null;
}

export interface OneSampleTTestDiagnosticsResult {
  shapiro_p: number | null;
  normality_violated: boolean | null;
  recommended_test?: "student" | "wilcoxon";
}

export interface OneSampleTTestAnalysisMetadata {
  test_id: "one_sample_ttest";
  dataset_id: string;
  dataset_name: string;
  variable: string;
  test_value: number;
  n_total: number;
  n_used: number;
  n_missing: number;
  options: OneSampleTTestOptions;
}

export interface OneSampleTTestResponse {
  analysis: OneSampleTTestAnalysisMetadata;
  ttest_rows: OneSampleTTestRow[];
  cohens_d: number | null;
  assumptions: AssumptionsResult;
  descriptives: GroupDescriptives[];
  variable_sd: number;
  diagnostics: OneSampleTTestDiagnosticsResult;
  boxplot_groups: BoxplotGroupData[] | null;
  notes: string[];
  python_syntax: string;
  compute_ms: number;
}

export const MAX_CORRELATION_VARIABLES = 15;
export type CorrelationMethod = "pearson" | "spearman" | "kendall";
export type SignificanceStars = "" | "*" | "**" | "***";

export interface CorrelationMatrixOptions {
  pearson: boolean;
  spearman: boolean;
  kendall: boolean;
  report_significance: boolean;
  flag_significant: boolean;
  report_n: boolean;
  ci: boolean;
  heatmap: boolean;
}

export interface CorrelationMatrixRequest {
  dataset_id: string;
  variables: string[];
  options: CorrelationMatrixOptions;
}

export interface CorrelationMetric {
  estimate: number | null;
  p_value: number | null;
  stars: SignificanceStars;
  ci_low: number | null;
  ci_high: number | null;
}

export interface CorrelationPair {
  var_x: string;
  var_y: string;
  n: number;
  pearson: CorrelationMetric | null;
  spearman: CorrelationMetric | null;
  kendall: CorrelationMetric | null;
}

export interface CorrelationDiagnostics {
  pair_count: number;
  significant_pair_count: number;
  min_pair_n: number;
  max_pair_n: number;
  strongest_pair: string | null;
  strongest_r: number | null;
}

export interface CorrelationAnalysisMetadata {
  test_id: "correlation_matrix";
  dataset_id: string;
  dataset_name: string;
  variables: string[];
  n_total: number;
  options: CorrelationMatrixOptions;
}

export interface CorrelationMatrixResponse {
  analysis: CorrelationAnalysisMetadata;
  pairs: CorrelationPair[];
  heatmap_metric: CorrelationMethod | null;
  diagnostics: CorrelationDiagnostics;
  notes: string[];
  python_syntax: string;
  compute_ms: number;
}

export const MAX_CONTINGENCY_LEVELS = 20;
export type ChiSquareTestKey =
  | "pearson"
  | "continuity_correction"
  | "likelihood_ratio"
  | "fisher_exact";
export type BarPlotMode = "counts" | "row_percent";
export type BarPlotLayout = "grouped" | "stacked";

export interface ChiSquareOptions {
  chi_squared: boolean;
  continuity_correction: boolean;
  likelihood_ratio: boolean;
  fisher_exact: boolean;
  phi_cramers_v: boolean;
  contingency_coefficient: boolean;
  expected_counts: boolean;
  row_percentages: boolean;
  col_percentages: boolean;
  total_percentages: boolean;
  bar_plot: boolean;
  bar_plot_mode: BarPlotMode;
  bar_plot_layout: BarPlotLayout;
}

export interface ChiSquareRequest {
  dataset_id: string;
  row_var: string;
  col_var: string;
  options: ChiSquareOptions;
}

export interface ContingencyCell {
  col_level: string;
  observed: number;
  expected: number | null;
  row_percent: number | null;
  col_percent: number | null;
  total_percent: number | null;
}

export interface ContingencyRow {
  row_level: string;
  cells: ContingencyCell[];
  total: number;
  total_percent: number;
}

export interface ContingencyTable {
  row_levels: string[];
  col_levels: string[];
  rows: ContingencyRow[];
  col_totals: number[];
  col_total_percents: number[];
  grand_total: number;
}

export interface ChiSquareTestRow {
  test_key: ChiSquareTestKey;
  test_name: string;
  statistic: number | null;
  df: number | null;
  p_value: number | null;
  note: string | null;
}

export interface NominalAssociation {
  phi: number | null;
  cramers_v: number | null;
  contingency_coefficient: number | null;
}

export interface ChiSquareDiagnostics {
  n_rows: number;
  n_cols: number;
  is_2x2: boolean;
  total_cells: number;
  min_expected: number;
  cells_below_5: number;
  cells_below_5_pct: number;
  cochran_violated: boolean;
  significant: boolean | null;
}

export interface ChiSquareAnalysisMetadata {
  test_id: "chi_square";
  dataset_id: string;
  dataset_name: string;
  row_var: string;
  col_var: string;
  n_total: number;
  n_used: number;
  n_missing: number;
  options: ChiSquareOptions;
}

export interface ChiSquareResponse {
  analysis: ChiSquareAnalysisMetadata;
  contingency_table: ContingencyTable;
  tests: ChiSquareTestRow[];
  nominal: NominalAssociation | null;
  diagnostics: ChiSquareDiagnostics;
  notes: string[];
  python_syntax: string;
  compute_ms: number;
}

export type TTSProviderName = "kokoro" | "piper" | "cloud_ws";
export type LLMModeName = "local" | "remote" | "fallback";

export interface LocalLLMSettingsPublic {
  enabled: boolean;
  base_url: string;
  model: string;
  has_api_key: boolean;
  api_key_preview: string;
}

export interface LLMSettingsPublic {
  base_url: string;
  model: string;
  has_api_key: boolean;
  api_key_preview: string;
}

export interface TTSSettingsPublic {
  provider: TTSProviderName;
  voice: string;
  speed: number;
  cloud_ws_url: string;
  has_cloud_api_key: boolean;
  cloud_api_key_preview: string;
}

export interface SettingsResponse {
  llm: LLMSettingsPublic;
  tts: TTSSettingsPublic;
}

export interface DevSettingsResponse {
  dev_settings_enabled: boolean;
  local_llm: LocalLLMSettingsPublic;
  llm: LLMSettingsPublic;
  tts: TTSSettingsPublic;
}

export interface DevStatusResponse {
  dev_settings_enabled: boolean;
  llm_mode: LLMModeName;
  llm_configured: boolean;
  tts_provider: TTSProviderName;
}

export interface LocalLLMSettingsUpdate {
  enabled?: boolean;
  base_url?: string;
  model?: string;
  api_key?: string | null;
  clear_api_key?: boolean;
}

export interface LLMSettingsUpdate {
  base_url?: string;
  model?: string;
  api_key?: string | null;
  clear_api_key?: boolean;
}

export interface TTSSettingsUpdate {
  provider?: TTSProviderName;
  voice?: string;
  speed?: number;
  cloud_ws_url?: string;
  cloud_api_key?: string | null;
  clear_cloud_api_key?: boolean;
}

export interface SettingsUpdateRequest {
  local_llm?: LocalLLMSettingsUpdate;
  llm?: LLMSettingsUpdate;
  tts?: TTSSettingsUpdate;
}
