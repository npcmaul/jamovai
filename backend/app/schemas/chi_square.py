from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

MAX_CONTINGENCY_LEVELS = 20

ChiSquareTestKey = Literal["pearson", "continuity_correction", "likelihood_ratio", "fisher_exact"]
BarPlotMode = Literal["counts", "row_percent"]
BarPlotLayout = Literal["grouped", "stacked"]


class _StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ChiSquareOptions(_StrictModel):
    chi_squared: bool = True
    continuity_correction: bool = False
    likelihood_ratio: bool = False
    fisher_exact: bool = False
    phi_cramers_v: bool = True
    contingency_coefficient: bool = False
    expected_counts: bool = False
    row_percentages: bool = False
    col_percentages: bool = False
    total_percentages: bool = False
    bar_plot: bool = True
    bar_plot_mode: BarPlotMode = "counts"
    bar_plot_layout: BarPlotLayout = "grouped"


class ChiSquareRequest(_StrictModel):
    dataset_id: str = Field(min_length=1)
    row_var: str = Field(min_length=1)
    col_var: str = Field(min_length=1)
    options: ChiSquareOptions = Field(default_factory=ChiSquareOptions)


class ContingencyCell(_StrictModel):
    col_level: str
    observed: int
    expected: float | None = None
    row_percent: float | None = None
    col_percent: float | None = None
    total_percent: float | None = None


class ContingencyRow(_StrictModel):
    row_level: str
    cells: list[ContingencyCell]
    total: int
    total_percent: float


class ContingencyTable(_StrictModel):
    row_levels: list[str]
    col_levels: list[str]
    rows: list[ContingencyRow]
    col_totals: list[int]
    col_total_percents: list[float]
    grand_total: int


class ChiSquareTestRow(_StrictModel):
    test_key: ChiSquareTestKey
    test_name: str
    statistic: float | None = None
    df: int | None = None
    p_value: float | None = None
    note: str | None = None


class NominalAssociation(_StrictModel):
    phi: float | None = None
    cramers_v: float | None = None
    contingency_coefficient: float | None = None


class ChiSquareDiagnostics(_StrictModel):
    n_rows: int
    n_cols: int
    is_2x2: bool
    total_cells: int
    min_expected: float
    cells_below_5: int
    cells_below_5_pct: float
    cochran_violated: bool
    significant: bool | None = None


class ChiSquareAnalysisMetadata(_StrictModel):
    test_id: Literal["chi_square"] = "chi_square"
    dataset_id: str
    dataset_name: str
    row_var: str
    col_var: str
    n_total: int
    n_used: int
    n_missing: int
    options: ChiSquareOptions


class ChiSquareResponse(_StrictModel):
    analysis: ChiSquareAnalysisMetadata
    contingency_table: ContingencyTable
    tests: list[ChiSquareTestRow]
    nominal: NominalAssociation | None = None
    diagnostics: ChiSquareDiagnostics
    notes: list[str]
    python_syntax: str
    compute_ms: float
