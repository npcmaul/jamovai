from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.stats import AssumptionsResult, BoxplotGroupData, GroupDescriptives


class PairedTTestOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_t: bool = True
    wilcoxon: bool = False
    cohens_d: bool = True
    shapiro_wilk: bool = True
    descriptives: bool = True
    boxplot: bool = True


class PairedTTestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_id: str = Field(min_length=1)
    variable_1: str = Field(min_length=1)
    variable_2: str = Field(min_length=1)
    options: PairedTTestOptions = Field(default_factory=PairedTTestOptions)


class PairedTTestRow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_key: Literal["student", "wilcoxon"] = "student"
    test_name: str
    statistic: float
    df: float | None = None
    p_value: float
    mean_diff: float
    sd_diff: float | None = None
    se_diff: float | None = None
    ci_low: float | None = None
    ci_high: float | None = None
    cohens_d: float | None = None
    rank_biserial_r: float | None = None


class PairedTTestDiagnostics(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shapiro_p: float | None = None
    normality_violated: bool | None = None
    recommended_test: Literal["student", "wilcoxon"] = "student"


class PairedTTestAnalysisMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_id: Literal["paired_ttest"] = "paired_ttest"
    dataset_id: str
    dataset_name: str
    variable_1: str
    variable_2: str
    n_total: int
    n_used: int
    n_missing: int
    options: PairedTTestOptions


class PairedTTestResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    analysis: PairedTTestAnalysisMetadata
    ttest_rows: list[PairedTTestRow]
    cohens_d: float | None = None
    assumptions: AssumptionsResult
    descriptives: list[GroupDescriptives]
    difference_sd: float
    diagnostics: PairedTTestDiagnostics
    boxplot_groups: list[BoxplotGroupData] | None = None
    notes: list[str]
    python_syntax: str
    compute_ms: float
