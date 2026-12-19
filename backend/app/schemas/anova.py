from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.stats import AssumptionsResult, BoxplotGroupData, GroupDescriptives

MAX_ANOVA_LEVELS = 20


class OneWayAnovaOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fisher: bool = True
    welch: bool = True
    kruskal: bool = False
    effect_size: bool = True
    levene: bool = True
    shapiro_wilk: bool = True
    tukey: bool = False
    games_howell: bool = False
    dscf: bool = False
    boxplot: bool = False


class OneWayAnovaRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_id: str = Field(min_length=1)
    dependent_var: str = Field(min_length=1)
    grouping_var: str = Field(min_length=1)
    options: OneWayAnovaOptions = Field(default_factory=OneWayAnovaOptions)


class AnovaTestRow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_key: Literal["fisher", "welch", "kruskal"]
    test_name: str
    f: float | None = None
    df1: float | None = None
    df2: float | None = None
    h: float | None = None
    df: float | None = None
    p_value: float
    eta_sq: float | None = None
    omega_sq: float | None = None
    epsilon_sq: float | None = None


class PostHocRow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    method: Literal["tukey", "games_howell", "dscf"]
    group_a: str
    group_b: str
    mean_diff: float | None = None
    se: float | None = None
    df: float | None = None
    t: float | None = None
    w: float | None = None
    p_value: float


class AnovaDiagnostics(BaseModel):
    model_config = ConfigDict(extra="forbid")

    levene_p: float | None = None
    equal_variance_violated: bool | None = None
    shapiro_p_min: float | None = None
    normality_violated: bool | None = None
    recommended_test: Literal["fisher", "welch", "kruskal"] | None = None


class AnovaAnalysisMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_id: Literal["one_way_anova"] = "one_way_anova"
    dataset_id: str
    dataset_name: str
    dependent_var: str
    grouping_var: str
    group_order: list[str]
    n_total: int
    n_used: int
    n_missing: int
    options: OneWayAnovaOptions


class OneWayAnovaResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    analysis: AnovaAnalysisMetadata
    anova_rows: list[AnovaTestRow]
    assumptions: AssumptionsResult
    descriptives: list[GroupDescriptives]
    diagnostics: AnovaDiagnostics
    post_hoc: list[PostHocRow]
    boxplot_groups: list[BoxplotGroupData] | None = None
    notes: list[str]
    python_syntax: str
    compute_ms: float
