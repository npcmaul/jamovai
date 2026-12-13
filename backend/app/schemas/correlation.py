from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

MIN_CORRELATION_VARIABLES = 2
MAX_CORRELATION_VARIABLES = 15

CorrelationMethod = Literal["pearson", "spearman", "kendall"]
SignificanceStars = Literal["", "*", "**", "***"]


class CorrelationMatrixOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pearson: bool = True
    spearman: bool = False
    kendall: bool = False
    report_significance: bool = True
    flag_significant: bool = False
    report_n: bool = False
    ci: bool = False
    heatmap: bool = True


class CorrelationMatrixRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_id: str = Field(min_length=1)
    variables: list[str] = Field(
        min_length=MIN_CORRELATION_VARIABLES, max_length=MAX_CORRELATION_VARIABLES
    )
    options: CorrelationMatrixOptions = Field(default_factory=CorrelationMatrixOptions)


class CorrelationMetric(BaseModel):
    model_config = ConfigDict(extra="forbid")

    estimate: float | None = None
    p_value: float | None = None
    stars: SignificanceStars = ""
    ci_low: float | None = None
    ci_high: float | None = None


class CorrelationPair(BaseModel):
    model_config = ConfigDict(extra="forbid")

    var_x: str
    var_y: str
    n: int
    pearson: CorrelationMetric | None = None
    spearman: CorrelationMetric | None = None
    kendall: CorrelationMetric | None = None


class CorrelationDiagnostics(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pair_count: int
    significant_pair_count: int
    min_pair_n: int
    max_pair_n: int
    strongest_pair: str | None = None
    strongest_r: float | None = None


class CorrelationAnalysisMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_id: Literal["correlation_matrix"] = "correlation_matrix"
    dataset_id: str
    dataset_name: str
    variables: list[str]
    n_total: int
    options: CorrelationMatrixOptions


class CorrelationMatrixResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    analysis: CorrelationAnalysisMetadata
    pairs: list[CorrelationPair]
    heatmap_metric: CorrelationMethod | None = None
    diagnostics: CorrelationDiagnostics
    notes: list[str]
    python_syntax: str
    compute_ms: float
