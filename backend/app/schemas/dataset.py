import math
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator

MAX_CELL_EDITS_PER_REQUEST = 500


class ColumnInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    kind: Literal["numeric", "categorical"]
    unique_count: int
    missing_count: int = 0


class DatasetSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    row_count: int
    columns: list[ColumnInfo]


class DatasetListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    datasets: list[DatasetSummary]


class DatasetPreviewResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset: DatasetSummary
    rows: list[dict[str, str | float | int | None]]
    preview_limit: int


class CellEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    row_index: StrictInt = Field(ge=0)
    column: str = Field(min_length=1)
    value: str | float | int | None = None

    @field_validator("value", mode="before")
    @classmethod
    def _reject_bool_and_non_finite(cls, value: Any) -> Any:
        if isinstance(value, bool):
            raise ValueError("Cell value cannot be a boolean.")
        if isinstance(value, float) and not math.isfinite(value):
            raise ValueError("Cell value must be a finite number.")
        return value


class DatasetCellUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    edits: list[CellEdit] = Field(min_length=1, max_length=MAX_CELL_EDITS_PER_REQUEST)


class DatasetCellUpdateResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset: DatasetSummary
    updated_rows: dict[int, dict[str, str | float | int | None]]
    compute_ms: float
