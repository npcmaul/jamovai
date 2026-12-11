from pydantic import BaseModel, ConfigDict, Field

from app.schemas.stats import BoxplotGroupData

MAX_DESCRIPTIVES_VARIABLES = 20
MAX_SPLIT_LEVELS = 20


class DescriptivesOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mean: bool = True
    median: bool = True
    sd: bool = True
    se: bool = True
    minimum: bool = True
    maximum: bool = True
    quartiles: bool = False
    iqr: bool = False
    shapiro_wilk: bool = True
    boxplot: bool = True


class DescriptivesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_id: str = Field(min_length=1)
    variables: list[str] = Field(min_length=1, max_length=MAX_DESCRIPTIVES_VARIABLES)
    split_by: str | None = Field(default=None, min_length=1)
    options: DescriptivesOptions = Field(default_factory=DescriptivesOptions)


class DescriptivesRow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    variable: str
    group: str | None = None
    n: int
    missing: int
    mean: float | None = None
    median: float | None = None
    sd: float | None = None
    se: float | None = None
    minimum: float | None = None
    maximum: float | None = None
    q1: float | None = None
    q3: float | None = None
    iqr: float | None = None
    shapiro_w: float | None = None
    shapiro_p: float | None = None
    shapiro_violated: bool | None = None


class DescriptivesBoxplot(BaseModel):
    model_config = ConfigDict(extra="forbid")

    variable: str
    groups: list[BoxplotGroupData]


class DescriptivesAnalysisMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_id: str
    dataset_name: str
    variables: list[str]
    split_by: str | None = None
    group_order: list[str]
    n_total: int
    n_ungrouped: int
    options: DescriptivesOptions


class DescriptivesResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    analysis: DescriptivesAnalysisMetadata
    rows: list[DescriptivesRow]
    boxplots: list[DescriptivesBoxplot] | None = None
    python_syntax: str
    compute_ms: float
