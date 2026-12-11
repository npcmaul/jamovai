export type ColumnKind = "numeric" | "categorical";

export interface ColumnInfo {
  name: string;
  kind: ColumnKind;
  unique_count: number;
  missing_count: number;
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
}

export interface IndependentTTestRequest {
  dataset_id: string;
  dependent_var: string;
  grouping_var: string;
  options: IndependentTTestOptions;
  group_order?: string[] | null;
}

export interface TTestRow {
  test_key: "student" | "welch";
  test_name: string;
  statistic: number;
  df: number;
  p_value: number;
  mean_diff: number;
  se_diff: number;
  ci_low: number;
  ci_high: number;
  cohens_d: number | null;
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
  recommended_test: "student" | "welch" | null;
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

export type AnalysisId = "descriptives" | "independent_ttest";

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
