from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class LinearRegressionOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    standardized_beta: bool = False


class LinearRegressionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_id: str = Field(min_length=1)
    dependent_var: str = Field(min_length=1)
    covariates: list[str] = Field(default_factory=list, max_length=20)
    factors: list[str] = Field(default_factory=list, max_length=10)
    reference_levels: dict[str, str] = Field(default_factory=dict)
    options: LinearRegressionOptions = Field(default_factory=LinearRegressionOptions)


class RegressionCoefficient(BaseModel):
    model_config = ConfigDict(extra="forbid")

    term: str
    predictor: str
    level: str | None = None
    level_label: str | None = None
    estimate: float
    standard_error: float | None = None
    statistic: float | None = None
    p_value: float | None = None
    ci_low: float | None = None
    ci_high: float | None = None
    standardized_beta: float | None = None


class CollinearityTerm(BaseModel):
    model_config = ConfigDict(extra="forbid")

    predictor: str
    df: int
    gvif: float
    tolerance: float
    gvif_adjusted: float


class RegressionDiagnostics(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shapiro_w: float | None = None
    shapiro_p: float | None = None
    breusch_pagan: float | None = None
    breusch_pagan_df: int
    breusch_pagan_p: float | None = None
    durbin_watson: float | None = None
    autocorrelation: float | None = None
    durbin_watson_p: float | None = None
    durbin_watson_reps: int
    durbin_watson_seed: int
    collinearity: list[CollinearityTerm]
    notes: list[str]


class LinearRegressionAnalysis(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_id: Literal["linear_regression"] = "linear_regression"
    dataset_id: str
    dataset_name: str
    dependent_var: str
    covariates: list[str]
    factors: list[str]
    reference_levels: dict[str, str]
    n_total: int
    n_used: int
    n_excluded: int
    options: LinearRegressionOptions


class LinearRegressionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    analysis: LinearRegressionAnalysis
    coefficients: list[RegressionCoefficient]
    r_squared: float
    adjusted_r_squared: float
    f_statistic: float | None = None
    f_p_value: float | None = None
    df_model: int
    df_residual: int
    rmse: float
    diagnostics: RegressionDiagnostics
    python_syntax: str
    notes: list[str]
    compute_ms: float
