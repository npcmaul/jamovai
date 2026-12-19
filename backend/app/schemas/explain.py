"""Strict privacy-preserving schemas for Click-to-Explain semantic grounding."""

from enum import IntEnum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ExplainTargetKind = Literal[
    "option_control",
    "table_cell",
    "diagnostic_badge",
    "plot_region",
    "ui_text",
]
ExplainMode = Literal["spoken_concise", "static_concept"]
ExplainUserLevel = Literal["beginner", "intermediate"]
ExplainLanguage = Literal["en", "id"]
ComprehensionTier = Literal["initial", "understand", "partial", "confused"]
RefinementDirection = Literal["none", "simpler", "technical"]


class ExplanationDepth(IntEnum):
    ELI5 = 0
    PLAIN = 1
    BRIDGE = 2
    STANDARD = 3
    TECHNICAL = 4


class ExplainTarget(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    kind: ExplainTargetKind
    label: str = Field(min_length=1)
    value: str | int | float | bool | None = None
    parent_component: str = Field(min_length=1)


class ExplainGroupSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    n: int = Field(ge=2)
    mean: float
    sd: float
    median: float | None = None


class ExplainAnalysisSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_id: Literal[
        "independent_ttest",
        "descriptives",
        "one_way_anova",
        "paired_ttest",
        "one_sample_ttest",
        "correlation_matrix",
        "chi_square",
    ] = "independent_ttest"
    dependent_var: str
    grouping_var: str = ""
    group_order: list[str]
    n_used: int
    n_missing: int = 0
    groups: list[ExplainGroupSummary]
    options_enabled: list[str]


class ExplainDiagnosticsSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    levene_p: float | None = None
    equal_variance_violated: bool | None = None
    shapiro_p_min: float | None = None
    normality_violated: bool | None = None
    recommended_test: Literal[
        "student",
        "welch",
        "mann_whitney",
        "wilcoxon",
        "fisher",
        "kruskal",
        "pearson_chi2",
        "fisher_exact",
    ] | None = None
    chi_min_expected: float | None = None
    chi_cells_below_5: int | None = None
    chi_total_cells: int | None = None
    chi_cochran_violated: bool | None = None


class ExplainResultsSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_t: float | None = None
    student_df: float | None = None
    student_p: float | None = None
    welch_t: float | None = None
    welch_df: float | None = None
    welch_p: float | None = None
    cohens_d: float | None = None
    mann_whitney_u: float | None = None
    mann_whitney_p: float | None = None
    mann_whitney_hl_diff: float | None = None
    mann_whitney_ci_low: float | None = None
    mann_whitney_ci_high: float | None = None
    rank_biserial_r: float | None = None
    anova_f: float | None = None
    anova_df1: float | None = None
    anova_df2: float | None = None
    anova_p: float | None = None
    paired_t: float | None = None
    paired_df: float | None = None
    paired_p: float | None = None
    paired_mean_diff: float | None = None
    paired_sd_diff: float | None = None
    paired_ci_low: float | None = None
    paired_ci_high: float | None = None
    wilcoxon_w: float | None = None
    wilcoxon_p: float | None = None
    wilcoxon_hl: float | None = None
    wilcoxon_ci_low: float | None = None
    wilcoxon_ci_high: float | None = None
    welch_anova_f: float | None = None
    welch_anova_df2: float | None = None
    welch_anova_p: float | None = None
    kruskal_h: float | None = None
    kruskal_df: float | None = None
    kruskal_p: float | None = None
    kruskal_epsilon_sq: float | None = None
    eta_sq: float | None = None
    omega_sq: float | None = None
    one_sample_t: float | None = None
    one_sample_df: float | None = None
    one_sample_p: float | None = None
    one_sample_mean: float | None = None
    one_sample_sd: float | None = None
    one_sample_se: float | None = None
    one_sample_ci_low: float | None = None
    one_sample_ci_high: float | None = None
    one_sample_d: float | None = None
    one_sample_test_value: float | None = None
    corr_method: Literal["pearson", "spearman", "kendall"] | None = None
    corr_estimate: float | None = None
    corr_p: float | None = None
    corr_ci_low: float | None = None
    corr_ci_high: float | None = None
    corr_pair_n: int | None = None
    corr_pair_count: int | None = None
    corr_sig_count: int | None = None
    corr_strongest_pair: str | None = None
    corr_strongest_r: float | None = None
    chi_test_key: Literal[
        "pearson", "continuity_correction", "likelihood_ratio", "fisher_exact"
    ] | None = None
    chi_stat: float | None = None
    chi_df: int | None = None
    chi_p: float | None = None
    chi_fisher_p: float | None = None
    chi_phi: float | None = None
    chi_cramers_v: float | None = None
    chi_contingency_c: float | None = None
    chi_n_rows: int | None = None
    chi_n_cols: int | None = None
    chi_cell_row: str | None = None
    chi_cell_col: str | None = None
    chi_cell_observed: int | None = Field(default=None, ge=2)
    chi_cell_expected: float | None = None
    chi_cell_row_pct: float | None = None
    chi_cell_col_pct: float | None = None
    chi_cell_total_pct: float | None = None
    chi_bar_mode: Literal["counts", "row_percent"] | None = None
    chi_bar_layout: Literal["grouped", "stacked"] | None = None


class ExplainContextPayload(BaseModel):
    """Privacy-safe structured payload sent to the explanation pipeline (zero raw rows)."""

    model_config = ConfigDict(extra="forbid")

    request_id: str = Field(min_length=1)
    mode: ExplainMode = "spoken_concise"
    user_level: ExplainUserLevel = "beginner"
    language: ExplainLanguage = "en"
    audio_enabled: bool = True
    comprehension_tier: ComprehensionTier = "initial"
    refinement_direction: RefinementDirection = "none"
    revision_step: int = Field(default=0, ge=0, le=6)
    previous_explanation: str | None = Field(default=None, max_length=1200)
    dataset_loaded: bool = True
    target: ExplainTarget
    analysis: ExplainAnalysisSummary | None = None
    diagnostics: ExplainDiagnosticsSummary | None = None
    results_summary: ExplainResultsSummary | None = None
