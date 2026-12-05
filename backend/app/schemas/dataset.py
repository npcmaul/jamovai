"""Schemas for datasets and local data preview."""

from typing import Literal

from pydantic import BaseModel, ConfigDict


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
