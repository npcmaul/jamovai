"""Schemas for Independent Samples t-test analysis."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class IndependentTTestOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_t: bool = True
    welch_t: bool = True
    levene: bool = True
    shapiro_wilk: bool = True
    cohens_d: bool = True
    boxplot: bool = False
    mann_whitney: bool = False


class IndependentTTestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_id: str = Field(min_length=1)
    dependent_var: str = Field(min_length=1)
    grouping_var: str = Field(min_length=1)
    options: IndependentTTestOptions = Field(default_factory=IndependentTTestOptions)
    group_order: list[str] | None = None


class TTestRow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_key: Literal["student", "welch", "mann_whitney"]
    test_name: str
    statistic: float
    df: float | None = None
    p_value: float
    mean_diff: float
    se_diff: float | None = None
    ci_low: float | None = None
    ci_high: float | None = None
    cohens_d: float | None = None
    rank_biserial_r: float | None = None


class LeveneResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    statistic: float
    df1: int
    df2: int
    p_value: float
    center: Literal["mean"] = "mean"
    violated: bool


class ShapiroGroupResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    group: str
    n: int
    statistic: float
    p_value: float
    violated: bool


class ShapiroResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    residuals_statistic: float
    residuals_p_value: float
    residuals_violated: bool
    groups: list[ShapiroGroupResult]
    p_min: float
    violated: bool


class AssumptionsResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    levene: LeveneResult | None = None
    shapiro_wilk: ShapiroResult | None = None


class GroupDescriptives(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    n: int
    mean: float
    sd: float
    se: float
    median: float
    q1: float
    q3: float
    min: float
    max: float
    iqr: float
    whisker_low: float
    whisker_high: float
    outlier_count: int


class BoxplotGroupData(BaseModel):
    """Per-group boxplot geometry for localhost SVG rendering (never sent to LLMs)."""

    model_config = ConfigDict(extra="forbid")

    name: str
    n: int
    q1: float
    median: float
    q3: float
    mean: float
    whisker_low: float
    whisker_high: float
    outliers: list[float]


class DiagnosticsResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    levene_p: float | None = None
    equal_variance_violated: bool | None = None
    shapiro_p_min: float | None = None
    normality_violated: bool | None = None
    recommended_test: Literal["student", "welch", "mann_whitney"] | None = None


class AnalysisMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_id: Literal["independent_ttest"] = "independent_ttest"
    dataset_id: str
    dataset_name: str
    dependent_var: str
    grouping_var: str
    group_order: list[str]
    n_total: int
    n_used: int
    n_missing: int
    options: IndependentTTestOptions


class IndependentTTestResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    analysis: AnalysisMetadata
    ttest_rows: list[TTestRow]
    assumptions: AssumptionsResult
    descriptives: list[GroupDescriptives]
    diagnostics: DiagnosticsResult
    boxplot_groups: list[BoxplotGroupData] | None = None
    python_syntax: str
    compute_ms: float
