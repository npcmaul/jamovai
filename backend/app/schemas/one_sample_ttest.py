from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.stats import AssumptionsResult, BoxplotGroupData, GroupDescriptives


class OneSampleTTestOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_t: bool = True
    cohens_d: bool = True
    shapiro_wilk: bool = True
    descriptives: bool = True
    boxplot: bool = True


class OneSampleTTestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_id: str = Field(min_length=1)
    variable: str = Field(min_length=1)
    test_value: float = Field(default=0.0, allow_inf_nan=False)
    options: OneSampleTTestOptions = Field(default_factory=OneSampleTTestOptions)

    @field_validator("test_value", mode="before")
    @classmethod
    def _reject_bool_test_value(cls, value: object) -> object:
        if isinstance(value, bool):
            raise ValueError("Test value must be a finite number, not a boolean.")
        return value


class OneSampleTTestRow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_key: Literal["student"] = "student"
    test_name: str
    statistic: float
    df: float
    p_value: float
    mean: float
    sd: float
    se: float
    ci_low: float
    ci_high: float
    cohens_d: float | None = None


class OneSampleTTestDiagnostics(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shapiro_p: float | None = None
    normality_violated: bool | None = None


class OneSampleTTestAnalysisMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_id: Literal["one_sample_ttest"] = "one_sample_ttest"
    dataset_id: str
    dataset_name: str
    variable: str
    test_value: float
    n_total: int
    n_used: int
    n_missing: int
    options: OneSampleTTestOptions


class OneSampleTTestResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    analysis: OneSampleTTestAnalysisMetadata
    ttest_rows: list[OneSampleTTestRow]
    cohens_d: float | None = None
    assumptions: AssumptionsResult
    descriptives: list[GroupDescriptives]
    variable_sd: float
    diagnostics: OneSampleTTestDiagnostics
    boxplot_groups: list[BoxplotGroupData] | None = None
    notes: list[str]
    python_syntax: str
    compute_ms: float
