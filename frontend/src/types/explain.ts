export type ExplainTargetKind =
  | "option_control"
  | "table_cell"
  | "diagnostic_badge"
  | "plot_region"
  | "ui_text";

export type ExplainMode = "spoken_concise" | "static_concept";
export type ExplainUserLevel = "beginner" | "intermediate";
export type ExplainLanguage = "en" | "id";
export type ComprehensionTier =
  "initial" | "understand" | "partial" | "confused";
export type RefinementDirection = "none" | "simpler" | "technical";
export type ExplainSource =
  "tier1_cache" | "llm_stream" | "local_context_fallback" | "tts_only";

export interface ExplainTarget {
  id: string;
  kind: ExplainTargetKind;
  label: string;
  value?: string | number | boolean | null;
  parent_component: string;
}

export interface ExplainGroupSummary {
  name: string;
  n: number;
  mean: number;
  sd: number;
  median?: number | null;
}

export interface ExplainAnalysisSummary {
  test_id:
    | "independent_ttest"
    | "descriptives"
    | "one_way_anova"
    | "paired_ttest"
    | "one_sample_ttest"
    | "correlation_matrix"
    | "chi_square";
  dependent_var: string;
  grouping_var: string;
  group_order: string[];
  n_used: number;
  n_missing: number;
  groups: ExplainGroupSummary[];
  options_enabled: string[];
}

export interface ExplainDiagnosticsSummary {
  levene_p?: number | null;
  equal_variance_violated?: boolean | null;
  shapiro_p_min?: number | null;
  normality_violated?: boolean | null;
  recommended_test?: "student" | "welch" | "mann_whitney" | "wilcoxon" | "fisher" | "kruskal" | "pearson_chi2" | "fisher_exact" | null;
  chi_min_expected?: number | null;
  chi_cells_below_5?: number | null;
  chi_total_cells?: number | null;
  chi_cochran_violated?: boolean | null;
}

export interface ExplainResultsSummary {
  student_t?: number | null;
  student_df?: number | null;
  student_p?: number | null;
  welch_t?: number | null;
  welch_df?: number | null;
  welch_p?: number | null;
  cohens_d?: number | null;
  mann_whitney_u?: number | null;
  mann_whitney_p?: number | null;
  mann_whitney_hl_diff?: number | null;
  mann_whitney_ci_low?: number | null;
  mann_whitney_ci_high?: number | null;
  rank_biserial_r?: number | null;
  anova_f?: number | null;
  anova_df1?: number | null;
  anova_df2?: number | null;
  anova_p?: number | null;
  welch_anova_f?: number | null;
  welch_anova_df2?: number | null;
  welch_anova_p?: number | null;
  kruskal_h?: number | null;
  kruskal_df?: number | null;
  kruskal_p?: number | null;
  kruskal_epsilon_sq?: number | null;
  eta_sq?: number | null;
  omega_sq?: number | null;
  paired_t?: number | null;
  paired_df?: number | null;
  paired_p?: number | null;
  paired_mean_diff?: number | null;
  paired_sd_diff?: number | null;
  paired_ci_low?: number | null;
  paired_ci_high?: number | null;
  wilcoxon_w?: number | null;
  wilcoxon_p?: number | null;
  wilcoxon_hl?: number | null;
  wilcoxon_ci_low?: number | null;
  wilcoxon_ci_high?: number | null;
  one_sample_t?: number | null;
  one_sample_df?: number | null;
  one_sample_p?: number | null;
  one_sample_mean?: number | null;
  one_sample_sd?: number | null;
  one_sample_se?: number | null;
  one_sample_ci_low?: number | null;
  one_sample_ci_high?: number | null;
  one_sample_d?: number | null;
  one_sample_test_value?: number | null;
  corr_method?: "pearson" | "spearman" | "kendall" | null;
  corr_estimate?: number | null;
  corr_p?: number | null;
  corr_ci_low?: number | null;
  corr_ci_high?: number | null;
  corr_pair_n?: number | null;
  corr_pair_count?: number | null;
  corr_sig_count?: number | null;
  corr_strongest_pair?: string | null;
  corr_strongest_r?: number | null;
  chi_test_key?: "pearson" | "continuity_correction" | "likelihood_ratio" | "fisher_exact" | null;
  chi_stat?: number | null;
  chi_df?: number | null;
  chi_p?: number | null;
  chi_fisher_p?: number | null;
  chi_phi?: number | null;
  chi_cramers_v?: number | null;
  chi_contingency_c?: number | null;
  chi_n_rows?: number | null;
  chi_n_cols?: number | null;
  chi_cell_row?: string | null;
  chi_cell_col?: string | null;
  chi_cell_observed?: number | null;
  chi_cell_expected?: number | null;
  chi_cell_row_pct?: number | null;
  chi_cell_col_pct?: number | null;
  chi_cell_total_pct?: number | null;
  chi_bar_mode?: "counts" | "row_percent" | null;
  chi_bar_layout?: "grouped" | "stacked" | null;
}

export interface ExplainContextPayload {
  request_id: string;
  mode: ExplainMode;
  user_level: ExplainUserLevel;
  language?: ExplainLanguage;
  audio_enabled?: boolean;
  comprehension_tier?: ComprehensionTier;
  refinement_direction?: RefinementDirection;
  revision_step?: number;
  previous_explanation?: string | null;
  dataset_loaded?: boolean;
  target: ExplainTarget;
  analysis?: ExplainAnalysisSummary | null;
  diagnostics?: ExplainDiagnosticsSummary | null;
  results_summary?: ExplainResultsSummary | null;
}

export type ExplainAudioStatus =
  "idle" | "streaming" | "cached" | "muted" | "unavailable";

export type ExplainErrorCode =
  "llm_not_configured" | "invalid_payload" | "llm_error" | "connection_error";

export interface AudioStatusEvent {
  type: "audio_status";
  request_id: string;
  provider: string;
  status: Exclude<ExplainAudioStatus, "idle">;
  message: string;
}

export interface AudioChunkEvent {
  type: "audio_chunk";
  request_id: string;
  clause_index: number;
  chunk_index: number;
  sample_rate: number;
  encoding: "pcm_s16le";
  data_b64: string;
}

export interface ExplainDoneEvent {
  type: "done";
  request_id: string;
  source: ExplainSource;
  full_text: string;
  latency_ms: number;
  ttfa_ms?: number | null;
}

export type ExplainServerEvent =
  | {
      type: "explain_start";
      request_id: string;
      source: ExplainSource;
      target_id: string;
      target_label: string;
    }
  | {
      type: "text_delta";
      request_id: string;
      delta: string;
    }
  | {
      type: "clause_ready";
      request_id: string;
      clause_index: number;
      text: string;
    }
  | AudioStatusEvent
  | AudioChunkEvent
  | ExplainDoneEvent
  | {
      type: "cancelled";
      request_id: string;
    }
  | {
      type: "error";
      request_id: string;
      code: ExplainErrorCode;
      message: string;
    };
